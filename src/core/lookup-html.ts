/** Deterministic HTML→text (ADR §4.2–4.4): drops only script/style/template subtrees + comments; decodes numeric entities and an exact-case allowlist of named entities (ASCII/punctuation/markup names plus lowercase and uppercase Latin-1 accented letters, each mapped to its own HTML5 code point) — Greek, math/dingbat and astral multi-unit named refs stay literal by design (bounded table, ADR §6); malformed numeric refs stay literal, zero/surrogates/out-of-range → U+FFFD (emitted as a word separator); normalizes whitespace, clips output; O(n) time/O(n) space, no libraries/backtracking. */
export const HTML_INPUT_LIMIT_CHARS = 128 * 1024
export const HTML_OUTPUT_LIMIT_CHARS = 12 * 1024
/** Only these subtrees are dropped; other elements (including head/nav/form) keep their text. */
const DROPPED_ELEMENTS = new Set(['script', 'style', 'template'])
const RAW_TEXT_ELEMENTS = new Set(['script', 'style'])
/** Inline elements emit no text boundary at their opening or closing tag (keeps `Hello<b>world</b>!` → `Helloworld!`, like a browser). */
const INLINE_ELEMENTS = new Set('b strong i em u s a span code small mark sub sup abbr cite q label time kbd var del ins'.split(' '))
const LINE_BREAK_ON_CLOSE = new Set('p div li ul ol h1 h2 h3 h4 h5 h6 tr table section article blockquote pre dl dt dd figure figcaption header main aside'.split(' '))
interface TextBuffer {
  readonly chunks: string[]
  pendingBoundary: ' ' | '\n' | null
}
const SURROGATE_LOW_START = 0xD800
const SURROGATE_LOW_END = 0xDFFF
const SURROGATE_HIGH_END = 0xDBFF
const MAX_UNICODE_CODE_POINT = 0x10_FFFF
const MAX_ENTITY_NAME = 32
const MAX_DECIMAL_DIGITS = 8
const MAX_HEX_DIGITS = 6
const DECIMAL_DIGITS = /^[0-9]+$/
const HEX_DIGITS = /^[0-9a-fA-F]+$/
const TAG_NAME_PUNCTUATION = new Set(['-', ':', '.'])
const NAMED_ENTITIES: ReadonlyMap<string, string> = new Map('amp:& lt:< gt:> quot:" apos:\u0027 nbsp:  iexcl:¡ cent:¢ pound:£ curren:¤ yen:¥ brvbar:¦ sect:§ copy:© ordf:ª laquo:« not:¬ shy:­ reg:® macr:¯ deg:° plusmn:± sup2:² sup3:³ acute:´ micro:µ para:¶ middot:· cedil:¸ sup1:¹ ordm:º raquo:» frac14:¼ frac12:½ frac34:¾ iquest:¿ agrave:à aacute:á acirc:â atilde:ã auml:ä aring:å aelig:æ ccedil:ç egrave:è eacute:é ecirc:ê euml:ë igrave:ì iacute:í icirc:î iuml:ï eth:ð ntilde:ñ ograve:ò oacute:ó ocirc:ô otilde:õ ouml:ö times:× oslash:ø ugrave:ù uacute:ú ucirc:û uuml:ü yacute:ý thorn:þ szlig:ß divide:÷ yuml:ÿ fnof:ƒ ndash:– mdash:— lsquo:‘ rsquo:’ sbquo:‚ ldquo:“ rdquo:” bdquo:„ bull:• hellip:… permil:‰ lsaquo:‹ rsaquo:› oline:‾ frasl:⁄ euro:€ trade:™ larr:← uarr:↑ rarr:→ darr:↓ harr:↔ crarr:↵ AMP:& LT:< GT:> COPY:© REG:® Lt:≪ Gt:≫ Not:⫬ Agrave:À Aacute:Á Acirc:Â Atilde:Ã Auml:Ä Aring:Å AElig:Æ Ccedil:Ç Egrave:È Eacute:É Ecirc:Ê Euml:Ë Igrave:Ì Iacute:Í Icirc:Î Iuml:Ï ETH:Ð Ntilde:Ñ Ograve:Ò Oacute:Ó Ocirc:Ô Otilde:Õ Ouml:Ö Oslash:Ø Ugrave:Ù Uacute:Ú Ucirc:Û Uuml:Ü Yacute:Ý THORN:Þ Yuml:Ÿ'.split(' ').map((pair) => [pair.slice(0, pair.indexOf(':')), pair.slice(pair.indexOf(':') + 1)])) // Exact-case (HTML5 names are case-SENSITIVE: lt→U+003C vs Lt→U+226A; old .toLowerCase() wrongly decoded &Lt;/&Gt;/&Not;/&Eacute;/&THORN;). Allowlist: ASCII/punctuation/markup + lowercase AND uppercase Latin-1 letters; Greek one-BMP (&Alpha;→U+0391), math and astral multi-unit refs stay literal; numeric refs decode every code point.
/** Replacement characters (`&#0;`, surrogates, out-of-range) act as word separators. */
const REPLACEMENT_CHARACTERS = new Set([' ', '\uFFFD'])
function codeOf(character: string): number {
  return character.codePointAt(0) ?? 0
}
function isAsciiLetter(character: string): boolean {
  const code = codeOf(character)
  return (code >= 0x41 && code <= 0x5A) || (code >= 0x61 && code <= 0x7A)
}
/** ASCII digits only (`isEntityDigit` covers entity digits). */
function isAsciiDigit(character: string): boolean {
  return codeOf(character) >= 0x30 && codeOf(character) <= 0x39
}
function isAsciiAlnum(character: string): boolean {
  return isAsciiLetter(character) || isAsciiDigit(character)
}
function isTagNameCharacter(character: string): boolean {
  return isAsciiAlnum(character) || TAG_NAME_PUNCTUATION.has(character)
}
/** Whitespace (tab/LF/VT/FF/CR/space, no U+00A0). */
function isCollapsibleWhitespace(character: string): boolean {
  const code = codeOf(character)
  return code === 32 || (code >= 9 && code <= 13)
}
/** Read `<tag` / `</tag` starting at '<'; HTML5 tag-open requires an ASCII letter after '<' (so `1<2`, `a < b` stay text). */
function readTagAt(html: string, start: number): { name: string; closing: boolean; nameEnd: number } | null {
  let cursor = start + 1
  if (html[cursor] === '/') cursor += 1
  if (!isAsciiLetter(html[cursor] ?? '')) return null
  const closing = cursor > start + 1
  const nameStart = cursor
  while (cursor < html.length && isTagNameCharacter(html[cursor] ?? '')) cursor += 1
  return { name: html.slice(nameStart, cursor).toLowerCase(), closing, nameEnd: cursor }
}
/** Whitespace (tab/LF/VT/FF/CR/space) ends an unquoted attribute value; '/' does not (self-closing slash stays inside the value). */
const NOT_ATTR_VALUE_CHARS = new Set([' ', '\t', '\n', '\r', '\f', '/'])
/** Whether the quote at `at` opens a quoted value: only right after `=` and not right after `/` — an unclosed attribute quote must not swallow the document (browsers keep such quotes as text). */
function opensAttributeQuote(html: string, at: number, afterEquals: boolean): boolean {
  return afterEquals && html[at - 1] !== '/' && (html[at] === '"' || html[at] === "'")
}
/** Advance inside a tag until '>' outside quoted attribute values: `>` closes unless inside a quoted value; a closing quote ends the value; a quote later inside an unquoted value (`<a title=don't>`) stays text, so a stray apostrophe never swallows the document. */
function findTagEnd(html: string, from: number): number {
  let cursor = from
  let openQuote: string | null = null
  let afterEquals = false
  while (cursor < html.length) {
    const character = html[cursor] ?? ''
    if (openQuote === null && character === '>') return cursor + 1
    if (openQuote === null) {
      if (opensAttributeQuote(html, cursor, afterEquals)) openQuote = character
      else if (character === '=' || !NOT_ATTR_VALUE_CHARS.has(character)) afterEquals = character === '='
    } else if (character === openQuote) {
      openQuote = null
    }
    cursor += 1
  }
  return html.length
}
/** Count trailing dashes ending just before `at` (each step inspects at most 2 characters → O(1)). */
function trailingDashesBefore(html: string, at: number): number {
  return html[at - 1] === '-' ? (html[at - 2] === '-' ? 2 : 1) : 0
}
/** Index after a real `<!--` close. `-->`/`--!>` close only when both dashes are comment content (`cursor-2 >= contentStart`): `<!--x-->` and `<!--x--->` close (the last two dashes close). Opening `<!--` dashes are never read back (`<!--!>`/`<!---!>` stay open), and a lone `-`/`!` never closes (`<!-- x -> y -->b` stays one comment); a nested `<b>`/stray `>` inside content is literal. Unterminated → EOF. */
function findRealCommentClose(html: string, contentStart: number): number {
  for (let cursor = contentStart; cursor < html.length; cursor += 1) {
    const character = html[cursor] ?? ''
    const dashes = trailingDashesBefore(html, cursor)
    if (dashes >= 2 && cursor - 1 >= contentStart) {
      if (character === '>') return cursor + 1
      if (character === '!' && html[cursor + 1] === '>') return cursor + 2
    }
  }
  return html.length
}
/** Index after a bogus-comment (`<!` + non-`-`) close: the first `>` ends the bogus comment (HTML5 bogus-comment state); none → EOF. `indexOf` is exactly "first `>` else EOF". */
function findBogusCommentClose(html: string, contentStart: number): number {
  const closing = html.indexOf('>', contentStart); return closing === -1 ? html.length : closing + 1
}
/** Index after a comment close. Real comment (`<!--`): closes at `-->`/`--!>` whose dashes are comment content (see [findRealCommentClose]); abrupt empty closes `<!-->`/`<!--->` close (HTML5 abrupt-closing-of-empty-comment). Bogus comment (`<!x` / `<!-x` / `<!>`): the first `>` closes. `<!--!>` also closes here — deliberate conservative divergence, not HTML5: the tokenizer would keep it in the comment state to EOF (only `--!>`/`-->` close and `<!--!>` has no content dash); closing keeps such inputs from swallowing the document. Unterminated comments consume to EOF. */
function findCommentEnd(html: string, commentStart: number): number {
  if (!html.startsWith('!--', commentStart + 1)) return findBogusCommentClose(html, commentStart + 2)
  const contentStart = commentStart + 4
  if (html[contentStart] === '>') return contentStart + 1
  if (html[contentStart] === '-' && html[contentStart + 1] === '>') return contentStart + 2
  if (html[contentStart] === '!' && html[contentStart + 1] === '>') return contentStart + 2
  return findRealCommentClose(html, contentStart)
}
/** Name ends at `>`/`/`/whitespace/EOF (but not `</scriptx>`). */
function endsTagName(html: string, at: number): boolean {
  const character = html[at] ?? ''
  return character === '' || character === '>' || character === '/' || isCollapsibleWhitespace(character)
}
/** HTML tag names are ASCII-case-insensitive; fold the candidate span (bounded by tag-name length) — no per-char arithmetic, so `</SCRIPT>`/`</Style>` are recognised and a combining mark after the name never matches. */
function matchesTagNameAt(html: string, from: number, name: string): boolean {
  return html.slice(from, from + name.length).toLowerCase() === name
}
function isCloseTagAt(html: string, start: number, name: string): boolean {
  if (html[start] !== '<' || html[start + 1] !== '/') return false
  const nameStart = start + 2
  return matchesTagNameAt(html, nameStart, name) && endsTagName(html, nameStart + name.length)
}
/** Whether a dropped element (`<script`/`<style`/`<template`) starts here: its full name must end at a tag boundary. HTML5 tag names may contain `_`/non-ASCII, so `<script_x>` is a custom element, not `script` — without this it would wrongly drop the rest of the document. */
function startsDroppedElementAt(html: string, nameEnd: number, name: string): boolean {
  return DROPPED_ELEMENTS.has(name) && endsTagName(html, nameEnd)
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
  if (html.startsWith('<!', lt)) return { end: findBogusCommentClose(html, lt + 2), delta: 0 }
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
function decodeNumericBody(digits: string, hexadecimal: boolean): string | null {
  if (!(hexadecimal ? HEX_DIGITS : DECIMAL_DIGITS).test(digits)) return null
  const codePoint = Number.parseInt(digits, hexadecimal ? 16 : 10)
  if (codePoint === 0 || (codePoint >= SURROGATE_LOW_START && codePoint <= SURROGATE_LOW_END) || codePoint > MAX_UNICODE_CODE_POINT) return '\uFFFD'
  return String.fromCodePoint(codePoint)
}
function isEntityDigit(character: string, numeric: boolean, hexadecimal: boolean): boolean {
  if (!numeric) return isAsciiAlnum(character)
  return hexadecimal ? /[0-9a-fA-F]/.test(character) : codeOf(character) >= 0x30 && codeOf(character) <= 0x39
}
function entityPrefix(html: string, start: number): { cursor: number; numeric: boolean; hexadecimal: boolean } {
  let cursor = start + 1
  const numeric = html[cursor] === '#'
  if (numeric) cursor += 1
  const hexadecimal = numeric && (html[cursor] === 'x' || html[cursor] === 'X')
  const digitsStart = hexadecimal ? cursor + 1 : cursor
  return { cursor: digitsStart, numeric, hexadecimal }
}
/** Bounded entity scan: each '&' inspects at most 32 name chars / 8 decimal or 6 hex digits, so total work is O(n). */
function scanEntityBody(html: string, start: number): { digits: string; end: number; numeric: boolean; hexadecimal: boolean } | null {
  const { cursor: digitsStart, numeric, hexadecimal } = entityPrefix(html, start)
  const maxDigits = numeric ? (hexadecimal ? MAX_HEX_DIGITS : MAX_DECIMAL_DIGITS) : MAX_ENTITY_NAME
  let cursor = digitsStart
  while (cursor < html.length && cursor - digitsStart < maxDigits && isEntityDigit(html[cursor] ?? '', numeric, hexadecimal)) cursor += 1
  if (cursor === digitsStart || html[cursor] !== ';')
    return null
  return { digits: html.slice(digitsStart, cursor), end: cursor + 1, numeric, hexadecimal }
}
/** Decode `&name;`/`&#123;`/`&#x1F;`; null for malformed/unknown/unterminated/over-long references (then '&' stays literal); a decoded collapsible space normalizes to ' '. */
function decodeEntityAt(html: string, start: number): { text: string; end: number } | null {
  const body = scanEntityBody(html, start)
  if (body === null) return null
  const decoded = body.numeric ? decodeNumericBody(body.digits, body.hexadecimal) : NAMED_ENTITIES.get(body.digits) ?? null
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
/** Next index of '<' or '&', or EOF: text runs stop before markup and entity characters. */
function findNextTokenBoundary(text: string, from: number): number {
  let cursor = from
  while (cursor < text.length) {
    const character = text[cursor] ?? ''
    if (character === '<' || character === '&') return cursor
    cursor += 1
  }
  return text.length
}
/** Next index of collapsible whitespace or EOF. */
function findWhitespace(text: string, from: number): number {
  let cursor = from
  while (cursor < text.length && !isCollapsibleWhitespace(text[cursor] ?? '')) cursor += 1
  return cursor
}
/** Push a text run without '<'/'&' (the caller stops runs at both, so entities are decoded in the main loop): collapse collapsible whitespace to boundaries, emit words as-is. */
function pushTextRun(buffer: TextBuffer, run: string): void {
  let index = 0
  while (index < run.length) {
    if (isCollapsibleWhitespace(run[index] ?? '')) {
      noteSpace(buffer)
      index += 1
      continue
    }
    const wordEnd = findWhitespace(run, index)
    emitVisible(buffer, run.slice(index, wordEnd))
    index = wordEnd
  }
}
function consumeDeclaration(buffer: TextBuffer, html: string, start: number): number {
  noteSpace(buffer)
  return html.startsWith('<!--', start) ? findCommentEnd(html, start) : findBogusCommentClose(html, start + 2)
}
function consumeMarkup(buffer: TextBuffer, html: string, start: number): number {
  if (html.startsWith('<!', start)) return consumeDeclaration(buffer, html, start)
  const tag = readTagAt(html, start)
  if (tag === null) { emitVisible(buffer, '<'); return start + 1 }
  if (!tag.closing && startsDroppedElementAt(html, tag.nameEnd, tag.name)) {
    noteSpace(buffer)
    return scanDroppedElement(html, tag.name, tag.nameEnd)
  }
  if (tag.name === 'br' && !tag.closing) { buffer.pendingBoundary = '\n'; return findTagEnd(html, tag.nameEnd) }
  if (INLINE_ELEMENTS.has(tag.name)) return findTagEnd(html, tag.nameEnd)
  if (tag.closing && LINE_BREAK_ON_CLOSE.has(tag.name)) buffer.pendingBoundary = '\n'
  else noteSpace(buffer)
  return findTagEnd(html, tag.nameEnd)
}
/** Clip at `limit` UTF-16 code units; never leave a lone high surrogate at the cut — covers both output clipping and input truncation (the cut may split a surrogate pair, e.g. '😀'). */
function clipToWholeCharacters(text: string, limit: number): string {
  if (text.length <= limit) return text
  const boundaryCode = (text[limit - 1] ?? '').codePointAt(0) ?? 0
  return boundaryCode >= SURROGATE_LOW_START && boundaryCode <= SURROGATE_HIGH_END ? text.slice(0, limit - 1) : text.slice(0, limit)
}
/** Convert an HTML document to readable plain text: deterministic, O(n) time/O(n) space over min(input, 128 KiB), empty input → empty string, ≤12 KiB out. */
export function htmlToText(html: string): string {
  const bounded = clipToWholeCharacters(html, HTML_INPUT_LIMIT_CHARS)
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
    const runEnd = findNextTokenBoundary(bounded, cursor)
    pushTextRun(buffer, bounded.slice(cursor, runEnd))
    cursor = runEnd
  }
  return clipToWholeCharacters(buffer.chunks.join(''), HTML_OUTPUT_LIMIT_CHARS)
}
