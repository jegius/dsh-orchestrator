/**
 * SSRF host classification for guardedFetch (ADR §4.3 step 4): literal, pre-DNS
 * checks for loopback/private/link-local/metadata/multicast/reserved targets.
 * WHATWG URL canonicalizes IPv4 to dotted quads and IPv6 to eight hex groups,
 * so `::ffff:127.0.0.1` arrives as `[::ffff:7f00:1]`; every IPv6 address is
 * parsed into its eight groups and the embedded IPv4 of IPv4-mapped
 * (`::ffff:0:0/96`), IPv4-translated (`::ffff:0:0:0/96`) and NAT64
 * (`64:ff9b::/96`) forms runs the IPv4 rules.
 * Pure string/bit math — O(1), no DNS, no I/O; malformed IP forms fail closed.
 * Honest gap: DNS rebinding needs connection-time pinning (ADR R-4, backlog P2).
 */

const BLOCKED_HOST_EXACT: ReadonlySet<string> = new Set(['localhost', 'metadata.google.internal', 'metadata.goog'])

const BLOCKED_HOST_SUFFIXES = ['.localhost', '.internal', '.local'] as const

const IPV6_GROUP_PATTERN = /^[0-9a-f]{1,4}$/i
const DOTTED_QUAD_PATTERN = /^\d{1,3}(?:\.\d{1,3}){3}$/

const IPV4_MAPPED_GROUP = 0xFFFF
const NAT64_FIRST_GROUP = 0x0064
const NAT64_SECOND_GROUP = 0xFF9B
const IPV6_GROUP_COUNT = 8

const BLOCKED_FIRST_OCTETS: ReadonlySet<number> = new Set([0, 10, 127])

/** One IPv4 part in the WHATWG forms: decimal, 0x hex or 0-prefixed octal. */
function parseIpv4Part(part: string): number | undefined {
  if (/^0x[0-9a-f]+$/i.test(part)) return Number.parseInt(part.slice(2), 16)
  if (/^0[0-7]+$/.test(part)) return Number.parseInt(part.slice(1), 8)
  if (/^\d+$/.test(part)) return Number(part)
  return undefined
}

/** Expand a WHATWG IPv4 host (1–4 parts, last part may cover the remaining bytes) to four octets. */
function parseIpv4Octets(host: string): readonly number[] | undefined {
  const parts = host.split('.')
  if (parts.length === 0 || parts.length > 4) return undefined
  const lastIndex = parts.length - 1
  const lastLimit = 256 ** (5 - parts.length)
  let value = 0
  for (const [partIndex, part] of parts.entries()) {
    const parsed = parseIpv4Part(part)
    const limit = partIndex === lastIndex ? lastLimit : 256
    if (parsed === undefined || parsed >= limit) return undefined
    value = value * limit + parsed
  }
  return [(value >>> 24) & 0xFF, (value >>> 16) & 0xFF, (value >>> 8) & 0xFF, value & 0xFF]
}

/** IP-shaped hostnames (a numeric first label) are classified as IPv4 and never silently treated as DNS names. */
function isIpv4LiteralShape(host: string): boolean {
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return true
  if (!/^\d/.test(host)) return false
  const parts = host.split('.')
  return parts.length >= 2 && parts.length <= 4 && parts.every(part => parseIpv4Part(part) !== undefined)
}

/** Private/loopback/CGNAT/link-local/reserved IPv4 second-octet ranges. */
function isPrivateSecondRange(first: number, second: number): boolean {
  if (first === 100) return second >= 64 && second <= 127
  if (first === 169) return second === 254
  if (first === 172) return second >= 16 && second <= 31
  if (first === 192) return second === 168
  if (first === 198) return second === 18 || second === 19
  return false
}

/** True for non-public IPv4 targets: 0/8, 10/8, 100.64/10, 127/8, 169.254/16, 172.16/12, 192.168/16, 192.0.0/24, 198.18/15, multicast/reserved. */
function ipv4Blocked(octets: readonly number[]): boolean {
  const first = octets[0] ?? 0
  const second = octets[1] ?? 0
  const third = octets[2] ?? 0
  if (BLOCKED_FIRST_OCTETS.has(first)) return true
  if (isPrivateSecondRange(first, second)) return true
  if (first === 192 && second === 0 && third === 0) return true
  return first >= 224
}

/** Dotted-quad IPv4 suffix inside an IPv6 literal (`::ffff:127.0.0.1`) becomes two hex groups. */
function expandEmbeddedIpv4(body: string): string | undefined {
  const colonIndex = body.lastIndexOf(':')
  if (colonIndex === -1) return body
  const tail = body.slice(colonIndex + 1)
  if (!tail.includes('.')) return body
  if (!DOTTED_QUAD_PATTERN.test(tail)) return undefined
  const octets = parseIpv4Octets(tail)
  if (octets === undefined) return undefined
  const high = ((octets[0] ?? 0) << 8) | (octets[1] ?? 0)
  const low = ((octets[2] ?? 0) << 8) | (octets[3] ?? 0)
  return body.slice(0, colonIndex + 1) + high.toString(16) + ':' + low.toString(16)
}

function parseIpv6GroupList(text: string): number[] | undefined {
  if (text === '') return []
  const groups: number[] = []
  for (const part of text.split(':')) {
    if (!IPV6_GROUP_PATTERN.test(part)) return undefined
    groups.push(Number.parseInt(part, 16))
  }
  return groups
}

