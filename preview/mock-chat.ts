/** In-memory preview chat sessions (mirrors the host ChatStore/chat-service contract). */
import { OrchestratorApiError } from '../src/client/api.ts'
import type { ChatRequest, ChatResponse, ChatSessionDeleteResponse, ChatSessionResponse, CreateChatSessionRequest, DeleteChatSessionRequest, SelectChatSessionRequest } from '../src/core/chat-protocol.ts'
import type { ChatSession, ChatSessionSummary, ChatTurn } from '../src/core/runtime-types.ts'
import type { OrchestratorState, PlaybookId, Run, RunMode } from '../src/core/types.ts'
import { clone } from './mock-data.ts'

export interface MockChatHost {
  state: OrchestratorState
  wait(signal?: AbortSignal, ms?: number): Promise<void>
  createRun(message: string, playbookId: PlaybookId | undefined, mode: RunMode): Run
  touch(): void
  snapshot(): OrchestratorState
  nextSeq(): number
}

const MAX_TITLE = 60

function autoTitle(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length <= MAX_TITLE ? clean : clean.slice(0, MAX_TITLE - 1) + '…'
}

function summary(session: ChatSession): ChatSessionSummary {
  return { id: session.id, title: session.title, createdAt: session.createdAt, updatedAt: session.updatedAt, turnCount: session.turns.length }
}

/** Preview chat store: sessions survive in memory for the page lifetime; new session resets the transcript. */
export class MockChat {
  private sessions: ChatSession[] = []
  private activeId = ''

  constructor(private readonly host: MockChatHost) {
    const now = new Date().toISOString()
    const legacyTurns = host.state.chat ?? []
    const first = legacyTurns[0]
    const last = legacyTurns[legacyTurns.length - 1]
    const initial: ChatSession = {
      id: 'chat-preview-main',
      title: first !== undefined ? autoTitle(first.text) : '',
      createdAt: first?.createdAt ?? now,
      updatedAt: last?.createdAt ?? now,
      turns: [...legacyTurns],
    }
    this.sessions = [initial]
    this.activeId = initial.id
    this.sync()
  }

  private active(): ChatSession {
    const found = this.sessions.find(session => session.id === this.activeId) ?? this.sessions[0]
    if (found === undefined) throw new OrchestratorApiError('internal', 'No chat sessions are available.', 500)
    return found
  }

  private sync(): void {
    const active = this.active()
    this.host.state.chat = [...active.turns]
    this.host.state.chatSessions = [...this.sessions]
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))
      .map(session => summary(session))
    this.host.state.activeChatSessionId = this.activeId
  }

  /** Drop turns linked to a deleted run; keeps sessions and syncs state. */
  removeRun(runId: string): boolean {
    let changed = false
    for (const session of this.sessions) {
      const kept = session.turns.filter(turn => turn.runId !== runId)
      if (kept.length === session.turns.length) continue
      session.turns = kept
      changed = true
    }
    this.sync()
    return changed
  }

  /** Delete a session and its linked terminal runs (mirrors the host cascade). */
  async deleteChatSession(input: DeleteChatSessionRequest, signal?: AbortSignal): Promise<ChatSessionDeleteResponse> {
    await this.host.wait(signal, 160)
    const session = this.sessions.find(item => item.id === input.sessionId)
    if (session === undefined) throw new OrchestratorApiError('bad_request', 'Unknown chat session: ' + input.sessionId, 400)
    if (this.sessions.length <= 1) throw new OrchestratorApiError('bad_request', 'Cannot delete the only chat session.', 400)
    const runIds = [...new Set(session.turns.map(turn => turn.runId))]
    const linked = runIds.map(runId => this.host.state.runs.find(run => run.id === runId)).filter(run => run !== undefined)
    const active = linked.find(run => run.status === 'planning' || run.status === 'running')
    if (active !== undefined) throw new OrchestratorApiError('conflict', 'Cancel the active run before deleting this chat: ' + active.id, 409)
    this.host.state.runs = this.host.state.runs.filter(run => !runIds.includes(run.id))
    if (this.host.state.activeRunId !== undefined && runIds.includes(this.host.state.activeRunId)) this.host.state.activeRunId = this.host.state.runs[0]?.id
    this.sessions = this.sessions.filter(item => item.id !== input.sessionId)
    if (this.activeId === input.sessionId) {
      const newest = [...this.sessions].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))[0]
      this.activeId = newest?.id ?? ''
    }
    this.sync()
    this.host.touch()
    return { state: this.host.snapshot() }
  }

  async sendChatMessage(input: ChatRequest, signal?: AbortSignal): Promise<ChatResponse> {
    await this.host.wait(signal, 220)
    const message = input.message.trim()
    if (message === '') throw new OrchestratorApiError('bad_request', 'message is required.', 400)
    const sessionId = input.sessionId ?? this.activeId
    const session = this.sessions.find(item => item.id === sessionId)
    if (session === undefined) throw new OrchestratorApiError('bad_request', 'Unknown chat session: ' + sessionId, 400)
    const mode: RunMode = input.mode === 'demo' ? 'demo' : 'live'
    const run = this.host.createRun(message, input.playbookId, mode)
    run.origin = 'chat'
    const turn: ChatTurn = {
      id: 'chat-preview-' + String(this.host.nextSeq()),
      roleId: 'teamlead',
      text: message,
      runId: run.id,
      mode,
      createdAt: new Date().toISOString(),
    }
    session.turns = [...session.turns, turn]
    if (session.title.trim() === '') session.title = autoTitle(message)
    session.updatedAt = turn.createdAt
    this.sync()
    this.host.touch()
    return { turn: clone(turn), run: clone(run), state: this.host.snapshot() }
  }

  async createChatSession(input: CreateChatSessionRequest = {}, signal?: AbortSignal): Promise<ChatSessionResponse> {
    await this.host.wait(signal, 90)
    if (input.title !== undefined && typeof input.title !== 'string') throw new OrchestratorApiError('bad_request', 'title must be a string.', 400)
    const now = new Date().toISOString()
    const session: ChatSession = { id: 'chat-preview-' + String(this.host.nextSeq()), title: (input.title ?? '').trim().slice(0, MAX_TITLE), createdAt: now, updatedAt: now, turns: [] }
    this.sessions = [...this.sessions, session]
    this.activeId = session.id
    this.sync()
    this.host.touch()
    return { session: summary(session), state: this.host.snapshot() }
  }

  async selectChatSession(input: SelectChatSessionRequest, signal?: AbortSignal): Promise<ChatSessionResponse> {
    await this.host.wait(signal, 90)
    if (typeof input.sessionId !== 'string' || input.sessionId.trim() === '') throw new OrchestratorApiError('bad_request', 'sessionId is required.', 400)
    const session = this.sessions.find(item => item.id === input.sessionId)
    if (session === undefined) throw new OrchestratorApiError('bad_request', 'Unknown chat session: ' + input.sessionId, 400)
    this.activeId = session.id
    this.sync()
    this.host.touch()
    return { session: summary(session), state: this.host.snapshot() }
  }
}
