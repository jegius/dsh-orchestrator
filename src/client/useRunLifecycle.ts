/** Cancel/delete run lifecycle actions shared by the top-bar control. */
import { useCallback } from 'react'
import type { OrchestratorClient } from './api.ts'
import { describeError } from './model.ts'
import type { OrchestratorState } from '../core/types.ts'
import type { Lang, Translate } from './strings.ts'
import { runLifecycleCopy } from './run-lifecycle-strings.ts'

export interface RunLifecycleInput {
  client: OrchestratorClient
  selectedRunId: string | undefined
  lang: Lang
  t: Translate
  commitSnapshot: (state: OrchestratorState) => void
  pushToast: (kind: 'success' | 'error' | 'info', text: string) => void
  setSelectedRunId: (runId: string) => void
  onDeleted: () => void
}

export interface RunLifecycleActions {
  cancelRun: () => Promise<boolean>
  deleteRun: () => Promise<boolean>
}

export function useRunLifecycle(input: RunLifecycleInput): RunLifecycleActions {
  const { client, selectedRunId, lang, t, commitSnapshot, pushToast, setSelectedRunId, onDeleted } = input
  const copy = runLifecycleCopy(lang)
  const cancelRun = useCallback(async (): Promise<boolean> => {
    if (selectedRunId === undefined) return false
    try {
      const response = await client.runAction(selectedRunId, { action: 'cancel' })
      commitSnapshot(response.state)
      setSelectedRunId(response.run.id)
      if (response.run.status === 'cancelled') {
        pushToast('success', t('run.cancelledToast'))
        return true
      }
      pushToast('info', t('run.cancelNoop'))
      return false
    } catch (error: unknown) {
      pushToast('error', t('run.cancelError', { message: describeError(t, error) }))
      return false
    }
  }, [client, selectedRunId, commitSnapshot, pushToast, setSelectedRunId, t])
  const deleteRun = useCallback(async (): Promise<boolean> => {
    if (selectedRunId === undefined) return false
    try {
      const response = await client.runAction(selectedRunId, { action: 'delete_run' })
      commitSnapshot(response.state)
      onDeleted()
      const nextThread = (response.state.chatSessions ?? []).find(session => session.id === response.state.activeChatSessionId)
      if (nextThread?.runId !== undefined) setSelectedRunId(nextThread.runId)
      pushToast('success', copy.deletedToast)
      return true
    } catch (error: unknown) {
      pushToast('error', copy.deleteError + ': ' + describeError(t, error))
      return false
    }
  }, [client, selectedRunId, commitSnapshot, pushToast, setSelectedRunId, onDeleted, copy.deletedToast, copy.deleteError, t])
  return { cancelRun, deleteRun }
}
