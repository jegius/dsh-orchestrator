/** Recover blocked tasks without a human: lead triage for stuck/rejected/loop tasks, otherwise bounded auto-retry. */
import { autoRetryVerdict } from '../core/auto-retry.ts'
import { isLeadTriageTask, MAX_TRIAGE_ROUNDS, triageEligible, triageSourceId } from '../core/lead-triage.ts'
import type { Run, Task, TaskId } from '../core/types.ts'
import { applyTaskAutoRetry } from './auto-retry.ts'
import { applyLeadTriage } from './lead-triage.ts'

export interface BlockedRecoveryDeps {
  run: Run
  now: string
  emit: (type: string, message: string, taskId?: TaskId, data?: Record<string, unknown>) => void
  persist: () => Promise<void>
}

/** A blocked triage task with no triage/auto-retry budget left: its source must be resumed directly instead of stalling the pipeline. */
export function isStuckTriageTask(run: Run, task: Task): boolean {
  return task.status === 'blocked' && isLeadTriageTask(task) && !autoRetryVerdict(run, task).retry
}

/** Pure predicate used by boot auto-resume and recovery: can this blocked task be retried/triaged without a human? */
export function canRecoverBlockedTask(run: Run, task: Task): boolean {
  return triageEligible(run, task) || isStuckTriageTask(run, task) || autoRetryVerdict(run, task).retry
}

function clip(value: string, max: number): string {
  return value.length <= max ? value : value.slice(0, max - 1) + '…'
}

/** Requeue/triage the first recoverable blocked task; returns true when the run should keep driving. */
function firstAutoRetry(run: Run, now: string): ReturnType<typeof applyTaskAutoRetry> {
  for (const task of run.tasks) {
    if (task.status !== 'blocked') continue
    const applied = applyTaskAutoRetry(run, task, now)
    if (applied !== undefined) return applied
  }
  return undefined
}

/** Cancel a permanently stuck triage task and resume its paused source with fresh budgets (triage fallback). */
async function fallbackFromTriage(deps: BlockedRecoveryDeps, triageTask: Task): Promise<boolean> {
  const reason = (triageTask.error ?? triageTask.blockedReason ?? 'triage failed').trim()
  const sourceId = triageSourceId(triageTask)
  const source = deps.run.tasks.find(task => task.id === sourceId)
  Object.assign(triageTask, { status: 'cancelled', blockedReason: reason, error: reason, finishedAt: deps.now, updatedAt: deps.now })
  deps.emit('task.triage_failed', 'Lead triage ' + triageTask.key + ' failed (' + clip(reason, 200) + '); falling back to source task', triageTask.id, { reason: clip(reason, 600), sourceTaskId: sourceId ?? null })
  if (source === undefined) { await deps.persist(); return false }
  source.dependsOn = source.dependsOn.filter(id => id !== triageTask.id)
  Object.assign(source, {
    status: 'ready', error: undefined, blockedReason: undefined, finishedAt: undefined, updatedAt: deps.now,
    autoRetries: 0, revisionsUsed: 0, guardRedirects: 0, guardSignatures: [], artifactRejects: 0,
    triageRounds: MAX_TRIAGE_ROUNDS,
    retryContext: '[triage-fallback] Lead triage ' + triageTask.key + ' did not complete (' + clip(reason, 400) + '). Resume this task directly with fresh budgets; if the structural blocker persists, produce the smallest valid deliverable/handoff or ask_lead instead of looping.',
  })
  Object.assign(deps.run, { updatedAt: deps.now })
  deps.emit('task.auto_retry', 'Auto-retry ' + source.key + ' (triage fallback): ' + clip(reason, 200), source.id, { triageFallback: true, triageKey: triageTask.key })
  await deps.persist()
  return true
}

export async function recoverBlockedTask(deps: BlockedRecoveryDeps): Promise<boolean> {
  const stuckTriage = deps.run.tasks.find(task => isStuckTriageTask(deps.run, task))
  if (stuckTriage !== undefined && await fallbackFromTriage(deps, stuckTriage)) return true
  const triageCandidate = deps.run.tasks.find(task => task.status === 'blocked' && triageEligible(deps.run, task))
  if (triageCandidate !== undefined) {
    const reason = (triageCandidate.error ?? triageCandidate.blockedReason ?? '').trim()
    await applyLeadTriage(deps, triageCandidate, reason)
    return true
  }
  const applied = firstAutoRetry(deps.run, deps.now)
  if (applied === undefined) return false
  deps.emit('task.auto_retry', 'Auto-retry ' + applied.key + ' (' + String(applied.attempt) + '/' + String(applied.max) + '): ' + clip(applied.reason, 200), applied.taskId, {
    attempt: applied.attempt, max: applied.max, reason: clip(applied.reason, 600), hint: applied.hint,
  })
  await deps.persist()
  return true
}
