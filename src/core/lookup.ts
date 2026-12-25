/**
 * Pure rules for lookup_info (ADR-publish-readiness §4.2–4.4): URL
 * canonicalization, secret redaction, input validation and the bounded LRU
 * cache. core layer: no Node/DSH/DOM imports; deterministic pure functions QA
 * can unit-test without I/O. HTML→text lives in lookup-html.ts (300-line rule,
 * AGENTS.md §2.2) and is re-exported here; transport guards live in
 * src/host/remote-fetch.ts.
 *
 * Host API: `canonicalLookupUrl`, `redactLookupQuery`, `validateLookupInput`
 * → `ValidatedLookupInput` (distinct `.urls`; `queryRefusedLocalPath` follows
 * ADR §4.7 — the query CONTAINS an absolute local path, including bracketed
 * forms; the block below is the exact rule), `isTextualContentType`,
 * `LookupCache` (get(url, nowMs)/set(url, entry)), `htmlToText` and the
 * contract re-exports. The §4.5 trace builder has one ADR-form implementation
 * in lookup-contract.ts; this module only re-exports it and must never copy
 * it.
 */
import { LOOKUP_LIMITS } from './lookup-contract.ts'
import type { LookupCacheEntryShape, LookupToolInput } from './lookup-contract.ts'

export type {
  LookupCacheEntryShape,
  LookupErrorCode,
  LookupResultRow,
  LookupToolInput,
  LookupToolResultShape,
  LookupTraceRowShape,
  LookupTraceShape,
  LookupTraceSummary,
} from './lookup-contract.ts'
export {
  LOOKUP_ERROR_CODES,
  LOOKUP_LIMITS,
  LOOKUP_TRACE_TOOL_NAME,
  LOOKUP_UNTRUSTED_NOTE,
  clipLookupText,
  lookupTraceEntry,
  lookupTracePayload,
  lookupTraceSummary,
} from './lookup-contract.ts'
export { htmlToText } from './lookup-html.ts'

// Patterns are rebuilt per call rather than cached at module level as a
// documented defensive measure: `String.replace` with /g is safe (it resets
// lastIndex), but `exec`/`test` on a shared /g regex would carry lastIndex
// across calls. Rebuilding seven literals per call is O(1) and keeps every
// future use of these patterns stateless.
function buildSecretPatterns(): readonly RegExp[] {
  return [
    /\bgh[pousr]_[A-Za-z0-9]{16,}\b/g,
    /\bgithub_pat_[A-Za-z0-9_]{16,}\b/g,
    /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
    /\bAIza[0-9A-Za-z_-]{30,}\b/g,
    /\bsk-[A-Za-z0-9_-]{16,}\b/g,
    /\bAKIA[0-9A-Z]{16}\b/g,
    /\bBearer\s+[A-Za-z0-9._~+/-]{12,}=*/gi,
  ]
}

