/**
 * Guarded outbound fetch for lookup_info (ADR §4.3): the single home of the SSRF/redirect/size/content guards; typed fail-closed results, never a throw. Checks run before DNS — DNS rebinding is a tracked residual risk (ADR R-4, backlog P2).
 */
import type { LookupErrorCode } from '../core/lookup-contract.ts'
// Content-type rule comes from the pure core (`isTextualContentType`), not the legacy host
// bridge `lookup-core.ts`: that copy drifts (it also allows `x-www-form-urlencoded`) and would bypass `not_text`.
import { isTextualContentType } from '../core/lookup.ts'
import { hostIsBlocked } from './lookup-ssrf.ts'

const MAX_BODY_BYTES = 128 * 1024
const BINARY_SNIFF_BYTES = 4 * 1024
const DEFAULT_TIMEOUT_MS = 8_000
const MAX_TIMEOUT_MS = 8_000
const MAX_REDIRECTS = 3
const ACCEPT_HEADER = 'text/plain;q=0.9, text/html;q=0.8, application/json;q=0.7'

export type FetchLike = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal; redirect?: 'manual' }) => Promise<Response>

export interface GuardedFetchOptions {
  fetchImpl?: FetchLike
  timeoutMs?: number
  maxRedirects?: number
  signal?: AbortSignal
}

export interface FetchOk {
  ok: true
  url: string
  status: number
  contentType: string
  text: string
  truncated: boolean
}

/** `status` 0 means "no HTTP response reached" (guard, transport error or timeout). `url` is the original request; `finalUrl` is set when a redirect was followed before the failure. */
export interface FetchErr {
  ok: false
  url: string
  status: number
  error: LookupErrorCode
  finalUrl?: string
}

type FetchResult = FetchOk | FetchErr

function failure(url: string, status: number, error: LookupErrorCode): FetchErr {
  return { ok: false, url, status, error }
}

function guardUrl(url: string): LookupErrorCode | undefined {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return 'scheme_not_allowed'
  }
  if (parsed.protocol !== 'https:') return 'scheme_not_allowed'
  if (parsed.port !== '' && parsed.port !== '443') return 'port_blocked'
  if (parsed.username !== '' || parsed.password !== '') return 'userinfo_blocked'
  if (hostIsBlocked(parsed.hostname)) return 'private_target_blocked'
  return undefined
}

/** Settle with undefined as soon as the signal aborts; the work promise always gets handlers, so it can never become an unhandled rejection. */
function raceWithAbort<Value>(work: Promise<Value>, signal: AbortSignal): Promise<Value | undefined> {
  return new Promise<Value | undefined>((resolve, reject) => {
    const onAbort = (): void => {
      signal.removeEventListener('abort', onAbort)
      resolve(undefined)
    }
    signal.addEventListener('abort', onAbort, { once: true })
    work.then(
      value => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort)
        reject(error instanceof Error ? error : new Error(String(error)))
      },
    )
    if (signal.aborted) onAbort()
  })
}

const defaultFetch: FetchLike = (url, init) => fetch(url, init)

/** One request hop: the request races the deadline, so even a fetch implementation that ignores its signal cannot overrun the timeout. */
async function attemptFetch(requestUrl: string, fetchImpl: FetchLike, signal: AbortSignal): Promise<Response | FetchErr | undefined> {
  if (signal.aborted) return undefined
  const request = Promise.resolve().then(() => fetchImpl(requestUrl, {
    signal,
    redirect: 'manual',
    headers: { accept: ACCEPT_HEADER },
  }))
  try {
    return await raceWithAbort(request, signal)
  } catch {
    if (signal.aborted) return undefined
    return failure(requestUrl, 0, 'fetch_failed')
  }
}

interface HopState {
  readonly startUrl: string
  readonly url: string
  readonly followed: number
  readonly redirectBudget: number
}

function hopFailure(state: HopState, status: number, error: LookupErrorCode): FetchErr {
  const result = failure(state.startUrl, status, error)
  if (state.url !== state.startUrl) result.finalUrl = state.url
  return result
}

function resolveRedirectUrl(location: string, baseUrl: string): string | undefined {
  try {
    return new URL(location, baseUrl).toString()
  } catch {
    return undefined
  }
}

