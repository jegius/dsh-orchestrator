/** Task-level actions (retry / manual accept) shared by the Board inspector. */
import { useCallback } from 'react'
import type { RunId, TaskId } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { describeError } from './model.ts'
import type { Translate } from './strings.ts'
import type { OrchestratorState } from '../core/types.ts'

export type TaskActionKind = 'retry_task' | 'manual_accept'

export interface TaskActionsInput {
  client: OrchestratorClient
  t: Translate
  selectedRunId: RunId | undefined
  commitSnapshot: (state: OrchestratorState) => void
  pushToast: (kind: 'success' | 'error' | 'info', text: string) => void
  setSelectedRunId: (runId: RunId | null) => void
}

export interface TaskActions {
  handleTaskAction: (action: TaskActionKind, taskId: TaskId, reason?: string) => Promise<{ ok: boolean; error?: string }>
}

export function useTaskActions(input: TaskActionsInput): TaskActions {
  const { client, t, selectedRunId, commitSnapshot, pushToast, setSelectedRunId } = input
  const handleTaskAction = useCallback(async (action: TaskActionKind, taskId: TaskId, reason?: string): Promise<{ ok: boolean; error?: string }> => {
    if (selectedRunId === undefined) return { ok: false, error: t('run.empty') }
    try {
      const response = await client.runAction(selectedRunId, {
        action,
        taskId,
        ...(reason !== undefined && reason !== '' ? { reason } : {}),
      })
      commitSnapshot(response.state)
      setSelectedRunId(response.run.id)
      pushToast('success', action === 'manual_accept' ? t('detail.manualAcceptDone') : t('detail.retryDone'))
      return { ok: true }
    } catch (error: unknown) {
      const message = describeError(t, error)
      pushToast('error', t('detail.actionError', { message }))
      return { ok: false, error: message }
    }
  }, [client, t, selectedRunId, commitSnapshot, pushToast, setSelectedRunId])
  return { handleTaskAction }
}
