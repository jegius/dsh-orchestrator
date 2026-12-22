/** Teamlead chat threads: one bound thread per run; active runs take comments, terminal runs restart the pipeline (revision or fresh run). */
import { randomUUID } from 'node:crypto'
import type { ChatRequest, ChatResponse, ChatSessionResponse, CreateChatSessionRequest, SelectChatSessionRequest } from '../core/chat-protocol.ts'
import type { CreateRunRequest, CreateRunResponse } from '../core/protocol.ts'
import type { ChatTurn } from '../core/runtime-types.ts'
import { hasPendingInputRequest } from '../core/input-requests.ts'
import type { OrchestratorState, PlaybookId, Run, RunMode } from '../core/types.ts'
import { badRequest } from './errors.ts'
import type { ChatStore } from './chat-store.ts'
import { summaryOfSession } from './chat-store.ts'

export interface ChatDeps {
  chatStore: ChatStore
  createRun(input: CreateRunRequest): Promise<CreateRunResponse>
  /** Mark the freshly created run as chat-origin and persist/emit its start event. */
  onRunStarted(run: Run, message: string): Promise<void>
  /** Record a runtime comment on an existing active run (event + persistence; prompts pick it up). */
  onComment(run: Run, message: string, turn: ChatTurn): Promise<void>
  /**
   * Restart the pipeline for a terminal bound run: a revision run when the run has a final artifact, otherwise a fresh run.
   * Undefined falls back to a plain comment (e.g. when follow-ups are not available).
   */
  onFollowUp?: (run: Run, message: string, options: { mode: RunMode; playbookId?: PlaybookId }) => Promise<{ run: Run; fresh: boolean } | undefined>
  getRun(runId: string): Run | undefined
  /** Keep the active run in sync with the selected chat thread (undefined for a draft). */
  selectRun(runId: string | undefined): Promise<void>
  getState(): OrchestratorState
  bumpRevision(): void
}

interface FollowUpRun {
  run: Run
  fresh: boolean
}

function isActiveRun(run: Run): boolean {
  return run.status === 'planning' || run.status === 'running' || hasPendingInputRequest(run)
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

function resolveSession(deps: ChatDeps, input: ChatRequest): ReturnType<ChatStore['getSession']> & object {
  const sessionId = input.sessionId === undefined ? deps.chatStore.activeSessionId() : requireSessionId(input.sessionId)
  const session = deps.chatStore.getSession(sessionId)
  if (session === undefined) throw badRequest('Unknown chat session: ' + sessionId)
  return session
}

async function recordComment(deps: ChatDeps, session: ReturnType<ChatStore['getSession']> & object, run: Run, message: string): Promise<ChatResponse> {
  const turn: ChatTurn = { id: 'comment-' + randomUUID().slice(0, 8), roleId: 'teamlead', text: message, runId: run.id, mode: run.mode, createdAt: new Date().toISOString(), kind: 'comment' }
  await deps.chatStore.appendTurn(turn, session.id)
  await deps.onComment(run, message, turn)
  deps.bumpRevision()
  return { turn, run, state: deps.getState() }
}

/** Append the user's message as the request turn of the follow-up run's own thread (1:1 chat↔run) and select it. */
async function startFollowUp(deps: ChatDeps, next: FollowUpRun, message: string): Promise<ChatResponse> {
  const run = next.run
  const turn: ChatTurn = { id: 'chat-' + run.id.slice(-8), roleId: 'teamlead', text: message, runId: run.id, mode: run.mode, createdAt: new Date().toISOString(), kind: 'request' }
  const target = await deps.chatStore.ensureRunSession(run)
  await deps.chatStore.selectSession(target.id)
  await deps.chatStore.appendTurn(turn, target.id)
  if (next.fresh) await deps.onRunStarted(run, message)
  await deps.selectRun(run.id)
  deps.bumpRevision()
  return { turn, run, state: deps.getState() }
}

/** Send a message: a draft thread starts a run; an active run takes a runtime comment; a terminal run restarts the pipeline. */
export async function sendChatMessage(deps: ChatDeps, input: ChatRequest): Promise<ChatResponse> {
  const { message, mode, playbookId } = parseMessage(input)
  const session = resolveSession(deps, input)
  if (session.runId !== undefined) {
    const run = deps.getRun(session.runId)
    if (run === undefined) throw badRequest('The run bound to this chat is no longer available.')
    if (!isActiveRun(run) && deps.onFollowUp !== undefined) {
      const next = await deps.onFollowUp(run, message, { mode, ...(playbookId !== undefined ? { playbookId } : {}) })
      if (next !== undefined) return await startFollowUp(deps, next, message)
    }
    return await recordComment(deps, session, run, message)
  }
  const created = await deps.createRun({ request: message, mode, ...(playbookId !== undefined ? { playbookId } : {}) })
  const run = created.run
  const turn: ChatTurn = { id: 'chat-' + run.id.slice(-8), roleId: 'teamlead', text: message, runId: run.id, mode, createdAt: new Date().toISOString(), kind: 'request' }
  await deps.chatStore.bindSession(session.id, run.id, message)
  await deps.chatStore.appendTurn(turn, session.id)
  await deps.onRunStarted(run, message)
  await deps.selectRun(run.id)
  deps.bumpRevision()
  return { turn, run, state: deps.getState() }
}

/** Open a new draft chat thread (no run yet); the first message starts a run bound to it. */
export async function createChatSession(deps: ChatDeps, input: CreateChatSessionRequest = {}): Promise<ChatSessionResponse> {
  if (input === null || typeof input !== 'object') throw badRequest('Expected a JSON object.')
  if (input.title !== undefined && typeof input.title !== 'string') throw badRequest('title must be a string.')
  if (input.title !== undefined && input.title.length > 120) throw badRequest('title is too long (max 120 characters).')
  const session = await deps.chatStore.createSession(input.title)
  await deps.selectRun(undefined)
  deps.bumpRevision()
  return { session: summaryOfSession(session), state: deps.getState() }
}

/** Select a chat thread by sessionId or by runId; the active run follows the selected thread. */
export async function selectChatSession(deps: ChatDeps, input: SelectChatSessionRequest): Promise<ChatSessionResponse> {
  if (input === null || typeof input !== 'object') throw badRequest('Expected a JSON object.')
  if (input.runId !== undefined) {
    const runId = typeof input.runId === 'string' ? input.runId.trim() : ''
    if (runId === '') throw badRequest('runId is required.')
    const run = deps.getRun(runId)
    if (run === undefined) throw badRequest('Unknown run: ' + runId)
    const session = await deps.chatStore.ensureRunSession(run)
    await deps.chatStore.selectSession(session.id)
    await deps.selectRun(runId)
    deps.bumpRevision()
    return { session: summaryOfSession(session), state: deps.getState() }
  }
  const sessionId = requireSessionId(input.sessionId)
  const session = deps.chatStore.getSession(sessionId)
  if (session === undefined) throw badRequest('Unknown chat session: ' + sessionId)
  await deps.chatStore.selectSession(sessionId)
  await deps.selectRun(session.runId)
  deps.bumpRevision()
  return { session: summaryOfSession(session), state: deps.getState() }
}
