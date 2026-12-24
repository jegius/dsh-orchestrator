/** Deterministic HTML→text (ADR §4.2–4.4): drops only script/style/template subtrees + comments; decodes named/numeric entities; malformed numeric refs stay literal, zero/surrogates/out-of-range → U+FFFD; normalizes whitespace, clips output; O(n) time/O(n) space, no libraries/backtracking. */

export const HTML_INPUT_LIMIT_CHARS = 128 * 1024

export const HTML_OUTPUT_LIMIT_CHARS = 12 * 1024

/** Only these subtrees are dropped; other elements (including head/nav/form) keep their text. */
const DROPPED_ELEMENTS = new Set(['script', 'style', 'template'])

const RAW_TEXT_ELEMENTS = new Set(['script', 'style'])

const LINE_BREAK_ON_CLOSE = new Set(['p', 'div', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'tr', 'table', 'section', 'article', 'blockquote', 'pre', 'dl', 'dt', 'dd', 'figure', 'figcaption', 'header', 'main', 'aside'])

type PendingBoundary = ' ' | '\n' | null
interface TextBuffer {
  readonly chunks: string[]
  pendingBoundary: PendingBoundary
}
const SURROGATE_LOW_START = 0xD800
const SURROGATE_LOW_END = 0xDFFF
const MAX_UNICODE_CODE_POINT = 0x10_FFFF
const MAX_ENTITY_NAME = 32
const MAX_DECIMAL_DIGITS = 8
const MAX_HEX_DIGITS = 6
const DECIMAL_DIGITS = /^[0-9]+$/
const HEX_DIGITS = /^[0-9a-fA-F]+$/
function codeOf(character: string): number {
  return character.codePointAt(0) ?? 0
}
function isAsciiLetter(character: string): boolean {
  const code = codeOf(character)
  return (code >= 0x41 && code <= 0x5A) || (code >= 0x61 && code <= 0x7A)
}
function isAsciiDigit(character: string): boolean {
  const code = codeOf(character)
  return code >= 0x30 && code <= 0x39
}
function isAsciiAlnum(character: string): boolean {
  return isAsciiLetter(character) || isAsciiDigit(character)
}
const TAG_NAME_PUNCTUATION = new Set(['-', ':', '.'])
function isTagNameCharacter(character: string): boolean {
  return isAsciiAlnum(character) || TAG_NAME_PUNCTUATION.has(character)
}

/** HTML whitespace (tab/LF/VT/FF/CR/space, no U+00A0). */
function isCollapsibleWhitespace(character: string): boolean {
  const code = codeOf(character)
  return code === 32 || (code >= 9 && code <= 13)
}

/** Read `<tag` / `</tag` starting at '<'; HTML5 tag-open requires an ASCII letter after '<' (so `1<2`, `a < b` stay text). */
function readTagAt(html: string, start: number): { name: string; closing: boolean; nameEnd: number } | null {
  let cursor = start + 1
  const closing = html[cursor] === '/'
  if (closing) cursor += 1
  if (!isAsciiLetter(html[cursor] ?? '')) return null
  const nameStart = cursor
  cursor += 1
  while (cursor < html.length && isTagNameCharacter(html[cursor] ?? '')) cursor += 1
  return { name: html.slice(nameStart, cursor).toLowerCase(), closing, nameEnd: cursor }
}

/** Advance inside a tag until '>' (quoted attribute values cannot hide the bracket). */
function findTagEnd(html: string, from: number): number {
  let cursor = from
  while (cursor < html.length) {
    const character = html[cursor] ?? ''
    if (character === '"' || character === "'") {
      const closingQuote = html.indexOf(character, cursor + 1)
      cursor = closingQuote === -1 ? html.length : closingQuote + 1
      continue
    }
    if (character === '>') return cursor + 1
    cursor += 1
  }
  return html.length
}

