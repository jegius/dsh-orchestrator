/** Run lifecycle actions: cancel, retry, replan/unblock, manual acceptance, reject and delete. */
import { randomUUID } from 'node:crypto'
import type { GateDecision, Review, Run, RunId, Task, TaskId } from '../core/types.ts'
import type { RunActionRequest } from '../core/protocol.ts'
import { cancelRun, recordReview } from '../core/index.ts'
import { buildRunArtifact } from '../core/run-artifact.ts'
import { badRequest, conflict, notFound } from './errors.ts'
import { clip, errorMessage, isActive, isTerminal, nowIso } from './service-helpers.ts'
import type { RunEventEmitter, RunPersister } from './ops-types.ts'
import { deleteRunRecord } from './run-delete.ts'
import { approveMergeAction } from './pr-merge.ts'
import { detectPrApprovalAction } from './pr-approval-actions.ts'
import { markStallFallback } from './stall-recovery.ts'
import { snapshotAction } from './wip-snapshot.ts'
import type { ChatStore } from './chat-store.ts'
import type { StateStore } from './store.ts'
export interface RunActionDeps extends RunEventEmitter, RunPersister {
  store: StateStore
  chatStore: ChatStore
  drivers: ReadonlyMap<RunId, AbortController>
  releaseRunner: (runId: RunId) => void
  blockTask: (run: Run, taskId: TaskId, reason: string) => Promise<void>
  syncRevisionStatus: (run: Run) => Promise<void>
  drive: (runId: RunId) => void
  notifyWaiters: (runId: RunId) => void
  setActiveRunId: (runId: RunId | undefined) => void
  bumpRevision: () => void
}
interface ActionContext {
  deps: RunActionDeps
  runId: RunId
  run: Run
  input: RunActionRequest
  reason: string
}
function readReason(input: RunActionRequest): string {
  return typeof input.reason === 'string' ? input.reason.trim() : ''
}
function isSettledForCancel(status: Run['status']): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled'
}
function isCancellableTask(task: Task): boolean {
  return task.status !== 'done' && task.status !== 'cancelled' && task.status !== 'blocked' && task.status !== 'failed'
}
function requireActionTask(run: Run, taskId: string | undefined, action: string): Task {
  if (!taskId) throw badRequest('taskId is required for ' + action + '.')
  const task = run.tasks.find(candidate => candidate.id === taskId)
  if (!task) throw notFound('Unknown task: ' + taskId)
  return task
}
function selectReplanTargets(run: Run, input: RunActionRequest): Task[] {
  if (input.action === 'replan') {
    return run.tasks.filter(task => task.status === 'blocked' || task.status === 'failed' || task.status === 'changes_requested')
  }
  return run.tasks.filter(task => input.taskId ? task.id === input.taskId : (task.status === 'blocked' || task.status === 'failed'))
}
async function approveMergeRunAction(context: ActionContext): Promise<Run> {
  const { deps, run, runId, reason } = context
  return await approveMergeAction({ run, reason, emit: (type, message, data) => { deps.emit(run, type, message, undefined, data) }, persist: () => deps.persist(run), releaseRunner: () => { deps.releaseRunner(runId) }, notifyWaiters: () => { deps.notifyWaiters(runId) } })
}
async function deleteRunAction(context: ActionContext): Promise<Run> {
  const { deps, run, runId } = context
  if (isActive(run.status)) throw conflict('Cancel the run before deleting it.')
  const removed = await deleteRunRecord({ store: deps.store, chatStore: deps.chatStore, releaseRunner: deps.releaseRunner }, runId)
  if (removed === undefined) throw notFound('Unknown run: ' + runId)
  deps.setActiveRunId(deps.store.getActiveRunId())
  deps.bumpRevision()
  return removed
}
async function cancelAction(context: ActionContext): Promise<Run> {
  const { deps, run, runId, reason } = context
  // A needs_human run is still cancellable; only an already-settled outcome is a no-op.
  if (isSettledForCancel(run.status)) return run
  const controller = deps.drivers.get(runId)
  controller?.abort(new Error('cancelled by user'))
  cancelRun(run, reason || 'Cancelled by user.', nowIso())
  await deps.syncRevisionStatus(run)
  for (const task of run.tasks) {
    if (isCancellableTask(task)) {
      task.status = 'cancelled'
      task.updatedAt = nowIso()
    }
  }
  run.status = 'cancelled'
  run.finishedAt = run.finishedAt ?? nowIso()
  run.statusReason = reason || 'Cancelled by user.'
  deps.emit(run, 'run.cancelled', run.statusReason)
  await deps.persist(run)
  deps.releaseRunner(runId)
  deps.notifyWaiters(runId)
  return run
}
const retryContextOf = (task: Task, reason: string | undefined): string | undefined => task.error ?? task.blockedReason ?? (reason !== undefined && reason !== '' ? reason : undefined)
async function retryTaskAction(context: ActionContext): Promise<Run> {
  const { deps, run, runId, input, reason } = context
  const task = requireActionTask(run, input.taskId, 'retry_task')
  if (task.status === 'done') throw conflict('Task ' + task.key + ' is already done.')
  if (task.status === 'in_progress' || task.status === 'in_review') throw conflict('Task ' + task.key + ' is currently running.')
  const previous = task.status
  markStallFallback(task)
  task.status = 'ready'
  Object.assign(task, { retryContext: retryContextOf(task, reason), blockedReason: undefined, error: undefined, inputRequestId: undefined, guardRedirects: 0, guardSignatures: [], artifactRejects: 0, autoRetries: 0, triageRounds: 0, recoveryRounds: 0, triageRecoveryRounds: 0, stallRetries: 0 })
  task.revisionsUsed = 0
  if (isTerminal(run.status) && run.status !== 'cancelled' && run.status !== 'failed') {
    run.status = 'running'
    run.finishedAt = undefined
    run.statusReason = undefined
  }
  deps.emit(run, 'task.retry', 'Manual retry of ' + task.key + ' (previous status: ' + previous + ')', task.id, { reason: reason || null })
  await deps.persist(run)
  deps.drive(runId)
  return run
}
async function replanAction(context: ActionContext): Promise<Run> {
  const { deps, run, runId, input, reason } = context
  const targets = selectReplanTargets(run, input)
  if (targets.length === 0) throw conflict('No blocked tasks to replan.')
  for (const task of targets) {
    markStallFallback(task)
    task.status = 'ready'
    Object.assign(task, { retryContext: retryContextOf(task, reason), blockedReason: undefined, error: undefined, inputRequestId: undefined, guardRedirects: 0, guardSignatures: [], artifactRejects: 0, autoRetries: 0, triageRounds: 0, recoveryRounds: 0, triageRecoveryRounds: 0, stallRetries: 0 })
    task.finishedAt = undefined
    task.revisionsUsed = 0
    task.updatedAt = nowIso()
  }
  run.status = 'running'
  run.finishedAt = undefined
  run.statusReason = undefined
  deps.emit(run, 'run.replanned', 'Manual replan: ' + String(targets.length) + ' task(s) returned to the queue' + (reason ? ' (' + reason + ')' : ''), undefined, { tasks: targets.map(task => task.key) })
  await deps.persist(run)
  deps.drive(runId)
  return run
}
function assertManualRunOpen(run: Run): void {
  if (run.status === 'cancelled' || run.status === 'failed' || run.status === 'completed') {
    throw conflict('Run is already ' + run.status + '; manual acceptance is not available.')
  }
}
function assertManualTaskOpen(task: Task): void {
  if (task.status === 'done') throw conflict('Task ' + task.key + ' is already done.')
  if (task.status === 'in_progress' || task.status === 'in_review') throw conflict('Task ' + task.key + ' is currently running; wait for it to settle before manual acceptance.')
}
function buildManualReview(task: Task, taskId: TaskId, reason: string, now: string): Review {
  return {
    id: 'manual-' + randomUUID().slice(0, 8),
    taskId,
    round: task.reviews.length + 1,
    reviewerRoleId: 'owner',
    reviewerModel: 'human',
    verdict: 'pass',
    summary: 'Manual acceptance by owner: ' + clip(reason, 500),
    findings: [],
    checks: [{ name: 'manual-acceptance', status: 'passed', required: false, evidence: reason }],
    criteria: task.acceptanceCriteria.map(criterion => ({ criterion, status: 'met' as const, evidence: 'Accepted manually by owner: ' + reason })),
    confidence: 1,
    source: 'manual',
    createdAt: now,
  }
}
function recordManualReview(run: Run, taskId: TaskId, review: Review, now: string): GateDecision {
  let decision: GateDecision
  try {
    decision = recordReview(run, taskId, review, { maxRevisions: 0, manual: true }, now)
  } catch (error) {
    throw conflict('Could not record manual acceptance: ' + errorMessage(error))
  }
  if (decision.outcome !== 'pass') throw conflict('Manual acceptance was not applied: ' + decision.reasons.join('; '))
  return decision
}
async function manualAcceptAction(context: ActionContext): Promise<Run> {
  const { deps, run, runId, input, reason } = context
  assertManualRunOpen(run)
  const taskId = input.taskId
  if (!taskId) throw badRequest('taskId is required for manual_accept.')
  if (reason.length === 0) throw badRequest('A reason is required for manual_accept.')
  const task = run.tasks.find(candidate => candidate.id === taskId)
  if (!task) throw notFound('Unknown task: ' + taskId)
  assertManualTaskOpen(task)
  const now = nowIso()
  const review = buildManualReview(task, taskId, reason, now)
  recordManualReview(run, taskId, review, now)
  deps.emit(run, 'task.manual_accept', 'Manual acceptance of ' + task.key + ': ' + clip(reason, 200), taskId, { reason })
  if (run.status === 'needs_human') {
    run.status = 'running'
    run.finishedAt = undefined
    run.statusReason = undefined
  }
  await deps.persist(run)
  if (isActive(run.status)) deps.drive(runId)
  return run
}
async function rejectTaskAction(context: ActionContext): Promise<Run> {
  const { deps, run, runId, input, reason } = context
  const task = requireActionTask(run, input.taskId, 'reject_task')
  await deps.blockTask(run, task.id, 'Rejected by owner' + (reason ? ': ' + reason : '.'))
  if (isActive(run.status)) {
    run.status = 'needs_human'
    run.statusReason = 'Owner rejected task ' + task.key + (reason ? ': ' + reason : '.')
    run.finishedAt = nowIso()
    deps.emit(run, 'run.needs_human', run.statusReason)
    await deps.persist(run)
    deps.notifyWaiters(runId)
  }
  return run
}
function assertFinalAcceptable(run: Run, action: string): void {
  if (run.status !== 'needs_human') {
    throw conflict('Manual final acceptance is available only when the run needs a human decision (current status: ' + run.status + ').')
  }
  if (run.tasks.length === 0) throw conflict('Run has no tasks; nothing to accept.')
  if (run.delivery?.humanGateStatus === 'pending' || run.delivery?.humanGateStatus === 'merge_failed') throw conflict('Human gate is pending: approve and merge the small PRs with approve_merge instead of manual final acceptance.')
  const unfinished = run.tasks.filter(task => task.status !== 'done')
  if (unfinished.length > 0) {
    throw conflict('Resolve unfinished tasks before ' + action + ': ' + unfinished.map(task => task.key + ' (' + task.status + ')').join(', '))
  }
}
function assertFinalRetryable(run: Run): void {
  if (run.status !== 'needs_human') {
    throw conflict('Retrying the final gate is available only when the run needs a human decision (current status: ' + run.status + ').')
  }
  if (!run.finalReview.required) {
    throw conflict('This playbook has no separate final gate; use retry_task/replan or accept_final.')
  }
  if (run.delivery?.humanGateStatus === 'pending' || run.delivery?.humanGateStatus === 'merge_failed') throw conflict('Human gate is pending: approve/merge the small PRs or cancel; retrying the final gate is not available.')
  if (run.tasks.length === 0 || run.tasks.some(task => task.status !== 'done')) {
    throw conflict('All tasks must be done before retrying the final gate.')
  }
}
/** Explicit owner override after the final gate escalated: completes the run with an audit trail, keeping the gate record. */
async function acceptFinalAction(context: ActionContext): Promise<Run> {
  const { deps, run, runId, reason } = context
  assertFinalAcceptable(run, 'manual final acceptance')
  if (reason.length < 3) throw badRequest('A reason (at least 3 characters) is required for manual final acceptance.')
  const summary = 'Accepted manually by owner after human review: ' + reason
  run.artifact = buildRunArtifact(run, summary)
  run.status = 'completed'
  run.finishedAt = nowIso()
  run.statusReason = summary
  deps.emit(run, 'run.manual_accept', 'Final result accepted manually by owner: ' + clip(reason, 240), undefined, {
    reason,
    override: 'final_gate',
    finalGateOutcome: run.finalReviewDecision?.outcome ?? null,
  })
  deps.emit(run, 'run.completed', 'Run completed by owner override: ' + clip(reason, 200), undefined, { manual: true, tasks: run.tasks.length })
  await deps.persist(run)
  deps.releaseRunner(runId)
  deps.notifyWaiters(runId)
  return run
}
/** Re-run the final reviewer when all tasks are done and the gate escalated; clears the previous gate records. */
async function retryFinalGateAction(context: ActionContext): Promise<Run> {
  const { deps, run, runId, reason } = context
  assertFinalRetryable(run)
  run.status = 'running'
  run.finishedAt = undefined
  run.statusReason = undefined
  delete run.finalReviewRecord
  delete run.finalReviewTrace
  delete run.finalReviewDecision
  deps.emit(run, 'run.final_gate_retry', 'Manual retry of the final gate' + (reason ? ' (' + clip(reason, 160) + ')' : ''), undefined, { reason: reason || null })
  await deps.persist(run)
  deps.drive(runId)
  return run
}
function dispatchRunAction(context: ActionContext): Promise<Run> {
  if (context.input.action === 'approve_merge') return approveMergeRunAction(context)
  if (context.input.action === 'detect_pr_approval') return detectPrApprovalAction(context)
  return dispatchCoreAction(context)
}
function dispatchCoreAction(context: ActionContext): Promise<Run> {
  switch (context.input.action) {
  case 'delete_run':
    return deleteRunAction(context)
  case 'cancel':
    return cancelAction(context)
  case 'retry_task':
    return retryTaskAction(context)
  case 'replan':
  case 'unblock':
    return replanAction(context)
  case 'manual_accept':
    return manualAcceptAction(context)
  case 'accept_final':
    return acceptFinalAction(context)
  case 'retry_final_gate':
    return retryFinalGateAction(context)
  case 'reject_task':
    return rejectTaskAction(context)
  default:
    return Promise.reject(badRequest('Unsupported action: ' + context.input.action))
  }
}
/** Execute one owner/system run action; returns the mutated run (the caller appends the state snapshot). */
export async function executeRunAction(deps: RunActionDeps, runId: RunId, input: RunActionRequest): Promise<Run> {
  if (input === null || typeof input !== 'object') throw badRequest('Expected a JSON object.')
  const run = deps.store.getRun(runId)
  if (!run) throw notFound('Unknown run: ' + runId)
  await snapshotAction(run, input.action, deps)
  return dispatchRunAction({ deps, runId, run, input, reason: readReason(input) })
}
