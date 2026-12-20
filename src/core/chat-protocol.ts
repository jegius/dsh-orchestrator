/** Chat transport contract: teamlead chat sessions (new session resets the visible context). */
import type { OrchestratorState, PlaybookId, Run, RunMode } from './types.ts'
import type { ChatSessionSummary, ChatTurn } from './runtime-types.ts'

export interface ChatRequest {
  message: string
  /** Defaults to live: a chat message starts real orchestration work. */
  mode?: RunMode
  playbookId?: PlaybookId
  /** Target session; defaults to the active chat session. */
  sessionId?: string
}

export interface ChatResponse {
  turn: ChatTurn
  run: Run
  state: OrchestratorState
}

export interface CreateChatSessionRequest {
  title?: string
}

/** Select a chat thread by session id, or select the thread bound to a run (runId). */
export interface SelectChatSessionRequest {
  sessionId?: string
  runId?: string
}

export interface ChatSessionResponse {
  session: ChatSessionSummary
  state: OrchestratorState
}

export interface DeleteChatSessionRequest {
  sessionId: string
}

/** Deleting a chat session also removes its terminal runs; active runs must be cancelled first. */
export interface ChatSessionDeleteResponse {
  state: OrchestratorState
}
