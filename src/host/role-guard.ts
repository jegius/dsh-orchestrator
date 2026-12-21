/**
 * Host-side role boundary guard for an author attempt: early abort on out-of-scope write/edit tool calls and a
 * before/after workspace diff that catches writes done through bash/run_code. Violations abort the child and block
 * the task with a clear "role boundary violation" reason. Disabled for custom roles, demo runs and runs without cwd.
 */
import { readdirSync, statSync, type Dirent } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DESIGN_ONLY_STAGES, toolWritePath } from '../core/competencies.ts'
import { executionViolation } from '../core/execution-guard.ts'
import { boundaryViolationMessage, effectiveAllowedScopes, isWriteAllowed, matchesScope } from '../core/write-guard.ts'
import type { AgentTraceEvent } from '../core/agent-trace.ts'

const EXCLUDED_DIRS: ReadonlySet<string> = new Set([
  '.git', 'node_modules', 'dist', 'lib', 'build', 'coverage', 'test-results', 'playwright-report',
  '.next', '.nuxt', 'target', 'vendor', '__pycache__', '.venv', 'venv', '.cache', '.idea', '.vscode',
  '.dsh', 'data', 'tmp', '.tmp', 'artifacts', 'logs', 'uploads', 'storage', 'test-artifacts',
])
const EXCLUDED_FILE = /\.(?:tsbuildinfo|log|pid|tmp|db|sqlite3?|db-journal|db-wal|db-shm|sqlite-journal)$/
const MAX_FILES = 20_000

interface FileStamp {
  mtimeMs: number
  size: number
}

export type WorkspaceSnapshot = Map<string, FileStamp>

export interface RoleGuardInput {
  roleId: string
  stage: string
  taskScopes: readonly string[]
  hasQa: boolean
  cwd: string | undefined
  /** False for demo runs (no child agent can write). */
  enabled?: boolean
  /** Write scopes of OTHER tasks currently in flight: their writes are not attributed to this task. */
  otherActiveScopes?: readonly string[]
}

export interface RoleGuard {
  enabled: boolean
  allowedScopes: readonly string[] | undefined
  /** Aborted with a descriptive Error when the child attempts an out-of-scope write. */
  signal: AbortSignal
  snapshot: () => WorkspaceSnapshot | undefined
  onTrace: (event: AgentTraceEvent) => void
  /** Throws when the attempt wrote outside the allowed scopes (tool-call or workspace-diff violation). */
  assertClean: (before: WorkspaceSnapshot | undefined) => void
  violations: () => string[]
}

function readEntries(root: string, rel: string): Dirent[] {
  try {
    return readdirSync(path.join(root, rel), { withFileTypes: true })
  } catch {
    return []
  }
}

function recordFile(root: string, rel: string, name: string, out: WorkspaceSnapshot): boolean {
  const childRel = rel === '' ? name : rel + '/' + name
  try {
    const stat = statSync(path.join(root, childRel))
    out.set(childRel, { mtimeMs: stat.mtimeMs, size: stat.size })
  } catch {
    return true
  }
  return out.size <= MAX_FILES
}

function walk(root: string): WorkspaceSnapshot | undefined {
  const out: WorkspaceSnapshot = new Map()
  const stack: string[] = ['']
  while (stack.length > 0) {
    const rel = stack.pop() ?? ''
    for (const entry of readEntries(root, rel)) {
      const childRel = rel === '' ? entry.name : rel + '/' + entry.name
      if (entry.isDirectory()) {
        if (!EXCLUDED_DIRS.has(entry.name)) stack.push(childRel)
        continue
      }
      if (!entry.isFile() || EXCLUDED_FILE.test(entry.name)) continue
      if (!recordFile(root, rel, entry.name, out)) return undefined
    }
  }
  return out
}

function snapshotWorkspace(cwd: string | undefined): WorkspaceSnapshot | undefined {
  if (cwd === undefined) return undefined
  try {
    return walk(path.resolve(cwd))
  } catch {
    return undefined
  }
}

function isInside(parent: string, child: string): boolean {
  const rel = path.relative(parent, child)
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel))
}

interface ClassifiedWrite {
  rel?: string
  outside?: boolean
}

