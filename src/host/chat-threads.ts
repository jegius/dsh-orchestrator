/** Pure session transforms for chat threads: run binding, legacy splitting and reconciliation. */
import { randomUUID } from 'node:crypto'
import type { ChatSession, ChatTurn } from '../core/runtime-types.ts'

export const MAX_TITLE = 60

export function autoTitle(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length <= MAX_TITLE ? clean : clean.slice(0, MAX_TITLE - 1) + '…'
}

export function newSession(id: string, title: string, now: string, runId?: string): ChatSession {
  return { id, title, createdAt: now, updatedAt: now, turns: [], ...(runId !== undefined ? { runId } : {}) }
}

export function newestSession(sessions: readonly ChatSession[]): ChatSession | undefined {
  return [...sessions].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))[0]
}

export function uniqueSessionId(runId: string, existing: readonly ChatSession[]): string {
  const base = 'chat-' + runId.replace(/^run-/, '').replace(/[^A-Za-z0-9]/g, '').slice(0, 8)
  return existing.some(session => session.id === base) ? 'chat-' + randomUUID().slice(0, 8) : base
}

function runIdsOf(turns: readonly ChatTurn[]): string[] {
  const ids: string[] = []
  for (const turn of turns) {
    if (!ids.includes(turn.runId)) ids.push(turn.runId)
  }
  return ids
}

function withRun(session: ChatSession, runId: string, turns: ChatTurn[], id: string): ChatSession {
  return {
    id, runId, turns,
    title: session.title.trim() !== '' ? session.title : autoTitle(turns[0]?.text ?? ''),
    createdAt: turns[0]?.createdAt ?? session.createdAt,
    updatedAt: turns.at(-1)?.createdAt ?? session.updatedAt,
  }
}

function appendRunThread(session: ChatSession, runId: string, next: ChatSession[]): void {
  const turns = session.turns.filter(turn => turn.runId === runId)
  next.push(withRun({ ...session, title: '' }, runId, turns, uniqueSessionId(runId, next)))
}

function splitOneSession(session: ChatSession, next: ChatSession[]): boolean {
  const runIds = runIdsOf(session.turns)
  if (runIds.length === 0) { next.push(session); return false }
  if (runIds.length === 1) {
    const only = runIds[0]
    if (only !== undefined && session.runId !== only) { session.runId = only; return true }
    next.push(session)
    return false
  }
  const first = runIds[0] ?? ''
  const firstTurns = session.turns.filter(turn => turn.runId === first)
  next.push(withRun(session, first, firstTurns, session.id))
  for (const runId of runIds.slice(1)) appendRunThread(session, runId, next)
  return true
}

/** Legacy multi-run sessions are split into one bound thread per run. */
export function splitMultiRunSessions(sessions: readonly ChatSession[]): { sessions: ChatSession[]; changed: boolean } {
  const next: ChatSession[] = []
  let changed = false
  for (const session of sessions) changed = splitOneSession(session, next) || changed
  return { sessions: next, changed }
}

export interface SessionReconcile {
  session: ChatSession | undefined
  removedTurns: number
  removedSessions: number
  changed: boolean
}

/** One session against live run ids: bound threads survive; dangling turns/orphan sessions are dropped. */
export function reconcileOne(session: ChatSession, existingRunIds: ReadonlySet<string>): SessionReconcile {
  if (session.runId !== undefined) {
    if (!existingRunIds.has(session.runId)) return { session: undefined, removedTurns: session.turns.length, removedSessions: 1, changed: true }
    const turns = session.turns.filter(turn => turn.runId === session.runId)
    if (turns.length === session.turns.length) return { session, removedTurns: 0, removedSessions: 0, changed: false }
    return { session: { ...session, turns }, removedTurns: session.turns.length - turns.length, removedSessions: 0, changed: true }
  }
  if (session.turns.length === 0) return { session, removedTurns: 0, removedSessions: 0, changed: false }
  const firstTurn = session.turns.find(turn => existingRunIds.has(turn.runId))
  if (firstTurn === undefined) return { session: undefined, removedTurns: session.turns.length, removedSessions: 1, changed: true }
  const turns = session.turns.filter(turn => turn.runId === firstTurn.runId)
  return { session: { ...session, runId: firstTurn.runId, turns }, removedTurns: session.turns.length - turns.length, removedSessions: 0, changed: true }
}
