/** Pure selector for runs whose remote PR approvals should be auto-detected. */
import type { OrchestratorState, Run } from '../../core/types.ts'

/** First run with a pending human gate and at least one detectable remote PR (not unavailable). */
export function pendingApprovalRun(state: OrchestratorState): Run | undefined {
  return state.runs.find(run => {
    const delivery = run.delivery
    if (delivery === undefined || !delivery.humanGate || delivery.humanGateStatus !== 'pending') return false
    return delivery.prs.some(pr => pr.remoteNumber !== undefined && pr.reviewState !== 'unavailable')
  })
}
