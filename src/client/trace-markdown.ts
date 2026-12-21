/** Pure Markdown parser for agent-trace reasoning/document viewers (safe subset, no raw HTML). */
export type MdInline =
  | { kind: 'text'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'bold'; children: MdInline[] }
  | { kind: 'italic'; children: MdInline[] }
  | { kind: 'link'; href: string; children: MdInline[] }
  | { kind: 'break' }

export type MdBlock =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'code'; language: string; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'quote'; text: string }
  | { kind: 'table'; header: string[]; rows: string[][] }
  | { kind: 'hr' }

interface BlockResult {
  block: MdBlock
  next: number
}

interface InlineResult {
  node: MdInline
  next: number
}

const FENCE = /^\s{0,3}(\u0060{3,}|~{3,})\s*([\w+-]*)\s*$/
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/
const LIST_ITEM = /^\s{0,3}([-*+]|\d+[.)])\s+(.*)$/
const HR = /^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/

function splitTableRow(line: string): string[] {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim())
}

function isTableStart(lines: readonly string[], index: number): boolean {
  const line = lines[index] ?? ''
  const next = lines[index + 1] ?? ''
  return line.includes('|') && TABLE_SEP.test(next)
}

function fenceClose(marker: string): RegExp {
  return marker.startsWith('~') ? /^\s{0,3}~{3,}\s*$/ : /^\s{0,3}\u0060{3,}\s*$/
}

function fenceEnd(lines: readonly string[], start: number, close: RegExp): number {
  let index = start
  while (index < lines.length && !close.test(lines[index] ?? '')) index += 1
  return index
}

function fenceBlock(lines: readonly string[], start: number): BlockResult | undefined {
  const match = FENCE.exec(lines[start] ?? '')
  if (match === null) return undefined
  const marker = match[1] ?? '\u0060\u0060\u0060'
  const end = fenceEnd(lines, start + 1, fenceClose(marker))
  const body = lines.slice(start + 1, end)
  return { block: { kind: 'code', language: match[2] ?? '', text: body.join('\n') }, next: Math.min(lines.length, end + 1) }
}

function tableAt(lines: readonly string[], start: number): BlockResult | undefined {
  if (!isTableStart(lines, start)) return undefined
  const header = splitTableRow(lines[start] ?? '')
  const rows: string[][] = []
  let index = start + 2
  while (index < lines.length && (lines[index] ?? '').includes('|') && (lines[index] ?? '').trim() !== '') {
    rows.push(splitTableRow(lines[index] ?? ''))
    index += 1
  }
  return { block: { kind: 'table', header, rows }, next: index }
}

function listAt(lines: readonly string[], start: number): BlockResult | undefined {
  const first = LIST_ITEM.exec(lines[start] ?? '')
  if (first === null) return undefined
  const ordered = /\d/.test(first[1] ?? '')
  const items: string[] = []
  let index = start
  while (index < lines.length) {
    const match = LIST_ITEM.exec(lines[index] ?? '')
    if (match === null || /\d/.test(match[1] ?? '') !== ordered) break
    items.push(match[2] ?? '')
    index += 1
  }
  return { block: { kind: 'list', ordered, items }, next: index }
}

function quoteAt(lines: readonly string[], start: number): BlockResult | undefined {
  if (!(lines[start] ?? '').trimStart().startsWith('>')) return undefined
  const quoted: string[] = []
  let index = start
  while (index < lines.length && (lines[index] ?? '').trimStart().startsWith('>')) {
    quoted.push((lines[index] ?? '').replace(/^\s*>\s?/, ''))
    index += 1
  }
  return { block: { kind: 'quote', text: quoted.join('\n') }, next: index }
}

function isBlockStart(lines: readonly string[], index: number): boolean {
  const line = lines[index] ?? ''
  return FENCE.test(line) || HEADING.test(line) || LIST_ITEM.test(line) || HR.test(line) || line.trimStart().startsWith('>') || isTableStart(lines, index)
}

function paragraphAt(lines: readonly string[], start: number): BlockResult {
  const paragraph: string[] = []
  let index = start
  while (index < lines.length && (lines[index] ?? '').trim() !== '' && (paragraph.length === 0 || !isBlockStart(lines, index))) {
    paragraph.push(lines[index] ?? '')
    index += 1
  }
  return { block: { kind: 'paragraph', text: paragraph.join('\n') }, next: index }
}

function directBlock(line: string, index: number): BlockResult | undefined {
  const heading = HEADING.exec(line)
  if (heading !== null) return { block: { kind: 'heading', level: Math.min(6, (heading[1] ?? '#').length), text: heading[2] ?? '' }, next: index + 1 }
  return HR.test(line) ? { block: { kind: 'hr' }, next: index + 1 } : undefined
}

