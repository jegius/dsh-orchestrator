/** Durable chat threads: one bound thread per run plus unbound drafts for a new chat. */
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { atomicWrite, readJsonFile } from './store-fs.ts'
import { autoTitle, newSession, newestSession, reconcileOne, splitMultiRunSessions, uniqueSessionId } from './chat-threads.ts'
import type { ChatSession, ChatSessionSummary, ChatTurn } from '../core/runtime-types.ts'
import type { Run } from '../core/types.ts'

const FILE = 'chat.json'
const MAX_TURNS_PER_SESSION = 200

interface PersistedChat {
  version: 2
  activeSessionId: string
  sessions: ChatSession[]
}

function isTurn(value: unknown): value is ChatTurn {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const turn = value as Partial<ChatTurn>
  return typeof turn.id === 'string' && typeof turn.text === 'string' && typeof turn.runId === 'string' && typeof turn.createdAt === 'string'
}

function normalizeTurns(value: unknown): ChatTurn[] {
  return Array.isArray(value) ? value.filter(isTurn) : []
}

export function summaryOfSession(session: ChatSession): ChatSessionSummary {
  return { id: session.id, title: session.title, createdAt: session.createdAt, updatedAt: session.updatedAt, turnCount: session.turns.length, ...(session.runId !== undefined ? { runId: session.runId } : {}) }
}

function normalizeSession(session: ChatSession, now: string): ChatSession {
  return {
    id: session.id,
    title: typeof session.title === 'string' ? session.title : '',
    createdAt: typeof session.createdAt === 'string' ? session.createdAt : now,
    updatedAt: typeof session.updatedAt === 'string' ? session.updatedAt : now,
    turns: normalizeTurns(session.turns),
    ...(typeof session.runId === 'string' && session.runId !== '' ? { runId: session.runId } : {}),
  }
}

function parseLegacyChat(raw: unknown[], now: string): { sessions: ChatSession[]; activeId: string } {
  const turns = normalizeTurns(raw)
  const session: ChatSession = { id: 'chat-main', title: turns[0] !== undefined ? autoTitle(turns[0].text) : '', createdAt: turns[0]?.createdAt ?? now, updatedAt: turns.at(-1)?.createdAt ?? now, turns }
  return { sessions: [session], activeId: session.id }
}

function persistedSessions(value: unknown, now: string): ChatSession[] {
  if (!Array.isArray(value)) return []
  const out: ChatSession[] = []
  for (const item of value) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) continue
    const record = item as { id?: unknown }
    if (typeof record.id !== 'string') continue
    out.push(normalizeSession(item as ChatSession, now))
  }
  return out
}

function parseChatFile(raw: unknown, now: string): { sessions: ChatSession[]; activeId: string } {
  if (Array.isArray(raw)) return parseLegacyChat(raw, now)
  if (raw === null || typeof raw !== 'object') return { sessions: [], activeId: '' }
  const persisted = raw as Partial<PersistedChat>
  return { sessions: persistedSessions(persisted.sessions, now), activeId: typeof persisted.activeSessionId === 'string' ? persisted.activeSessionId : '' }
}

export interface ReconcileOutcome {
  removedTurns: number
  removedSessions: number
}

/** Persists chat threads in chat.json (migrates legacy flat and multi-run files). */
export class ChatStore {
  private sessions: ChatSession[] = []
  private activeId = ''

  constructor(private readonly rootDir: string, private readonly now: () => Date = () => new Date()) {}

  async init(): Promise<void> {
    const raw = await readJsonFile<unknown>(path.join(this.rootDir, FILE), undefined)
    const parsed = parseChatFile(raw, this.now().toISOString())
    const split = splitMultiRunSessions(parsed.sessions)
    this.sessions = split.sessions.length > 0 ? split.sessions : [newSession('chat-' + randomUUID().slice(0, 8), '', this.now().toISOString())]
    this.activeId = this.sessions.some(session => session.id === parsed.activeId) ? parsed.activeId : (newestSession(this.sessions)?.id ?? '')
    if (split.changed) await this.save()
  }

  private async save(): Promise<void> {
    const payload: PersistedChat = { version: 2, activeSessionId: this.activeId, sessions: this.sessions }
    await atomicWrite(path.join(this.rootDir, FILE), JSON.stringify(payload, null, 2))
  }

