/**
 * Design-stage execution policy (planning, analysis, architecture, lead review).
 *
 * These stages work on paper: no project code execution, prototypes, brute-force oracles, tests or verification loops; read-only inline node -e/-p inspection is allowed.
 * Bash is allowed for read-only inspection (including read-only inline node -e/-p) and for writing docs ONLY inside the
 * allowed write scopes (mkdir/touch, shell redirection/heredoc, tee, sed -i; a scoped doc may be copied to /tmp scratch).
 * Temporary data files in /tmp (.json/.txt/.md/.csv/.log/...) may be written/removed at design stages; executable scratch stays blocked.
 * Writes outside the scopes (src/, other dirs) and project code execution/tests are blocked.
 * Enforced on live traces by host/role-guard.ts.
 */
import { DESIGN_ONLY_STAGES } from './competencies.ts'
import type { AgentTraceEvent } from './agent-trace.ts'
import { awkViolation, findViolation } from './execution-find.ts'
import { readOnlyNodeEval } from './bash-command-intent.ts'
import { ghReadOnlyViolation } from './gh-readonly.ts'
import { isScratchDataFile } from './scratch-data.ts'
import { gitReadOnlyViolation } from './git-readonly.ts'
import { commandSegments, extractSubstitutions, maskSubstitutions, readRedirectTarget, shellTokens, stripFdDuplications, stripHeredocBodies, stripShellComments, stripSingleQuoted } from './execution-shell.ts'
const READ_ONLY_COMMANDS: ReadonlySet<string> = new Set([
  'cd', '<', 'ls', 'cat', 'head', 'tail', 'grep', 'rg', 'find', 'wc', 'sort', 'uniq', 'cut', 'tr', 'jq', 'diff', 'stat',
  'file', 'pwd', 'echo', 'printf', 'test', '[', 'true', 'false', 'date', 'tree', 'du', 'df', 'basename', 'dirname',
  'realpath', 'readlink', 'which', 'type', 'uname', 'whoami', 'hostname', 'sed', 'git', 'awk', 'nl', 'column', 'tac',
  'rev', 'comm', 'cmp', 'md5', 'shasum', 'sha256sum', 'printenv', 'id', 'env', 'gh', 'ps',
])
const SCOPED_WRITE_COMMANDS: ReadonlySet<string> = new Set(['mkdir', 'touch'])
const VERSION_PROBE_BASES: ReadonlySet<string> = new Set(['node', 'npm', 'pnpm', 'yarn', 'npx', 'python', 'python3', 'tsx', 'deno', 'bun', 'bash', 'sh', 'zsh', 'dsh'])
const RUN_CODE_TOOLS: ReadonlySet<string> = new Set(['run_code', 'run_js', 'execute_code'])


function stripEnvPrefixes(segment: string): string {
  let rest = segment.trim()
  while (/^[A-Za-z_][A-Za-z0-9_]*=\S*\s+/.test(rest)) rest = rest.replace(/^[A-Za-z_][A-Za-z0-9_]*=\S*\s+/, '')
  return rest
}

function cleanTarget(raw: string): string {
  return raw.trim().replace(/^['"]|['"]$/g, '').replace(/^\.\//, '').replace(/\/+$/, '')
}

function isScratchDataTarget(target: string): boolean {
  const clean = cleanTarget(target)
  if (!(clean === '/tmp' || clean.startsWith('/tmp/') || clean === '/private/tmp' || clean.startsWith('/private/tmp/'))) return false
  return isScratchDataFile(clean)
}

function isScratchDirTarget(target: string): boolean {
  const clean = cleanTarget(target)
  return clean === '/tmp' || clean.startsWith('/tmp/') || clean === '/private/tmp' || clean.startsWith('/private/tmp/')
}

function resolveVarArg(value: string, vars: ReadonlyMap<string, string>): string {
  const match = /^\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))$/.exec(value)
  if (match === null) return value
  return vars.get(match[1] ?? match[2] ?? '') ?? value
}

