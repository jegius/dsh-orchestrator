/** Durable teamlead chat sessions: multiple independent transcripts with explicit context reset. */
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { atomicWrite, readJsonFile } from './store-fs.ts'
import type { ChatSession, ChatSessionSummary, ChatTurn } from '../core/runtime-types.ts'

const FILE = 'chat.json'
const MAX_TURNS_PER_SESSION = 200
const MAX_TITLE = 60

interface PersistedChat {
  version: 2
  activeSessionId: string
  sessions: ChatSession[]
}

function autoTitle(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length <= MAX_TITLE ? clean : clean.slice(0, MAX_TITLE - 1) + '…'
}

function isTurn(value: unknown): value is ChatTurn {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const turn = value as Partial<ChatTurn>
  return typeof turn.id === 'string' && typeof turn.text === 'string' && typeof turn.runId === 'string' && typeof turn.createdAt === 'string'
}

function normalizeTurns(value: unknown): ChatTurn[] {
  return Array.isArray(value) ? value.filter(isTurn) : []
}

function newSession(id: string, title: string, now: string): ChatSession {
  return { id, title, createdAt: now, updatedAt: now, turns: [] }
}

function newestSession(sessions: readonly ChatSession[]): ChatSession | undefined {
  return [...sessions].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))[0]
}

export function summaryOfSession(session: ChatSession): ChatSessionSummary {
  return { id: session.id, title: session.title, createdAt: session.createdAt, updatedAt: session.updatedAt, turnCount: session.turns.length }
}

function parseLegacyTurns(turns: ChatTurn[], now: string): ChatSession {
  const first = turns[0]
  const last = turns[turns.length - 1]
  return { id: 'chat-main', title: first !== undefined ? autoTitle(first.text) : '', createdAt: first?.createdAt ?? now, updatedAt: last?.createdAt ?? now, turns }
}

function normalizeSession(session: ChatSession, now: string): ChatSession {
  return {
    id: session.id,
    title: typeof session.title === 'string' ? session.title : '',
    createdAt: typeof session.createdAt === 'string' ? session.createdAt : now,
    updatedAt: typeof session.updatedAt === 'string' ? session.updatedAt : now,
    turns: normalizeTurns(session.turns),
  }
}

function parseChatFile(raw: unknown, now: string): { sessions: ChatSession[]; activeId: string } {
  if (Array.isArray(raw)) {
    const legacy = parseLegacyTurns(normalizeTurns(raw), now)
    return { sessions: [legacy], activeId: legacy.id }
  }
  if (raw === null || typeof raw !== 'object') return { sessions: [], activeId: '' }
  const persisted = raw as Partial<PersistedChat>
  if (!Array.isArray(persisted.sessions)) return { sessions: [], activeId: '' }
  const sessions = persisted.sessions
    .filter((session): session is ChatSession => session !== null && typeof session === 'object' && typeof session.id === 'string')
    .map(session => normalizeSession(session, now))
  return { sessions, activeId: typeof persisted.activeSessionId === 'string' ? persisted.activeSessionId : '' }
}

/** Persists chat sessions in chat.json (migrates the legacy flat ChatTurn[] file). */
export class ChatStore {
  private sessions: ChatSession[] = []
  private activeId = ''

  constructor(private readonly rootDir: string, private readonly now: () => Date = () => new Date()) {}

  async init(): Promise<void> {
    const raw = await readJsonFile<unknown>(path.join(this.rootDir, FILE), undefined)
    const parsed = parseChatFile(raw, this.now().toISOString())
    this.sessions = parsed.sessions.length > 0 ? parsed.sessions : [newSession('chat-' + randomUUID().slice(0, 8), '', this.now().toISOString())]
    this.activeId = this.sessions.some(session => session.id === parsed.activeId) ? parsed.activeId : (this.sessions.at(-1)?.id ?? '')
  }

  private async save(): Promise<void> {
    const payload: PersistedChat = { version: 2, activeSessionId: this.activeId, sessions: this.sessions }
    await atomicWrite(path.join(this.rootDir, FILE), JSON.stringify(payload, null, 2))
  }

  activeSessionId(): string {
    return this.activeId
  }

  getSession(sessionId: string): ChatSession | undefined {
    return this.sessions.find(session => session.id === sessionId)
  }

  activeSession(): ChatSession {
    const active = this.getSession(this.activeId) ?? this.sessions[0]
    if (active === undefined) throw new Error('No chat sessions are available.')
    return active
  }

  activeTurns(): ChatTurn[] {
    return [...this.activeSession().turns]
  }

  summaries(): ChatSessionSummary[] {
    return [...this.sessions].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0)).map(summaryOfSession)
  }

  async createSession(title?: string): Promise<ChatSession> {
    const now = this.now().toISOString()
    const session = newSession('chat-' + randomUUID().slice(0, 8), (title ?? '').trim().slice(0, MAX_TITLE), now)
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

  /** Prune transcript turns whose run no longer exists; sessions left without turns are dropped (one empty chat is kept). */
  async reconcileRunLinks(existingRunIds: ReadonlySet<string>): Promise<{ removedTurns: number; removedSessions: number }> {
    const kept: ChatSession[] = []
    let removedTurns = 0
    let removedSessions = 0
    for (const session of this.sessions) {
      const turns = session.turns.filter(turn => existingRunIds.has(turn.runId))
      if (turns.length === session.turns.length) { kept.push(session); continue }
      removedTurns += session.turns.length - turns.length
      if (turns.length > 0) { session.turns = turns; kept.push(session) } else { removedSessions += 1 }
    }
    if (removedTurns === 0) return { removedTurns: 0, removedSessions: 0 }
    if (kept.length === 0) {
      const newest = newestSession(this.sessions)
      if (newest !== undefined) { newest.turns = []; kept.push(newest); removedSessions -= 1 }
    }
    this.sessions = kept
    if (!kept.some(session => session.id === this.activeId)) this.activeId = newestSession(kept)?.id ?? ''
    await this.save()
    return { removedTurns, removedSessions }
  }

  /** Drop every turn linked to a deleted run; keeps empty sessions and rewrites chat.json. */
  async removeTurnsByRun(runId: string): Promise<boolean> {
    let changed = false
    for (const session of this.sessions) {
      const kept = session.turns.filter(turn => turn.runId !== runId)
      if (kept.length === session.turns.length) continue
      session.turns = kept
      changed = true
    }
    if (changed) await this.save()
    return changed
  }

  /** Remove a session (never the last one); if it was active, switch to the newest remaining session. */
  async deleteSession(sessionId: string): Promise<ChatSession> {
    const session = this.getSession(sessionId)
    if (session === undefined) throw new Error('Unknown chat session: ' + sessionId)
    if (this.sessions.length <= 1) throw new Error('Cannot delete the only chat session.')
    this.sessions = this.sessions.filter(candidate => candidate.id !== sessionId)
    if (this.activeId === sessionId) {
      const newest = [...this.sessions].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))[0]
      this.activeId = newest?.id ?? ''
    }
    await this.save()
    return session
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
}
