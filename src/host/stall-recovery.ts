/** Stall recovery: when the watchdog aborts a silent child, retry once on the role's documented fallback model. */
import { isActiveRun, recordFinalReview } from '../core/run.ts'
import { evaluateFinalGate } from '../core/review.ts'
import type { RoleConfig, Run, Task } from '../core/types.ts'
import { bindingLabel } from './runner-utils.ts'

export interface StallRecoveryPlan {
  retry: boolean
  fallback: boolean
  message: string
}

const NO_RECOVERY: StallRecoveryPlan = { retry: false, fallback: false, message: '' }

/** Stall retries alternate primary↔fallback; bounded so a broken provider cannot loop forever. */
export const MAX_STALL_RETRIES = 4

type StallTaskState = Task & { stallRetries?: number | undefined }

function stallRetriesOf(task: Task): number {
  return (task as StallTaskState).stallRetries ?? 0
}

export function isStallError(error: unknown): boolean {
  return error instanceof Error && /^(?:Execution failed:\s*)?stalled:/i.test(error.message.trim())
}

export function isStallBlockedReason(reason: string | undefined): boolean {
  return reason?.startsWith('Execution failed: stalled:') === true
}

/** Plan automatic recovery for a watchdog stall: alternate primary↔fallback (bounded), switching model on every stall. */
export function planStallRecovery(task: Task, role: RoleConfig, error: unknown): StallRecoveryPlan {
  if (!isStallError(error)) return NO_RECOVERY
  const used = stallRetriesOf(task)
  if (used >= MAX_STALL_RETRIES) return NO_RECOVERY
  const suffix = ' (attempt ' + String(task.attempts + 1) + ', stall retry ' + String(used + 1) + '/' + String(MAX_STALL_RETRIES) + ')'
  if (task.forceFallbackModel === true) {
    return { retry: true, fallback: false, message: 'Agent stalled on fallback model ' + bindingLabel(role.fallbackModel ?? role.model) + '; retrying ' + task.key + ' on primary model ' + bindingLabel(role.model) + suffix }
  }
  if (role.fallbackModel === undefined) return NO_RECOVERY
  return { retry: true, fallback: true, message: 'Agent stalled on ' + bindingLabel(role.model) + '; retrying ' + task.key + ' on fallback model ' + bindingLabel(role.fallbackModel) + suffix }
}

/** Requeue the stalled task; revisionFeedback, reviewRound and attempts are preserved; the next model alternates. */
export function applyStallRecovery(task: Task, plan: StallRecoveryPlan, now: string): void {
  task.status = 'ready'
  task.blockedReason = undefined
  task.error = undefined
  task.finishedAt = undefined
  task.updatedAt = now
  task.forceFallbackModel = plan.fallback
  ;(task as StallTaskState).stallRetries = stallRetriesOf(task) + 1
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
  if (!isStallBlockedReason(task.blockedReason) && !isStallBlockedReason(task.error)) return
  task.forceFallbackModel = true
  ;(task as StallTaskState).stallRetries = 0
}

/** On boot/restart, resume tasks blocked only because the last attempt stalled (retry on the fallback model). */
export function resumeStalledOnBoot(run: Run, now: string): Task[] {
  if (run.status !== 'needs_human') return []
  const blocked = run.tasks.filter(task => task.status === 'blocked' || task.status === 'failed')
  if (blocked.length === 0 || blocked.some(task => !isStallBlockedReason(task.blockedReason))) return []
  for (const task of blocked) {
    task.forceFallbackModel = true
    task.status = 'ready'
    task.blockedReason = undefined
    task.error = undefined
    task.finishedAt = undefined
    task.revisionsUsed = 0
    task.updatedAt = now
  }
  run.status = 'running'
  run.statusReason = undefined
  run.finishedAt = undefined
  run.updatedAt = now
  return blocked
}