/** Simple VAR=value assignments in the command; used only to resolve direct $VAR path operands for scoped checks. */
function shellVars(command: string): Map<string, string> {
  const vars = new Map<string, string>()
  const pattern = /(?:^|[;\n&|])\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=("[^"]*"|'[^']*'|[^\s;|&]+)/g
  for (const match of command.matchAll(pattern)) {
    const name = match[1]
    const raw = match[2]
    if (name === undefined || raw === undefined) continue
    const value = raw.replace(/^['"]|['"]$/g, '')
    if (value === '' || value.includes('$(') || value.includes('`') || value.startsWith('$')) continue
    vars.set(name, value)
  }
  return vars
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
  if (paths.length === 0) return base + ' needs a target path inside the allowed write scopes ' + scopeHint(scopes)
  const scratchAllowed = (path: string): boolean => base === 'mkdir' ? isScratchDirTarget(path) : isScratchDataTarget(path)
  const bad = paths.find(path => !isInsideAllowedScope(path, scopes) && !scratchAllowed(path))
  return bad === undefined ? undefined : base + ' target "' + bad + '" is outside the allowed write scopes ' + scopeHint(scopes)
}

function teeViolation(args: readonly string[], scopes: readonly string[]): string | undefined {
  const paths = scopedPathArgs(args)
  if (paths.length === 0) return 'tee needs a target path inside the allowed write scopes ' + scopeHint(scopes)
  const bad = paths.find(path => !isInsideAllowedScope(path, scopes) && !isScratchDataTarget(path))
  return bad === undefined ? undefined : 'shell redirection/tee writes outside the allowed write scopes: ' + bad + ' ' + scopeHint(scopes)
}

export interface Redirect {
  target: string
}


/** Quote-aware shell redirection targets (heredoc bodies must already be stripped). */
export function redirectionTargets(command: string): Redirect[] {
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

function redirectionViolation(command: string, scopes: readonly string[], vars: ReadonlyMap<string, string>): string | undefined {
  for (const redirect of redirectionTargets(command)) {
    const target = resolveVarArg(redirect.target, vars)
    if (isInsideAllowedScope(target, scopes) || isScratchDataTarget(target)) continue
    return 'shell redirection writes outside the allowed write scopes: ' + target + ' ' + scopeHint(scopes)
  }
  return undefined
}

/** Path-like operands of sed -i (doc paths); scripts like s/a/b/ are ignored. */
function sedDocTargets(args: readonly string[]): string[] {
  return args.filter(arg => !arg.startsWith('-') && (arg.startsWith('docs/') || arg.startsWith('notes/') || arg.startsWith('/tmp/') || arg.startsWith('/private/tmp/') || isScratchDataTarget(arg) || /\.(?:md|txt|adoc|rst)$/.test(arg)))
}

function sedViolation(args: readonly string[], scopes: readonly string[]): string | undefined {
  const inPlace = args.some(arg => arg === '-i' || arg === '--in-place' || arg.startsWith('-i') || arg.startsWith('--in-place'))
  if (!inPlace) return undefined
  const targets = sedDocTargets(args)
  if (targets.length === 0) return 'sed -i needs a doc path inside the allowed write scopes ' + scopeHint(scopes)
  const bad = targets.find(path => !isInsideAllowedScope(path, scopes) && !isScratchDataTarget(path))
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

function isScratchTarget(target: string): boolean {
  const clean = target.trim().replace(/^['"]|['"]$/g, '').replace(/\/+$/, '')
  return clean === '/tmp' || clean.startsWith('/tmp/') || clean === '/private/tmp' || clean.startsWith('/private/tmp/')
}

/** cp/mv/rm are allowed only for doc paths inside the allowed write scopes; cp may also copy a scoped doc to /tmp scratch. */
function scopedFileOpViolation(base: string, args: readonly string[], scopes: readonly string[]): string | undefined {
  const paths = scopedPathArgs(args)
  if (paths.length === 0) return base + ' needs a doc path inside the allowed write scopes ' + scopeHint(scopes)
  if (base === 'cp') {
    const destination = paths[paths.length - 1]
    if (destination === undefined) return 'cp needs a target path inside the allowed write scopes ' + scopeHint(scopes)
    if (isInsideAllowedScope(destination, scopes)) return undefined
    if (!isScratchTarget(destination)) return 'cp target "' + destination + '" is outside the allowed write scopes ' + scopeHint(scopes)
    const sources = paths.slice(0, -1)
    const badSource = sources.find(source => !isInsideAllowedScope(source, scopes) && !isScratchTarget(source))
    return badSource === undefined ? undefined : 'cp source "' + badSource + '" must be inside the allowed write scopes ' + scopeHint(scopes) + ' or /tmp scratch'
  }
  const bad = paths.find(path => base === 'rm' ? !isStrictlyInsideScope(path, scopes) && !isScratchDataTarget(path) : !isInsideAllowedScope(path, scopes))
  return bad === undefined ? undefined : base + ' target "' + bad + '" is outside the allowed write scopes ' + scopeHint(scopes)
}

function isRoutedCommand(base: string): boolean {
  return READ_ONLY_COMMANDS.has(base) || base === 'tee' || base === 'cp' || base === 'mv' || base === 'rm'
}

function extraCommandViolation(base: string, args: readonly string[], allowGhWrites: boolean): string | undefined {
  if (base === 'env') return envViolation(args)
  if (base === 'git') return gitReadOnlyViolation(args)
  return base === 'gh' ? ghReadOnlyViolation(args, { allowIssueWrites: allowGhWrites }) : undefined
}

interface CommandContext {
  scopes: readonly string[]
  allowGhWrites: boolean
}

function commandSpecificViolation(base: string, args: readonly string[], segment: string, context: CommandContext): string | undefined {
  if (base === 'awk') return awkViolation(segment)
  if (base === 'sed') return sedViolation(args, context.scopes)
  if (base === 'find') return findViolation(args)
  if (base === 'tee') return teeViolation(args, context.scopes)
  if (base === 'cp' || base === 'mv' || base === 'rm') return scopedFileOpViolation(base, args, context.scopes)
  return extraCommandViolation(base, args, context.allowGhWrites)
}

/** Read-only environment probe: tool --version / -v / -V only; never -e, a script file or a subcommand. */
function isVersionProbe(base: string, args: readonly string[]): boolean {
  if (args.length === 0) return false
  if (base === 'command') return args.length >= 2 && (args[0] === '-v' || args[0] === '-V')
  if (!VERSION_PROBE_BASES.has(base)) return false
  return args.every(arg => arg === '-v' || arg === '--version' || arg === '-V')
}

/** env is read-only when it only prints the environment (flags and VAR=value assignments, no command). */
function envViolation(args: readonly string[]): string | undefined {
  for (const arg of args) {
    if (arg.startsWith('-')) continue
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(arg)) continue
    return 'env may not run commands (only environment printing)'
  }
  return undefined
}

const FLOW_SEGMENT = /^(?:for\s+[A-Za-z_][A-Za-z0-9_]*\s+in(?:\s|$)|(?:while|until)\s+read(?:\s|$)|if\s+|[A-Za-z_][A-Za-z0-9_]*=)/

/** Allow read-only shell flow: for/in over literal words/globs, while read, if <inspection>, variable assignments. */
function shellFlowViolation(rest: string, scopes: readonly string[], allowGhWrites: boolean, vars: ReadonlyMap<string, string>): string | undefined {
  if (/^for\s+[A-Za-z_][A-Za-z0-9_]*\s+in(?:\s|$)/.test(rest)) return undefined
  if (/^(?:while|until)\s+read(?:\s|$)/.test(rest)) return undefined
  if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(rest)) return undefined
  if (/^if\s+/.test(rest)) return readOnlyToolViolation(rest.slice(3).trim(), scopes, allowGhWrites, vars)
  return 'unsupported shell control structure'
}

function toolCallParts(segment: string, vars: ReadonlyMap<string, string>): { rest: string; base: string; args: string[] } {
  const rest = stripEnvPrefixes(segment); const tokens = shellTokens(rest)
  const token = tokens[0] ?? ''; return { rest, base: token.split('/').pop() ?? token, args: tokens.slice(1).map(arg => resolveVarArg(arg, vars)) }
}

function readOnlyToolViolation(segment: string, allowedScopes: readonly string[], allowGhWrites: boolean, vars: ReadonlyMap<string, string> = new Map()): string | undefined {
  const trimmedSegment = segment.trim()
  if (FLOW_SEGMENT.test(trimmedSegment)) return shellFlowViolation(trimmedSegment, allowedScopes, allowGhWrites, vars)
  const { rest, base, args } = toolCallParts(segment, vars)
  if (base === '') return undefined
  if (SCOPED_WRITE_COMMANDS.has(base)) return scopedWriteViolation(base, scopedPathArgs(args), allowedScopes)
  if (isVersionProbe(base, args)) return undefined
  if (base === 'node' && readOnlyNodeEval(args)) return undefined
  if (!isRoutedCommand(base)) return 'command "' + base + '" is not in the read-only allowlist (inspection and scoped doc writes only; read-only inline node -e/-p without writes/imports/child processes is allowed; for JSON use jq/cat/grep or the read tool; for arithmetic use echo $((...)))'
  return commandSpecificViolation(base, args, rest, { scopes: allowedScopes, allowGhWrites })
}

/** Return a violation reason when a bash command is not allowed; undefined for read-only inspection and scoped doc writes. */
export function bashViolation(command: string, allowedScopes?: readonly string[], allowGhWrites = false): string | undefined {
  const scopes = [...(allowedScopes ?? [])]
  const inspectable = stripFdDuplications(stripShellComments(stripHeredocBodies(command))).trim()
  if (inspectable === '') return 'empty bash command'
  if (/[<>]\(/.test(stripSingleQuoted(inspectable))) return 'process substitution executes code'
  for (const inner of extractSubstitutions(inspectable)) {
    const problem = bashViolation(inner, scopes, allowGhWrites)
    if (problem !== undefined) return 'command substitution executes code (' + problem + ')'
  }
  const vars = shellVars(inspectable)
  const masked = maskSubstitutions(inspectable)
  const redirect = redirectionViolation(masked, scopes, vars)
  if (redirect !== undefined) return redirect
  for (const segment of commandSegments(masked)) {
    const problem = readOnlyToolViolation(segment, scopes, allowGhWrites, vars)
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
  const allowGhWrites = stage === 'planning' || stage === 'lead_review'
  const problem = bashViolation(parsed.command, allowedScopes, allowGhWrites)
  return problem === undefined ? undefined : 'bash was not allowed (' + problem + '): ' + parsed.command.replace(/\s+/g, ' ').slice(0, 100)
}