/** Index after the closing `-->` (or `--!>` per HTML5 abrupt-close rule); unterminated comments consume to EOF. */
function findCommentEnd(html: string, commentStart: number): number {
  const dashClose = html.indexOf('-->', commentStart + 4)
  const bangClose = html.indexOf('--!>', commentStart + 4)
  if (dashClose === -1) return bangClose === -1 ? html.length : bangClose + 4
  return bangClose === -1 || dashClose <= bangClose ? dashClose + 3 : bangClose + 4
}
function skipBogusComment(html: string, start: number): number {
  const closing = html.indexOf('>', start + 2)
  return closing === -1 ? html.length : closing + 1
}

/** Name ends at `>`/`/`/whitespace/EOF (but not `</scriptx>`). */
function endsTagName(html: string, at: number): boolean {
  const character = html[at] ?? ''
  return character === '' || character === '>' || character === '/' || isCollapsibleWhitespace(character)
}
function isCloseTagAt(html: string, start: number, name: string): boolean {
  if (html[start] !== '<' || html[start + 1] !== '/') return false
  const nameStart = start + 2
  if (html.slice(nameStart, nameStart + name.length).toLowerCase() !== name) return false
  return endsTagName(html, nameStart + name.length)
}

/** Raw text: only the matching close tag ends it; '<' inside JS/CSS is literal. */
function scanRawText(html: string, from: number, name: string): number {
  let cursor = from
  while (cursor < html.length) {
    const closeStart = html.indexOf('</', cursor)
    if (closeStart === -1) return html.length
    if (isCloseTagAt(html, closeStart, name)) {
      const gt = html.indexOf('>', closeStart)
      return gt === -1 ? html.length : gt + 1
    }
    cursor = closeStart + 2
  }
  return html.length
}

/** One step inside template content: comments, bogus <!...>, tags, raw script/style, stray '<'. */
function templateStep(html: string, lt: number): { end: number; delta: number } {
  if (html.startsWith('<!--', lt)) return { end: findCommentEnd(html, lt), delta: 0 }
  if (html.startsWith('<!', lt)) return { end: skipBogusComment(html, lt), delta: 0 }
  const tag = readTagAt(html, lt)
  if (tag === null) return { end: lt + 1, delta: 0 }
  if (tag.name === 'template') return { end: findTagEnd(html, tag.nameEnd), delta: tag.closing ? -1 : 1 }
  if (!tag.closing && RAW_TEXT_ELEMENTS.has(tag.name)) return { end: scanRawText(html, findTagEnd(html, tag.nameEnd), tag.name), delta: 0 }
  return { end: findTagEnd(html, tag.nameEnd), delta: 0 }
}

/** Template content: iterative depth for nested `<template>` (no recursion/stack overflow). */
function scanTemplate(html: string, from: number): number {
  let cursor = from
  let depth = 1
  while (cursor < html.length) {
    const lt = html.indexOf('<', cursor)
    if (lt === -1) return html.length
    const step = templateStep(html, lt)
    depth += step.delta
    cursor = step.end
    if (depth === 0) return cursor
  }
  return html.length
}

/** Skip past the matching close of a dropped element (script/style raw text; template iterative nesting; unclosed → EOF). */
function scanDroppedElement(html: string, tagName: string, nameEnd: number): number {
  const bodyStart = findTagEnd(html, nameEnd)
  if (tagName === 'template') return scanTemplate(html, bodyStart)
  return scanRawText(html, bodyStart, tagName)
}

const NAMED_ENTITY_PAIRS = 'amp:& lt:< gt:> quot:" apos:\' nbsp:\u00A0 copy:© reg:® hellip:… mdash:— ndash:– lsquo:‘ rsquo:’ ldquo:“ rdquo:” bull:• middot:· deg:° plusmn:± times:× trade:™ euro:€ pound:£ curren:¤'
const NAMED_ENTITIES: ReadonlyMap<string, string> = new Map(NAMED_ENTITY_PAIRS.split(' ').map((pair) => [pair.slice(0, pair.indexOf(':')), pair.slice(pair.indexOf(':') + 1)]))

