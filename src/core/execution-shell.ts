/** Shell parsing helpers for the design-stage execution guard: heredocs, flow keywords, substitutions. */

/** Remove heredoc bodies (their text is file content, not shell commands); keeps the opening line and trailing lines. */
export function stripHeredocBodies(command: string): string {
  const lines = command.split('\n')
  const kept: string[] = []
  let delimiters: string[] = []
  for (const line of lines) {
    if (delimiters.length > 0) {
      const trimmed = line.trim()
      delimiters = delimiters.filter(delimiter => delimiter !== trimmed)
      continue
    }
    kept.push(line)
    const matches = line.matchAll(/<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/g)
    for (const match of matches) { if (match[2] !== undefined) delimiters.push(match[2]) }
  }
  return kept.join('\n')
}

function commentStart(command: string, index: number): boolean {
  if (index === 0) return true
  return /[\s;|&()]/.test(command[index - 1] ?? '')
}

function quotedSkip(command: string, index: number): number | undefined {
  const ch = command[index] ?? ''
  if (ch === '\\') return index + 2
  if (ch === "'") return skipSingleQuoted(command, index)
  if (ch === '"') return skipDoubleQuoted(command, index)
  return undefined
}

/** Remove shell comments (# ... to end of line) outside quotes; keeps line breaks so segment boundaries stay intact. */
export function stripShellComments(command: string): string {
  let out = ''
  let index = 0
  while (index < command.length) {
    const skip = quotedSkip(command, index)
    if (skip !== undefined) { out += command.slice(index, skip); index = skip; continue }
    if (command[index] === '#' && commentStart(command, index)) {
      while (index < command.length && command[index] !== '\n') index += 1
      continue
    }
    out += command[index] ?? ''
    index += 1
  }
  return out
}

/** Drop fd duplications like 2>&1 / 1>&2: they only route streams and write no files. */
export function stripFdDuplications(command: string): string {
  return command.replace(/\d*>&\d+/g, '')
}

export function stripSingleQuoted(command: string): string {
  return command.replace(/'[^']*'/g, "''")
}