/** Expand a normalized IPv6 literal (no IPv4 tail) into exactly eight groups; undefined for malformed shapes. */
function expandIpv6Groups(normalized: string): readonly number[] | undefined {
  const halves = normalized.split('::')
  if (halves.length > 2) return undefined
  const head = parseIpv6GroupList(halves[0] ?? '')
  const tail = parseIpv6GroupList(halves[1] ?? '')
  if (head === undefined || tail === undefined) return undefined
  if (halves.length === 1) return head.length === IPV6_GROUP_COUNT ? head : undefined
  const zeroGroups = IPV6_GROUP_COUNT - head.length - tail.length
  if (zeroGroups < 1) return undefined
  return [...head, ...Array.from({ length: zeroGroups }, () => 0), ...tail]
}

/** Parse an IPv6 literal (brackets and zone removed) into exactly eight 16-bit groups. */
function parseIpv6Groups(body: string): readonly number[] | undefined {
  if (body.includes('%')) return undefined
  const normalized = expandEmbeddedIpv4(body)
  return normalized === undefined ? undefined : expandIpv6Groups(normalized)
}

/** `::ffff:0:0/96` — IPv4-mapped addresses; embedded IPv4 lives in groups 6–7. */
function isIpv4Mapped(groups: readonly number[]): boolean {
  return groups[5] === IPV4_MAPPED_GROUP && groups.slice(0, 5).every(group => group === 0)
}

/** `::ffff:0:0:0/96` — IPv4-translated addresses; embedded IPv4 lives in groups 6–7. */
function isIpv4Translated(groups: readonly number[]): boolean {
  return groups[4] === IPV4_MAPPED_GROUP && groups[5] === 0 && groups.slice(0, 4).every(group => group === 0)
}

/** `64:ff9b::/96` — the NAT64 well-known prefix; the embedded IPv4 lives in groups 6–7. */
function isNat64WellKnown(groups: readonly number[]): boolean {
  if ((groups[0] ?? 0) !== NAT64_FIRST_GROUP || (groups[1] ?? 0) !== NAT64_SECOND_GROUP) return false
  return groups.slice(2, 6).every(group => group === 0)
}

/** True for the unassigned/transition IPv6 forms that must never be fetched: IPv4-compatible ::/96, Teredo, 6to4, NAT64 local-use. */
function isBlockedTransition(groups: readonly number[]): boolean {
  if (groups.slice(0, 6).every(group => group === 0)) return true // ::, ::1 and deprecated ::a.b.c.d
  const first = groups[0] ?? 0
  if (first === 0x2002) return true // 6to4 2002::/16
  if (first === 0x2001 && (groups[1] ?? 0) === 0) return true // Teredo 2001::/32
  if (first === NAT64_FIRST_GROUP && (groups[1] ?? 0) === NAT64_SECOND_GROUP) return true // remaining 64:ff9b::/32 (local-use)
  return false
}

/** Remaining ::/8 (not mapped/translated/compatible), ULA fc00::/7, link-local fe80::/10, site-local fec0::/10, multicast ff00::/8. */
function isIpv6SpecialFirst(first: number): boolean {
  if (first === 0) return true
  if ((first & 0xFE00) === 0xFC00) return true
  if ((first & 0xFFC0) === 0xFE80) return true
  if ((first & 0xFFC0) === 0xFEC0) return true
  return (first & 0xFF00) === 0xFF00
}

/** Embedded IPv4 octets carried in the last two IPv6 groups. */
function embeddedIpv4Octets(groups: readonly number[]): readonly number[] {
  const high = groups[6] ?? 0
  const low = groups[7] ?? 0
  return [(high >> 8) & 0xFF, high & 0xFF, (low >> 8) & 0xFF, low & 0xFF]
}

function hasEmbeddedIpv4(groups: readonly number[]): boolean {
  return isIpv4Mapped(groups) || isIpv4Translated(groups)
}

function ipv6Blocked(groups: readonly number[]): boolean {
  if (hasEmbeddedIpv4(groups)) return ipv4Blocked(embeddedIpv4Octets(groups))
  if (isNat64WellKnown(groups)) return ipv4Blocked(embeddedIpv4Octets(groups))
  if (isBlockedTransition(groups)) return true
  return isIpv6SpecialFirst(groups[0] ?? 0)
}

/** The text inside IPv6 brackets; an unbracketed colon-bearing host is treated as an IPv6 literal and fails closed when malformed. */
function ipv6LiteralBody(host: string): string | undefined {
  const bracketed = /^\[(.*)]$/.exec(host)
  if (bracketed !== null) return bracketed[1]
  return host.includes(':') ? host : undefined
}

function hostIsIpFormBlocked(host: string): boolean {
  const ipv6Body = ipv6LiteralBody(host)
  if (ipv6Body !== undefined) {
    const groups = parseIpv6Groups(ipv6Body)
    return groups === undefined || ipv6Blocked(groups)
  }
  if (isIpv4LiteralShape(host)) {
    const octets = parseIpv4Octets(host)
    return octets === undefined || ipv4Blocked(octets)
  }
  return false
}

/** True when the URL hostname may not be fetched (deny-list + IP-class checks); unparseable IP forms fail closed. */
export function hostIsBlocked(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  if (host === '') return true
  if (BLOCKED_HOST_EXACT.has(host)) return true
  if (BLOCKED_HOST_SUFFIXES.some(suffix => host.endsWith(suffix))) return true
  return hostIsIpFormBlocked(host)
}
