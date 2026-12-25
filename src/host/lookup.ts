/**
 * lookup_info op (ADR §4.4): validate → parallel guardedFetch (≤3; wall =
 * max, never sum) → bounded LRU cache → HTML→text clip → trace. I/O only;
 * core rules live in src/core/lookup.ts, wire contract/§4.5 trace in
 * src/core/lookup-contract.ts, HTML→text in src/core/lookup-html.ts,
 * transport guards in remote-fetch.ts. Trace: tool_call = redactedQuery
 * (local path → marker, §4.7), tool_result = canonical body-free
 * lookupTraceEntry. sanitizeLookupTraceEvent rewrites full tool_result/raw
 * arguments (query redacted, URLs → bounded hostnames) for observer wiring.
 * Outcomes: bad input throws badRequest; guard/network failures are ok:false.
 */
import { AGENT_TRACE_LIMITS, type AgentTraceEvent } from '../core/agent-trace.ts'
import { badRequest } from './errors.ts'
import { guardedFetch } from './remote-fetch.ts'
import type { FetchErr, FetchLike, FetchOk } from './remote-fetch.ts'
import type { LookupCacheEntryShape, LookupResultRow, LookupToolInput, LookupToolResultShape, LookupTraceSummary } from '../core/lookup.ts'
import { LOOKUP_LIMITS, LOOKUP_TRACE_TOOL_NAME, LOOKUP_UNTRUSTED_NOTE, LookupCache, clipLookupText, htmlToText, lookupTraceEntry, redactLookupQuery, validateLookupInput } from '../core/lookup.ts'

export { LookupCache } from '../core/lookup.ts'
export type { LookupCacheEntryShape, LookupErrorCode, LookupResultRow, LookupToolInput, LookupToolResultShape } from '../core/lookup.ts'

/** Whole-call wall clock (ADR §4.4): ≪ STALL_TIMEOUT_MS 180 s, so a slow web never wedges a run. */
const WALL_DEADLINE_MS = LOOKUP_LIMITS.wallMs
/** Sanitized `tool_call` host cap: an unbounded host (≤2048) × 3 blew maxArgumentChars 3000 → invalid JSON; 1/6 budget per host keeps worst case <3000 (derived, no magic). */
const MAX_SANITIZED_HOST_CHARS = Math.floor(AGENT_TRACE_LIMITS.maxArgumentChars / 6 / LOOKUP_LIMITS.maxUrls)

/** Injectable ports (repo DI convention): QA passes deterministic fakes — no real network, no sleeps. */
export interface LookupOpDeps {
  fetchImpl?: FetchLike
  /** Bounded cache; omit for the module singleton (32 entries / 15 min TTL / ≤12 KiB value, ADR §4.4). */
  cache?: LookupCache
  /** Receives the tool_call/tool_result trace pair for the agent trace (AC-R15). */
  onTrace?: (event: AgentTraceEvent) => void
  /** Injectable clock for TTL tests. */
  now?: () => number
  /** Parent cancellation (run cancel propagated by the DSH tool executor). */
  signal?: AbortSignal
}

/** Tool return contract (§4.4): rows + mandatory untrusted note + wall time. */
export type LookupToolResult = LookupToolResultShape

const MODULE_CACHE = new LookupCache()

/** Canonical host rule: declared HTML, untyped/wildcard types and HTML-looking bodies become text; other bodies stay raw. */
function rowTextFromFetch(fetched: FetchOk): string {
  const declaredType = fetched.contentType.split(';')[0]?.trim().toLowerCase() ?? ''
  const untyped = declaredType === '' || declaredType === '*/*'
  if (declaredType.includes('html') || untyped || looksLikeHtml(fetched.text)) return htmlToText(fetched.text)
  return fetched.text
}

/** Heuristic HTML sniff over the first 2 KiB: an opening structural tag means markup. */
function looksLikeHtml(bodyText: string): boolean {
  return /<\s*(?:html|body|div|h[1-6]|p\s|head\b|title\b)/i.test(bodyText.slice(0, 2048))
}

function cacheHitToRow(url: string, entry: LookupCacheEntryShape, maxChars: number): LookupResultRow {
  const clipped = clipLookupText(entry.text, maxChars)
  return {
    url,
    finalUrl: entry.finalUrl ?? url,
    status: entry.status,
    ok: true,
    ...(entry.contentType !== undefined ? { contentType: entry.contentType } : {}),
    text: clipped.text,
    truncated: clipped.truncated || entry.truncated,
    fromCache: true,
    fetchedAt: entry.fetchedAt,
  }
}

function errorRow(url: string, failure: FetchErr): LookupResultRow {
  return {
    url,
    finalUrl: failure.finalUrl ?? url,
    status: failure.status,
    ok: false,
    error: failure.error,
  }
}

/**
 * Successful fetch → contract row + bounded cache entry (cache write is the
 * caller's job). The cache holds the full transformed text, clamped only by
 * `LookupCache.set` (cacheMaxValueChars, ADR §4.4); `maxChars` clips the row
 * for this call. Caching the maxChars-clipped text (the old shape) pinned a
 * 500-char body for the whole TTL and a later maxChars=12 000 call kept
 * getting 500/truncated=true.
 */
