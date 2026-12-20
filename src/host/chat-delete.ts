/** Deleting a chat session: remove its linked terminal runs (and their turns/artifacts), then the session itself. */
import type { ChatSessionDeleteResponse, DeleteChatSessionRequest } from '../core/chat-protocol.ts'
import type { OrchestratorState } from '../core/types.ts'
import { badRequest, conflict } from './errors.ts'
import type { ChatStore } from './chat-store.ts'
import type { StateStore } from './store.ts'
import { deleteRunRecord } from './run-delete.ts'

export interface ChatDeleteDeps {
  store: StateStore
  chatStore: ChatStore
  releaseRunner: (runId: string) => void
  getState: () => OrchestratorState
  bumpRevision: () => void
}

function requireSessionId(input: DeleteChatSessionRequest): string {
  if (input === null || typeof input !== 'object' || typeof input.sessionId !== 'string' || input.sessionId.trim() === '') throw badRequest('sessionId is required.')
  return input.sessionId.trim()
}

async function deleteLinkedRun(deps: ChatDeleteDeps, runId: string): Promise<void> {
  if (deps.store.getRun(runId) === undefined) return
  await deleteRunRecord({ store: deps.store, chatStore: deps.chatStore, releaseRunner: deps.releaseRunner }, runId)
}

/** Sequential cascade: each deletion rewrites chat.json, so parallel writes could drop a turn removal. */
async function deleteLinkedRuns(deps: ChatDeleteDeps, runIds: readonly string[], index = 0): Promise<void> {
  const runId = runIds[index]
  if (runId === undefined) return
  await deleteLinkedRun(deps, runId)
  await deleteLinkedRuns(deps, runIds, index + 1)
}

/** Delete a chat session together with every run linked to its turns. */
export async function deleteChatSessionOp(deps: ChatDeleteDeps, input: DeleteChatSessionRequest): Promise<ChatSessionDeleteResponse> {
  const sessionId = requireSessionId(input)
  const session = deps.chatStore.getSession(sessionId)
  if (session === undefined) throw badRequest('Unknown chat session: ' + sessionId)
  if (deps.chatStore.summaries().length <= 1) throw badRequest('Cannot delete the only chat session.')
  const runIds = [...new Set(session.turns.map(turn => turn.runId))]
  const active = runIds.map(runId => deps.store.getRun(runId)).find(run => run !== undefined && (run.status === 'planning' || run.status === 'running'))
  if (active !== undefined) throw conflict('Cancel the active run before deleting this chat: ' + active.id)
  await deleteLinkedRuns(deps, runIds)
  await deps.chatStore.deleteSession(sessionId)
  deps.bumpRevision()
  return { state: deps.getState() }
}
