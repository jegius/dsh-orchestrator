/** Apply bounded automatic retries to blocked tasks at settle time, so recoverable blocks do not require a human Retry click. */
import { autoRetryVerdict, buildAutoRetryContext, MAX_AUTO_RETRIES_PER_TASK, type AutoRetryTask } from '../core/auto-retry.ts'
import type { Run, Task, TaskId } from '../core/types.ts'

export interface AutoRetryDeps {
  run: Run
  now: string
  emit: (type: string, message: string, taskId?: TaskId, data?: Record<string, unknown>) => void
  persist: () => Promise<void>
}

export interface AutoRetryApplied {
  taskId: TaskId
  key: string
  attempt: number
  max: number
  reason: string
  hint: string
}

function clip(value: string, max: number): string {
  return value.length <= max ? value : value.slice(0, max - 1) + '…'
}

/** Reset a blocked task for one bounded automatic retry; returns undefined when the task is not eligible. */
export function applyTaskAutoRetry(run: Run, task: Task, now: string): AutoRetryApplied | undefined {
  const verdict = autoRetryVerdict(run, task)
  if (!verdict.retry) return undefined
  const reason = (task.error ?? task.blockedReason ?? '').trim()
  const attempt = ((task as AutoRetryTask).autoRetries ?? 0) + 1
  Object.assign(task, {
    autoRetries: attempt, status: 'ready', blockedReason: undefined, error: undefined, finishedAt: undefined,
    revisionsUsed: 0, guardRedirects: 0, guardSignatures: [], artifactRejects: 0,
    retryContext: buildAutoRetryContext({ taskKey: task.key, reason, attempt, max: MAX_AUTO_RETRIES_PER_TASK, hint: verdict.hint ?? '' }),
    updatedAt: now,
  })
  Object.assign(run, { updatedAt: now })
  return { taskId: task.id, key: task.key, attempt, max: MAX_AUTO_RETRIES_PER_TASK, reason, hint: verdict.hint ?? '' }
}

function firstAutoRetryable(run: Run, now: string): AutoRetryApplied | undefined {
  for (const task of run.tasks) {
    if (task.status !== 'blocked') continue
    const applied = applyTaskAutoRetry(run, task, now)
    if (applied !== undefined) return applied
  }
  return undefined
}

/** Requeue the first eligible blocked task; returns true when the run should keep driving instead of going needs_human. */
export async function autoRetryBlockedTask(deps: AutoRetryDeps): Promise<boolean> {
  const applied = firstAutoRetryable(deps.run, deps.now)
  if (applied === undefined) return false
  deps.emit('task.auto_retry', 'Auto-retry ' + applied.key + ' (' + String(applied.attempt) + '/' + String(applied.max) + '): ' + clip(applied.reason, 200), applied.taskId, {
    attempt: applied.attempt, max: applied.max, reason: clip(applied.reason, 600), hint: applied.hint,
  })
  await deps.persist()
  return true
}
