/**
 * Read-only execution policy for design-only stages (planning, analysis, architecture, lead review).
 *
 * These stages must produce analysis/design/review docs on paper. They must not execute code, prototypes,
 * brute-force oracles or verification loops, and bash at these stages is restricted to read-only inspection.
 * Enforced on live author traces by host/role-guard.ts (aborts the child with a role boundary violation).
 */
import { DESIGN_ONLY_STAGES } from './competencies.ts'
import type { AgentTraceEvent } from './agent-trace.ts'

const READ_ONLY_COMMANDS: ReadonlySet<string> = new Set([
  'cd', 'ls', 'cat', 'head', 'tail', 'grep', 'rg', 'find', 'wc', 'sort', 'uniq', 'cut', 'tr', 'jq', 'diff', 'stat',
  'file', 'pwd', 'echo', 'printf', 'test', 'true', 'false', 'date', 'tree', 'du', 'df', 'basename', 'dirname',
  'realpath', 'readlink', 'which', 'type', 'uname', 'whoami', 'hostname', 'sed', 'git',
])
const GIT_ALLOWED: ReadonlySet<string> = new Set([
  'status', 'diff', 'log', 'show', 'rev-parse', 'ls-files', 'grep', 'blame', 'describe', 'cat-file', 'show-ref', 'rev-list',
])
const GIT_BLOCKED: ReadonlySet<string> = new Set([
  'add', 'commit', 'push', 'pull', 'fetch', 'checkout', 'switch', 'restore', 'reset', 'clean', 'merge', 'rebase',
  'cherry-pick', 'stash', 'apply', 'am', 'rm', 'mv', 'init', 'clone', 'config', 'tag', 'branch', 'remote', 'submodule', 'worktree',
])
const RUN_CODE_TOOLS: ReadonlySet<string> = new Set(['run_code', 'run_js', 'execute_code'])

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

function stripEnvPrefixes(segment: string): string {
  let rest = segment.trim()
  while (/^[A-Za-z_][A-Za-z0-9_]*=\S*\s+/.test(rest)) rest = rest.replace(/^[A-Za-z_][A-Za-z0-9_]*=\S*\s+/, '')
  return rest
}

function gitViolation(args: readonly string[]): string | undefined {
  if (args.some(arg => GIT_BLOCKED.has(arg))) return 'git write/mutating command'
  if (args.some(arg => GIT_ALLOWED.has(arg))) return undefined
  return 'unrecognized git command'
}

function readOnlyToolViolation(segment: string): string | undefined {
  const rest = stripEnvPrefixes(segment)
  const token = rest.split(/\s+/)[0] ?? ''
  if (token === '') return undefined
  const base = token.split('/').pop() ?? token
  const args = rest.split(/\s+/).slice(1)
  if (!READ_ONLY_COMMANDS.has(base)) return 'command "' + base + '" is not in the read-only allowlist'
  if (base === 'sed' && args.some(arg => arg === '-i' || arg.startsWith('-i') || arg === '--in-place')) return 'sed -i writes files'
  if (base === 'find' && args.some(arg => arg === '-exec' || arg === '-execdir' || arg === '-ok' || arg === '-delete' || arg.startsWith('-fprint'))) return 'find with -exec/-delete writes or executes'
  if (base === 'git') return gitViolation(args)
  return undefined
}

/** Return a violation reason when a bash command is not read-only; undefined for allowed read-only inspection. */
export function bashViolation(command: string): string | undefined {
  const trimmed = command.trim()
  if (trimmed === '') return 'empty bash command'
  if (trimmed.includes('$(') || trimmed.includes('`')) return 'shell command substitution executes code'
  if (hasShellWrite(trimmed)) return 'shell redirection/tee writes files'
  for (const segment of commandSegments(trimmed)) {
    const problem = readOnlyToolViolation(segment)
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
export function executionViolation(event: AgentTraceEvent, stage: string): string | undefined {
  if (!DESIGN_ONLY_STAGES.has(stage)) return undefined
  if (event.kind !== 'tool_call' || event.toolName === undefined) return undefined
  if (RUN_CODE_TOOLS.has(event.toolName)) return 'code execution via ' + event.toolName + ' is blocked at this design-only stage'
  if (event.toolName !== 'bash') return undefined
  const parsed = parseBashArgs(event.arguments)
  if (parsed.command === undefined) return parsed.error ?? 'bash command could not be inspected'
  const problem = bashViolation(parsed.command)
  return problem === undefined ? undefined : 'bash was not read-only (' + problem + '): ' + parsed.command.replace(/\s+/g, ' ').slice(0, 100)
}
