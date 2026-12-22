/** Human-gate approval detection action: sync remote PR reviews and auto-merge when every PR is approved. */
import type { Run } from '../core/types.ts'
import { approveMergeAction } from './pr-merge.ts'
import { syncPrApprovals } from './pr-approval.ts'
import type { RunActionDeps } from './run-actions.ts'

export interface DetectPrApprovalContext {
  deps: RunActionDeps
  run: Run
  runId: string
  reason: string
}

function emitterFor(deps: RunActionDeps, run: Run): (type: string, message: string, data?: Record<string, unknown>) => void {
  return (type, message, data) => { deps.emit(run, type, message, undefined, data) }
}

function detectionReady(run: Run): boolean {
  const delivery = run.delivery
  if (delivery === undefined || !delivery.humanGate || delivery.prs.length === 0 || delivery.baseline?.eligible !== true) return false
  return delivery.humanGateStatus === 'pending' || delivery.humanGateStatus === 'merge_failed'
}

function shouldAutoMerge(run: Run, result: { allApproved: boolean; note?: string }): boolean {
  return result.allApproved && result.note !== undefined && run.delivery?.humanGateStatus === 'pending'
}

/**
 * Detect remote PR approvals (GitHub/GitVerse). Updates reviewState/approvedBy and emits pr.approval events.
 * When every small PR is approved and the human gate is still pending, approves with a synthesized note and merges.
 * Idempotent: no-op for runs without an eligible pending human gate; merge_failed runs only refresh approval state.
 */
export async function detectPrApprovalAction(input: DetectPrApprovalContext): Promise<Run> {
  const { deps, run, runId } = input
  if (!detectionReady(run)) return run
  const emit = emitterFor(deps, run)
  const result = await syncPrApprovals({ run, now: new Date().toISOString(), emit })
  await deps.persist(run)
  if (!shouldAutoMerge(run, result)) return run
  const reason = result.note ?? ''
  return await approveMergeAction({ run, reason, emit, persist: () => deps.persist(run), releaseRunner: () => { deps.releaseRunner(runId) }, notifyWaiters: () => { deps.notifyWaiters(runId) } })
}