/** Replacement characters (`&#0;`, surrogates, out-of-range) act as word separators. */
const REPLACEMENT_CHARACTERS = new Set([' ', '\uFFFD'])

/** Decode validated numeric digits; null for malformed input; zero/surrogates/out-of-range → U+FFFD. */
function decodeNumericBody(digits: string, hexadecimal: boolean): string | null {
  if (!(hexadecimal ? HEX_DIGITS : DECIMAL_DIGITS).test(digits)) return null
  const codePoint = Number.parseInt(digits, hexadecimal ? 16 : 10)
  if (codePoint === 0 || (codePoint >= SURROGATE_LOW_START && codePoint <= SURROGATE_LOW_END) || codePoint > MAX_UNICODE_CODE_POINT) return '\uFFFD'
  return String.fromCodePoint(codePoint)
}
function isEntityDigit(character: string, numeric: boolean, hexadecimal: boolean): boolean {
  if (!numeric) return isAsciiAlnum(character)
  const code = codeOf(character)
  return hexadecimal ? /[0-9a-fA-F]/.test(character) : code >= 0x30 && code <= 0x39
}

/** Parse the `&#`/`&#x` entity prefix and return cursor + numeric flags. */
function entityPrefix(html: string, start: number): { cursor: number; numeric: boolean; hexadecimal: boolean } {
  let cursor = start + 1
  const numeric = html[cursor] === '#'
  if (numeric) cursor += 1
  const hexadecimal = numeric && (html[cursor] === 'x' || html[cursor] === 'X')
  if (hexadecimal) cursor += 1
  return { cursor, numeric, hexadecimal }
}

/** Bounded entity scan: each '&' inspects at most 32 name chars / 8 decimal or 6 hex digits, so total work is O(n). */
function scanEntityBody(html: string, start: number): { digits: string; end: number; numeric: boolean; hexadecimal: boolean } | null {
  const { cursor: digitsStart, numeric, hexadecimal } = entityPrefix(html, start)
  const maxDigits = numeric ? (hexadecimal ? MAX_HEX_DIGITS : MAX_DECIMAL_DIGITS) : MAX_ENTITY_NAME
  let cursor = digitsStart
  while (cursor < html.length && cursor - digitsStart < maxDigits && isEntityDigit(html[cursor] ?? '', numeric, hexadecimal)) cursor += 1
  if (cursor === digitsStart || html[cursor] !== ';') return null
  return { digits: html.slice(digitsStart, cursor), end: cursor + 1, numeric, hexadecimal }
}

/** Decode `&name;`/`&#123;`/`&#x1F;`; null for malformed/unknown/unterminated/over-long references (then '&' stays literal). */
function decodeEntityAt(html: string, start: number): { text: string; end: number } | null {
  const body = scanEntityBody(html, start)
  if (body === null) return null
  if (!body.numeric) {
    const named = NAMED_ENTITIES.get(body.digits.toLowerCase())
    return named === undefined ? null : { text: named, end: body.end }
  }
  const decoded = decodeNumericBody(body.digits, body.hexadecimal)
  if (decoded === null) return null
  return { text: isCollapsibleWhitespace(decoded) ? ' ' : decoded, end: body.end }
}
function emitEntityText(buffer: TextBuffer, text: string): void {
  if (text === '') return
  if (REPLACEMENT_CHARACTERS.has(text)) noteSpace(buffer)
  else emitVisible(buffer, text)
}
function flushPending(buffer: TextBuffer): void {
  if (buffer.pendingBoundary !== null && buffer.chunks.length !== 0) buffer.chunks.push(buffer.pendingBoundary)
  buffer.pendingBoundary = null
}
function emitVisible(buffer: TextBuffer, text: string): void {
  flushPending(buffer)
  buffer.chunks.push(text)
}
function noteSpace(buffer: TextBuffer): void {
  if (buffer.pendingBoundary !== '\n') buffer.pendingBoundary = ' '
}
/** Next index of '<' / '&' (plus collapsible whitespace when `stopAtWhitespace`), or EOF. */
function findNextTokenBoundary(text: string, from: number, stopAtWhitespace: boolean): number {
  let cursor = from
  while (cursor < text.length) {
    const character = text[cursor] ?? ''
    if (character === '<' || character === '&' || (stopAtWhitespace && isCollapsibleWhitespace(character))) return cursor
    cursor += 1
  }
  return text.length
}

