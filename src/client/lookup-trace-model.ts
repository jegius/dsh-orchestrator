/** Pure parsing and state summaries for lookup_info trace records (the info-from-internet feature). */
import type { AgentTraceCopy } from './agent-trace-strings.ts'

/** One source row of the lookup_info tool result (public output schema, §4.4 of the ADR). */
export interface LookupResultView {
  url: string
  status: number
  ok: boolean
  error?: string
  contentType?: string
  text?: string
  truncated?: boolean
  fromCache?: boolean
  fetchedAt?: string
}

export interface LookupToolResultView {
  results: LookupResultView[]
  /** True when the payload carries the mandatory untrusted-content framing. */
  untrusted: boolean
  /** Measured wall-clock duration from the tool payload (observability, NFR3). */
  totalMs?: number
}

export interface LookupResultSummary {
  /** Compact visible status, e.g. `OK · 200` / `ERR · 0` — text, never color alone. */
  statusLabel: string
  /** Actionable guard reason, e.g. `redirect_blocked` or `HTTP 429`. */
  errorLabel: string | undefined
  truncatedLabel: string | undefined
  cacheLabel: string | undefined
  tone: 'success' | 'danger'
}

const UNTRUSTED_MARKERS = ['untrusted', 'недоверен']

function asTrimmedString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function optionalBoolean(value: unknown): boolean | undefined {
  return value === true ? true : value === false ? false : undefined
}

function parseLookupResult(value: unknown): LookupResultView | undefined {
  if (!isPlainRecord(value)) return undefined
  const url = typeof value['url'] === 'string' ? value['url'] : ''
  const error = asTrimmedString(value['error'])
  const contentType = asTrimmedString(value['contentType'])
  const text = typeof value['text'] === 'string' ? value['text'] : undefined
  const fetchedAt = asTrimmedString(value['fetchedAt'])
  const truncated = optionalBoolean(value['truncated'])
  const fromCache = optionalBoolean(value['fromCache'])
  return {
    url,
    status: numberOr(value['status'], 0),
    ok: value['ok'] === true,
    ...(error !== undefined ? { error } : {}),
    ...(contentType !== undefined ? { contentType } : {}),
    ...(text !== undefined ? { text } : {}),
    ...(truncated !== undefined ? { truncated } : {}),
    ...(fromCache !== undefined ? { fromCache } : {}),
    ...(fetchedAt !== undefined ? { fetchedAt } : {}),
  }
}

function parseLookupPayload(record: Record<string, unknown>): LookupToolResultView | undefined {
  const rawResults = record['results']
  if (!Array.isArray(rawResults)) return undefined
  const results: LookupResultView[] = []
  for (const rawResult of rawResults) {
    const parsed = parseLookupResult(rawResult)
    if (parsed !== undefined) results.push(parsed)
  }
  const note = asTrimmedString(record['note'])
  const loweredNote = (note ?? '').toLowerCase()
  const totalMs = typeof record['totalMs'] === 'number' && Number.isFinite(record['totalMs']) ? record['totalMs'] : undefined
  return {
    results,
    untrusted: UNTRUSTED_MARKERS.some(marker => loweredNote.includes(marker)),
    ...(totalMs !== undefined ? { totalMs } : {}),
  }
}

/** Parse the lookup_info tool-result payload; undefined for anything that is not the contract JSON. */
export function lookupToolResult(text: string | undefined): LookupToolResultView | undefined {
  const raw = (text ?? '').trim()
  if (raw === '' || !raw.startsWith('{')) return undefined
  let payload: unknown
  try {
    payload = JSON.parse(raw) as unknown
  } catch {
    return undefined
  }
  if (!isPlainRecord(payload)) return undefined
  return parseLookupPayload(payload)
}

/** Only public https URLs without credentials become clickable sources. */
export function safeLookupHref(url: string): string | undefined {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:') return undefined
    if (parsed.username !== '' || parsed.password !== '') return undefined
    if (parsed.port !== '' && parsed.port !== '443') return undefined
    return parsed.toString()
  } catch {
    return undefined
  }
}

/** Display host: short and scannable; falls back to the raw URL for unparseable values. */
export function lookupHost(url: string): string {
  const trimmed = url.trim()
  if (trimmed === '') return '—'
  try {
    return new URL(trimmed).host
  } catch {
    return trimmed
  }
}

function lookupStatusLabel(result: LookupResultView, copy: AgentTraceCopy): string {
  return (result.ok ? copy.lookupOk : copy.lookupErr) + ' · ' + String(result.status)
}

function lookupErrorLabel(result: LookupResultView, copy: AgentTraceCopy): string | undefined {
  if (result.ok) return undefined
  if (result.error === 'status_error') return 'HTTP ' + String(result.status)
  if (result.error !== undefined && result.error !== '') return result.error
  return copy.lookupErrorGeneric
}

/** One-line per-source summary: status text + actionable guard code + quiet cache/truncated chips. */
export function lookupResultSummary(result: LookupResultView, copy: AgentTraceCopy): LookupResultSummary {
  const truncatedLabel = result.truncated === true ? copy.lookupTruncated : undefined
  const cacheLabel = result.fromCache === true ? copy.lookupFromCache : undefined
  return {
    statusLabel: lookupStatusLabel(result, copy),
    errorLabel: lookupErrorLabel(result, copy),
    truncatedLabel,
    cacheLabel,
    tone: lookupErrorTone(result),
  }
}

/** Danger for failed sources, success otherwise — always paired with the text status. */
export function lookupErrorTone(result: LookupResultView): 'success' | 'danger' {
  return result.ok ? 'success' : 'danger'
}

/** Bounded preview so a retrieved page never blows the trace budget. */
export function lookupPreview(text: string | undefined): string | undefined {
  const trimmed = (text ?? '').trim()
  if (trimmed === '') return undefined
  return trimmed.length <= 560 ? trimmed : trimmed.slice(0, 560) + '…'
}