/** Split on unquoted &&, ||, ;, |, newlines and shell flow keywords; quoted strings stay in one segment. */
export function commandSegments(command: string): string[] {
  const normalised = command.replace(/\b(?:do|then|else|elif|fi|done|esac)\b/g, ';')
  const segments = normalised.match(/(?:[^'"|;&\n]|'[^']*'|"(?:\\.|[^"\\])*")+/g) ?? []
  return segments.map(part => part.trim()).filter(part => part !== '')
}

function skipSingleQuoted(command: string, start: number): number {
  const end = command.indexOf("'", start + 1)
  return end === -1 ? command.length : end + 1
}

function skipDoubleQuoted(command: string, start: number): number {
  let index = start + 1
  while (index < command.length && command[index] !== '"') index += command[index] === '\\' ? 2 : 1
  return index + 1
}

function findClosingParen(command: string, openIndex: number): number {
  let depth = 0
  let index = openIndex
  while (index < command.length) {
    const ch = command[index] ?? ''
    if (ch === '\\') { index += 2; continue }
    if (ch === "'") { index = skipSingleQuoted(command, index); continue }
    if (ch === '"') { index = skipDoubleQuoted(command, index); continue }
    if (ch === '(') depth += 1
    if (ch === ')') { depth -= 1; if (depth === 0) return index }
    index += 1
  }
  return -1
}

interface SubstitutionAt {
  inner?: string
  next: number
}

/** Pure shell arithmetic ($((...))) is a calculation, not command execution; allow only digits/operators/parens. */
const ARITHMETIC_SAFE = /^[\d\s+\-*/%()<>&|^~?!:]+$/

function arithmeticEnd(command: string, start: number): number | undefined {
  let depth = 0
  for (let cursor = start + 2; cursor < command.length; cursor += 1) {
    const ch = command[cursor] ?? ''
    switch (ch) {
      case '$':
      case '`':
        return undefined
      case '(':
        depth += 1
        break
      case ')':
        depth -= 1
        if (depth === 0) return command[cursor + 1] === ')' ? cursor + 2 : undefined
        break
      default:
        break
    }
  }
  return undefined
}

function arithmeticAt(command: string, index: number): SubstitutionAt | undefined {
  if (!command.startsWith('$((', index)) return undefined
  const end = arithmeticEnd(command, index)
  if (end === undefined) return undefined
  return ARITHMETIC_SAFE.test(command.slice(index + 3, end - 2)) ? { next: end } : undefined
}

function substitutionAt(command: string, index: number): SubstitutionAt | undefined {
  const ch = command[index] ?? ''
  if (ch === '\\') return { next: index + 2 }
  if (ch === "'") return { next: skipSingleQuoted(command, index) }
  if (ch === '`') {
    const end = command.indexOf('`', index + 1)
    return end === -1 ? { inner: command.slice(index + 1), next: command.length } : { inner: command.slice(index + 1, end), next: end + 1 }
  }
  if (ch === '$' && command[index + 1] === '(') {
    const arithmetic = arithmeticAt(command, index)
    if (arithmetic !== undefined) return arithmetic
    const end = findClosingParen(command, index + 1)
    return end === -1 ? { inner: command.slice(index + 2), next: command.length } : { inner: command.slice(index + 2, end), next: end + 1 }
  }
  return undefined
}

/** Extract command substitutions ($(...) and backticks) outside single quotes for recursive validation. */
export function extractSubstitutions(command: string): string[] {
  const out: string[] = []
  let index = 0
  while (index < command.length) {
    const found = substitutionAt(command, index)
    if (found === undefined) { index += 1; continue }
    if (found.inner !== undefined) out.push(found.inner)
    index = found.next
  }
  return out
}

/** Drop shell redirections (2>/dev/null, > file, &>file) so they are never treated as command operands/targets. */
function stripRedirections(segment: string): string {
  let out = ''
  let index = 0
  while (index < segment.length) {
    const ch = segment[index] ?? ''
    if (ch === "'" || ch === '"') {
      const skipped = readQuotedTarget(segment, index, ch)
      out += segment.slice(index, skipped.end)
      index = skipped.end
      continue
    }
    const match = /^(?:[0-9]*|&)>>?|^&>/.exec(segment.slice(index))
    if (match !== null && (ch === '>' || ch === '&' || /[0-9]/.test(ch))) {
      const parsed = readRedirectTarget(segment, index + match[0].length)
      out += ' '
      index = Math.max(parsed.end, index + match[0].length)
      continue
    }
    out += ch
    index += 1
  }
  return out
}

export function shellTokens(segment: string): string[] {
  const raw = stripRedirections(segment).match(/(?:[^\s'"]+|'[^']*'|"(?:\\.|[^"\\])*")+/g) ?? []
  return raw.map(token => token.replace(/^['"]|['"]$/g, ''))
}

export function readQuotedTarget(command: string, start: number, quote: string): { target: string; end: number } {
  let cursor = start + 1
  let target = ''
  while (cursor < command.length && command[cursor] !== quote) {
    if (command[cursor] === '\\' && quote === '"' && cursor + 1 < command.length) { target += command[cursor + 1] ?? ''; cursor += 2; continue }
    target += command[cursor] ?? ''
    cursor += 1
  }
  return { target, end: cursor + 1 }
}

export function readRedirectTarget(command: string, start: number): { target: string; end: number } {
  let index = start
  while (index < command.length && /\s/.test(command[index] ?? '')) index += 1
  const quote = command[index]
  if (quote === '"' || quote === "'") return readQuotedTarget(command, index, quote)
  let cursor = index
  while (cursor < command.length && !/[\s;|&<>]/.test(command[cursor] ?? '')) cursor += 1
  return { target: command.slice(index, cursor), end: cursor }
}

/** Replace command substitutions with a placeholder so outer segment splitting does not see fragments inside $(...) or backticks. */
export function maskSubstitutions(command: string): string {
  let out = ''
  let index = 0
  while (index < command.length) {
    const found = substitutionAt(command, index)
    if (found === undefined) { out += command[index] ?? ''; index += 1; continue }
    if (found.inner === undefined) { out += command.slice(index, found.next); index = found.next; continue }
    out += '__orch_subst__'
    index = found.next
  }
  return out
}

interface ProcessSubstitutionAt {
  inner?: string
  write: boolean
  next: number
}

function processQuoteSkip(command: string, index: number): number | undefined {
  const ch = command[index] ?? ''
  if (ch === '\\') return index + 2
  if (ch === "'") return skipSingleQuoted(command, index)
  if (ch === '"') return skipDoubleQuoted(command, index)
  return undefined
}

function processSubstitutionAt(command: string, index: number): ProcessSubstitutionAt | undefined {
  const skipped = processQuoteSkip(command, index)
  if (skipped !== undefined) return { write: false, next: skipped }
  const ch = command[index] ?? ''
  if ((ch !== '<' && ch !== '>') || command[index + 1] !== '(') return undefined
  const end = findClosingParen(command, index + 1)
  const inner = end === -1 ? command.slice(index + 2) : command.slice(index + 2, end)
  return { inner, write: ch === '>', next: end === -1 ? command.length : end + 1 }
}

/** Extract process substitutions <(...) and >(...) outside quotes; write=true means >(...) (writes to a pipe). */
export function extractProcessSubstitutions(command: string): { inner: string; write: boolean }[] {
  const out: { inner: string; write: boolean }[] = []
  let index = 0
  while (index < command.length) {
    const found = processSubstitutionAt(command, index)
    if (found === undefined) { index += 1; continue }
    if (found.inner !== undefined) out.push({ inner: found.inner, write: found.write })
    index = found.next
  }
  return out
}

/** Replace process substitutions with a placeholder so outer command parsing does not see their fragments. */
export function maskProcessSubstitutions(command: string): string {
  let out = ''
  let index = 0
  while (index < command.length) {
    const found = processSubstitutionAt(command, index)
    if (found === undefined) { out += command[index] ?? ''; index += 1; continue }
    if (found.inner === undefined) { out += command.slice(index, found.next); index = found.next; continue }
    out += '__orch_procsub__'
    index = found.next
  }
  return out
}
