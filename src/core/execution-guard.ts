/**
 * Design-stage execution policy (planning, analysis, architecture, lead review).
 *
 * These stages work on paper: no code execution, prototypes, brute-force oracles, tests or verification loops.
 * Bash is allowed for read-only inspection and for writing docs ONLY inside the allowed write scopes (mkdir/touch,
 * shell redirection/heredoc, tee, sed -i); writes outside the scopes (src/, /tmp, ...) and code execution are blocked.
 * Enforced on live traces by host/role-guard.ts.
 */
import { DESIGN_ONLY_STAGES } from './competencies.ts'
import type { AgentTraceEvent } from './agent-trace.ts'
import { awkViolation, findViolation } from './execution-find.ts'

const TICK = String.fromCodePoint(96)
const READ_ONLY_COMMANDS: ReadonlySet<string> = new Set([
  'cd', 'ls', 'cat', 'head', 'tail', 'grep', 'rg', 'find', 'wc', 'sort', 'uniq', 'cut', 'tr', 'jq', 'diff', 'stat',
  'file', 'pwd', 'echo', 'printf', 'test', '[', 'true', 'false', 'date', 'tree', 'du', 'df', 'basename', 'dirname',
  'realpath', 'readlink', 'which', 'type', 'uname', 'whoami', 'hostname', 'sed', 'git', 'awk', 'nl', 'column', 'tac',
  'rev', 'comm', 'cmp', 'md5', 'shasum', 'sha256sum',
])
const SCOPED_WRITE_COMMANDS: ReadonlySet<string> = new Set(['mkdir', 'touch'])
const VERSION_PROBE_BASES: ReadonlySet<string> = new Set(['node', 'npm', 'pnpm', 'yarn', 'npx', 'python', 'python3', 'tsx', 'deno', 'bun', 'bash', 'sh', 'zsh'])
const GIT_ALLOWED: ReadonlySet<string> = new Set([
  'status', 'diff', 'log', 'show', 'rev-parse', 'ls-files', 'grep', 'blame', 'describe', 'cat-file', 'show-ref', 'rev-list',
])
const GIT_BLOCKED: ReadonlySet<string> = new Set([
  'add', 'commit', 'push', 'pull', 'fetch', 'checkout', 'switch', 'restore', 'reset', 'clean', 'merge', 'rebase',
  'cherry-pick', 'stash', 'apply', 'am', 'rm', 'mv', 'init', 'clone', 'config', 'tag', 'branch', 'remote', 'submodule', 'worktree',
])
const RUN_CODE_TOOLS: ReadonlySet<string> = new Set(['run_code', 'run_js', 'execute_code'])

