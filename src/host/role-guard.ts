/**
 * Host-side role boundary guard for an author attempt: early abort on out-of-scope write/edit tool calls and a
 * before/after workspace diff that catches writes done through bash/run_code. Violations abort the child and block
 * the task with a clear "role boundary violation" reason. Disabled for custom roles, demo runs and runs without cwd.
 *
 * Attribution modes: 'full' diffs the whole attempt (legacy/tests); 'trace' (live runs) attributes workspace changes
 * only inside write-capable tool-call windows and only to paths the tool call targets or can write broadly. This
 * prevents concurrent external edits (owner/lead/other sessions in a shared workspace) from being blamed on the agent.
 */
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DESIGN_ONLY_STAGES, toolWritePath } from '../core/competencies.ts'
import { traceWriteIntent, type WriteIntent } from '../core/bash-write-intent.ts'
import { executionViolation } from '../core/execution-guard.ts'
import { gitMutationFromToolArgs } from '../core/git-guard.ts'
import { isScratchDataFile } from '../core/scratch-data.ts'
import { boundaryViolationMessage, effectiveAllowedScopes, isWriteAllowed } from '../core/write-guard.ts'
import type { AgentTraceEvent } from '../core/agent-trace.ts'
import { boundaryMessages, isInside, outsideChanged, snapshotWorkspace, targetsAllAllowed, windowViolations, type WorkspaceSnapshot } from './workspace-diff.ts'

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
  /** 'trace' (live): attribute only traced tool-call windows; 'full' (default/legacy): whole-attempt diff. */
  diffMode?: 'full' | 'trace'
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

interface GuardRuntime {
  input: RoleGuardInput
  allowed: readonly string[] | undefined
  cwd: string | undefined
  cwdResolved: string | undefined
  enabled: boolean
  traceMode: boolean
  designOnly: boolean
  controller: AbortController
  seen: string[]
  ignoreScopes: readonly string[]
  window: { before: WorkspaceSnapshot; intent: WriteIntent } | undefined
}

function isScratchPath(abs: string): boolean {
  return isInside(path.resolve(tmpdir()), abs) || isInside(path.resolve('/tmp'), abs) || isInside(path.resolve('/private/tmp'), abs)
}

function scratchWriteAllowed(rt: GuardRuntime, abs: string): boolean {
  return isScratchPath(abs) && (!rt.designOnly || isScratchDataFile(abs))
}

function observePath(rt: GuardRuntime, raw: string): void {
  if (!rt.enabled || rt.cwd === undefined || rt.allowed === undefined || rt.controller.signal.aborted) return
  const root = path.resolve(rt.cwd)
  const abs = path.resolve(rt.cwd, raw)
  const inside = isInside(root, abs)
  if (!inside && !scratchWriteAllowed(rt, abs)) {
    const message = boundaryViolationMessage({ roleId: rt.input.roleId, stage: rt.input.stage, file: raw, allowedScopes: rt.allowed }) + ' (outside working directory)'
    rt.seen.push(message)
    rt.controller.abort(new Error(message))
    return
  }
  if (!inside) return
  const rel = path.relative(root, abs).split(path.sep).join('/')
  if (isWriteAllowed(rel, rt.allowed)) return
  const message = boundaryViolationMessage({ roleId: rt.input.roleId, stage: rt.input.stage, file: rel, allowedScopes: rt.allowed })
  rt.seen.push(message)
  rt.controller.abort(new Error(message))
}

function finalizeWindow(rt: GuardRuntime): void {
  const active = rt.window
  rt.window = undefined
  if (active === undefined || rt.cwd === undefined || rt.allowed === undefined || rt.controller.signal.aborted) return
  const after = snapshotWorkspace(rt.cwd)
  if (after === undefined) return
  const messages = windowViolations(active.before, after, { roleId: rt.input.roleId, stage: rt.input.stage, allowed: rt.allowed, ignoreScopes: rt.ignoreScopes, intent: active.intent, cwd: rt.cwd })
  if (messages.length === 0) return
  rt.seen.push(...messages)
  rt.controller.abort(new Error(messages[0]))
}