function okRowAndCacheEntry(url: string, fetched: FetchOk, maxChars: number, fetchedAt: string): { row: LookupResultRow; cacheEntry: LookupCacheEntryShape } {
  const declaredType = fetched.contentType.split(';')[0] ?? ''
  const rowText = rowTextFromFetch(fetched)
  const cacheEntry: LookupCacheEntryShape = {
    status: fetched.status,
    finalUrl: fetched.url,
    ...(declaredType !== '' ? { contentType: declaredType } : {}),
    text: rowText,
    truncated: fetched.truncated,
    fetchedAt,
  }
  const clipped = clipLookupText(rowText, maxChars)
  const row: LookupResultRow = {
    url,
    status: fetched.status,
    ...(declaredType !== '' ? { contentType: declaredType } : {}),
    finalUrl: fetched.url,
    ok: true,
    text: clipped.text,
    truncated: clipped.truncated || fetched.truncated,
  }
  return { row, cacheEntry }
}

interface FetchRowArgs {
  url: string
  maxChars: number
  fetchImpl?: FetchLike
  signal: AbortSignal
}

async function fetchRow(args: FetchRowArgs, cache: LookupCache, nowMs: () => number): Promise<LookupResultRow> {
  const cached = cache.get(args.url, nowMs())
  if (cached !== undefined) {
    // Core `get` is insertion-order; re-set promotes the hit to most-recently-used (true LRU).
    cache.set(args.url, cached)
    return cacheHitToRow(args.url, cached, args.maxChars)
  }
  const fetched = await guardedFetch(args.url, {
    ...(args.fetchImpl !== undefined ? { fetchImpl: args.fetchImpl } : {}),
    signal: args.signal,
  })
  if (!fetched.ok) return errorRow(args.url, fetched)
  const { row, cacheEntry } = okRowAndCacheEntry(args.url, fetched, args.maxChars, new Date(nowMs()).toISOString())
  cache.set(args.url, cacheEntry)
  return row
}

/**
 * Trace input per ADR §4.5: `input: redactedQuery` with the tool name kept as
 * the record identity (`validateLookupInput` already masked secret-looking
 * tokens through core `redactLookupQuery`; an absent/empty query adds no
 * query text). URL identities are replaced by hostnames: a raw path or query
 * can carry a secret-shaped token, so full URLs must never land in the trace
 * (they pushed a `tool_call` to 6 151 chars, over maxEntryChars 6 000).
 * ADR §4.7: a query carrying an absolute local path is refused (rows are
 * prefixed) and must not persist in the trace either, so the path-bearing
 * query is replaced by a marker that keeps the record honest without echoing
 * private filesystem context into run-state.
 */
const REFUSED_QUERY_TRACE_MARKER = '[query_redacted: refused local path]'

function traceInput(redactedQuery: string | undefined, queryRefusedLocalPath: boolean): string {
  if (queryRefusedLocalPath) return LOOKUP_TRACE_TOOL_NAME + ' — ' + REFUSED_QUERY_TRACE_MARKER
  return redactedQuery === undefined ? LOOKUP_TRACE_TOOL_NAME : LOOKUP_TRACE_TOOL_NAME + ' — ' + redactedQuery
}

/**
 * Trace pair for one call, §4.5 form: `input` = redactedQuery (replaced by a
 * `[query_redacted]` marker when it carried an absolute local path, ADR §4.7),
 * `output` = the canonical lookupTraceEntry `{urls, statuses, okCount, totalMs}`
 * — body-free and URL-free. Budget: fixed prose + three rows of integers —
 * well under AGENT_TRACE_LIMITS.maxEntryChars (6 000), regardless of URL length.
 */
function traceEvents(rows: readonly LookupResultRow[], totalMs: number, redactedQuery: string | undefined, queryRefusedLocalPath: boolean): AgentTraceEvent[] {
  return [
    { kind: 'tool_call', toolName: LOOKUP_TRACE_TOOL_NAME, text: traceInput(redactedQuery, queryRefusedLocalPath) },
    { kind: 'tool_result', toolName: LOOKUP_TRACE_TOOL_NAME, ok: true, text: lookupTraceEntry(rows, totalMs) },
  ]
}

/** Canonical result JSON prefix (first key of LookupToolResultShape); detector and replacement share it. */
const LOOKUP_RESULT_JSON_PREFIX = '{"results":['

/**
 * True when a tool_result text is lookup_info's canonical JSON (not prose or a
 * badRequest); content-based so it survives cache/eviction and process boundaries.
 */
export function isLookupToolResultText(text: string): boolean {
  return text.startsWith(LOOKUP_RESULT_JSON_PREFIX) && text.includes('"note":"' + LOOKUP_UNTRUSTED_NOTE + '"')
}

