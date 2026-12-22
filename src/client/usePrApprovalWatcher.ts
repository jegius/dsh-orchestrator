/** Auto-detect remote PR approvals while a human gate is pending; silent (manual button surfaces errors). */
import { useEffect, useRef } from 'react'
import type { OrchestratorState } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { pendingApprovalRun } from './model/pr-approval.ts'
import type { Translate } from './strings.ts'

export interface PrApprovalWatcherInput {
  client: OrchestratorClient
  state: OrchestratorState | null
  commitSnapshot: (state: OrchestratorState) => void
  pushToast: (kind: 'success' | 'error' | 'info', text: string) => void
  t: Translate
  intervalMs?: number
}

/** Polls the approval-detection action for pending human gates with remote PRs; stops when no run needs it. */
export function usePrApprovalWatcher(input: PrApprovalWatcherInput): void {
  const { client, state, commitSnapshot, pushToast, t, intervalMs = 6000 } = input
  const stateRef = useRef(state)
  const inFlightRef = useRef(false)
  useEffect(() => { stateRef.current = state }, [state])
  useEffect(() => {
    let cancelled = false
    const tick = (): void => {
      if (cancelled || inFlightRef.current) return
      const current = stateRef.current
      const run = current === null ? undefined : pendingApprovalRun(current)
      if (run === undefined) return
      inFlightRef.current = true
      void client.runAction(run.id, { action: 'detect_pr_approval' })
        .then(response => {
          if (cancelled) return
          commitSnapshot(response.state)
          if (response.run.status === 'completed' && response.run.delivery?.humanGateStatus === 'approved') pushToast('success', t('run.humanGateApproved'))
        })
        .catch(() => { /* silent: the manual Check approval button surfaces errors */ })
        .finally(() => { inFlightRef.current = false })
    }
    const timer = window.setInterval(tick, intervalMs)
    tick()
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [client, commitSnapshot, pushToast, t, intervalMs])
}