function isScratchPath(abs: string): boolean {
  return isInside(path.resolve(tmpdir()), abs) || isInside(path.resolve('/tmp'), abs) || isInside(path.resolve('/private/tmp'), abs)
}

function classifyWrite(raw: string, cwd: string, allowTmp: boolean): ClassifiedWrite {
  const abs = path.resolve(cwd, raw)
  const root = path.resolve(cwd)
  if (isInside(root, abs)) return { rel: path.relative(root, abs).split(path.sep).join('/') }
  if (allowTmp && isScratchPath(abs)) return {}
  return { outside: true }
}

function formatSeen(seen: readonly string[]): string | undefined {
  const first = seen[0]
  if (first === undefined) return undefined
  return first + (seen.length > 1 ? ' (+' + String(seen.length - 1) + ' more)' : '')
}

function throwSeen(seen: readonly string[]): void {
  const message = formatSeen(seen)
  if (message !== undefined) throw new Error(message)
}

function diffViolations(before: WorkspaceSnapshot, after: WorkspaceSnapshot, ctx: { roleId: string; stage: string; allowed: readonly string[]; ignoreScopes?: readonly string[] }): string[] {
  const changed: string[] = []
  for (const [file, stamp] of after) {
    const prev = before.get(file)
    if (prev?.mtimeMs !== stamp.mtimeMs || prev.size !== stamp.size) changed.push(file)
  }
  for (const file of before.keys()) if (!after.has(file)) changed.push(file)
  const ignore = ctx.ignoreScopes ?? []
  return changed.sort().filter(file => !isWriteAllowed(file, ctx.allowed) && !ignore.some(scope => matchesScope(file, scope))).map(file => boundaryViolationMessage({ roleId: ctx.roleId, stage: ctx.stage, file, allowedScopes: ctx.allowed }))
}

export function createRoleGuard(input: RoleGuardInput): RoleGuard {
  const allowed = effectiveAllowedScopes({ roleId: input.roleId, stage: input.stage, taskScopes: input.taskScopes, hasQa: input.hasQa })
  const enabled = input.enabled !== false && input.cwd !== undefined && allowed !== undefined
  const cwd = input.cwd
  const designOnly = DESIGN_ONLY_STAGES.has(input.stage)
  const controller = new AbortController()
  const seen: string[] = []

  const observePath = (raw: string): void => {
    if (!enabled || cwd === undefined || allowed === undefined || controller.signal.aborted) return
    const classified = classifyWrite(raw, cwd, !designOnly)
    if (classified.outside === true) {
      const message = boundaryViolationMessage({ roleId: input.roleId, stage: input.stage, file: raw, allowedScopes: allowed }) + ' (outside working directory)'
      seen.push(message)
      controller.abort(new Error(message))
      return
    }
    if (classified.rel === undefined || isWriteAllowed(classified.rel, allowed)) return
    const message = boundaryViolationMessage({ roleId: input.roleId, stage: input.stage, file: classified.rel, allowedScopes: allowed })
    seen.push(message)
    controller.abort(new Error(message))
  }

  return {
    enabled,
    allowedScopes: allowed,
    signal: controller.signal,
    snapshot: () => (enabled ? snapshotWorkspace(cwd) : undefined),
    onTrace: (event: AgentTraceEvent): void => {
      if (enabled && !controller.signal.aborted) {
        const execution = executionViolation(event, input.stage, allowed)
        if (execution !== undefined) {
          const message = 'role boundary violation: ' + input.roleId + ' at stage ' + input.stage + ' — ' + execution
          seen.push(message)
          controller.abort(new Error(message))
          return
        }
      }
      const raw = toolWritePath(event)
      if (raw !== undefined) observePath(raw)
    },
    assertClean: (before: WorkspaceSnapshot | undefined): void => {
      if (!enabled || cwd === undefined || allowed === undefined || controller.signal.aborted) {
        throwSeen(seen)
        return
      }
      if (before !== undefined) {
        const after = snapshotWorkspace(cwd)
        if (after !== undefined) seen.push(...diffViolations(before, after, { roleId: input.roleId, stage: input.stage, allowed, ...(input.otherActiveScopes !== undefined ? { ignoreScopes: input.otherActiveScopes } : {}) }))
      }
      throwSeen(seen)
    },
    violations: () => [...seen],
  }
}
