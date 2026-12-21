/** Lightweight IDEA-style syntax highlighter for trace code blocks (no dependencies; pure). */
export type TraceTokenKind = 'plain' | 'kw' | 'str' | 'num' | 'com' | 'fn' | 'key' | 'type' | 'tag' | 'attr' | 'ann' | 'op' | 'punc'
export type TraceLanguage = 'ts' | 'js' | 'json' | 'bash' | 'python' | 'html' | 'css' | 'md' | 'text'

export interface TraceToken {
  kind: TraceTokenKind
  text: string
}

export interface KeyedTraceToken extends TraceToken {
  key: string
}

const JS_KEYWORDS = new Set(['as', 'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'from', 'function', 'if', 'implements', 'import', 'in', 'instanceof', 'interface', 'let', 'new', 'null', 'of', 'private', 'protected', 'public', 'readonly', 'return', 'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'type', 'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield'])
const PY_KEYWORDS = new Set(['and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del', 'elif', 'else', 'except', 'False', 'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'None', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'True', 'try', 'while', 'with', 'yield'])
const BASH_KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'fi', 'for', 'in', 'do', 'done', 'while', 'until', 'case', 'esac', 'function', 'export', 'local', 'return', 'exit', 'set', 'unset', 'source', 'echo', 'cd', 'ls', 'cat', 'grep', 'rg', 'find', 'sed', 'awk', 'node', 'npm', 'pnpm', 'npx', 'git', 'curl', 'head', 'tail', 'sort', 'uniq', 'wc', 'mkdir', 'rm', 'cp', 'mv', 'touch', 'chmod', 'test', 'true', 'false'])
const BUILTIN_TYPES = new Set(['string', 'number', 'boolean', 'bigint', 'symbol', 'unknown', 'never', 'any', 'object', 'Record', 'Array', 'Promise', 'Map', 'Set', 'ReadonlyArray', 'Date', 'Error', 'RegExp', 'Partial', 'Required', 'Pick', 'Omit', 'Exclude', 'Extract', 'ReturnType', 'Parameters'])
const EXTENSION_LANGUAGES: Record<string, TraceLanguage> = {
  ts: 'ts', tsx: 'ts', mts: 'ts', cts: 'ts', js: 'js', jsx: 'js', mjs: 'js', cjs: 'js', json: 'json', jsonc: 'json',
  sh: 'bash', bash: 'bash', zsh: 'bash', py: 'python', html: 'html', htm: 'html', svg: 'html', css: 'css', scss: 'css', md: 'md', markdown: 'md', mdx: 'md',
}
const LANGUAGE_ALIASES: Record<string, TraceLanguage> = {
  typescript: 'ts', javascript: 'js', shell: 'bash', sh: 'bash', zsh: 'bash', py: 'python', jsonc: 'json', markdown: 'md', plaintext: 'text', txt: 'text', text: 'text',
}
const MULTI_OPS = new Set(['=>', '===', '!==', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '+=', '-=', '*=', '/='])
const SINGLE_OP = /^[-+*/%=<>!&|^~?:]$/
const BASH_COMMAND = /^(?:\$\s+)?(?:rg|grep|git|npm|pnpm|node|npx|ls|cd|cat|find|sed|awk|curl|mkdir|rm|cp|mv)\b/
const PYTHON_START = /^(?:def |class |from \w+ import |import \w+)/
const HTML_TAGS = /<\/(?:div|span|section|main|p|h[1-6]|button|html|body)>/
const JS_WORDS = /\b(?:const|let|function|interface|type|import|export|return)\b/

const JS_PATTERN = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\u0060(?:\\.|[^\u0060\\])*\u0060)|((?!))|(\b0x[\da-fA-F]+\b|\b\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?\b)|(@[A-Za-z_]\w*)|([A-Za-z_$][\w$]*)|(=>|===|!==|==|!=|<=|>=|&&|\|\||\?\?|\?\.|\+=|-=|\*=|\/=|[-+*\/%=<>!&|^~?:;,.(){}[\]])/g
const SHELL_PATTERN = /(#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|((?!))|(\b0x[\da-fA-F]+\b|\b\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?\b)|(@[A-Za-z_]\w*)|([A-Za-z_$][\w$]*)|(=>|===|!==|==|!=|<=|>=|&&|\|\||\?\?|\?\.|\+=|-=|\*=|\/=|[-+*\/%=<>!&|^~?:;,.(){}[\]])/g
const JSON_PATTERN = /((?!))|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|((?!))|(\b0x[\da-fA-F]+\b|\b\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?\b)|(@[A-Za-z_]\w*)|([A-Za-z_$][\w$]*)|(=>|===|!==|==|!=|<=|>=|&&|\|\||\?\?|\?\.|\+=|-=|\*=|\/=|[-+*\/%=<>!&|^~?:;,.(){}[\]])/g
const HTML_PATTERN = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\u0060(?:\\.|[^\u0060\\])*\u0060)|(<\/?[A-Za-z][\w-]*)|(\b0x[\da-fA-F]+\b|\b\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?\b)|(@[A-Za-z_]\w*)|([A-Za-z_$][\w$]*)|(=>|===|!==|==|!=|<=|>=|&&|\|\||\?\?|\?\.|\+=|-=|\*=|\/=|[-+*\/%=<>!&|^~?:;,.(){}[\]])/g

function languageFromExtension(extension: string): TraceLanguage | undefined {
  return EXTENSION_LANGUAGES[extension]
}

