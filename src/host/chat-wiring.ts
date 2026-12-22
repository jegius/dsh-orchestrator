/** Chat wiring: binds chat-service to the service's run creation, runtime comments and terminal follow-ups. */
import type { ArtifactRevisionRequest, CreateRunRequest } from '../core/protocol.ts'
import type { OrchestratorState, Run } from '../core/types.ts'
import { answerPendingInputRequests } from '../core/input-requests.ts'
import { clipText } from './service-helpers.ts'
import type { ChatDeps } from './chat-service.ts'

export interface ChatWiringDeps {
  chatStore: ChatDeps['chatStore']
  createRun(input: CreateRunRequest): Promise<{ run: Run; state: OrchestratorState }>
  /** Start a revision run for a finished run that has a final artifact. */
  requestRevision(input: ArtifactRevisionRequest): Promise<{ run: Run; state: OrchestratorState }>
  emit(run: Run, type: string, message: string, data?: Record<string, unknown>): void
  persist(run: Run): Promise<void>
  getRun(runId: string): Run | undefined
  selectRun(runId: string | undefined): Promise<void>
  getState(): OrchestratorState
  bumpRevision(): void
  /** Resume the run driver after a chat answer unblocks a task paused on ask_lead. */
  drive?: (runId: string) => void
}

const REVISION_COMMENT_MAX = 2000

/**
 * A finished run with a final artifact is revised (the teamlead plans a revision run through review + final gate).
 * Any other terminal run (failed/cancelled/needs_human without an artifact) is replaced by a fresh run for the message.
 */
export async function followUpRun(deps: ChatWiringDeps, run: Run, message: string): Promise<{ run: Run; fresh: boolean }> {
  if (run.artifact !== undefined && (run.status === 'completed' || run.status === 'needs_human')) {
    const result = await deps.requestRevision({ runId: run.id, comments: [{ text: clipText(message, REVISION_COMMENT_MAX) }], note: message })
    return { run: result.run, fresh: false }
  }
  const created = await deps.createRun({ request: message, mode: run.mode })
  return { run: created.run, fresh: true }
}

/** Build the ChatDeps callbacks used by sendChatMessage/createChatSession/selectChatSession. */
export function buildChatDeps(deps: ChatWiringDeps): ChatDeps {
  return {
    chatStore: deps.chatStore,
    createRun: input => deps.createRun(input),
    onRunStarted: async (run, message) => {
      run.origin = 'chat'
      deps.emit(run, 'run.started', 'Teamlead chat message: ' + clipText(message, 140), { origin: 'chat', mode: run.mode })
      await deps.persist(run)
    },
    onComment: async (run, message) => {
      const answered = answerPendingInputRequests(run, message, new Date().toISOString())
      if (answered.length > 0) deps.emit(run, 'run.input_answered', 'User answered the teamlead request: ' + clipText(message, 240), { requestIds: answered.map(request => request.id), tasks: answered.map(request => request.taskKey) })
      deps.emit(run, 'run.comment', 'User comment: ' + clipText(message, 300), { comment: message })
      await deps.persist(run)
      if (answered.length > 0) deps.drive?.(run.id)
    },
    onFollowUp: (run, message) => followUpRun(deps, run, message),
    getRun: runId => deps.getRun(runId),
    selectRun: runId => deps.selectRun(runId),
    getState: () => deps.getState(),
    bumpRevision: () => { deps.bumpRevision() },
  }
}
