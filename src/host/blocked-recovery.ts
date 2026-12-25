/** Recover blocked tasks without a human: lead triage, bounded auto-retry, triage recreation, and auto-recovery rounds. */
import { autoRetryVerdict } from '../core/auto-retry.ts'
import { isLeadTriageTask, MAX_TRIAGE_ROUNDS, triageEligible, triageSourceId } from '../core/lead-triage.ts'
import type { Run, Task, TaskId } from '../core/types.ts'
import { applyTaskAutoRetry } from './auto-retry.ts'
import { applyLeadTriage } from './lead-triage.ts'
import { snapshotWorkingTree } from './wip-snapshot.ts'

export interface BlockedRecoveryDeps {
  run: Run
  now: string
  emit: (type: string, message: string, taskId?: TaskId, data?: Record<string, unknown>) => void
  persist: () => Promise<void>
}

/** Recovery rounds re-queue a task with fresh budgets instead of resting in `blocked`. */
export const MAX_TASK_RECOVERY_ROUNDS = 12
export const MAX_TRIAGE_RECOVERY_ROUNDS = 4
export const MAX_RUN_RECOVERY_ROUNDS = 48
const MAX_RECOVERIES_PER_PASS = 6

type RecoveryTaskState = Task & { recoveryRounds?: number | undefined; triageRecoveryRounds?: number | undefined }

function recoveryRoundsOf(task: Task): number {
  return (task as RecoveryTaskState).recoveryRounds ?? 0
}

function triageRecoveryRoundsOf(task: Task): number {
  return (task as RecoveryTaskState).triageRecoveryRounds ?? 0
}

function runRecoveryRounds(run: Run): number {
  return run.tasks.reduce((total, task) => total + recoveryRoundsOf(task) + triageRecoveryRoundsOf(task), 0)
}

function reasonOf(task: Task): string {
  return (task.error ?? task.blockedReason ?? '').trim()
}

/** Pending ask_lead pauses are the one legitimate resting block; never auto-recover them. */
function waitingForUser(task: Task): boolean {
  return task.inputRequestId !== undefined || /^Waiting for the user's answer/i.test(reasonOf(task))
}

function configBlocked(task: Task): boolean {
  return /no reviewer role|role not found or disabled/i.test(reasonOf(task))
}

function clip(value: string, max: number): string {
  return value.length <= max ? value : value.slice(0, max - 1) + '…'
}

/** A blocked triage task with no auto-retry budget: recreate triage or fall back to its source instead of resting blocked. */
export function isStuckTriageTask(run: Run, task: Task): boolean {
  return task.status === 'blocked' && isLeadTriageTask(task) && !waitingForUser(task) && !configBlocked(task) && !autoRetryVerdict(run, task).retry
}

function triageSource(run: Run, triageTask: Task): Task | undefined {
  const id = triageSourceId(triageTask)
  return id === undefined ? undefined : run.tasks.find(task => task.id === id)
}

export function canRecoverStuckTriage(run: Run, task: Task): boolean {
  if (!isStuckTriageTask(run, task)) return false
  const source = triageSource(run, task)
  if (source === undefined) return false
  return true // triage recreation or source fallback always resumes the pipeline
}

/** Can this blocked task be recovered automatically (recovery round with fresh budgets)? */
export function canAutoRecover(run: Run, task: Task): boolean {
  if (task.status !== 'blocked' || waitingForUser(task) || configBlocked(task) || isLeadTriageTask(task)) return false
  return recoveryRoundsOf(task) < MAX_TASK_RECOVERY_ROUNDS && runRecoveryRounds(run) < MAX_RUN_RECOVERY_ROUNDS
}

/** Pure predicate used by boot auto-resume and recovery: can this blocked task be retried/triaged/recovered without a human? */
export function canRecoverBlockedTask(run: Run, task: Task): boolean {
  if (task.status !== 'blocked' || waitingForUser(task) || configBlocked(task)) return false
  if (isLeadTriageTask(task)) return autoRetryVerdict(run, task).retry || canRecoverStuckTriage(run, task)
  return triageEligible(run, task) || autoRetryVerdict(run, task).retry || canAutoRecover(run, task)
}

function firstAutoRetry(run: Run, now: string): ReturnType<typeof applyTaskAutoRetry> {
  for (const task of run.tasks) {
    if (task.status !== 'blocked' || waitingForUser(task) || configBlocked(task)) continue
    const applied = applyTaskAutoRetry(run, task, now)
    if (applied !== undefined) return applied
  }
  return undefined
}

