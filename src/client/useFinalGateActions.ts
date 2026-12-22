/** Human final-gate actions: accept the result with a recorded override, retry the final review, or approve and merge small PRs. */
import { useCallback, useState } from 'react'
import type { OrchestratorState, RunId } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { describeError } from './model.ts'
import type { StringKey, Translate } from './strings.ts'

export type FinalGatePending = 'accept' | 'retry' | 'approve' | 'detect' | null
type FinalGateAction = 'accept_final' | 'retry_final_gate' | 'approve_merge' | 'detect_pr_approval'
type FinalGatePendingKind = Exclude<FinalGatePending, null>

export interface FinalGateActions {
  pending: FinalGatePending
  error: string | null
  acceptFinal: (reason: string) => Promise<{ ok: boolean; error?: string }>
  retryFinalGate: () => Promise<{ ok: boolean; error?: string }>
  /** Approve the small PRs with the recorded review note and merge them into the base branch. */
  approveMerge: (reason: string) => Promise<{ ok: boolean; error?: string }>
  /** Detect remote PR approvals (GitHub/GitVerse); auto-merges when every PR is approved. Silent mode is used by auto-polling. */
  detectApproval: (silent?: boolean) => Promise<{ ok: boolean; error?: string }>
}

export interface FinalGateActionsInput {
  client: OrchestratorClient
  t: Translate
  runId: RunId | undefined
  commitSnapshot: (state: OrchestratorState) => void
  pushToast: (kind: 'success' | 'error' | 'info', text: string) => void
}

export function useFinalGateActions(input: FinalGateActionsInput): FinalGateActions {
  const { client, t, runId, commitSnapshot, pushToast } = input
  const [pending, setPending] = useState<FinalGatePending>(null)
  const [failure, setFailure] = useState<{ runId: RunId; message: string } | null>(null)

  const runAction = useCallback((action: FinalGateAction, reason: string | undefined, okKey: StringKey, kind: FinalGatePendingKind): Promise<{ ok: boolean; error?: string }> => {
    if (runId === undefined) return Promise.resolve({ ok: false, error: t('run.empty') })
    setPending(kind)
    setFailure(null)
    return client.runAction(runId, { action, ...(reason !== undefined && reason !== '' ? { reason } : {}) })
      .then(response => {
        commitSnapshot(response.state)
        pushToast('success', t(okKey))
      })
      .then(() => ({ ok: true }))
      .catch((caught: unknown) => {
        const message = describeError(t, caught)
        setFailure({ runId, message })
        pushToast('error', t(kind === 'approve' ? 'run.humanGateError' : 'run.finalGateError', { message }))
        return { ok: false, error: message }
      })
      .finally(() => { setPending(null) })
  }, [client, commitSnapshot, pushToast, runId, t])

  const acceptFinal = useCallback((reason: string): Promise<{ ok: boolean; error?: string }> => runAction('accept_final', reason, 'run.finalGateAcceptDone', 'accept'), [runAction])
  const retryFinalGate = useCallback((): Promise<{ ok: boolean; error?: string }> => runAction('retry_final_gate', undefined, 'run.finalGateRetryDone', 'retry'), [runAction])
  const approveMerge = useCallback((reason: string): Promise<{ ok: boolean; error?: string }> => runAction('approve_merge', reason, 'run.humanGateApproved', 'approve'), [runAction])
  const detectApproval = useCallback((silent = false): Promise<{ ok: boolean; error?: string }> => {
    if (runId === undefined) return Promise.resolve({ ok: false, error: t('run.empty') })
    if (!silent) { setPending('detect'); setFailure(null) }
    return client.runAction(runId, { action: 'detect_pr_approval' })
      .then(response => {
        commitSnapshot(response.state)
        if (response.run.status === 'completed' && response.run.delivery?.humanGateStatus === 'approved') pushToast('success', t('run.humanGateApproved'))
        else if (!silent) pushToast('success', t('run.humanGateDetected'))
        return { ok: true }
      })
      .catch((caught: unknown) => {
        const message = describeError(t, caught)
        if (!silent) { setFailure({ runId, message }); pushToast('error', t('run.humanGateError', { message })) }
        return { ok: false, error: message }
      })
      .finally(() => { if (!silent) setPending(null) })
  }, [client, commitSnapshot, pushToast, runId, t])
  return {
    pending,
    error: failure !== null && failure.runId === runId ? failure.message : null,
    acceptFinal,
    retryFinalGate,
    approveMerge,
    detectApproval,
  }
}
