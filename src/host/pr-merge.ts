/**
 * Human gate completion and approve/merge action: auto-merge when humanGate is disabled, otherwise hold the run
 * for human review and merge on approval.
 */
import type { HumanGateStatus, PullRequest } from '../core/delivery.ts'
import type { Run } from '../core/types.ts'
import { buildRunArtifact } from '../core/run-artifact.ts'
import { badRequest, conflict } from './errors.ts'
import { mergePrBranches, withRunLock } from './pr-git.ts'
import { pushBranchToOrigin } from './git-push.ts'
import { appendPrsToArtifact, ensureDelivery, markReady, type DeliveryDeps, type DeliveryEmit } from './pr-delivery.ts'

function clip(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max - 1) + '…'
}

interface RunOutcome {
  status: Run['status']
  finishedAt: string
  statusReason: string
}

function applyRunOutcome(run: Run, outcome: RunOutcome): void {
  run.status = outcome.status
  run.finishedAt = outcome.finishedAt
  run.statusReason = outcome.statusReason
}

interface GatePatch {
  status: HumanGateStatus
  mergeError?: string | undefined
  mergedAt?: string
  humanReviewedAt?: string
  humanReviewNote?: string
}

function applyGatePatch(run: Run, patch: GatePatch): void {
  const delivery = ensureDelivery(run)
  delivery.humanGateStatus = patch.status
  if (patch.mergedAt !== undefined) delivery.mergedAt = patch.mergedAt
  if (patch.humanReviewedAt !== undefined) delivery.humanReviewedAt = patch.humanReviewedAt
  if (patch.humanReviewNote !== undefined) delivery.humanReviewNote = patch.humanReviewNote
  if (patch.mergeError !== undefined) delivery.mergeError = patch.mergeError
  else delete delivery.mergeError
}

interface MergeResult {
  ok: boolean
  error?: string
  prs: PullRequest[]
}

async function pushBaseBranch(deps: DeliveryDeps & { now: string }, base: string): Promise<string | undefined> {
  const delivery = ensureDelivery(deps.run)
  const baseline = delivery.baseline
  if (baseline?.eligible !== true) return undefined
  const push = await pushBranchToOrigin(baseline.root, base)
  const data = { branch: base, remote: push.remote }
  if (push.pushed) { delivery.basePushedAt = deps.now; deps.emit('git.pushed', 'Base branch ' + base + ' pushed to origin after merge', data); return undefined }
  if (!push.remote) { deps.emit('git.push_skipped', 'Base branch ' + base + ' not pushed: no origin remote configured', data); return undefined }
  const error = push.error ?? 'git push failed'
  delivery.basePushError = error
  deps.emit('git.push_failed', 'Base branch push failed after merge: ' + error, { ...data, error })
  return error
}

function pushFailureOutcome(deps: DeliveryDeps & { now: string }, base: string, error: string, note?: string): void {
  const where = note === undefined ? '' : ' (' + clip(note, 120) + ')'
  applyRunOutcome(deps.run, { status: 'needs_human', finishedAt: deps.now, statusReason: 'PRs merged locally into ' + base + where + ' but push to origin failed: ' + error + '. Push the base branch manually or fix remote/auth, then retry/complete.' })
  deps.run.artifact = buildRunArtifact(deps.run, deps.run.statusReason ?? '')
  appendPrsToArtifact(deps.run)
  deps.emit('run.needs_human', deps.run.statusReason ?? 'Base push failed', { baseBranch: base, prs: deps.run.delivery?.prs.length ?? 0, error })
}

async function approvePushFailed(deps: ApproveMergeDeps, input: { base: string; error: string; note: string; now: string }): Promise<void> {
  const delivery = ensureDelivery(deps.run)
  applyGatePatch(deps.run, { status: 'approved', mergedAt: input.now, humanReviewedAt: input.now, humanReviewNote: input.note })
  pushFailureOutcome({ ...deps, now: input.now }, input.base, input.error, input.note)
  deps.emit('run.human_gate_approved', 'Human gate approved; PRs merged locally into ' + input.base + ' but base push failed — ' + clip(input.note, 200), { reason: input.note, prs: delivery.prs.map(pr => pr.id), baseBranch: input.base, pushError: input.error })
  await deps.persist()
  deps.notifyWaiters()
}