// Local-path matcher (ADR §4.7): anchored character-class scans — O(n) time,
// O(1) auxiliary space, no backtracking, no rewrites; one QA oracle.
// A root (ADR-local segment) refuses wherever it forms an ABSOLUTE path —
// ADR §4.7: the query CONTAINS an absolute local path (`/Users/…`, `C:\…`).
// A root glued to a URL path (`example.com/Users/x`, `/mypath:/Users/x`)
// stays public: its separator is preceded by a URL path char
// (`A-Za-z0-9-._~%`) or ':' (a URL ':/'-segment); `//example.com/Users/x`
// and `//Users/x` are protocol-relative URLs, never UNC.
// • UNC first: `\\server\…` refuses whatever follows (the UNC form is the
//   signal); `\\server` (no path) stays with the fetch guards.
// • absolute root: one separator at a token boundary — start or a char outside
//   `A-Za-z0-9._~%#@` — then a root segment and a separator: `/Users/x`,
//   `(/etc/passwd)`, `[/Users/x]`, `///Users/x`. The lookbehind keeps
//   URL-internal `:`/`/`/`?` contexts allow (`…/mypath:/Users/x`); brackets
//   are token boundaries, so bracketed roots and a root right after an
//   authority (`https://[::1]/Users/x`) refuse conservatively. URL path chars
//   `#` and `@` do not start a root (`https://example.com/@/Users/x` allows).
// • drive: one letter + ':' + separator at a token start — start or
//   punctuation (`C:/Users/x`, `read C:\temp\x`, `[C:/Users/x]`); a one-letter
//   token before ':' is indistinguishable from a Windows drive. A URL
//   ':/'-segment before the colon (`…/mypath:/Users/x`, `example.com/a:/b`)
//   → allow.
// • glued scheme/path (same boundary): a word + ':' + separator + root
//   (`path:/Users/x`) — local only when a root follows (`profile:/settings`,
//   `temp: value`, public schemes are not). `file:` is the exception: any
//   `file:` with a path (`file:/x`, `file://host/x`, `file:///x`) refuses;
//   authority-only (`file://host`, `file:/`) belongs to the host scheme guard
//   at fetch time.
// • Windows glued path: a word + '\' + a root (`text\Users\x`, `tmp\etc\x`) —
//   a backslash is never legitimate URL syntax; '/' stays a URL separator.
// Accepted conservative edges (QA): a bare absolute path in prose refuses,
// even bracketed — `[/etc/passwd]`, `[C:/Users/x]`, `[file:/x]`,
// `?filter[C:/b]=1` — and so does a root right after an authority-closing `]`
// (`https://[::1]/Users/x`); `?a[]=1` (set-member without a root) stays allow,
// as do URL-internal forms: `…/a:/b`, `?to=ftp:/host`, `…/mypath:/Users/x` and
// a `#` fragment route (`#/Users/x`).
const ADR_LOCAL_PATH_ROOTS = ['Users', 'home', 'private', 'var', 'tmp', 'etc', 'root', 'proc', 'dev', 'mnt', 'media', 'srv', 'opt']
const LOCAL_PATH_ROOT_ALT = ADR_LOCAL_PATH_ROOTS.join('|')
// Boundary: start or punctuation; word chars/'%' glue (a path tail). A
// URL-internal delimiter right before the form — '/', ':', '?' (scheme,
// ':/'-segment, query) — keeps it inside the URL path/query (`…/a:/b`,
// `?to=ftp:/host`, `…/mypath:/Users/x`) and never matches, via lookbehind.
const LOCAL_PATH_BOUNDARY = '(?:^|[^A-Za-z0-9._~%])(?<![/:?])'
const LOCAL_PATH_DRIVE_FORM = new RegExp(LOCAL_PATH_BOUNDARY + '[A-Za-z]:[/\\\\]')
// Absolute-root boundary: start or a char outside `A-Za-z0-9._~%#@`; the
// lookbehind keeps URL-internal ':'/'/'/'?' contexts allow. Brackets are
// token boundaries, so `[/Users/x]`, `[C:/Users/x]` and a root after an IPv6
// authority refuse conservatively.
const LOCAL_PATH_ROOT_BOUNDARY = '(?:^|[^A-Za-z0-9._~%#@])(?<![/:?])'
// Absolute root behind one boundary-adjacent separator (`/Users/x`,
// `(/etc/passwd`); a doubled separator is a protocol-relative URL (never an
// UNC), a triple one (`///Users/x`) an absolute path with empty segments.
const LOCAL_PATH_SINGLE_ROOT_FORM = new RegExp(
  LOCAL_PATH_ROOT_BOUNDARY + '[/\\\\](?:' + LOCAL_PATH_ROOT_ALT + ')[\\\\/]',
)
const LOCAL_PATH_TRIPLE_ROOT_FORM = new RegExp(
  LOCAL_PATH_ROOT_BOUNDARY + '[/\\\\]{3}(?:' + LOCAL_PATH_ROOT_ALT + ')[\\\\/]',
)
// Glued forms are boundary-anchored (see LOCAL_PATH_BOUNDARY): a URL ':/'
// segment before the word+colon is not a glued prefix. The backslash arm (no
// ':') is the Windows glued-path rule. `file:` arms refuse any path form
// (`file:/x`, `file://host/x`, `file:///x`); the scheme is matched
// case-insensitively per RFC 3986 (`FILE:/x`, `File://host/x` also refuse),
// while authority-only forms (`file://host`, `file:/`) belong to the host
// scheme guard.
const LOCAL_PATH_GLUED_FORM = new RegExp(
  LOCAL_PATH_BOUNDARY
  + '(?:[A-Za-z][A-Za-z0-9_.~-]*:[/\\\\](?:' + LOCAL_PATH_ROOT_ALT + ')(?![A-Za-z0-9_.~-])'
  + '|[Ff][Ii][Ll][Ee]:[/\\\\](?![/\\\\])[^/\\\\]'
  + '|[Ff][Ii][Ll][Ee]:[/\\\\]{2}(?:[^/\\\\]+[/\\\\]|[^/\\\\]*[/\\\\]{2})'
  + '|[Ff][Ii][Ll][Ee]:[/\\\\]{3}[^/\\\\]'
  + '|[A-Za-z][A-Za-z0-9_.~-]*\\\\(?:' + LOCAL_PATH_ROOT_ALT + ')(?![A-Za-z0-9_.~-]))',
)
// UNC `\\server\…`: at start or after a punctuation boundary, a host segment
// then a separator (the path). A bare `\\server` has no path; `\\\` is not a
// form.
const LOCAL_PATH_UNC_FORM = new RegExp(LOCAL_PATH_BOUNDARY + '\\\\\\\\[^/\\\\\\s]+[/\\\\]')

