/** Pure chat <-> board linkage: the active thread is bound to exactly one run (or is a draft). */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ChatTurn, OrchestratorState, Run } from '../src/core/types.ts'
import { chatBoardLink, runIsInChat } from '../src/client/chat/chat-board.ts'

const STAMP = '2026-12-20T00:00:00.000Z'

function turn(id: string, runId: string, kind: ChatTurn['kind'] = 'request'): ChatTurn {
  return { id, roleId: 'teamlead', text: 'Сообщение ' + id, runId, mode: 'live', createdAt: STAMP, kind }
}

function run(id: string): Run {
  return { id, request: 'Запрос ' + id, status: 'completed' } as unknown as Run
}

function state(input: { chat: ChatTurn[]; runs: Run[]; title?: string; activeId?: string; runId?: string }): OrchestratorState {
  const activeId = input.activeId ?? 'chat-1'
  return {
    chat: input.chat,
    runs: input.runs,
    chatSessions: [{ id: activeId, title: input.title ?? 'Чат', createdAt: STAMP, updatedAt: STAMP, turnCount: input.chat.length, ...(input.runId !== undefined ? { runId: input.runId } : {}) }],
    activeChatSessionId: activeId,
  } as unknown as OrchestratorState
}

await test('chatBoardLink: the bound run of the active thread is the only linked run', () => {
  const link = chatBoardLink(state({
    chat: [turn('t1', 'run-a'), turn('c1', 'run-a', 'comment')],
    runs: [run('run-a'), run('run-b')],
    title: 'Задача A',
    runId: 'run-a',
  }))
  assert.deepEqual(link.chatRunIds, ['run-a'])
  assert.equal(link.latestRunId, 'run-a')
  assert.equal(link.latestRun?.id, 'run-a')
  assert.equal(link.sessionTitle, 'Задача A')
  assert.equal(link.sessionId, 'chat-1')
  assert.equal(runIsInChat(link, 'run-a'), true)
  assert.equal(runIsInChat(link, 'run-b'), false, 'another run is not linked to this chat')
  assert.equal(runIsInChat(link, undefined), false)
})

await test('chatBoardLink: a draft thread has no linked run; a missing bound run degrades to no latestRun', () => {
  const draft = chatBoardLink(state({ chat: [], runs: [run('run-a')], title: 'Новый чат' }))
  assert.deepEqual(draft.chatRunIds, [])
  assert.equal(draft.latestRunId, undefined)
  assert.equal(draft.latestRun, undefined)
  assert.equal(draft.sessionTitle, 'Новый чат')

  const missing = chatBoardLink(state({ chat: [], runs: [run('run-b')], title: 'Потерянный', runId: 'run-gone' }))
  assert.deepEqual(missing.chatRunIds, ['run-gone'])
  assert.equal(missing.latestRunId, 'run-gone')
  assert.equal(missing.latestRun, undefined)
})

await test('chatBoardLink: tolerates missing state and sessions', () => {
  assert.deepEqual(chatBoardLink(null), { sessionId: '', sessionTitle: '', chatRunIds: [], latestRunId: undefined, latestRun: undefined })
  const noSessions = chatBoardLink({ chat: [turn('t1', 'run-a')], runs: [run('run-a')], chatSessions: [], activeChatSessionId: 'chat-x' } as unknown as OrchestratorState)
  assert.equal(noSessions.latestRunId, undefined)
  assert.equal(noSessions.sessionTitle, '')
  assert.equal(noSessions.sessionId, 'chat-x')
})
