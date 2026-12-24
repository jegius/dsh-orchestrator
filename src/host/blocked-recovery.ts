/** Recover blocked tasks without a human: lead triage for stuck/rejected/loop tasks, otherwise bounded auto-retry. */
import { autoRetryVerdict } from '../core/auto-retry.ts'
import { triageEligible } from '../core/lead-triage.ts'
import type { Run, Task, TaskId } from '../core/types.ts'
import { applyTaskAutoRetry } from './auto-retry.ts'
import { applyLeadTriage } from './lead-triage.ts'

export interface BlockedRecoveryDeps {
  run: Run
  now: string
  emit: (type: string, message: string, taskId?: TaskId, data?: Record<string, unknown>) => void
  persist: () => Promise<void>
}

/** Pure predicate used by boot auto-resume and recovery: can this blocked task be retried/triaged without a human? */
export function canRecoverBlockedTask(run: Run, task: Task): boolean {
  return triageEligible(run, task) || autoRetryVerdict(run, task).retry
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

export async function recoverBlockedTask(deps: BlockedRecoveryDeps): Promise<boolean> {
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