function isLocalPathText(query: string): boolean {
  if (query.length === 0) return false
  if (LOCAL_PATH_UNC_FORM.test(query)) return true // \\server\path — the UNC form is the signal; //… is a URL, not UNC
  if (LOCAL_PATH_SINGLE_ROOT_FORM.test(query) || LOCAL_PATH_TRIPLE_ROOT_FORM.test(query)) return true // /Users/x, ///Users/x, (/etc/passwd); NOT example.com/Users/x, //example.com/Users/x, //Users/x, …/mypath:/Users/x
  if (LOCAL_PATH_DRIVE_FORM.test(query)) return true
  return LOCAL_PATH_GLUED_FORM.test(query)
}

/** Mask secret-looking substrings (7 ADR §4.7 patterns) and refuse queries carrying absolute local paths. */
export function redactLookupQuery(query: string): { redacted: string; refusedLocalPath: boolean } {
  let redacted = query
  for (const pattern of buildSecretPatterns()) {
    redacted = redacted.replace(pattern, '[redacted]')
  }
  return { redacted: redacted.trim(), refusedLocalPath: isLocalPathText(query) }
}

function normalizeUrlOrNull(raw: string): URL | null {
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'https:' ? parsed : null
  } catch {
    return null
  }
}

/** Byte-wise UTF-16 order (locale-independent, unlike `localeCompare`), so canonical URLs match on every host. */
function compareByCodeUnits(left: string, right: string): number {
  if (left < right) return -1
  if (left > right) return 1
  return 0
}

// WHATWG URL drops an explicit default port (https://host:443 → empty port);
// no manual :443 branch is needed.
function canonicalOfParsed(parsed: URL): string {
  const searchParams = [...parsed.searchParams.entries()].sort((left, right) => compareByCodeUnits(left[0], right[0]) || compareByCodeUnits(left[1], right[1]))
  const canonical = new URL(parsed.toString())
  canonical.hash = ''
  canonical.search = ''
  for (const [key, value] of searchParams) canonical.searchParams.append(key, value)
  return canonical.toString()
}

/** Canonical cache/request URL: lowercase scheme+host, default port dropped, fragment dropped, query sorted. Non-https/unparseable → null. */
export function canonicalLookupUrl(raw: string): string | null {
  const parsed = normalizeUrlOrNull(raw.trim())
  return parsed === null ? null : canonicalOfParsed(parsed)
}

// ADR §4.3 step 7 allowlist: empty, `*/*`, `text/*`, or a name containing
// json/xml/yaml/javascript. Ambiguous types (image/*, pdf, octet-stream,
// x-www-form-urlencoded…) are NOT text — the host reports `not_text`.
const TEXT_CONTENT_TYPES = ['json', 'xml', 'yaml', 'javascript'] as const

/** True for readable text: empty, any type, text/*, or a json/xml/yaml/javascript marker per ADR §4.3 step 7. */
export function isTextualContentType(contentType: string): boolean {
  const type = (contentType.split(';')[0] ?? '').trim().toLowerCase()
  if (type === '' || type === '*/*') return true
  if (type.startsWith('text/')) return true
  return TEXT_CONTENT_TYPES.some(marker => type.includes(marker))
}

export interface ValidatedLookupInput {
  urls: string[]
  redactedQuery?: string
  queryRefusedLocalPath: boolean
  maxChars: number
}

/**
 * Boundary validation with actionable messages (ADR §4.4). Contract
 * violations (empty list, too many urls, bad maxChars/query) throw;
 * unparseable and non-https URLs pass through unchanged so the guarded host
 * fetch reports `scheme_not_allowed` as an ok:false row (AC-R14).
 */