function guardHint(reason: string): string | undefined {
  if (/guard policy violation|shared git state is host-owned/i.test(reason)) {
    return 'the host owns git state: do NOT run git stash/checkout/switch/reset/clean/restore/commit/add/push/branch/rebase/merge/cherry-pick; safe read-only git (status/diff/log/show/fetch/ls-remote) is allowed. Finish by editing files inside writeScopes; the host commits and delivers PRs.'
  }
  if (!/Guard redirect loop|role boundary violation/i.test(reason)) return undefined
  const target = /repeated after a redirect \(([^)]*)\)/.exec(reason)?.[1]?.split('|').filter(Boolean).slice(2).join('|') ?? ''
  return 'do NOT attempt the forbidden path/action again' + (target === '' ? '' : ' (' + target + ')') + '; skip it, stay inside writeScopes, and record a handoff/follow-up for the owner role if it is truly required.'
}

function recoveryHint(reason: string): string {
  const guard = guardHint(reason)
  if (guard !== undefined) return guard
  if (/Small PR limit/i.test(reason)) {
    return 'do NOT resubmit the whole WIP. Deliver at most 300 changed lines per non-exempt file and at most 5 files per PR: revert unrelated/large files to HEAD or leave them untouched, commit one smaller coherent slice, and record the rest as explicit follow-up tasks/requests. Split large per-file refactors across sequential tasks instead of forcing one PR.'
  }
  if (/timeout after \d+ms/i.test(reason)) {
    return 'the previous run hit the wall-clock cap after long active work: continue from the existing WIP, avoid redoing completed edits, keep the final response concise, and prioritize the smallest complete deliverable that can pass review.'
  }
  if (/^(?:Execution failed:\s*)?stalled:/i.test(reason)) {
    return 'the agent stalled on a long/hung tool call: split long commands, avoid huge single edits/reads, and finish the smallest complete deliverable.'
  }
  if (/blocking findings|reviewer|verdict|acceptance criterion|criteria|required check|revision budget|lead artifact|followUpTasks/i.test(reason)) {
    return 'address every reviewer finding and gate reason from the previous round; fresh revision/triage budgets apply; trace every acceptance criterion verbatim and verify required checks with evidence.'
  }
  return 'diagnose the exact block reason from the previous attempt, change the approach, stay inside write scope and deliver the complete artifact.'
}

async function autoRecoverTask(deps: BlockedRecoveryDeps, task: Task): Promise<void> {
  const reason = reasonOf(task)
  const rounds = recoveryRoundsOf(task) + 1
  const nextFallback = task.forceFallbackModel !== true
  const hint = recoveryHint(reason)
  Object.assign(task, {
    status: 'ready', error: undefined, blockedReason: undefined, finishedAt: undefined, inputRequestId: undefined,
    autoRetries: 0, triageRounds: 0, revisionsUsed: 0, guardRedirects: 0, guardSignatures: [], artifactRejects: 0, stallRetries: 0,
    forceFallbackModel: nextFallback, recoveryRounds: rounds, updatedAt: deps.now,
    retryContext: '[auto-recovery] Automatic recovery round ' + String(rounds) + '/' + String(MAX_TASK_RECOVERY_ROUNDS) + ' after: ' + clip(reason, 700) + '\nHint: ' + hint + '\nFresh budgets apply: change the approach and do not repeat the blocked behavior. If the same structural blocker recurs, the host re-plans/triages or accepts a smaller valid deliverable instead of resting in blocked.',
  })
  deps.run.counters = { ...deps.run.counters, revisions: 0 }
  Object.assign(deps.run, { updatedAt: deps.now })
  deps.emit('task.auto_recovery', 'Auto-recovery ' + task.key + ' (round ' + String(rounds) + '/' + String(MAX_TASK_RECOVERY_ROUNDS) + '): ' + clip(reason, 200), task.id, { round: rounds, max: MAX_TASK_RECOVERY_ROUNDS, reason: clip(reason, 600), hint })
  await deps.persist()
}

async function recreateTriage(deps: BlockedRecoveryDeps, triageTask: Task, source: Task): Promise<void> {
  const reason = reasonOf(triageTask)
  const rounds = triageRecoveryRoundsOf(source) + 1
  Object.assign(triageTask, { status: 'cancelled', error: reason, blockedReason: reason, finishedAt: deps.now, updatedAt: deps.now })
  source.dependsOn = source.dependsOn.filter(id => id !== triageTask.id)
  deps.emit('task.triage_failed', 'Lead triage ' + triageTask.key + ' failed (' + clip(reason, 200) + '); recreating triage (recovery round ' + String(rounds) + '/' + String(MAX_TRIAGE_RECOVERY_ROUNDS) + ')', triageTask.id, { reason: clip(reason, 600), sourceTaskId: source.id, recoveryRound: rounds })
  Object.assign(source, { triageRecoveryRounds: rounds, updatedAt: deps.now })
  const next = await applyLeadTriage(deps, source, 'Previous lead triage ' + triageTask.key + ' failed: ' + clip(reason, 500))
  next.forceFallbackModel = triageTask.forceFallbackModel !== true
  Object.assign(deps.run, { updatedAt: deps.now })
  deps.emit('task.triage_retry', 'Recreating lead triage ' + next.key + ' for ' + source.key + ' (recovery round ' + String(rounds) + '/' + String(MAX_TRIAGE_RECOVERY_ROUNDS) + ', ' + (next.forceFallbackModel ? 'fallback model' : 'primary model') + ')', next.id, { sourceTaskId: source.id, previousTriageKey: triageTask.key, round: rounds, max: MAX_TRIAGE_RECOVERY_ROUNDS, forceFallbackModel: next.forceFallbackModel })
  await deps.persist()
}

