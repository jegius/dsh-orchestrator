/** In-memory preview chat threads (mirrors the host ChatStore/chat-service contract: one bound thread per run). */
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
  return { id: session.id, title: session.title, createdAt: session.createdAt, updatedAt: session.updatedAt, turnCount: session.turns.length, ...(session.runId !== undefined ? { runId: session.runId } : {}) }
}

function newest(sessions: readonly ChatSession[]): ChatSession | undefined {
  return [...sessions].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))[0]
}

/** Preview chat store: every run has a bound thread; unbound sessions are draft new chats. */
export class MockChat {
  private sessions: ChatSession[] = []
  private activeId = ''

  constructor(private readonly host: MockChatHost) {
    const now = new Date().toISOString()
    const sessions: ChatSession[] = host.state.runs.map(run => ({
      id: 'chat-' + run.id.replace(/^run-/, '').replace(/[^A-Za-z0-9]/g, '').slice(0, 8),
      title: autoTitle(run.request), createdAt: run.createdAt, updatedAt: run.createdAt, turns: [], runId: run.id,
    }))
    this.sessions = sessions.length > 0 ? sessions : [{ id: 'chat-preview-main', title: '', createdAt: now, updatedAt: now, turns: [] }]
    const activeRunId = host.state.activeRunId
    const preferred = this.sessions.find(session => session.runId !== undefined && session.runId === activeRunId)
      ?? this.sessions.find(session => session.runId !== undefined)
      ?? this.sessions[0]
    this.activeId = preferred?.id ?? ''
    this.sync()
  }

  activeRunId(): string | undefined {
    return this.active().runId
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

  private sessionForRun(runId: string): ChatSession | undefined {
    return this.sessions.find(session => session.runId === runId)
  }

  private ensureRunSession(run: Run): ChatSession {
    const existing = this.sessionForRun(run.id)
    if (existing !== undefined) return existing
    const session: ChatSession = { id: 'chat-' + String(this.host.nextSeq()), title: autoTitle(run.request), createdAt: run.createdAt, updatedAt: run.createdAt, turns: [], runId: run.id }
    this.sessions = [...this.sessions, session]
    return session
  }

  /** Remove a run's thread (run deletion); keeps a valid active thread. */
  removeRun(runId: string): boolean {
    const removedThread = this.sessionForRun(runId) !== undefined
    const kept: ChatSession[] = []
    for (const session of this.sessions) {
      if (session.runId === runId) continue
      const turns = session.turns.filter(turn => turn.runId !== runId)
      kept.push(turns.length === session.turns.length ? session : { ...session, turns })
    }
    this.sessions = kept.length > 0 ? kept : [{ id: 'chat-preview-' + String(this.host.nextSeq()), title: '', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), turns: [] }]
    if (!this.sessions.some(session => session.id === this.activeId)) this.activeId = newest(this.sessions)?.id ?? ''
    this.sync()
    return removedThread
  }

  private runIdsOf(session: ChatSession): string[] {
    return [...new Set([...(session.runId !== undefined ? [session.runId] : []), ...session.turns.map(turn => turn.runId)])]
  }

  private assertDeletable(session: ChatSession): void {
    const linked = this.runIdsOf(session).map(runId => this.host.state.runs.find(run => run.id === runId)).filter(run => run !== undefined)
    const active = linked.find(run => run.status === 'planning' || run.status === 'running')
    if (active !== undefined) throw new OrchestratorApiError('conflict', 'Cancel the active run before deleting this chat: ' + active.id, 409)
  }

  /** Delete a thread and its bound terminal run (mirrors the host cascade). */
  async deleteChatSession(input: DeleteChatSessionRequest, signal?: AbortSignal): Promise<ChatSessionDeleteResponse> {
    await this.host.wait(signal, 160)
    const session = this.sessions.find(item => item.id === input.sessionId)
    if (session === undefined) throw new OrchestratorApiError('bad_request', 'Unknown chat session: ' + input.sessionId, 400)
    if (this.sessions.length <= 1) throw new OrchestratorApiError('bad_request', 'Cannot delete the only chat session.', 400)
    this.assertDeletable(session)
    const runIds = this.runIdsOf(session)
    this.host.state.runs = this.host.state.runs.filter(run => !runIds.includes(run.id)).map(source => {
      if (source.artifactRevisions === undefined) return source
      return { ...source, artifactRevisions: source.artifactRevisions.filter(revision => !runIds.includes(revision.revisionRunId)) }
    })
    for (const runId of runIds) this.removeRun(runId)
    this.dropSession(input.sessionId)
    this.sync()
    const activeRunId = this.active().runId
    if (activeRunId === undefined) delete this.host.state.activeRunId
    else this.host.state.activeRunId = activeRunId
    this.host.touch()
    return { state: this.host.snapshot() }
  }