/** Append a text run, collapsing whitespace and decoding references; linear in run length. */
function pushTextRun(buffer: TextBuffer, run: string): void {
  let index = 0
  while (index < run.length) {
    const character = run[index] ?? ''
    if (character === '&') {
      const entity = decodeEntityAt(run, index)
      if (entity === null) { emitVisible(buffer, '&'); index += 1; continue }
      emitEntityText(buffer, entity.text)
      index = entity.end
      continue
    }
    if (isCollapsibleWhitespace(character)) {
      noteSpace(buffer)
      index += 1
      while (index < run.length && isCollapsibleWhitespace(run[index] ?? '')) index += 1
      continue
    }
    const wordEnd = findNextTokenBoundary(run, index, true)
    emitVisible(buffer, run.slice(index, wordEnd))
    index = wordEnd
  }
}

/** `<!` construct (comment/doctype/bogus): whitespace separator, consume to `-->`/`--!>`/`>` or EOF. */
function consumeDeclaration(buffer: TextBuffer, html: string, start: number): number {
  noteSpace(buffer)
  return html.startsWith('<!--', start) ? findCommentEnd(html, start) : skipBogusComment(html, start)
}

/** Consume one '<' construct (comment, stray bracket, dropped element, <br>, other tags); returns the cursor after it. */
function consumeMarkup(buffer: TextBuffer, html: string, start: number): number {
  if (html.startsWith('<!', start)) return consumeDeclaration(buffer, html, start)
  const tag = readTagAt(html, start)
  if (tag === null) { emitVisible(buffer, '<'); return start + 1 }
  if (!tag.closing && DROPPED_ELEMENTS.has(tag.name)) {
    const dropEnd = scanDroppedElement(html, tag.name, tag.nameEnd)
    noteSpace(buffer)
    return dropEnd
  }
  if (tag.name === 'br' && !tag.closing) { buffer.pendingBoundary = '\n'; return findTagEnd(html, tag.nameEnd) }
  if (tag.closing && LINE_BREAK_ON_CLOSE.has(tag.name)) buffer.pendingBoundary = '\n'
  else noteSpace(buffer)
  return findTagEnd(html, tag.nameEnd)
}

/**
 * Convert an HTML document to readable plain text: deterministic, O(n) time /
 * O(n) space over min(input, 128 KiB), empty input → empty string, ≤12 KiB out.
 */
export function htmlToText(html: string): string {
  const bounded = html.length > HTML_INPUT_LIMIT_CHARS ? html.slice(0, HTML_INPUT_LIMIT_CHARS) : html
  const buffer: TextBuffer = { chunks: [], pendingBoundary: null }
  let cursor = 0
  while (cursor < bounded.length) {
    const character = bounded[cursor] ?? ''
    if (character === '<') { cursor = consumeMarkup(buffer, bounded, cursor); continue }
    if (character === '&') {
      const entity = decodeEntityAt(bounded, cursor)
      if (entity === null) { emitVisible(buffer, '&'); cursor += 1; continue }
      emitEntityText(buffer, entity.text)
      cursor = entity.end
      continue
    }
    const runEnd = findNextTokenBoundary(bounded, cursor, false)
    pushTextRun(buffer, bounded.slice(cursor, runEnd))
    cursor = runEnd
  }
  const text = buffer.chunks.join('')
  return text.length <= HTML_OUTPUT_LIMIT_CHARS ? text : text.slice(0, HTML_OUTPUT_LIMIT_CHARS)
}