/** Cancel a permanently stuck triage task and resume its paused source with fresh budgets (triage fallback after recovery cap). */
async function fallbackFromTriage(deps: BlockedRecoveryDeps, triageTask: Task): Promise<boolean> {
  const reason = reasonOf(triageTask)
  const source = triageSource(deps.run, triageTask)
  Object.assign(triageTask, { status: 'cancelled', blockedReason: reason, error: reason, finishedAt: deps.now, updatedAt: deps.now })
  deps.emit('task.triage_failed', 'Lead triage ' + triageTask.key + ' failed (' + clip(reason, 200) + '); falling back to source task', triageTask.id, { reason: clip(reason, 600), sourceTaskId: source?.id ?? null })
  if (source === undefined) { await deps.persist(); return false }
  source.dependsOn = source.dependsOn.filter(id => id !== triageTask.id)
  Object.assign(source, {
    status: 'ready', error: undefined, blockedReason: undefined, finishedAt: undefined, updatedAt: deps.now,
    autoRetries: 0, revisionsUsed: 0, guardRedirects: 0, guardSignatures: [], artifactRejects: 0, triageRounds: MAX_TRIAGE_ROUNDS,
    retryContext: '[triage-fallback] Lead triage ' + triageTask.key + ' did not complete after ' + String(triageRecoveryRoundsOf(source)) + ' recovery round(s) (' + clip(reason, 400) + '). Resume this task directly with fresh budgets; if the structural blocker persists, produce the smallest valid deliverable/handoff or ask_lead instead of looping.',
  })
  Object.assign(deps.run, { updatedAt: deps.now })
  deps.emit('task.auto_retry', 'Auto-retry ' + source.key + ' (triage fallback): ' + clip(reason, 200), source.id, { triageFallback: true, triageKey: triageTask.key })
  await deps.persist()
  return true
}

/** Recover the first recoverable blocked task: stuck triage → triage/auto retry → auto-recovery round; returns false only for user-input/config/cap blocks. */
async function recoverOne(deps: BlockedRecoveryDeps): Promise<boolean> {
  const stuck = deps.run.tasks.find(task => isStuckTriageTask(deps.run, task))
  if (stuck !== undefined) {
    const source = triageSource(deps.run, stuck)
    if (source !== undefined && triageRecoveryRoundsOf(source) < MAX_TRIAGE_RECOVERY_ROUNDS && runRecoveryRounds(deps.run) < MAX_RUN_RECOVERY_ROUNDS) {
      await recreateTriage(deps, stuck, source)
      return true
    }
    if (await fallbackFromTriage(deps, stuck)) return true
  }
  const triageCandidate = deps.run.tasks.find(task => task.status === 'blocked' && !waitingForUser(task) && triageEligible(deps.run, task))
  if (triageCandidate !== undefined) {
    await applyLeadTriage(deps, triageCandidate, reasonOf(triageCandidate))
    return true
  }
  const applied = firstAutoRetry(deps.run, deps.now)
  if (applied !== undefined) {
    deps.emit('task.auto_retry', 'Auto-retry ' + applied.key + ' (' + String(applied.attempt) + '/' + String(applied.max) + '): ' + clip(applied.reason, 200), applied.taskId, { attempt: applied.attempt, max: applied.max, reason: clip(applied.reason, 600), hint: applied.hint })
    await deps.persist()
    return true
  }
  const recoveryCandidate = deps.run.tasks.find(task => canAutoRecover(deps.run, task))
  if (recoveryCandidate !== undefined) {
    await autoRecoverTask(deps, recoveryCandidate)
    return true
  }
  return false
}

async function recoverRounds(deps: BlockedRecoveryDeps, remaining: number): Promise<number> {
  if (remaining <= 0) return 0
  if (!(await recoverOne(deps))) return 0
  return 1 + await recoverRounds(deps, remaining - 1)
}

/** Recover every recoverable blocked task (bounded per pass) so no task waits behind another task's single recovery. */
export async function recoverBlockedTask(deps: BlockedRecoveryDeps): Promise<boolean> {
  if (deps.run.tasks.some(task => task.status === 'blocked')) {
    const snapshot = await snapshotWorkingTree(deps.run.cwd, { runId: deps.run.id, label: 'before-recovery', now: deps.now })
    if (snapshot !== undefined) deps.emit('git.wip_snapshot', 'WIP snapshot before recovery: ' + snapshot.commit.slice(0, 8) + ' @ ' + snapshot.ref, undefined, { ...snapshot, reason: 'recovery' })
  }
  return (await recoverRounds(deps, MAX_RECOVERIES_PER_PASS)) > 0
}
