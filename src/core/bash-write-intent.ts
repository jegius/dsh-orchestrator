/** Classify whether an agent tool call can write workspace files, and which paths it targets (for trace-window attribution). */
import type { AgentTraceEvent } from './agent-trace.ts'
import { commandIntent, codeMayWrite, READ_ONLY_BASES, SHELL_STATE_BASES, type IntentPart } from './bash-command-intent.ts'
import { redirectionTargets, shellTokens } from './execution-guard.ts'
import { commandSegments, stripFdDuplications, stripHeredocBodies, stripShellComments } from './execution-shell.ts'

export type WriteIntent = { kind: 'none' } | { kind: 'specific'; targets: string[] } | { kind: 'broad' }
export { codeMayWrite } from './bash-command-intent.ts'

const RUN_CODE_TOOL_NAMES: ReadonlySet<string> = new Set(['run_code', 'run_js', 'execute_code'])

function applyParent(parts: string[], absolute: boolean): void {
  const last = parts[parts.length - 1]
  if (last !== undefined && last !== '..') parts.pop()
  else if (!absolute) parts.push('..')
}

function normalizePosix(raw: string): string {
  const absolute = raw.startsWith('/')
  const parts: string[] = []
  for (const segment of raw.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') { applyParent(parts, absolute); continue }
    parts.push(segment)
  }
  return (absolute ? '/' : '') + parts.join('/') || (absolute ? '/' : '.')
}

function joinPosix(cwd: string, target: string): string {
  if (target.startsWith('/')) return normalizePosix(target)
  return normalizePosix((cwd === '' ? '.' : cwd) + '/' + target)
}

function expandVars(text: string, vars: ReadonlyMap<string, string>): string {
  return text.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (match, braced: string | undefined, plain: string | undefined) => vars.get(braced ?? plain ?? '') ?? match)
}

function resolveTarget(raw: string, cwd: string, vars: ReadonlyMap<string, string>): string | undefined {
  const cleaned = raw.trim().replace(/^['"]|['"]$/g, '')
  if (cleaned === '' || cleaned.startsWith('-')) return undefined
  const expanded = expandVars(cleaned, vars)
  if (/[$\u0060]/.test(expanded) || expanded.startsWith('~')) return undefined
  return joinPosix(cwd, expanded)
}

interface Collector {
  vars: Map<string, string>
  cwd: string
  broad: boolean
  targets: string[]
}

function addRaw(collector: Collector, raw: readonly string[]): void {
  for (const item of raw) {
    const resolved = resolveTarget(item, collector.cwd, collector.vars)
    if (resolved === undefined) continue
    if (resolved === '.' || resolved === '..') { collector.broad = true; continue }
    collector.targets.push(resolved)
  }
}

function splitAssignments(tokens: readonly string[], vars: Map<string, string>): { base: string; args: string[] } | undefined {
  let index = 0
  while (index < tokens.length) {
    const token = tokens[index] ?? ''
    const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s.exec(token)
    if (match === null) break
    vars.set(match[1] ?? '', expandVars(match[2] ?? '', vars))
    index += 1
  }
  const head = tokens[index]
  if (head === undefined) return undefined
  return { base: head.split('/').pop() ?? head, args: tokens.slice(index + 1) }
}

function nextCwd(cwd: string, args: readonly string[], vars: ReadonlyMap<string, string>): string {
  const arg = args.find(item => !item.startsWith('-'))
  if (arg === undefined || arg === '-') return cwd
  const expanded = expandVars(arg.replace(/^['"]|['"]$/g, ''), vars)
  if (/[$\u0060]/.test(expanded) || expanded.startsWith('~')) return cwd
  return joinPosix(cwd, expanded)
}

function applySegment(collector: Collector, segment: string): void {
  const trimmed = segment.trim()
  if (trimmed === '') return
  addRaw(collector, redirectionTargets(trimmed).map(redirect => redirect.target))
  const parsed = splitAssignments(shellTokens(trimmed), collector.vars)
  if (parsed === undefined) return
  if (parsed.base === 'cd') { collector.cwd = nextCwd(collector.cwd, parsed.args, collector.vars); return }
  if (READ_ONLY_BASES.has(parsed.base) || SHELL_STATE_BASES.has(parsed.base)) return
  const part: IntentPart = commandIntent(parsed.base, parsed.args, trimmed)
  if (part.broad === true) collector.broad = true
  addRaw(collector, part.targets ?? [])
}

/**
 * Write intent for a shell command: none for read-only/test commands, specific targets for direct file writes
 * (redirection, tee/cp/mv/rm/mkdir/touch/sed -i/git path ops), broad for scripts/interpreters or unknown commands.
 */
export function bashWriteIntent(command: string): WriteIntent {
  const normalised = stripFdDuplications(stripShellComments(stripHeredocBodies(command))).trim()
  if (normalised === '') return { kind: 'none' }
  const collector: Collector = { vars: new Map(), cwd: '', broad: false, targets: [] }
  for (const segment of commandSegments(normalised)) applySegment(collector, segment)
  if (collector.broad) return { kind: 'broad' }
  const unique = [...new Set(collector.targets)]
  return unique.length === 0 ? { kind: 'none' } : { kind: 'specific', targets: unique }
}

function argumentText(event: AgentTraceEvent, key: string): string | undefined {
  if (event.arguments === undefined) return undefined
  try {
    const parsed = JSON.parse(event.arguments) as Record<string, unknown>
    const value = parsed[key]
    return typeof value === 'string' ? value : undefined
  } catch {
    return undefined
  }
}

/** Intent for a traced tool call: bash/run_code are write-capable; write/edit tools are handled immediately by the guard. */
export function traceWriteIntent(event: AgentTraceEvent): WriteIntent {
  if (event.kind !== 'tool_call' || event.toolName === undefined) return { kind: 'none' }
  if (event.toolName === 'bash') {
    const command = argumentText(event, 'command')
    return command === undefined ? { kind: 'broad' } : bashWriteIntent(command)
  }
  if (RUN_CODE_TOOL_NAMES.has(event.toolName)) {
    const code = argumentText(event, 'code') ?? argumentText(event, 'source') ?? argumentText(event, 'script') ?? ''
    return codeMayWrite(code) ? { kind: 'broad' } : { kind: 'none' }
  }
  return { kind: 'none' }
}