/** On boot, resume a needs_human run that has runnable pending tasks and no blocked/failed/in-flight work (e.g. queued follow-ups). */
export function resumePendingOnBoot(run: Run, now: string): Task[] {
  if (run.status !== 'needs_human') return []
  if (run.tasks.some(task => task.status === 'blocked' || task.status === 'failed' || task.status === 'in_progress' || task.status === 'in_review')) return []
  const pending = run.tasks.filter(task => task.status === 'ready' || task.status === 'changes_requested')
  if (pending.length === 0) return []
  run.status = 'running'
  run.statusReason = undefined
  run.finishedAt = undefined
  run.updatedAt = now
  return pending
}

export interface BootRecoveryPlan {
  needsRecovery: boolean
  stalled: Task[]
  resumed: Task[]
  completedFinal: boolean
  resumeFinal: boolean
  action: 'skip' | 'complete' | 'recover'
}

/** Re-evaluate a stored final PASS verdict with the current gate logic; completes the run when it now passes (no LLM rerun). */
export function recoverFinalPassOnBoot(run: Run, now: string): boolean {
  if (run.status !== 'needs_human') return false
  const record = run.finalReviewRecord
  if (record?.verdict !== 'pass') return false
  if (!run.tasks.every(task => task.status === 'done')) return false
  if (evaluateFinalGate(record, run).outcome !== 'pass') return false
  recordFinalReview(run, record, now)
  return run.finalReviewDecision?.outcome === 'pass'
}

/** Boot recovery for an interrupted final gate: all tasks done, no stored final review, run was interrupted -> rerun final gate. */
export function resumeFinalOnBoot(run: Run, now: string): boolean {
  if (run.status !== 'needs_human') return false
  if (!run.tasks.every(task => task.status === 'done')) return false
  if (run.finalReviewRecord !== undefined) return false
  if (!/interrupted by a host restart or unload/i.test(run.statusReason ?? '')) return false
  run.status = 'running'
  run.statusReason = undefined
  run.finishedAt = undefined
  run.updatedAt = now
  return true
}

function planOutcome(needsRecovery: boolean, stalled: readonly Task[], resumed: readonly Task[]): { idle: boolean; action: 'recover' | 'skip' } {
  const idle = !needsRecovery && stalled.length === 0 && resumed.length === 0
  return { idle, action: idle ? 'skip' : 'recover' }
}

/** Decide what boot recovery applies to a run: interrupted active work, stalled-only block, or pending runnable tasks. */
export function planBootRecovery(run: Run, now: string): BootRecoveryPlan {
  const needsRecovery = isActiveRun(run) || run.tasks.some(task => task.status === 'in_progress' || task.status === 'in_review')
  const stalled = resumeStalledOnBoot(run, now)
  const resumed = !needsRecovery && stalled.length === 0 ? resumePendingOnBoot(run, now) : []
  const outcome = planOutcome(needsRecovery, stalled, resumed)
  const completedFinal = outcome.idle && recoverFinalPassOnBoot(run, now)
  const resumeFinal = outcome.idle && !completedFinal && resumeFinalOnBoot(run, now)
  const action: BootRecoveryPlan['action'] = completedFinal ? 'complete' : resumeFinal ? 'recover' : outcome.action
  return { needsRecovery, stalled, resumed, completedFinal, resumeFinal, action }
}

export interface BootResumeDeps {
  emitTask: (type: string, message: string, taskId: string) => void
  emitRun?: (type: string, message: string, data?: Record<string, unknown>) => void
  persist: () => Promise<void>
  drive: () => void
}

/** Persist boot recovery events for resumed stalled/pending tasks and start the run driver. */
export async function bootResumeRun(stalled: readonly Task[], deps: BootResumeDeps, resumed: readonly Task[] = []): Promise<void> {
  for (const task of stalled) deps.emitTask('task.stall_retry', 'Boot recovery: retrying stalled ' + task.key + ' on the fallback model', task.id)
  if (resumed.length > 0) deps.emitRun?.('run.resumed', 'Boot recovery: resumed run with pending tasks', { ready: resumed.map(task => task.key) })
  await deps.persist()
  if (stalled.length > 0 || resumed.length > 0) deps.drive()
}