async function completeApproved(deps: ApproveMergeDeps, input: { base: string; note: string; now: string; merged: { prs: PullRequest[] } }): Promise<void> {
  const { run, emit, persist, releaseRunner, notifyWaiters } = deps
  const delivery = ensureDelivery(run)
  const count = delivery.prs.length
  applyGatePatch(run, { status: 'approved', mergedAt: input.now, humanReviewedAt: input.now, humanReviewNote: input.note })
  applyRunOutcome(run, { status: 'completed', finishedAt: input.now, statusReason: 'Human gate approved: ' + String(count) + ' small PR(s) merged into ' + input.base + ' — ' + clip(input.note, 200) })
  run.artifact = buildRunArtifact(run, 'Human gate approved by owner: ' + clip(input.note, 500))
  appendPrsToArtifact(run)
  emit('run.human_gate_approved', 'Human gate approved: ' + String(count) + ' small PR(s) merged into ' + input.base + ' — ' + clip(input.note, 200), { reason: input.note, prs: delivery.prs.map(pr => pr.id), baseBranch: input.base })
  for (const pr of input.merged.prs) emit('pr.merged', pr.id + ' merged into ' + input.base + ': ' + pr.title, { prId: pr.id, mergeCommit: pr.mergeCommit ?? null })
  emit('run.completed', 'Run completed: ' + String(count) + ' small PR(s) approved and merged into ' + input.base, { tasks: run.tasks.length, prs: delivery.prs.map(pr => pr.id) })
  await persist()
  releaseRunner()
  notifyWaiters()
}

async function mergeDeliveryPrs(run: Run, now: string): Promise<MergeResult> {
  const delivery = ensureDelivery(run)
  const baseline = delivery.baseline
  if (!baseline?.eligible) return { ok: false, error: 'git baseline is not eligible', prs: [] }
  const pending = delivery.prs.filter(pr => pr.status !== 'merged')
  const result = await mergePrBranches({ cwd: baseline.root, baseBranch: baseline.baseBranch, baseCommit: baseline.baseCommit, prs: pending })
  const mergedBranches = new Map(result.merged.map(item => [item.branch, item.mergeCommit]))
  const merged: PullRequest[] = []
  for (const pr of pending) {
    const mergeCommit = mergedBranches.get(pr.branch)
    if (mergeCommit !== undefined) {
      pr.status = 'merged'
      pr.mergedAt = now
      pr.mergeCommit = mergeCommit
      merged.push(pr)
    } else {
      pr.status = 'merge_failed'
      pr.blockedReason = result.failed?.error ?? 'merge failed'
    }
  }
  return result.failed === undefined ? { ok: true, prs: merged } : { ok: false, error: result.failed.error, prs: merged }
}

async function autoMergeFailed(deps: DeliveryDeps & { now: string }, error: string | undefined): Promise<'held'> {
  const { run, emit, persist, now } = deps
  const delivery = ensureDelivery(run)
  const reason = error ?? 'unknown error'
  applyGatePatch(run, { status: 'merge_failed', mergeError: error })
  applyRunOutcome(run, { status: 'needs_human', finishedAt: now, statusReason: 'Auto-merge failed: ' + reason + '. Review PRs and retry approve/merge or resolve conflicts.' })
  emit('run.merge_failed', 'Auto-merge failed: ' + reason, { prs: delivery.prs.map(pr => pr.id), error: error ?? null })
  emit('run.needs_human', run.statusReason ?? 'Auto-merge failed', { mergeFailed: true })
  await persist()
  return 'held'
}

async function autoMergeGate(deps: DeliveryDeps & { now: string }): Promise<'completed' | 'held'> {
  const { run, emit, persist, now } = deps
  const delivery = ensureDelivery(run)
  const base = delivery.baseline?.baseBranch ?? 'main'
  const count = delivery.prs.length
  const merged = await mergeDeliveryPrs(run, now)
  if (!merged.ok) return await autoMergeFailed(deps, merged.error)
  const pushError = await pushBaseBranch(deps, base)
  if (pushError !== undefined) { pushFailureOutcome({ ...deps, now }, base, pushError); await persist(); return 'held' }
  applyGatePatch(run, { status: 'auto_approved', mergedAt: now })
  applyRunOutcome(run, { status: 'completed', finishedAt: now, statusReason: 'Completed: ' + String(count) + ' small PR(s) auto-merged into ' + base + ' (human gate disabled)' })
  run.artifact = buildRunArtifact(run, run.statusReason ?? '')
  appendPrsToArtifact(run)
  emit('run.human_gate_bypassed', 'Human gate disabled (full access): ' + String(count) + ' small PR(s) auto-merged into ' + base, { prs: delivery.prs.map(pr => pr.id), baseBranch: base })
  for (const pr of merged.prs) emit('pr.merged', pr.id + ' merged into ' + base + ' (auto-merge): ' + pr.title, { prId: pr.id, mergeCommit: pr.mergeCommit ?? null, auto: true })
  await persist()
  return 'completed'
}

