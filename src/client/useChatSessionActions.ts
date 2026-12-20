/** Chat thread actions: create a draft, select a run thread, delete a thread (with its run). */
import { useCallback, useState } from 'react'
import { errorMessage, type OrchestratorClient } from './api.ts'
import type { ChatSessionCopy } from './chat-session-strings.ts'
import type { OrchestratorState } from '../core/types.ts'

export type ChatSessionBusy = 'new' | 'select' | 'delete' | null

export interface ChatSessionActionsInput {
  client: OrchestratorClient
  activeId: string
  copy: ChatSessionCopy
  onSnapshot: (state: OrchestratorState) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
  onSessionSwitched: () => void
  onRunLinked: (runId: string | undefined) => void
}

export interface ChatSessionActions {
  busy: ChatSessionBusy
  createSession: () => void
  selectSession: (sessionId: string) => void
  deleteSession: (sessionId: string) => void
}

function activeSessionRun(state: OrchestratorState): string | undefined {
  return (state.chatSessions ?? []).find(session => session.id === state.activeChatSessionId)?.runId
}

export function useChatSessionActions(input: ChatSessionActionsInput): ChatSessionActions {
  const { client, activeId, copy, onSnapshot, notify, onSessionSwitched, onRunLinked } = input
  const [busy, setBusy] = useState<ChatSessionBusy>(null)

  const createSession = useCallback((): void => {
    if (busy !== null) return
    setBusy('new')
    void client.createChatSession({})
      .then(result => {
        onSnapshot(result.state)
        onSessionSwitched()
        onRunLinked(activeSessionRun(result.state))
        notify('success', copy.created)
      })
      .catch((error: unknown) => { notify('error', copy.error + ': ' + errorMessage(error)) })
      .finally(() => { setBusy(null) })
  }, [busy, client, copy, notify, onRunLinked, onSessionSwitched, onSnapshot])

  const selectSession = useCallback((sessionId: string): void => {
    if (busy !== null || sessionId === activeId) return
    setBusy('select')
    void client.selectChatSession({ sessionId })
      .then(result => {
        onSnapshot(result.state)
        onSessionSwitched()
        onRunLinked(activeSessionRun(result.state))
      })
      .catch((error: unknown) => { notify('error', copy.error + ': ' + errorMessage(error)) })
      .finally(() => { setBusy(null) })
  }, [activeId, busy, client, copy, notify, onRunLinked, onSessionSwitched, onSnapshot])

  const deleteSession = useCallback((sessionId: string): void => {
    if (busy !== null) return
    setBusy('delete')
    void client.deleteChatSession({ sessionId })
      .then(result => {
        onSnapshot(result.state)
        if (sessionId === activeId) onSessionSwitched()
        onRunLinked(activeSessionRun(result.state))
        notify('success', copy.deleted)
      })
      .catch((error: unknown) => { notify('error', copy.deleteError + ': ' + errorMessage(error)) })
      .finally(() => { setBusy(null) })
  }, [activeId, busy, client, copy, notify, onRunLinked, onSessionSwitched, onSnapshot])

  return { busy, createSession, selectSession, deleteSession }
}