function hostOf(rawUrl: string): string {
  try {
    const host = new URL(rawUrl).host
    return host.length > MAX_SANITIZED_HOST_CHARS ? host.slice(0, MAX_SANITIZED_HOST_CHARS) : host
  } catch {
    return 'invalid-url'
  }
}
function sanitizedQuery(rawQuery: unknown): string | undefined {
  if (typeof rawQuery !== 'string') return undefined
  const bounded = rawQuery.length > LOOKUP_LIMITS.maxQueryChars ? rawQuery.slice(0, LOOKUP_LIMITS.maxQueryChars) : rawQuery
  const redacted = redactLookupQuery(bounded)
  return redacted.refusedLocalPath ? REFUSED_QUERY_TRACE_MARKER : redacted.redacted
}

/** Compact trace form of raw tool_call arguments: redacted query, URL count and bounded hostnames only. */
function traceCallArguments(rawArguments: string): string {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawArguments)
  } catch {
    parsed = undefined
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return JSON.stringify({ argumentsRedacted: 'unparseable or unexpected shape' })
  }
  const record = parsed as Record<string, unknown>
  const listed = Array.isArray(record['urls']) ? record['urls'] as unknown[] : []
  const single = typeof record['url'] === 'string' ? [record['url']] : []
  const rawUrls = [...listed, ...single].filter((item): item is string => typeof item === 'string')
  const query = sanitizedQuery(record['query'])
  return JSON.stringify({
    ...(query !== undefined ? { query } : {}),
    urlCount: rawUrls.length,
    urlHosts: rawUrls.slice(0, LOOKUP_LIMITS.maxUrls).map(hostOf),
  })
}

/**
 * Standard observer sanitizer (child-observer): full tool_result JSON → body-free §4.5
 * summary; raw lookup_info arguments → redacted compact form. Other tools/prose unchanged.
 * Import outside this file's write scope; deterministic, O(n) parse, no state.
 */
export function sanitizeLookupTraceEvent(event: AgentTraceEvent): AgentTraceEvent {
  if (event.kind === 'tool_call') {
    return event.toolName === LOOKUP_TRACE_TOOL_NAME && event.arguments !== undefined
      ? { ...event, arguments: traceCallArguments(event.arguments) }
      : event
  }
  if (event.kind !== 'tool_result') return event
  const text = event.text
  if (text === undefined || !isLookupToolResultText(text)) return event
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return event
  }
  const summary = lookupToolResultSummary(parsed)
  if (summary === undefined) return event
  return { ...event, text: JSON.stringify(summary) }
}

/** §4.5 `output` for a parsed tool result; undefined when the shape does not match the contract. */
export function lookupToolResultSummary(value: unknown): LookupTraceSummary | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const results = (value as { results?: unknown }).results
  if (!Array.isArray(results)) return undefined
  const statuses: number[] = []
  let okCount = 0
  for (const item of results) {
    const row = item as { status?: unknown; ok?: unknown } | null
    statuses.push(typeof row?.status === 'number' ? row.status : 0)
    if (row?.ok === true) okCount += 1
  }
  const totalMs = (value as { totalMs?: unknown }).totalMs
  return { urls: results.length, statuses, okCount, totalMs: typeof totalMs === 'number' ? totalMs : 0 }
}

/** Refuse to mix private context into fetched rows: the query carried a local path (ADR §4.7). */
function refuseLocalPathQueries(rows: LookupResultRow[]): void {
  for (const row of rows) {
    if (!row.ok) continue
    row.text = '[query refused: it contains an absolute local path; private context belongs to ask_lead, not the internet] ' + (row.text ?? '')
  }
}

/** Whole-call deadline unioned with parent cancellation; AbortSignal.timeout keeps the budget even without a parent. */
function combineSignals(parent: AbortSignal | undefined): AbortSignal {
  const wallSignal = AbortSignal.timeout(WALL_DEADLINE_MS)
  return parent === undefined ? wallSignal : AbortSignal.any([parent, wallSignal])
}

/** One lookup call: bad input throws badRequest; every network/guard outcome is an ok:false row (never a throw). */
export async function lookupInfoOp(deps: LookupOpDeps, input: LookupToolInput): Promise<LookupToolResult> {
  let validated: ReturnType<typeof validateLookupInput>
  try {
    validated = validateLookupInput(input)
  } catch (error) {
    throw badRequest(error instanceof Error ? error.message : String(error))
  }
  const nowMs = deps.now ?? Date.now
  const startedAt = nowMs()
  const cache = deps.cache ?? MODULE_CACHE
  const fetchSignal = combineSignals(deps.signal)
  // Independent I/O runs in parallel (AGENTS.md §6): wall = max(per-fetch ≤8 s), never the sum.
  const rows = await Promise.all(validated.urls.map(url => fetchRow({
    url,
    maxChars: validated.maxChars,
    ...(deps.fetchImpl !== undefined ? { fetchImpl: deps.fetchImpl } : {}),
    signal: fetchSignal,
  }, cache, nowMs)))
  const totalMs = Math.max(0, nowMs() - startedAt)
  if (validated.queryRefusedLocalPath) refuseLocalPathQueries(rows)
  const result: LookupToolResult = { results: rows, note: LOOKUP_UNTRUSTED_NOTE, totalMs }
  for (const event of traceEvents(rows, totalMs, validated.redactedQuery, validated.queryRefusedLocalPath)) deps.onTrace?.(event)
  return result
}