  activeSessionId(): string { return this.activeId }
  getSession(sessionId: string): ChatSession | undefined { return this.sessions.find(session => session.id === sessionId) }
  activeSession(): ChatSession {
    const active = this.getSession(this.activeId) ?? this.sessions[0]
    if (active === undefined) throw new Error('No chat sessions are available.')
    return active
  }
  activeTurns(): ChatTurn[] { return [...this.activeSession().turns] }
  summaries(): ChatSessionSummary[] { return [...this.sessions].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0)).map(summaryOfSession) }

  async createSession(title?: string, runId?: string): Promise<ChatSession> {
    const session = newSession('chat-' + randomUUID().slice(0, 8), (title ?? '').trim().slice(0, 60), this.now().toISOString(), runId)
    this.sessions = [...this.sessions, session]
    this.activeId = session.id
    await this.save()
    return session
  }

  async selectSession(sessionId: string): Promise<ChatSession> {
    const session = this.getSession(sessionId)
    if (session === undefined) throw new Error('Unknown chat session: ' + sessionId)
    this.activeId = session.id
    await this.save()
    return session
  }

  private runSession(run: Pick<Run, 'id' | 'request' | 'createdAt'>): ChatSession {
    return { id: uniqueSessionId(run.id, this.sessions), title: autoTitle(run.request), createdAt: run.createdAt, updatedAt: run.createdAt, turns: [], runId: run.id }
  }

  /** Ensure a bound thread exists for the run (empty; the request is derived from the run when no turn exists). */
  async ensureRunSession(run: Pick<Run, 'id' | 'request' | 'createdAt'>): Promise<ChatSession> {
    const existing = this.sessions.find(session => session.runId === run.id)
    if (existing !== undefined) return existing
    const session = this.runSession(run)
    this.sessions = [...this.sessions, session]
    await this.save()
    return session
  }

  async ensureRunSessions(runs: readonly Pick<Run, 'id' | 'request' | 'createdAt'>[]): Promise<void> {
    let changed = false
    for (const run of runs) {
      if (this.sessions.some(session => session.runId === run.id)) continue
      this.sessions.push(this.runSession(run))
      changed = true
    }
    if (changed) await this.save()
  }

  /** Bind the draft thread to a freshly created run; merge/drop any auto-created thread for that run. */
  async bindSession(sessionId: string, runId: string, title?: string): Promise<ChatSession> {
    const target = this.getSession(sessionId)
    if (target === undefined) throw new Error('Unknown chat session: ' + sessionId)
    const foreign = this.sessions.filter(session => session.runId === runId && session.id !== sessionId)
    if (foreign.length > 0) {
      const moved = foreign.flatMap(session => session.turns)
      this.sessions = this.sessions.filter(session => session.runId !== runId || session.id === sessionId)
      target.turns = [...moved, ...target.turns]
      target.updatedAt = target.turns.at(-1)?.createdAt ?? target.updatedAt
    }
    target.runId = runId
    if (target.title.trim() === '') target.title = autoTitle(title ?? '')
    this.activeId = target.id
    await this.save()
    return target
  }

  async appendTurn(turn: ChatTurn, sessionId?: string): Promise<ChatSession> {
    const targetId = sessionId ?? this.activeId
    const session = this.getSession(targetId)
    if (session === undefined) throw new Error('Unknown chat session: ' + targetId)
    session.turns = [...session.turns.slice(-(MAX_TURNS_PER_SESSION - 1)), turn]
    if (session.title.trim() === '') session.title = autoTitle(turn.text)
    session.updatedAt = turn.createdAt
    await this.save()
    return session
  }

  /** Runtime comments for a run in chronological order (fed into later prompts/reviews). */
  commentsForRun(runId: string): string[] {
    const comments: ChatTurn[] = []
    for (const session of this.sessions) {
      for (const turn of session.turns) {
        if (turn.runId === runId && turn.kind === 'comment') comments.push(turn)
      }
    }
    return comments.sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0)).map(turn => turn.text)
  }

  /** Remove a run's chat thread (run deletion); keeps/creates a valid active thread. */
  async removeRunThread(runId: string): Promise<ChatSession> {
    const kept: ChatSession[] = []
    for (const session of this.sessions) {
      if (session.runId === runId) continue
      const turns = session.turns.filter(turn => turn.runId !== runId)
      kept.push(turns.length === session.turns.length ? session : { ...session, turns })
    }
    this.sessions = kept.length > 0 ? kept : [newSession('chat-' + randomUUID().slice(0, 8), '', this.now().toISOString())]
    if (!this.sessions.some(session => session.id === this.activeId)) this.activeId = newestSession(this.sessions)?.id ?? ''
    await this.save()
    return this.activeSession()
  }

  /** Remove a session (never the last one); if it was active, switch to the newest remaining session. */
  async deleteSession(sessionId: string): Promise<ChatSession> {
    const session = this.getSession(sessionId)
    if (session === undefined) throw new Error('Unknown chat session: ' + sessionId)
    if (this.sessions.length <= 1) throw new Error('Cannot delete the only chat session.')
    this.sessions = this.sessions.filter(candidate => candidate.id !== sessionId)
    if (this.activeId === sessionId) this.activeId = newestSession(this.sessions)?.id ?? ''
    await this.save()
    return session
  }

  /** Prune chat state against existing runs; bound threads of live runs survive even when empty. */
  async reconcileRunLinks(existingRunIds: ReadonlySet<string>): Promise<ReconcileOutcome> {
    const kept: ChatSession[] = []
    let removedTurns = 0
    let removedSessions = 0
    let changed = false
    for (const session of this.sessions) {
      const outcome = reconcileOne(session, existingRunIds)
      removedTurns += outcome.removedTurns
      removedSessions += outcome.removedSessions
      changed = changed || outcome.changed
      if (outcome.session !== undefined) kept.push(outcome.session)
    }
    if (removedTurns === 0) return { removedTurns: 0, removedSessions: 0 }
    this.sessions = kept.length > 0 ? kept : [newSession('chat-' + randomUUID().slice(0, 8), '', this.now().toISOString())]
    if (!this.sessions.some(session => session.id === this.activeId)) this.activeId = newestSession(this.sessions)?.id ?? ''
    if (changed) await this.save()
    return { removedTurns, removedSessions }
  }
}