function startWindow(rt: GuardRuntime, event: AgentTraceEvent): void {
  if (event.kind !== 'tool_call' || rt.cwd === undefined || rt.allowed === undefined || rt.cwdResolved === undefined) return
  const intent = traceWriteIntent(event)
  if (intent.kind === 'none') return
  if (intent.kind === 'specific' && targetsAllAllowed(intent.targets, rt.cwdResolved, { allowed: rt.allowed, ignoreScopes: rt.ignoreScopes })) return
  const snap = snapshotWorkspace(rt.cwd)
  if (snap !== undefined) rt.window = { before: snap, intent }
}

function handleTrace(rt: GuardRuntime, event: AgentTraceEvent): void {
  if (event.kind === 'tool_result') { finalizeWindow(rt); return }
  if (event.kind !== 'tool_call') return
  finalizeWindow(rt)
  if (toolWritePath(event) !== undefined) return
  startWindow(rt, event)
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

function gitMutationMessage(rt: GuardRuntime, event: AgentTraceEvent): string | undefined {
  if (!rt.enabled || rt.controller.signal.aborted || event.kind !== 'tool_call' || event.toolName !== 'bash') return undefined
  const problem = gitMutationFromToolArgs(event.arguments)
  return problem === undefined ? undefined : 'guard policy violation: shared git state is host-owned — ' + problem + '. Never run git stash/checkout/switch/reset/clean/restore/commit/push/branch/rebase/merge/cherry-pick in this shared repo (it wipes other tasks WIP and breaks the pipeline); the host commits and delivers PRs. Use read-only git (status/diff/log/show) only.'
}

function traceOnEvent(rt: GuardRuntime, event: AgentTraceEvent): void {
  const gitMessage = gitMutationMessage(rt, event)
  if (gitMessage !== undefined) {
    rt.seen.push(gitMessage)
    rt.controller.abort(new Error(gitMessage))
    return
  }
  if (rt.enabled && !rt.controller.signal.aborted) {
    const execution = executionViolation(event, rt.input.stage, rt.allowed)
    if (execution !== undefined) {
      const message = 'role boundary violation: ' + rt.input.roleId + ' at stage ' + rt.input.stage + ' — ' + execution
      rt.seen.push(message)
      rt.controller.abort(new Error(message))
      return
    }
  }
  if (rt.traceMode) handleTrace(rt, event)
  if (rt.enabled && !rt.controller.signal.aborted) {
    const raw = toolWritePath(event)
    if (raw !== undefined) observePath(rt, raw)
  }
}

export function createRoleGuard(input: RoleGuardInput): RoleGuard {
  const allowed = effectiveAllowedScopes({ roleId: input.roleId, stage: input.stage, taskScopes: input.taskScopes, hasQa: input.hasQa })
  const enabled = input.enabled !== false && input.cwd !== undefined && allowed !== undefined
  const rt: GuardRuntime = {
    input, allowed, cwd: input.cwd, cwdResolved: input.cwd === undefined ? undefined : path.resolve(input.cwd),
    enabled, traceMode: input.diffMode === 'trace', designOnly: DESIGN_ONLY_STAGES.has(input.stage),
    controller: new AbortController(), seen: [], ignoreScopes: input.otherActiveScopes ?? [], window: undefined,
  }
  return {
    enabled,
    allowedScopes: allowed,
    signal: rt.controller.signal,
    snapshot: () => (enabled ? snapshotWorkspace(rt.cwd) : undefined),
    onTrace: (event: AgentTraceEvent): void => { traceOnEvent(rt, event) },
    assertClean: (before: WorkspaceSnapshot | undefined): void => {
      if (!enabled || rt.cwd === undefined || allowed === undefined || rt.controller.signal.aborted) {
        throwSeen(rt.seen)
        return
      }
      if (rt.traceMode) {
        finalizeWindow(rt)
        throwSeen(rt.seen)
        return
      }
      if (before !== undefined) {
        const after = snapshotWorkspace(rt.cwd)
        if (after !== undefined) rt.seen.push(...boundaryMessages({ roleId: input.roleId, stage: input.stage, allowed }, outsideChanged(before, after, { allowed, ignoreScopes: rt.ignoreScopes })))
      }
      throwSeen(rt.seen)
    },
    violations: () => [...rt.seen],
  }
}
