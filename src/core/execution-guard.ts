/**
 * Read-only execution policy for design-only stages (planning, analysis, architecture, lead review).
 *
 * These stages produce analysis/design/review docs on paper: no code execution, prototypes, brute-force oracles
 * or verification loops. Bash is limited to read-only inspection plus benign mkdir/touch inside the allowed write
 * scopes; files are created/modified with write/edit tools. Enforced on live traces by host/role-guard.ts.
 */
import { DESIGN_ONLY_STAGES } from './competencies.ts'
import type { AgentTraceEvent } from './agent-trace.ts'

const READ_ONLY_COMMANDS: ReadonlySet<string> = new Set([
  'cd', 'ls', 'cat', 'head', 'tail', 'grep', 'rg', 'find', 'wc', 'sort', 'uniq', 'cut', 'tr', 'jq', 'diff', 'stat',
  'file', 'pwd', 'echo', 'printf', 'test', '[', 'true', 'false', 'date', 'tree', 'du', 'df', 'basename', 'dirname',
  'realpath', 'readlink', 'which', 'type', 'uname', 'whoami', 'hostname', 'sed', 'git', 'awk', 'nl', 'column', 'tac',
  'rev', 'comm', 'cmp', 'md5', 'shasum', 'sha256sum',
])
const SCOPED_WRITE_COMMANDS: ReadonlySet<string> = new Set(['mkdir', 'touch'])
const GIT_ALLOWED: ReadonlySet<string> = new Set([
  'status', 'diff', 'log', 'show', 'rev-parse', 'ls-files', 'grep', 'blame', 'describe', 'cat-file', 'show-ref', 'rev-list',
])
const GIT_BLOCKED: ReadonlySet<string> = new Set([
  'add', 'commit', 'push', 'pull', 'fetch', 'checkout', 'switch', 'restore', 'reset', 'clean', 'merge', 'rebase',
  'cherry-pick', 'stash', 'apply', 'am', 'rm', 'mv', 'init', 'clone', 'config', 'tag', 'branch', 'remote', 'submodule', 'worktree',
])
const RUN_CODE_TOOLS: ReadonlySet<string> = new Set(['run_code', 'run_js', 'execute_code'])
const AWK_DANGEROUS: readonly RegExp[] = [
  /\bsystem\s*\(/, /\bgetline\b/, /\bENVIRON\b/, /(?:^|\s)-f(?:\s|$)/, /(?:^|\s)--file\b/, /\b(?:print|printf)\b[^;\n]*(?:>>?|\|)/,
]

function stripHarmlessRedirects(command: string): string {
  return command
    .replace(/\s*2>\s*\/dev\/null/g, '')
    .replace(/\s*2>&1/g, '')
    .replace(/\s*1>\s*\/dev\/null/g, '')
}

function stripQuoted(command: string): string {
  return command.replace(/"(?:\\.|[^"\\])*"/g, '""').replace(/'[^']*'/g, "''")
}

function hasShellWrite(command: string): boolean {
  const cleaned = stripHarmlessRedirects(stripQuoted(command))
  return /(?:^|[\s;|&])>{1,2}(?![&])/.test(cleaned) || cleaned.includes('&>') || /(?:^|[\s;|&])tee(?:\s|$)/.test(cleaned)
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

/** Path operands for mkdir/touch (skip flags, --, and mkdir -m/--mode values). */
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

function scopedWriteViolation(base: string, args: readonly string[], allowedScopes: readonly string[] | undefined): string | undefined {
  const scopes = [...(allowedScopes ?? [])].filter(scope => scope.trim() !== '')
  if (scopes.length === 0) return base + ' is only allowed for paths inside the allowed write scopes (none configured at this stage)'
  const paths = scopedPathArgs(args)
  if (paths.length === 0) return base + ' needs a target path inside the allowed write scopes (' + scopes.join(', ') + ')'
  const bad = paths.find(path => !isInsideAllowedScope(path, scopes))
  if (bad !== undefined) return base + ' target "' + bad + '" is outside the allowed write scopes (' + scopes.join(', ') + ')'
  return undefined
}

function awkViolation(segment: string): string | undefined {
  for (const pattern of AWK_DANGEROUS) {
    if (pattern.test(segment)) return 'awk program is not read-only (system/getline/output redirection/file script are blocked)'
  }
  return undefined
}

function gitViolation(args: readonly string[]): string | undefined {
  if (args.some(arg => GIT_BLOCKED.has(arg))) return 'git write/mutating command'
  if (args.some(arg => GIT_ALLOWED.has(arg))) return undefined
  return 'unrecognized git command'
}

function commandSpecificViolation(base: string, args: readonly string[], segment: string): string | undefined {
  if (base === 'awk') return awkViolation(segment)
  if (base === 'sed' && args.some(arg => arg === '-i' || arg.startsWith('-i') || arg === '--in-place')) return 'sed -i writes files; use the write/edit tools for doc content'
  if (base === 'find' && args.some(arg => arg === '-exec' || arg === '-execdir' || arg === '-ok' || arg === '-delete' || arg.startsWith('-fprint'))) return 'find with -exec/-delete writes or executes'
  return base === 'git' ? gitViolation(args) : undefined
}

function readOnlyToolViolation(segment: string, allowedScopes: readonly string[] | undefined): string | undefined {
  const rest = stripEnvPrefixes(segment)
  const tokens = shellTokens(rest)
  const token = tokens[0] ?? ''
  if (token === '') return undefined
  const base = token.split('/').pop() ?? token
  const args = tokens.slice(1)
  if (SCOPED_WRITE_COMMANDS.has(base)) return scopedWriteViolation(base, args, allowedScopes)
  if (!READ_ONLY_COMMANDS.has(base)) return 'command "' + base + '" is not in the read-only allowlist (inspection only; mkdir/touch are allowed only inside allowed write scopes)'
  return commandSpecificViolation(base, args, rest)
}

/** Return a violation reason when a bash command is not allowed; undefined for safe read-only inspection and scoped mkdir/touch. */
export function bashViolation(command: string, allowedScopes?: readonly string[]): string | undefined {
  const trimmed = command.trim()
  if (trimmed === '') return 'empty bash command'
  if (trimmed.includes('$(') || trimmed.includes('`')) return 'shell command substitution executes code'
  if (hasShellWrite(trimmed)) return 'shell redirection/tee writes files; use the write/edit tools for doc content'
  for (const segment of commandSegments(trimmed)) {
    const problem = readOnlyToolViolation(segment, allowedScopes)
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

/** Return a violation reason when a tool call executes code or writes files during a design-only stage. */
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