async function holdHumanGate(deps: DeliveryDeps & { now: string }): Promise<'held'> {
  const { run, emit, persist, now } = deps
  const delivery = ensureDelivery(run)
  markReady(run, now)
  appendPrsToArtifact(run)
  const base = delivery.baseline?.baseBranch ?? 'main'
  const count = delivery.prs.length
  applyGatePatch(run, { status: 'pending' })
  applyRunOutcome(run, { status: 'needs_human', finishedAt: now, statusReason: 'Human gate: ' + String(count) + ' small PR(s) ready for review and merge into ' + base + '. Review the PR docs in the artifact and approve to merge.' })
  run.artifact = buildRunArtifact(run, run.statusReason ?? '')
  appendPrsToArtifact(run)
  emit('run.human_gate', run.statusReason ?? 'Human gate pending', { prs: delivery.prs.map(pr => pr.id), baseBranch: base, humanGate: true })
  await persist()
  return 'held'
}

/** After a passing final gate: hold for the human gate, or auto-merge when humanGate is disabled. */
export async function completeDeliveryAfterGate(deps: DeliveryDeps & { now: string }): Promise<'not_applicable' | 'completed' | 'held'> {
  const { run } = deps
  const delivery = run.delivery
  if (delivery === undefined || delivery.prs.length === 0 || delivery.baseline?.eligible !== true) return 'not_applicable'
  return await withRunLock(run.id, async () => {
    if (!delivery.humanGate) return await autoMergeGate(deps)
    return await holdHumanGate(deps)
  })
}

export interface ApproveMergeDeps {
  run: Run
  reason: string
  emit: DeliveryEmit
  persist: () => Promise<void>
  releaseRunner: () => void
  notifyWaiters: () => void
}

function validateApproval(run: Run, reason: string): string {
  const delivery = run.delivery
  if (delivery === undefined || delivery.prs.length === 0) throw conflict('This run has no small PRs to approve.')
  if (delivery.humanGateStatus !== 'pending' && delivery.humanGateStatus !== 'merge_failed') throw conflict('Human gate approval is not pending for this run (status: ' + (delivery.humanGateStatus ?? 'none') + ').')
  if (run.tasks.some(task => task.status !== 'done')) throw conflict('All tasks must be done before approving and merging PRs.')
  const note = reason.trim()
  if (note.length < 3) throw badRequest('A human review note (at least 3 characters) is required to approve and merge PRs.')
  return note
}

async function approveAndComplete(deps: ApproveMergeDeps, note: string): Promise<Run> {
  const { run, emit, persist, notifyWaiters } = deps
  const delivery = ensureDelivery(run)
  const base = delivery.baseline?.baseBranch ?? 'main'
  const now = new Date().toISOString()
  markReady(run, now)
  appendPrsToArtifact(run)
  const merged = await mergeDeliveryPrs(run, now)
  if (!merged.ok) {
    applyGatePatch(run, { status: 'merge_failed', mergeError: merged.error })
    applyRunOutcome(run, { status: 'needs_human', finishedAt: now, statusReason: 'Human gate merge failed: ' + (merged.error ?? 'unknown error') + '. Resolve the conflict and retry approve/merge.' })
    emit('run.merge_failed', 'Human gate merge failed: ' + (merged.error ?? 'unknown error'), { prs: delivery.prs.map(pr => pr.id), error: merged.error ?? null })
    await persist()
    notifyWaiters()
    return run
  }
  const pushError = await pushBaseBranch({ ...deps, now }, base)
  if (pushError !== undefined) {
    await approvePushFailed(deps, { base, error: pushError, note, now })
    return run
  }
  await completeApproved(deps, { base, note, now, merged })
  return run
}

/** Human gate approval: merge all ready small PRs into the base branch and complete the run. */
export async function approveMergeAction(deps: ApproveMergeDeps): Promise<Run> {
  const { run } = deps
  return await withRunLock(run.id, async () => {
    const note = validateApproval(run, deps.reason)
    return await approveAndComplete(deps, note)
  })
}
