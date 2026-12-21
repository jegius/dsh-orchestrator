/** Stall recovery: when the watchdog aborts a silent child, retry once on the role's documented fallback model. */
import type { RoleConfig, Task } from '../core/types.ts'
import { bindingLabel } from './runner-utils.ts'

export interface StallRecoveryPlan {
  retry: boolean
  fallback: boolean
  message: string
}

const NO_RECOVERY: StallRecoveryPlan = { retry: false, fallback: false, message: '' }

export function isStallError(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith('stalled:')
}

export function isStallBlockedReason(reason: string | undefined): boolean {
  return reason?.startsWith('Execution failed: stalled:') === true
}

/** Plan automatic recovery for a watchdog stall: retry once on the role's documented fallback model. */
export function planStallRecovery(task: Task, role: RoleConfig, error: unknown): StallRecoveryPlan {
  if (!isStallError(error) || task.forceFallbackModel === true || role.fallbackModel === undefined) return NO_RECOVERY
  const fallback = role.fallbackModel
  return {
    retry: true,
    fallback: true,
    message: 'Agent stalled on ' + bindingLabel(role.model) + '; retrying ' + task.key + ' on fallback model ' + bindingLabel(fallback) + ' (attempt ' + String(task.attempts + 1) + ')',
  }
}

/** Requeue the stalled task; revisionFeedback, reviewRound and attempts are preserved. */
export function applyStallRecovery(task: Task, plan: StallRecoveryPlan, now: string): void {
  task.status = 'ready'
  task.blockedReason = undefined
  task.error = undefined
  task.finishedAt = undefined
  task.updatedAt = now
  if (plan.fallback) task.forceFallbackModel = true
}

/** Use the documented fallback model when the task was switched to degraded mode after a stall. */
export function effectiveRoleForTask(role: RoleConfig, task: Task): RoleConfig {
  const fallback = role.fallbackModel
  if (task.forceFallbackModel !== true || fallback === undefined) return role
  const next: RoleConfig = { ...role, model: fallback }
  delete next.fallbackModel
  return next
}

export interface StallRecoveryContext {
  task: Task
  role: RoleConfig
  error: unknown
  now: string
  emit: (type: string, message: string) => void
  persist: () => Promise<void>
}

/** Requeue a stalled task on the fallback model; returns false when no automatic recovery applies. */
export async function recoverStalledTask(ctx: StallRecoveryContext): Promise<boolean> {
  const plan = planStallRecovery(ctx.task, ctx.role, ctx.error)
  if (!plan.retry) return false
  applyStallRecovery(ctx.task, plan, ctx.now)
  ctx.emit('task.stall_retry', plan.message)
  await ctx.persist()
  return true
}

/** Manual retry after a watchdog stall starts on the fallback model instead of the stalling primary. */
export function markStallFallback(task: Task): void {
  if (isStallBlockedReason(task.blockedReason)) task.forceFallbackModel = true
}