export function languageFromPath(path: string): TraceLanguage | undefined {
  const clean = path.trim().split(/[?#]/)[0] ?? ''
  const match = /\.([A-Za-z0-9]+)$/.exec(clean)
  return match?.[1] === undefined ? undefined : languageFromExtension(match[1].toLowerCase())
}

export function normaliseLanguage(raw: string | undefined): TraceLanguage | undefined {
  if (raw === undefined) return undefined
  const value = raw.trim().toLowerCase()
  if (value === '') return undefined
  return LANGUAGE_ALIASES[value] ?? languageFromExtension(value)
}

function isBashLike(trimmed: string): boolean {
  return trimmed.startsWith('#!') || BASH_COMMAND.test(trimmed)
}

function isPythonLike(trimmed: string): boolean {
  return PYTHON_START.test(trimmed) || (/:\s*$/m.test(trimmed) && /\bdef\b/.test(trimmed))
}

function isHtmlLike(trimmed: string): boolean {
  return /<\/?[A-Za-z][\w-]*(?:\s|>)/.test(trimmed) && HTML_TAGS.test(trimmed)
}

function isJsonLike(trimmed: string): boolean {
  return (trimmed.startsWith('{') || trimmed.startsWith('[')) && isJson(trimmed)
}

function isJsLike(trimmed: string): boolean {
  return JS_WORDS.test(trimmed) || trimmed.includes('=>')
}

function isCssLike(trimmed: string): boolean {
  return /\{\s*[a-z-]+\s*:/.test(trimmed) && !trimmed.includes(';')
}

function detectBySyntax(trimmed: string): TraceLanguage {
  if (isJsonLike(trimmed)) return 'json'
  if (isBashLike(trimmed)) return 'bash'
  if (isPythonLike(trimmed)) return 'python'
  if (isHtmlLike(trimmed)) return 'html'
  if (isJsLike(trimmed)) return 'ts'
  return isCssLike(trimmed) ? 'css' : 'text'
}

export function detectLanguage(text: string, hint?: string): TraceLanguage {
  const hinted = normaliseLanguage(hint)
  if (hinted !== undefined && hinted !== 'text') return hinted
  const trimmed = text.trim()
  return trimmed === '' ? 'text' : detectBySyntax(trimmed)
}

export function isJson(text: string): boolean {
  try {
    JSON.parse(text)
    return true
  } catch {
    return false
  }
}

export function prettyJson(text: string): string | undefined {
  if (!isJson(text)) return undefined
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return undefined
  }
}

function patternFor(language: TraceLanguage): RegExp {
  if (language === 'json') return JSON_PATTERN
  if (language === 'bash' || language === 'python') return SHELL_PATTERN
  if (language === 'html') return HTML_PATTERN
  return JS_PATTERN
}

function nextNonSpace(text: string, from: number): string {
  let index = from
  while (index < text.length && /\s/.test(text[index] ?? '')) index += 1
  return text[index] ?? ''
}

function keywordSet(language: TraceLanguage): Set<string> {
  if (language === 'bash') return BASH_KEYWORDS
  if (language === 'python') return PY_KEYWORDS
  return JS_KEYWORDS
}

function identKind(name: string, language: TraceLanguage, next: string): TraceTokenKind {
  if (keywordSet(language).has(name)) return 'kw'
  if (language === 'json') return 'plain'
  if (next === '(') return 'fn'
  if (BUILTIN_TYPES.has(name) || /^[A-Z][A-Za-z0-9_]*$/.test(name)) return 'type'
  return 'plain'
}

function opKind(op: string): TraceTokenKind {
  return MULTI_OPS.has(op) || SINGLE_OP.test(op) ? 'op' : 'punc'
}

function classifyMatch(match: RegExpExecArray, text: string, language: TraceLanguage, last: number): TraceToken {
  const full = match[0]
  if (match[1] !== undefined) return { kind: 'com', text: full }
  if (match[2] !== undefined) return { kind: language === 'json' && nextNonSpace(text, last) === ':' ? 'key' : 'str', text: full }
  if (match[3] !== undefined) return { kind: 'tag', text: full }
  if (match[4] !== undefined) return { kind: 'num', text: full }
  if (match[5] !== undefined) return { kind: 'ann', text: full }
  if (match[6] !== undefined) return { kind: identKind(full, language, nextNonSpace(text, last)), text: full }
  return { kind: opKind(full), text: full }
}

/** Tokenise code for IDEA-style highlighting. Whitespace/newlines are preserved as plain tokens. */
export function highlightCode(text: string, language: TraceLanguage): TraceToken[] {
  if (language === 'text' || language === 'md') return [{ kind: 'plain', text }]
  const tokens: TraceToken[] = []
  const matcher = patternFor(language)
  matcher.lastIndex = 0
  let last = 0
  let match: RegExpExecArray | null
  while ((match = matcher.exec(text)) !== null) {
    if (match.index > last) tokens.push({ kind: 'plain', text: text.slice(last, match.index) })
    last = matcher.lastIndex
    tokens.push(classifyMatch(match, text, language, last))
  }
  if (last < text.length) tokens.push({ kind: 'plain', text: text.slice(last) })
  return tokens
}

/** Stable React keys for tokens without array indices (the same token text may repeat). */
export function keyedTokens(tokens: readonly TraceToken[]): KeyedTraceToken[] {
  const counts = new Map<string, number>()
  return tokens.map(token => {
    const base = token.kind + ':' + token.text
    const count = counts.get(base) ?? 0
    counts.set(base, count + 1)
    return { ...token, key: base + '#' + String(count) }
  })
}