async function cancelBody(response: Response): Promise<void> {
  const body = response.body
  if (body === null) return
  await body.cancel().catch(() => undefined)
}

/** Revalidate every hop with the full guard chain: redirects must not smuggle us into private networks or non-https (AC-R14). */
async function followRedirect(state: HopState, response: Response, fetchImpl: FetchLike, signal: AbortSignal): Promise<FetchResult> {
  await cancelBody(response)
  if (state.followed >= state.redirectBudget) return hopFailure(state, response.status, 'too_many_redirects')
  const location = response.headers.get('location')
  if (location === null || location.trim() === '') return hopFailure(state, response.status, 'status_error')
  const nextUrl = resolveRedirectUrl(location, state.url)
  if (nextUrl === undefined || guardUrl(nextUrl) !== undefined) return hopFailure(state, response.status, 'redirect_blocked')
  return fetchHop({ ...state, url: nextUrl, followed: state.followed + 1 }, fetchImpl, signal)
}

interface BodyText {
  text: string
  truncated: boolean
  binary: boolean
}

/** Explicit reader iterator: breaking the for-await calls `return()`, which cancels the reader (ADR §4.3 step 8); no per-chunk promise chain is retained. */
function readChunks(reader: ReadableStreamDefaultReader<Uint8Array>): AsyncIterableIterator<Uint8Array> {
  const iterator: AsyncIterableIterator<Uint8Array> = {
    [Symbol.asyncIterator](): AsyncIterableIterator<Uint8Array> {
      return iterator
    },
    async next(): Promise<IteratorResult<Uint8Array>> {
      const step = await reader.read()
      if (step.done) return { done: true, value: undefined }
      return { done: false, value: step.value }
    },
    async return(): Promise<IteratorResult<Uint8Array>> {
      await reader.cancel().catch(() => undefined)
      return { done: true, value: undefined }
    },
  }
  return iterator
}

