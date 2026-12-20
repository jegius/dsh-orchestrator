/** Pure chat <-> board linkage: runs referenced by the active chat transcript. */
import type { OrchestratorState, Run } from '../../core/types.ts'

export interface ChatBoardLink {
  sessionId: string
  sessionTitle: string
  /** Runs referenced by the active transcript, in conversation order (existing runs only). */
  chatRunIds: string[]
  latestRunId: string | undefined
  latestRun: Run | undefined
}

const EMPTY_LINK: ChatBoardLink = { sessionId: '', sessionTitle: '', chatRunIds: [], latestRunId: undefined, latestRun: undefined }

function existingChatRunIds(state: OrchestratorState): string[] {
  const known = new Set(state.runs.map(run => run.id))
  const turnIds = (state.chat ?? []).map(turn => turn.runId)
  return turnIds.filter((runId, index) => known.has(runId) && turnIds.indexOf(runId) === index)
}

export function chatBoardLink(state: OrchestratorState | null | undefined): ChatBoardLink {
  if (state === null || state === undefined) return EMPTY_LINK
  const chatRunIds = existingChatRunIds(state)
  const latestRunId = chatRunIds.at(-1)
  const session = (state.chatSessions ?? []).find(item => item.id === state.activeChatSessionId)
  return {
    sessionId: state.activeChatSessionId ?? '',
    sessionTitle: session?.title ?? '',
    chatRunIds,
    latestRunId,
    latestRun: latestRunId === undefined ? undefined : state.runs.find(run => run.id === latestRunId),
  }
}

/** True when the run belongs to the active chat transcript (latest or an earlier turn). */
export function runIsInChat(link: ChatBoardLink, runId: string | undefined): boolean {
  return runId !== undefined && link.chatRunIds.includes(runId)
}
