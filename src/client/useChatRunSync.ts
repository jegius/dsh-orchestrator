/** Bind the selected run to its chat thread (server-side active session/run sync). */
import { useCallback } from 'react'
import type { OrchestratorState } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { describeError } from './model.ts'
import type { Translate } from './strings.ts'

export interface ChatRunSyncInput {
  client: OrchestratorClient
  commitSnapshot: (state: OrchestratorState) => void
  pushToast: (kind: 'success' | 'error' | 'info', text: string) => void
  t: Translate
}

export function useChatRunSync({ client, commitSnapshot, pushToast, t }: ChatRunSyncInput): (runId: string) => void {
  return useCallback((runId: string): void => {
    void client.selectChatSession({ runId }).then(result => {
      commitSnapshot(result.state)
    }).catch((error: unknown) => {
      pushToast('error', describeError(t, error))
    })
  }, [client, commitSnapshot, pushToast, t])
}
