/** Pure chat <-> board link: the active chat thread is bound to exactly one run (or is a draft). */
import type { ChatSessionSummary, OrchestratorState, Run } from '../../core/types.ts'

export interface ChatBoardLink {
  sessionId: string
  sessionTitle: string
  chatRunIds: string[]
  latestRunId: string | undefined
  latestRun: Run | undefined
}

const EMPTY_LINK: ChatBoardLink = { sessionId: '', sessionTitle: '', chatRunIds: [], latestRunId: undefined, latestRun: undefined }

function activeThread(state: OrchestratorState): ChatSessionSummary | undefined {
  const activeId = state.activeChatSessionId
  if (activeId === undefined || state.chatSessions === undefined) return undefined
  return state.chatSessions.find(item => item.id === activeId)
}

export function chatBoardLink(state: OrchestratorState | null | undefined): ChatBoardLink {
  if (state === null || state === undefined) return EMPTY_LINK
  const session = activeThread(state)
  const latestRunId = session !== undefined ? session.runId : undefined
  const latestRun = latestRunId === undefined ? undefined : state.runs.find(run => run.id === latestRunId)
  return {
    sessionId: session !== undefined ? session.id : (state.activeChatSessionId ?? ''),
    sessionTitle: session !== undefined ? session.title : '',
    chatRunIds: latestRunId === undefined ? [] : [latestRunId],
    latestRunId,
    latestRun,
  }
}

/** True when the run is the one bound to the active chat thread. */
export function runIsInChat(link: ChatBoardLink, runId: string | undefined): boolean {
  return runId !== undefined && runId === link.latestRunId
}