/** Remove heredoc bodies (their text is file content, not shell commands); keeps the opening line and trailing lines. */
function stripHeredocBodies(command: string): string {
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

/** Drop fd duplications like 2>&1 / 1>&2: they only route streams and write no files. */
function stripFdDuplications(command: string): string {
  return command.replace(/\d*>&\d+/g, '')
}

function stripSingleQuoted(command: string): string {
  return command.replace(/'[^']*'/g, "''")
}

/** Split on unquoted &&, ||, ;, | and newlines; quoted strings stay in one segment. */
function commandSegments(command: string): string[] {
  const segments = command.match(/(?:[^'"|;&\n]|'[^']*'|"(?:\\.|[^"\\])*")+/g) ?? []
  return segments.map(part => part.trim()).filter(part => part !== '')
}

function shellTokens(segment: string): string[] {
  const raw = segment.match(/(?:[^\s'"]+|'[^']*'|"(?:\\.|[^"\\])*")+/g) ?? []
  return raw.map(token => token.replace(/^['"]|['"]$/g, ''))
}

function stripEnvPrefixes(segment: string): string {
  let rest = segment.trim()
  while (/^[A-Za-z_][A-Za-z0-9_]*=\S*\s+/.test(rest)) rest = rest.replace(/^[A-Za-z_][A-Za-z0-9_]*=\S*\s+/, '')
  return rest
}

function cleanTarget(raw: string): string {
  return raw.trim().replace(/^['"]|['"]$/g, '').replace(/^\.\//, '').replace(/\/+$/, '')
}

function isInsideAllowedScope(target: string, scopes: readonly string[]): boolean {
  const clean = cleanTarget(target)
  if (clean === '' || clean.startsWith('/') || clean.split('/').includes('..')) return false
  return scopes.some(scope => {
    const base = scope.replace(/\/+$/, '')
    if (base === '' || base.includes('*')) return false
    return clean === base || clean.startsWith(base + '/') || base.startsWith(clean + '/')
  })
}

function scopeHint(scopes: readonly string[]): string {
  return scopes.length === 0 ? '(none configured at this stage)' : '(' + scopes.join(', ') + ')'
}

/** Path operands for mkdir/touch/tee (skip flags, --, and mkdir -m/--mode values). */
function scopedPathArgs(args: readonly string[]): string[] {
  const paths: string[] = []
  let skipNext = false
  for (const arg of args) {
    if (skipNext) { skipNext = false; continue }
    if (arg === '--') continue
    if (arg === '-m' || arg === '--mode') { skipNext = true; continue }
    if (arg.startsWith('-')) continue
    paths.push(arg)
  }
  return paths
}

function scopedWriteViolation(base: string, paths: readonly string[], scopes: readonly string[]): string | undefined {
  if (scopes.length === 0) return base + ' is only allowed for paths inside the allowed write scopes (none configured at this stage)'
  if (paths.length === 0) return base + ' needs a target path inside the allowed write scopes ' + scopeHint(scopes)
  const bad = paths.find(path => !isInsideAllowedScope(path, scopes))
  return bad === undefined ? undefined : base + ' target "' + bad + '" is outside the allowed write scopes ' + scopeHint(scopes)
}

function teeViolation(args: readonly string[], scopes: readonly string[]): string | undefined {
  const paths = scopedPathArgs(args)
  if (scopes.length === 0) return 'shell redirection/tee writes outside the allowed write scopes (none configured at this stage)'
  if (paths.length === 0) return 'tee needs a target path inside the allowed write scopes ' + scopeHint(scopes)
  const bad = paths.find(path => !isInsideAllowedScope(path, scopes))
  return bad === undefined ? undefined : 'shell redirection/tee writes outside the allowed write scopes: ' + bad + ' ' + scopeHint(scopes)
}

interface Redirect {
  target: string
}

function readQuotedTarget(command: string, start: number, quote: string): { target: string; end: number } {
  let cursor = start + 1
  let target = ''
  while (cursor < command.length && command[cursor] !== quote) {
    if (command[cursor] === '\\' && quote === '"' && cursor + 1 < command.length) { target += command[cursor + 1] ?? ''; cursor += 2; continue }
    target += command[cursor] ?? ''
    cursor += 1
  }
  return { target, end: cursor + 1 }
}

function readRedirectTarget(command: string, start: number): { target: string; end: number } {
  let index = start
  while (index < command.length && /\s/.test(command[index] ?? '')) index += 1
  const quote = command[index]
  if (quote === '"' || quote === "'") return readQuotedTarget(command, index, quote)
  let cursor = index
  while (cursor < command.length && !/[\s;|&<>]/.test(command[cursor] ?? '')) cursor += 1
  return { target: command.slice(index, cursor), end: cursor }
}

/** Quote-aware shell redirection targets (heredoc bodies must already be stripped). */
function redirectionTargets(command: string): Redirect[] {
  const out: Redirect[] = []
  const matcher = /'(?:[^']*)'|"(?:\\.|[^"\\])*"|&>|>>|>|[\s\S]/g
  let match: RegExpExecArray | null
  while ((match = matcher.exec(command)) !== null) {
    const token = match[0]
    if (token !== '>' && token !== '>>' && token !== '&>') continue
    const parsed = readRedirectTarget(command, match.index + token.length)
    if (parsed.target !== '' && parsed.target !== '/dev/null' && !parsed.target.startsWith('&')) out.push({ target: parsed.target })
    matcher.lastIndex = Math.max(matcher.lastIndex, parsed.end)
  }
  return out
}

function redirectionViolation(command: string, scopes: readonly string[]): string | undefined {
  for (const redirect of redirectionTargets(command)) {
    if (isInsideAllowedScope(redirect.target, scopes)) continue
    return 'shell redirection writes outside the allowed write scopes: ' + redirect.target + ' ' + scopeHint(scopes)
  }
  return undefined
}

/** Path-like operands of sed -i (doc paths); scripts like s/a/b/ are ignored. */
function sedDocTargets(args: readonly string[]): string[] {
  return args.filter(arg => !arg.startsWith('-') && (arg.startsWith('docs/') || arg.startsWith('notes/') || /\.(?:md|txt|adoc|rst)$/.test(arg)))
}

function sedViolation(args: readonly string[], scopes: readonly string[]): string | undefined {
  const inPlace = args.some(arg => arg === '-i' || arg === '--in-place' || arg.startsWith('-i') || arg.startsWith('--in-place'))
  if (!inPlace) return undefined
  const targets = sedDocTargets(args)
  if (targets.length === 0) return 'sed -i needs a doc path inside the allowed write scopes ' + scopeHint(scopes)
  const bad = targets.find(path => !isInsideAllowedScope(path, scopes))
  return bad === undefined ? undefined : 'sed -i target "' + bad + '" is outside the allowed write scopes ' + scopeHint(scopes)
}

function isStrictlyInsideScope(target: string, scopes: readonly string[]): boolean {
  const clean = cleanTarget(target)
  if (clean === '' || clean.startsWith('/') || clean.split('/').includes('..')) return false
  return scopes.some(scope => {
    const base = scope.replace(/\/+$/, '')
    return base !== '' && !base.includes('*') && clean.startsWith(base + '/')
  })
}

/** cp/mv/rm are allowed only for doc paths inside the allowed write scopes (cp: destination must be inside). */
function scopedFileOpViolation(base: string, args: readonly string[], scopes: readonly string[]): string | undefined {
  const paths = scopedPathArgs(args)
  if (paths.length === 0) return base + ' needs a doc path inside the allowed write scopes ' + scopeHint(scopes)
  const check = (path: string): boolean => base === 'cp' ? isInsideAllowedScope(path, scopes) : base === 'rm' ? isStrictlyInsideScope(path, scopes) : isInsideAllowedScope(path, scopes)
  const checked = base === 'cp' ? paths.slice(-1) : paths
  const bad = checked.find(path => !check(path))
  return bad === undefined ? undefined : base + ' target "' + bad + '" is outside the allowed write scopes ' + scopeHint(scopes)
}

function gitViolation(args: readonly string[]): string | undefined {
  if (args.some(arg => GIT_BLOCKED.has(arg))) return 'git write/mutating command'
  if (args.some(arg => GIT_ALLOWED.has(arg))) return undefined
  return 'unrecognized git command'
}

function isRoutedCommand(base: string): boolean {
  return READ_ONLY_COMMANDS.has(base) || base === 'tee' || base === 'cp' || base === 'mv' || base === 'rm'
}

function commandSpecificViolation(base: string, args: readonly string[], segment: string, scopes: readonly string[]): string | undefined {
  if (base === 'awk') return awkViolation(segment)
  if (base === 'sed') return sedViolation(args, scopes)
  if (base === 'find') return findViolation(args)
  if (base === 'tee') return teeViolation(args, scopes)
  if (base === 'cp' || base === 'mv' || base === 'rm') return scopedFileOpViolation(base, args, scopes)
  return base === 'git' ? gitViolation(args) : undefined
}

/** Read-only environment probe: tool --version / -v / -V only; never -e, a script file or a subcommand. */
function isVersionProbe(base: string, args: readonly string[]): boolean {
  if (args.length === 0) return false
  if (!VERSION_PROBE_BASES.has(base)) return base === 'command' && args.length === 2 && args[0] === '-v'
  return args.every(arg => arg === '-v' || arg === '--version' || arg === '-V')
}

function readOnlyToolViolation(segment: string, allowedScopes: readonly string[]): string | undefined {
  const rest = stripEnvPrefixes(segment)
  const tokens = shellTokens(rest)
  const token = tokens[0] ?? ''
  if (token === '') return undefined
  const base = token.split('/').pop() ?? token
  const args = tokens.slice(1)
  if (SCOPED_WRITE_COMMANDS.has(base)) return scopedWriteViolation(base, scopedPathArgs(args), allowedScopes)
  if (isVersionProbe(base, args)) return undefined
  if (!isRoutedCommand(base)) return 'command "' + base + '" is not in the read-only allowlist (inspection and scoped doc writes only; code execution/tests are blocked)'
  return commandSpecificViolation(base, args, rest, allowedScopes)
}

/** Return a violation reason when a bash command is not allowed; undefined for read-only inspection and scoped doc writes. */
export function bashViolation(command: string, allowedScopes?: readonly string[]): string | undefined {
  const scopes = [...(allowedScopes ?? [])]
  const inspectable = stripFdDuplications(stripHeredocBodies(command)).trim()
  if (inspectable === '') return 'empty bash command'
  if (stripSingleQuoted(inspectable).includes('$(') || stripSingleQuoted(inspectable).includes(TICK)) return 'shell command substitution executes code'
  const redirect = redirectionViolation(inspectable, scopes)
  if (redirect !== undefined) return redirect
  for (const segment of commandSegments(inspectable)) {
    const problem = readOnlyToolViolation(segment, scopes)
    if (problem !== undefined) return problem
  }
  return undefined
}

function parseBashArgs(args: string | undefined): { command?: string; error?: string } {
  if (args === undefined || args.trim() === '') return { error: 'bash invocation without a readable command' }
  try {
    const command = (JSON.parse(args) as Record<string, unknown>)['command']
    return typeof command === 'string' ? { command } : { error: 'bash command could not be inspected (missing command)' }
  } catch {
    return { error: 'bash command could not be inspected (unparseable arguments)' }
  }
}

/** Return a violation reason when a tool call executes code or writes outside the allowed scopes in a design-only stage. */
export function executionViolation(event: AgentTraceEvent, stage: string, allowedScopes?: readonly string[]): string | undefined {
  if (!DESIGN_ONLY_STAGES.has(stage)) return undefined
  if (event.kind !== 'tool_call' || event.toolName === undefined) return undefined
  if (RUN_CODE_TOOLS.has(event.toolName)) return 'code execution via ' + event.toolName + ' is blocked at this design-only stage'
  if (event.toolName !== 'bash') return undefined
  const parsed = parseBashArgs(event.arguments)
  if (parsed.command === undefined) return parsed.error ?? 'bash command could not be inspected'
  const problem = bashViolation(parsed.command, allowedScopes)
  return problem === undefined ? undefined : 'bash was not allowed (' + problem + '): ' + parsed.command.replace(/\s+/g, ' ').slice(0, 100)
}