  private dropSession(sessionId: string): void {
    if (!this.sessions.some(item => item.id === sessionId)) return
    this.sessions = this.sessions.filter(item => item.id !== sessionId)
    if (!this.sessions.some(item => item.id === this.activeId)) this.activeId = this.sessions[0]?.id ?? ''
  }

  private appendComment(session: ChatSession, run: Run, message: string, now: string): ChatTurn {
    const comment: ChatTurn = { id: 'comment-preview-' + String(this.host.nextSeq()), roleId: 'teamlead', text: message, runId: run.id, mode: run.mode, createdAt: now, kind: 'comment' }
    session.turns = [...session.turns, comment]
    session.updatedAt = now
    run.updatedAt = now
    if (!run.events.some(event => event.type === 'run.comment' && event.message.includes(message))) {
      run.events = [...run.events, { seq: (run.eventSeq ?? 0) + 1, runId: run.id, at: now, type: 'run.comment', message: 'User comment: ' + message.slice(0, 300), data: { comment: message } }]
      run.eventSeq = (run.eventSeq ?? 0) + 1
    }
    return comment
  }

  private startRun(session: ChatSession, message: string, playbookId: PlaybookId | undefined, mode: RunMode): { turn: ChatTurn; run: Run } {
    const now = new Date().toISOString()
    const run = this.host.createRun(message, playbookId, mode)
    run.origin = 'chat'
    const turn: ChatTurn = { id: 'chat-preview-' + String(this.host.nextSeq()), roleId: 'teamlead', text: message, runId: run.id, mode, createdAt: now, kind: 'request' }
    session.runId = run.id
    session.turns = [...session.turns, turn]
    if (session.title.trim() === '') session.title = autoTitle(message)
    session.updatedAt = now
    this.activeId = session.id
    this.host.state.activeRunId = run.id
    return { turn, run }
  }

  async sendChatMessage(input: ChatRequest, signal?: AbortSignal): Promise<ChatResponse> {
    await this.host.wait(signal, 220)
    const message = input.message.trim()
    if (message === '') throw new OrchestratorApiError('bad_request', 'message is required.', 400)
    const sessionId = input.sessionId ?? this.activeId
    const session = this.sessions.find(item => item.id === sessionId)
    if (session === undefined) throw new OrchestratorApiError('bad_request', 'Unknown chat session: ' + sessionId, 400)
    const now = new Date().toISOString()
    if (session.runId !== undefined) {
      const run = this.host.state.runs.find(item => item.id === session.runId)
      if (run === undefined) throw new OrchestratorApiError('bad_request', 'The run bound to this chat is no longer available.', 400)
      const comment = this.appendComment(session, run, message, now)
      this.sync()
      this.host.touch()
      return { turn: clone(comment), run: clone(run), state: this.host.snapshot() }
    }
    const mode: RunMode = input.mode === 'demo' ? 'demo' : 'live'
    const created = this.startRun(session, message, input.playbookId, mode)
    this.sync()
    this.host.touch()
    return { turn: clone(created.turn), run: clone(created.run), state: this.host.snapshot() }
  }

  async createChatSession(input: CreateChatSessionRequest = {}, signal?: AbortSignal): Promise<ChatSessionResponse> {
    await this.host.wait(signal, 90)
    if (input.title !== undefined && typeof input.title !== 'string') throw new OrchestratorApiError('bad_request', 'title must be a string.', 400)
    const now = new Date().toISOString()
    const session: ChatSession = { id: 'chat-preview-' + String(this.host.nextSeq()), title: (input.title ?? '').trim().slice(0, MAX_TITLE), createdAt: now, updatedAt: now, turns: [] }
    this.sessions = [...this.sessions, session]
    this.activeId = session.id
    delete this.host.state.activeRunId
    this.sync()
    this.host.touch()
    return { session: summary(session), state: this.host.snapshot() }
  }

  async selectChatSession(input: SelectChatSessionRequest, signal?: AbortSignal): Promise<ChatSessionResponse> {
    await this.host.wait(signal, 90)
    if (input.runId !== undefined) {
      const run = this.host.state.runs.find(item => item.id === input.runId)
      if (run === undefined) throw new OrchestratorApiError('bad_request', 'Unknown run: ' + input.runId, 400)
      const session = this.ensureRunSession(run)
      this.activeId = session.id
      this.host.state.activeRunId = run.id
      this.sync()
      this.host.touch()
      return { session: summary(session), state: this.host.snapshot() }
    }
    if (typeof input.sessionId !== 'string' || input.sessionId.trim() === '') throw new OrchestratorApiError('bad_request', 'sessionId is required.', 400)
    const session = this.sessions.find(item => item.id === input.sessionId)
    if (session === undefined) throw new OrchestratorApiError('bad_request', 'Unknown chat session: ' + input.sessionId, 400)
    this.activeId = session.id
    if (session.runId === undefined) delete this.host.state.activeRunId
    else this.host.state.activeRunId = session.runId
    this.sync()
    this.host.touch()
    return { session: summary(session), state: this.host.snapshot() }
  }
}