export function validateLookupInput(input: LookupToolInput): ValidatedLookupInput {
  const rawQuery = input.query?.trim() ?? ''
  const urls = collectDistinctUrls(input)
  const maxChars = resolveMaxChars(input.maxChars)
  const redactedQuery = validateQuery(rawQuery)
  return {
    urls,
    ...(redactedQuery !== undefined ? { redactedQuery } : {}),
    queryRefusedLocalPath: isLocalPathText(rawQuery),
    maxChars,
  }
}

// Raw-input ceiling: 64 is generous against the tool schema (≤3 `urls` + 1
// `url`) and bounds validation work before canonicalization; the contract
// limit is the number of *distinct* canonical URLs after collapse (ADR §4.4).
const RAW_URLS_CEILING = 64

function collectDistinctUrls(input: LookupToolInput): string[] {
  const rawUrls = [...(input.urls ?? []), ...(input.url === undefined ? [] : [input.url])]
    .map(entry => entry.trim())
    .filter(entry => entry !== '')
  if (rawUrls.length === 0) throw new Error('lookup_info needs at least one https url (pass "url" or "urls").')
  if (rawUrls.length > RAW_URLS_CEILING) throw new Error('lookup_info was passed far too many urls, got ' + String(rawUrls.length) + '.')
  const urls: string[] = []
  const seen = new Set<string>()
  for (const raw of rawUrls) {
    if (raw.length > LOOKUP_LIMITS.maxUrlChars) throw new Error('lookup url is too long (max ' + String(LOOKUP_LIMITS.maxUrlChars) + ' chars): ' + raw.slice(0, 80))
    const canonical = canonicalLookupUrl(raw) ?? raw // non-https stays as-is: guardedFetch owns the scheme/port/host error codes
    if (seen.has(canonical)) continue
    seen.add(canonical)
    urls.push(canonical)
    if (urls.length > LOOKUP_LIMITS.maxUrls) throw new Error('lookup_info accepts at most 3 distinct urls per call, got ' + String(urls.length) + ' (duplicates collapse).')
  }
  return urls
}

function resolveMaxChars(maxChars: number | undefined): number {
  const value = maxChars ?? LOOKUP_LIMITS.defaultMaxChars
  if (!Number.isInteger(value) || value < LOOKUP_LIMITS.minMaxChars || value > LOOKUP_LIMITS.maxMaxChars) {
    throw new Error('maxChars must be an integer between ' + String(LOOKUP_LIMITS.minMaxChars) + ' and ' + String(LOOKUP_LIMITS.maxMaxChars) + '.')
  }
  return value
}

function validateQuery(rawQuery: string): string | undefined {
  if (rawQuery.length > LOOKUP_LIMITS.maxQueryChars) throw new Error('query must be at most ' + String(LOOKUP_LIMITS.maxQueryChars) + ' characters.')
  if (rawQuery !== '' && rawQuery.length < LOOKUP_LIMITS.minQueryChars) throw new Error('query must be at least ' + String(LOOKUP_LIMITS.minQueryChars) + ' characters when provided.')
  return rawQuery === '' ? undefined : redactLookupQuery(rawQuery).redacted
}

/** Bounded insertion-order LRU with TTL (Map get/set/evict O(1); rejected sort-by-lastUsed). */
export class LookupCache {
  private readonly map = new Map<string, LookupCacheEntryShape>()
  private readonly maxEntries: number
  private readonly ttlMs: number

  constructor(options?: { maxEntries?: number; ttlMs?: number }) {
    this.maxEntries = options?.maxEntries ?? LOOKUP_LIMITS.cacheMaxEntries
    this.ttlMs = options?.ttlMs ?? LOOKUP_LIMITS.cacheTtlMs
  }

  get(url: string, nowMs: number): LookupCacheEntryShape | undefined {
    const entry = this.map.get(url)
    if (entry === undefined) return undefined
    if (nowMs - Date.parse(entry.fetchedAt) > this.ttlMs) {
      this.map.delete(url)
      return undefined
    }
    return entry
  }

  set(url: string, entry: LookupCacheEntryShape): void {
    const bounded: LookupCacheEntryShape = entry.text.length > LOOKUP_LIMITS.cacheMaxValueChars
      ? { ...entry, text: entry.text.slice(0, LOOKUP_LIMITS.cacheMaxValueChars), truncated: true }
      : entry
    this.map.delete(url)
    this.map.set(url, bounded)
    while (this.map.size > this.maxEntries) {
      const oldest = this.map.keys().next()
      if (oldest.done === true) break
      this.map.delete(oldest.value)
    }
  }
}