/** Copy at most MAX_BODY_BYTES into one preallocated buffer: O(read bytes) time, O(128 KiB) space, no chunks array or recursion chain. */
async function consumeBoundedBody(reader: ReadableStreamDefaultReader<Uint8Array>, signal: AbortSignal): Promise<{ buffer: Uint8Array; length: number; truncated: boolean }> {
  const buffer = new Uint8Array(MAX_BODY_BYTES)
  let length = 0
  let truncated = false
  try {
    for await (const chunk of readChunks(reader)) {
      if (signal.aborted) break
      const room = MAX_BODY_BYTES - length
      const kept = Math.min(room, chunk.byteLength)
      buffer.set(chunk.subarray(0, kept), length)
      length += kept
      if (kept < chunk.byteLength) {
        truncated = true
        break
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined)
  }
  return { buffer, length, truncated }
}

/** NUL byte anywhere in the first 4 KiB means binary content (ADR §4.3 step 9); the sniff spans the accumulated buffer, never only the first chunk. */
function containsNulByte(bytes: Uint8Array): boolean {
  for (let byteIndex = 0; byteIndex < bytes.byteLength; byteIndex += 1) {
    if (bytes[byteIndex] === 0) return true
  }
  return false
}

/** Read the body under the 128 KiB cap and the deadline; undefined means the deadline/parent aborted. Stream errors propagate to the caller. */
async function readBoundedBody(response: Response, signal: AbortSignal): Promise<BodyText | undefined> {
  const body = response.body
  if (body === null) return { text: '', truncated: false, binary: false }
  const reader = body.getReader()
  const consumed = await raceWithAbort(consumeBoundedBody(reader, signal), signal)
  if (consumed === undefined) {
    await reader.cancel().catch(() => undefined)
    return undefined
  }
  const prefixLength = Math.min(BINARY_SNIFF_BYTES, consumed.length)
  if (containsNulByte(consumed.buffer.subarray(0, prefixLength))) {
    return { text: '', truncated: consumed.truncated, binary: true }
  }
  const text = new TextDecoder('utf8', { fatal: false }).decode(consumed.buffer.subarray(0, consumed.length))
  return { text, truncated: consumed.truncated, binary: false }
}

/** content-length is only an early-fail hint (never trusted for buffering — a lying value cannot force OOM). */
function declaredLengthTooLarge(response: Response): boolean {
  const header = response.headers.get('content-length')
  if (header === null) return false
  const declared = Number(header)
  return Number.isFinite(declared) && declared > MAX_BODY_BYTES
}

/** Pre-body guard outcome (ADR §4.3 steps 6–8): non-2xx, non-text content-type or a declared oversized body. */
function responseRejection(response: Response, contentType: string): LookupErrorCode | undefined {
  if (response.status < 200 || response.status >= 300) return 'status_error'
  if (!isTextualContentType(contentType)) return 'not_text'
  if (declaredLengthTooLarge(response)) return 'too_large'
  return undefined
}

async function finalizeResponse(state: HopState, response: Response, signal: AbortSignal): Promise<FetchResult> {
  const contentType = response.headers.get('content-type') ?? ''
  const rejection = responseRejection(response, contentType)
  if (rejection !== undefined) {
    await cancelBody(response)
    return hopFailure(state, response.status, rejection)
  }
  let body: BodyText | undefined
  try {
    body = await readBoundedBody(response, signal)
  } catch {
    return hopFailure(state, response.status, signal.aborted ? 'timeout' : 'fetch_failed')
  }
  if (body === undefined || signal.aborted) return hopFailure(state, 0, 'timeout')
  if (body.binary) return hopFailure(state, response.status, 'binary_content')
  return { ok: true, url: state.url, status: response.status, contentType, text: body.text, truncated: body.truncated }
}

async function fetchHop(state: HopState, fetchImpl: FetchLike, signal: AbortSignal): Promise<FetchResult> {
  const response = await attemptFetch(state.url, fetchImpl, signal)
  if (response === undefined) return hopFailure(state, 0, 'timeout')
  if ('error' in response) return hopFailure(state, 0, response.error)
  if (response.status >= 300 && response.status < 400) return followRedirect(state, response, fetchImpl, signal)
  return finalizeResponse(state, response, signal)
}

function resolveTimeoutMs(requested: number | undefined): number {
  if (requested === undefined || !Number.isFinite(requested)) return DEFAULT_TIMEOUT_MS
  return Math.min(Math.max(1, Math.floor(requested)), MAX_TIMEOUT_MS)
}

/** maxRedirects can only lower the ADR budget of three; a non-finite value falls back to the default. */
function resolveRedirectBudget(requested: number | undefined): number {
  if (requested === undefined || !Number.isFinite(requested)) return MAX_REDIRECTS
  return Math.min(Math.max(0, Math.floor(requested)), MAX_REDIRECTS)
}

/** Own the deadline with a ref'd timer: AbortSignal.timeout() is unref'd, so a handle-less event loop could exit before it fires. dispose clears it. */
function startDeadline(timeoutMs: number, parent: AbortSignal | undefined): { signal: AbortSignal; dispose: () => void } {
  const controller = new AbortController()
  const timer = setTimeout(() => { controller.abort() }, timeoutMs)
  return {
    signal: parent === undefined ? controller.signal : AbortSignal.any([parent, controller.signal]),
    dispose: () => { clearTimeout(timer) },
  }
}

/** Fetch one https URL through the full guard chain: scheme → port → userinfo → host deny-list → revalidated redirects (≤3) → status → content-type → content-length → bounded stream → binary sniff → timeout. Never throws. */
export async function guardedFetch(url: string, options?: GuardedFetchOptions): Promise<FetchResult> {
  const initialError = guardUrl(url)
  if (initialError !== undefined) return failure(url, 0, initialError)
  const fetchImpl = options?.fetchImpl ?? defaultFetch
  const state: HopState = { startUrl: url, url, followed: 0, redirectBudget: resolveRedirectBudget(options?.maxRedirects) }
  const deadline = startDeadline(resolveTimeoutMs(options?.timeoutMs), options?.signal)
  try {
    return await fetchHop(state, fetchImpl, deadline.signal)
  } catch {
    return failure(url, 0, deadline.signal.aborted ? 'timeout' : 'fetch_failed')
  } finally {
    deadline.dispose()
  }
}
