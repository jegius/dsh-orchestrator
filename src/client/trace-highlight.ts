/** Lightweight IDEA-style syntax highlighter for trace code blocks (no dependencies; pure). */
export type TraceTokenKind = 'plain' | 'kw' | 'str' | 'num' | 'com' | 'fn' | 'key' | 'type' | 'tag' | 'attr' | 'ann' | 'op' | 'punc'
export type TraceLanguage = 'ts' | 'js' | 'json' | 'bash' | 'python' | 'html' | 'css' | 'md' | 'text' | 'go' | 'java' | 'c' | 'cpp' | 'csharp' | 'rust' | 'ruby' | 'php' | 'sql' | 'yaml' | 'toml' | 'xml' | 'kotlin' | 'swift' | 'scala' | 'dockerfile' | 'makefile'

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
  go: 'go', java: 'java', c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', hh: 'cpp', cs: 'csharp', rs: 'rust', rb: 'ruby', php: 'php', sql: 'sql',
  yaml: 'yaml', yml: 'yaml', toml: 'toml', xml: 'xml', kt: 'kotlin', kts: 'kotlin', swift: 'swift', scala: 'scala', gradle: 'java', groovy: 'java', ini: 'toml', conf: 'toml', env: 'toml',
}
const LANGUAGE_ALIASES: Record<string, TraceLanguage> = {
  typescript: 'ts', javascript: 'js', shell: 'bash', sh: 'bash', zsh: 'bash', py: 'python', jsonc: 'json', markdown: 'md', plaintext: 'text', txt: 'text', text: 'text',
  golang: 'go', 'c++': 'cpp', cplusplus: 'cpp', 'c#': 'csharp', cs: 'csharp', rust: 'rust', rs: 'rust', ruby: 'ruby', rb: 'ruby', php: 'php', sql: 'sql', yaml: 'yaml', yml: 'yaml',
  toml: 'toml', xml: 'xml', kotlin: 'kotlin', kt: 'kotlin', swift: 'swift', scala: 'scala', docker: 'dockerfile', dockerfile: 'dockerfile', make: 'makefile', makefile: 'makefile', groovy: 'java',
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

const SQL_PATTERN = /(--[^\n]*|\/\*[\s\S]*?\*\/)|('(?:''|[^'])*'|"(?:\\.|[^"\\])*")|((?!))|(\b\d[\d_]*(?:\.\d+)?\b)|((?!))|([A-Za-z_][\w$]*)|(<=|>=|<>|!=|::|\|\||[-+*\/%=<>!&|^~?:;,.(){}[\]])/g
const YAML_PATTERN = /(#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:''|[^'])*')|((?!))|(\b\d[\d_]*(?:\.\d+)?\b)|((?!))|([A-Za-z_][\w.-]*)|(:|[-+*\/%=<>!&|^~?:;,.(){}[\]])/g
const TOML_PATTERN = /(#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:''|[^'])*')|((?!))|(\b\d[\d_]*(?:\.\d+)?\b)|((?!))|([A-Za-z_][\w.-]*)|(=|[-+*\/%=<>!&|^~?:;,.(){}[\]])/g
const CLIKE_KEYWORDS = new Set([...JS_KEYWORDS, 'func', 'package', 'defer', 'go', 'chan', 'map', 'range', 'select', 'struct', 'fallthrough', 'int', 'long', 'short', 'double', 'float', 'char', 'byte', 'boolean', 'bool', 'unsigned', 'signed', 'size_t', 'auto', 'namespace', 'using', 'template', 'typename', 'virtual', 'override', 'final', 'abstract', 'implements', 'extends', 'internal', 'open', 'suspend', 'data', 'sealed', 'companion', 'when', 'is', 'as', 'fun', 'val', 'object', 'init', 'deinit', 'guard', 'protocol', 'extension', 'throw', 'throws', 'try', 'catch', 'finally', 'fn', 'let', 'mut', 'pub', 'impl', 'trait', 'use', 'mod', 'match', 'loop', 'Some', 'None', 'Ok', 'Err', 'self', 'Self', 'move', 'where', 'echo', 'require', 'require_once', 'include', 'foreach', 'clone', 'array', 'constructor', 'def', 'end', 'record', 'yield', 'async', 'await', 'static', 'readonly', 'void'])
const RUBY_KEYWORDS = new Set(['def', 'end', 'class', 'module', 'require', 'require_relative', 'do', 'if', 'elsif', 'else', 'unless', 'while', 'until', 'for', 'in', 'return', 'yield', 'self', 'nil', 'true', 'false', 'attr_accessor', 'attr_reader', 'attr_writer', 'begin', 'rescue', 'ensure', 'raise', 'puts', 'print', 'new', 'then', 'case', 'when', 'and', 'or', 'not', 'include', 'extend', 'lambda', 'proc', 'super', 'break', 'next', 'redo', 'retry'])
const SQL_KEYWORDS = new Set(['SELECT', 'FROM', 'WHERE', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'OUTER', 'FULL', 'CROSS', 'ON', 'GROUP', 'BY', 'ORDER', 'LIMIT', 'OFFSET', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'CREATE', 'TABLE', 'INDEX', 'VIEW', 'ALTER', 'DROP', 'WITH', 'AS', 'AND', 'OR', 'NOT', 'NULL', 'IS', 'IN', 'EXISTS', 'HAVING', 'DISTINCT', 'UNION', 'ALL', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'PRIMARY', 'KEY', 'FOREIGN', 'REFERENCES', 'DEFAULT', 'CONSTRAINT', 'EXPLAIN', 'ANALYZE', 'BETWEEN', 'LIKE', 'RETURNING', 'CASCADE', 'BEGIN', 'COMMIT', 'ROLLBACK', 'TRANSACTION', 'PRAGMA', 'ASC', 'DESC', 'COUNT', 'SUM', 'AVG', 'MIN', 'MAX'])
const SQL_TYPES = new Set(['INTEGER', 'INT', 'BIGINT', 'SMALLINT', 'TEXT', 'VARCHAR', 'CHAR', 'BOOLEAN', 'BOOL', 'TIMESTAMP', 'DATE', 'TIME', 'JSON', 'JSONB', 'UUID', 'SERIAL', 'BIGSERIAL', 'NUMERIC', 'DECIMAL', 'REAL', 'DOUBLE', 'BLOB', 'BYTEA'])
const YAML_KEYWORDS = new Set(['true', 'false', 'null', 'yes', 'no', 'on', 'off'])
const DOCKER_KEYWORDS = new Set(['FROM', 'RUN', 'CMD', 'COPY', 'ADD', 'ENV', 'ARG', 'WORKDIR', 'EXPOSE', 'ENTRYPOINT', 'USER', 'VOLUME', 'HEALTHCHECK', 'SHELL', 'LABEL', 'ONBUILD', 'STOPSIGNAL', 'MAINTAINER', 'AS'])
const MAKE_KEYWORDS = new Set([...BASH_KEYWORDS, 'include', 'define', 'endef', 'ifeq', 'ifneq', 'ifdef', 'ifndef', 'else', 'endif', 'export', 'unexport', 'override', 'PHONY', 'all', 'clean', 'test', 'build', 'install', 'run'])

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

function isXmlLike(trimmed: string): boolean {
  return /<\/?[A-Za-z][\w:.-]*(?:\s[^>]*)?>/.test(trimmed) && /<\/[A-Za-z][\w:.-]*>/.test(trimmed)
}

function isJsonLike(trimmed: string): boolean {
  return (trimmed.startsWith('{') || trimmed.startsWith('[')) && isJson(trimmed)
}

function isJsLike(trimmed: string): boolean {
  return JS_WORDS.test(trimmed) || trimmed.includes('=>')
}

function isCssLike(trimmed: string): boolean {
  return /[.#]?[A-Za-z][\w-]*\s*\{[^{}]*[a-z-]+\s*:[^{}]*;?[^{}]*\}/.test(trimmed) || (/\{\s*[a-z-]+\s*:/.test(trimmed) && !trimmed.includes(';'))
}

function isSqlLike(trimmed: string): boolean {
  return /^\s*(?:SELECT|WITH|INSERT\s+INTO|UPDATE\s+\w|DELETE\s+FROM|CREATE\s+(?:TABLE|INDEX|VIEW)|ALTER\s+TABLE|DROP\s+TABLE|EXPLAIN|PRAGMA)\b/im.test(trimmed) && /\b(?:FROM|INTO|SET|TABLE|VALUES|WHERE|JOIN|INDEX)\b/i.test(trimmed)
}

function isDockerLike(trimmed: string): boolean {
  return /^\s*FROM\s+\S+/m.test(trimmed) && /^\s*(?:RUN|CMD|COPY|WORKDIR|ENTRYPOINT)\b/m.test(trimmed)
}

function isMakeLike(trimmed: string): boolean {
  return /^[A-Za-z0-9_.-]+:\s*(?:[A-Za-z0-9_.-]+)?\s*$/m.test(trimmed) && /^\t/m.test(trimmed)
}

function isTomlLike(trimmed: string): boolean {
  return /^\s*\[[A-Za-z0-9_.-]+\]\s*$/m.test(trimmed) && /^\s*[A-Za-z0-9_.-]+\s*=/m.test(trimmed)
}

function isYamlLike(trimmed: string): boolean {
  return /^[A-Za-z_][\w.-]*:\s+\S/m.test(trimmed) && !/[{};]/.test(trimmed)
}

function isGoLike(trimmed: string): boolean {
  return /^\s*package\s+[a-z]\w*/m.test(trimmed) || /\bfunc\s+(?:\([^)]*\)\s*)?\w+\s*\(/.test(trimmed)
}

function isRustLike(trimmed: string): boolean {
  return /\bfn\s+\w+\s*\(/.test(trimmed) || /\blet\s+mut\b/.test(trimmed) || /^\s*use\s+[\w:]+;/m.test(trimmed)
}

function isJavaLike(trimmed: string): boolean {
  return /\b(?:public|private|protected)\s+(?:static\s+)?(?:final\s+)?(?:class|interface|record|enum)\b/.test(trimmed) || /^\s*(?:package\s+[\w.]+;|using\s+System\b)/m.test(trimmed) || /\bpublic\s+static\s+void\s+main\b/.test(trimmed)
}

function isCLikeSource(trimmed: string): boolean {
  return /^\s*#include\s*[<"]/m.test(trimmed)
}

function isRubyLike(trimmed: string): boolean {
  return /^\s*(?:def|class|module)\s+\w+[!?=]?/m.test(trimmed) && /\bend\b/m.test(trimmed)
}

function detectConfigLike(trimmed: string): TraceLanguage | undefined {
  if (isJsonLike(trimmed)) return 'json'
  if (isDockerLike(trimmed)) return 'dockerfile'
  if (isMakeLike(trimmed)) return 'makefile'
  if (isSqlLike(trimmed)) return 'sql'
  if (isTomlLike(trimmed)) return 'toml'
  if (isYamlLike(trimmed)) return 'yaml'
  if (isHtmlLike(trimmed)) return 'html'
  return isXmlLike(trimmed) ? 'xml' : undefined
}

function detectCodeLike(trimmed: string): TraceLanguage | undefined {
  if (isGoLike(trimmed)) return 'go'
  if (isRustLike(trimmed)) return 'rust'
  if (isJavaLike(trimmed)) return 'java'
  if (isCLikeSource(trimmed)) return 'c'
  if (isBashLike(trimmed)) return 'bash'
  if (isRubyLike(trimmed)) return 'ruby'
  if (isPythonLike(trimmed)) return 'python'
  if (isJsLike(trimmed)) return 'ts'
  return isCssLike(trimmed) ? 'css' : undefined
}

function detectBySyntax(trimmed: string): TraceLanguage {
  return detectConfigLike(trimmed) ?? detectCodeLike(trimmed) ?? 'text'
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

const PATTERNS: Partial<Record<TraceLanguage, RegExp>> = {
  json: JSON_PATTERN, bash: SHELL_PATTERN, python: SHELL_PATTERN, ruby: SHELL_PATTERN, dockerfile: SHELL_PATTERN, makefile: SHELL_PATTERN,
  html: HTML_PATTERN, xml: HTML_PATTERN, sql: SQL_PATTERN, yaml: YAML_PATTERN, toml: TOML_PATTERN,
}
const KEYWORD_SETS: Partial<Record<TraceLanguage, ReadonlySet<string>>> = {
  bash: BASH_KEYWORDS, python: PY_KEYWORDS, ruby: RUBY_KEYWORDS, sql: SQL_KEYWORDS, yaml: YAML_KEYWORDS, toml: YAML_KEYWORDS, json: YAML_KEYWORDS,
  dockerfile: DOCKER_KEYWORDS, makefile: MAKE_KEYWORDS, html: JS_KEYWORDS, xml: JS_KEYWORDS, css: JS_KEYWORDS, md: JS_KEYWORDS, text: JS_KEYWORDS,
}

function patternFor(language: TraceLanguage): RegExp {
  return PATTERNS[language] ?? JS_PATTERN
}

function nextNonSpace(text: string, from: number): string {
  let index = from
  while (index < text.length && /\s/.test(text[index] ?? '')) index += 1
  return text[index] ?? ''
}

function keywordSet(language: TraceLanguage): ReadonlySet<string> {
  return KEYWORD_SETS[language] ?? CLIKE_KEYWORDS
}

function isKeyPosition(language: TraceLanguage, next: string): boolean {
  return (language === 'yaml' && next === ':') || (language === 'toml' && next === '=') || (language === 'makefile' && next === ':')
}

function isKeyword(name: string, language: TraceLanguage, keywords: ReadonlySet<string>): boolean {
  return keywords.has(name) || (language === 'sql' && keywords.has(name.toUpperCase()))
}

function identKind(name: string, language: TraceLanguage, next: string): TraceTokenKind {
  if (isKeyPosition(language, next)) return 'key'
  const keywords = keywordSet(language)
  if (isKeyword(name, language, keywords)) return 'kw'
  if (language === 'sql' && SQL_TYPES.has(name.toUpperCase())) return 'type'
  if (language === 'json') return 'plain'
  if (next === '(') return 'fn'
  return BUILTIN_TYPES.has(name) || /^[A-Z][A-Za-z0-9_]*$/.test(name) ? 'type' : 'plain'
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