function nextBlock(lines: readonly string[], index: number): BlockResult {
  const line = lines[index] ?? ''
  const direct = directBlock(line, index)
  if (direct !== undefined) return direct
  return fenceBlock(lines, index) ?? tableAt(lines, index) ?? listAt(lines, index) ?? quoteAt(lines, index) ?? paragraphAt(lines, index)
}

export function parseMarkdown(text: string): MdBlock[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks: MdBlock[] = []
  let index = 0
  while (index < lines.length) {
    if ((lines[index] ?? '').trim() === '') { index += 1; continue }
    const result = nextBlock(lines, index)
    blocks.push(result.block)
    index = result.next
  }
  return blocks
}

export function safeHref(raw: string): string | undefined {
  const href = raw.trim()
  if (href === '' || /^(?:javascript|data|vbscript):/i.test(href)) return undefined
  return /^(?:https?:\/\/|mailto:|#|\/)/i.test(href) ? href : undefined
}

function escaped(text: string, index: number): InlineResult | undefined {
  if (text[index] !== '\\' || index + 1 >= text.length) return undefined
  return { node: { kind: 'text', text: text[index + 1] ?? '' }, next: index + 2 }
}

function codeSpan(text: string, index: number): InlineResult | undefined {
  if (text[index] !== '\u0060') return undefined
  const end = text.indexOf('\u0060', index + 1)
  return end > index + 1 ? { node: { kind: 'code', text: text.slice(index + 1, end) }, next: end + 1 } : undefined
}

function emphasisMarker(text: string, index: number): string {
  if (text.startsWith('**', index)) return '**'
  if (text.startsWith('__', index)) return '__'
  const char = text[index] ?? ''
  return char === '*' || char === '_' ? char : ''
}

function emphasis(text: string, index: number): InlineResult | undefined {
  const marker = emphasisMarker(text, index)
  if (marker === '') return undefined
  const end = text.indexOf(marker, index + marker.length)
  if (end <= index + marker.length) return undefined
  if (marker.length === 1 && /\w/.test(text[index - 1] ?? '')) return undefined
  const children = parseInline(text.slice(index + marker.length, end))
  return { node: { kind: marker.length === 2 ? 'bold' : 'italic', children }, next: end + marker.length }
}

function link(text: string, index: number): InlineResult | undefined {
  if (text[index] !== '[') return undefined
  const close = text.indexOf('](', index + 1)
  if (close === -1) return undefined
  const end = text.indexOf(')', close + 2)
  const href = end === -1 ? undefined : safeHref(text.slice(close + 2, end))
  if (end === -1 || href === undefined) return undefined
  return { node: { kind: 'link', href, children: parseInline(text.slice(index + 1, close)) }, next: end + 1 }
}

function autoLink(text: string, index: number): InlineResult | undefined {
  if (text[index] !== '<') return undefined
  const match = /^<(https?:\/\/[^>\s]+)>/.exec(text.slice(index))
  if (match?.[1] === undefined) return undefined
  return { node: { kind: 'link', href: match[1], children: [{ kind: 'text', text: match[1] }] }, next: index + match[0].length }
}

function specialInline(text: string, index: number): InlineResult | undefined {
  return escaped(text, index) ?? codeSpan(text, index) ?? emphasis(text, index) ?? link(text, index) ?? autoLink(text, index)
}

function parseInline(text: string): MdInline[] {
  const out: MdInline[] = []
  let buffer = ''
  let index = 0
  const flush = (): void => { if (buffer !== '') { out.push({ kind: 'text', text: buffer }); buffer = '' } }
  while (index < text.length) {
    const char = text[index] ?? ''
    if (char === '\n') { flush(); out.push({ kind: 'break' }); index += 1; continue }
    const matched = specialInline(text, index)
    if (matched !== undefined) { flush(); out.push(matched.node); index = matched.next; continue }
    buffer += char
    index += 1
  }
  flush()
  return out
}

export function parseInlineMarkdown(text: string): MdInline[] {
  return parseInline(text)
}

export function looksLikeMarkdown(text: string): boolean {
  if (text.trim() === '') return false
  if (/^\s{0,3}(?:#{1,6}\s|\u0060{3,}|~{3,}|>\s|[-*+]\s|\d+[.)]\s)/m.test(text)) return true
  if (/\*\*[^*]+\*\*|\[[^\]]+\]\((?:https?:|\/|#)/.test(text)) return true
  if (/\u0060[^\u0060\n]+\u0060/.test(text)) return true
  return text.includes('|') && /\|\s*:?-{2,}/.test(text)
}
