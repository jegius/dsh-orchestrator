/** Teamlead chat session operations: send messages (each starts a run), create/select sessions. */
import type { ChatRequest, ChatResponse, ChatSessionResponse, CreateChatSessionRequest, SelectChatSessionRequest } from '../core/chat-protocol.ts'
import type { CreateRunRequest, CreateRunResponse } from '../core/protocol.ts'
import type { OrchestratorState, Run, RunMode } from '../core/types.ts'
import { badRequest } from './errors.ts'
import type { ChatStore } from './chat-store.ts'
import { summaryOfSession } from './chat-store.ts'

export interface ChatDeps {
  chatStore: ChatStore
  createRun(input: CreateRunRequest): Promise<CreateRunResponse>
  /** Mark the freshly created run as chat-origin and persist/emit its start event. */
  onRunStarted(run: Run, message: string): Promise<void>
  getState(): OrchestratorState
  bumpRevision(): void
}

function requireSessionId(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') throw badRequest('sessionId is required.')
  return value.trim()
}

function parseMessage(input: ChatRequest): { message: string; mode: RunMode; playbookId?: ChatRequest['playbookId'] } {
  if (input === null || typeof input !== 'object') throw badRequest('Expected a JSON object.')
  const message = typeof input.message === 'string' ? input.message.trim() : ''
  if (message.length === 0) throw badRequest('message is required and must not be empty.')
  if (message.length > 4000) throw badRequest('message is too long (max 4000 characters).')
  const mode: RunMode = input.mode === 'demo' ? 'demo' : 'live'
  if (input.playbookId !== undefined && typeof input.playbookId !== 'string') throw badRequest('playbookId must be a string.')
  return { message, mode, ...(input.playbookId !== undefined ? { playbookId: input.playbookId } : {}) }
}

function resolveSessionId(deps: ChatDeps, input: ChatRequest): string {
  const sessionId = input.sessionId === undefined ? deps.chatStore.activeSessionId() : requireSessionId(input.sessionId)
  if (deps.chatStore.getSession(sessionId) === undefined) throw badRequest('Unknown chat session: ' + sessionId)
  return sessionId
}

/** Send a chat message into a session (default active); creates an ordinary orchestrated run. */
export async function sendChatMessage(deps: ChatDeps, input: ChatRequest): Promise<ChatResponse> {
  const { message, mode, playbookId } = parseMessage(input)
  const sessionId = resolveSessionId(deps, input)
  const created = await deps.createRun({
    request: message,
    mode,
    ...(playbookId !== undefined ? { playbookId } : {}),
  })
  const run = created.run
  await deps.onRunStarted(run, message)
  const turn = {
    id: 'chat-' + run.id.slice(-8),
    roleId: 'teamlead' as const,
    text: message,
    runId: run.id,
    mode,
    createdAt: new Date().toISOString(),
  }
  await deps.chatStore.appendTurn(turn, sessionId)
  deps.bumpRevision()
  return { turn, run, state: deps.getState() }
}

/** Open a new empty chat session; the active transcript becomes empty (context reset). */
export async function createChatSession(deps: ChatDeps, input: CreateChatSessionRequest = {}): Promise<ChatSessionResponse> {
  if (input === null || typeof input !== 'object') throw badRequest('Expected a JSON object.')
  if (input.title !== undefined && typeof input.title !== 'string') throw badRequest('title must be a string.')
  if (input.title !== undefined && input.title.length > 120) throw badRequest('title is too long (max 120 characters).')
  const session = await deps.chatStore.createSession(input.title)
  deps.bumpRevision()
  return { session: summaryOfSession(session), state: deps.getState() }
}

/** Switch the active chat session; previous sessions keep their transcripts. */
export async function selectChatSession(deps: ChatDeps, input: SelectChatSessionRequest): Promise<ChatSessionResponse> {
  if (input === null || typeof input !== 'object') throw badRequest('Expected a JSON object.')
  const sessionId = requireSessionId(input.sessionId)
  const session = deps.chatStore.getSession(sessionId)
  if (session === undefined) throw badRequest('Unknown chat session: ' + sessionId)
  await deps.chatStore.selectSession(sessionId)
  deps.bumpRevision()
  return { session: summaryOfSession(session), state: deps.getState() }
}
