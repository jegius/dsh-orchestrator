/** Pure chat <-> board linkage selector: the board follows the active chat transcript's runs. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ChatTurn, OrchestratorState, Run } from '../src/core/types.ts'
import { chatBoardLink, runIsInChat } from '../src/client/chat/chat-board.ts'

const STAMP = '2026-12-20T00:00:00.000Z'

function turn(id: string, runId: string): ChatTurn {
  return { id, roleId: 'teamlead', text: 'Сообщение ' + id, runId, mode: 'live', createdAt: STAMP }
}

function run(id: string): Run {
  return { id, request: 'Запрос ' + id, status: 'completed' } as unknown as Run
}

function state(input: { chat: ChatTurn[]; runs: Run[]; title?: string; activeId?: string }): OrchestratorState {
  const activeId = input.activeId ?? 'chat-1'
  return {
    chat: input.chat,
    runs: input.runs,
    chatSessions: [{ id: activeId, title: input.title ?? 'Чат', createdAt: STAMP, updatedAt: STAMP, turnCount: input.chat.length }],
    activeChatSessionId: activeId,
  } as unknown as OrchestratorState
}

await test('chatBoardLink: derives existing runs in conversation order with dedupe and the latest run', () => {
  const link = chatBoardLink(state({
    chat: [turn('t1', 'run-a'), turn('t2', 'run-b'), turn('t3', 'run-a'), turn('t4', 'run-missing')],
    runs: [run('run-a'), run('run-b'), run('run-c')],
    title: 'Объясни замыкания',
  }))
  assert.deepEqual(link.chatRunIds, ['run-a', 'run-b'])
  assert.equal(link.latestRunId, 'run-b')
  assert.equal(link.latestRun?.id, 'run-b')
  assert.equal(link.sessionTitle, 'Объясни замыкания')
  assert.equal(link.sessionId, 'chat-1')
  assert.equal(runIsInChat(link, 'run-a'), true, 'earlier run of the chat still counts as linked')
  assert.equal(runIsInChat(link, 'run-b'), true)
  assert.equal(runIsInChat(link, 'run-c'), false, 'foreign run is not linked')
  assert.equal(runIsInChat(link, undefined), false)
})

await test('chatBoardLink: empty transcript has no runs; deleted latest run falls back to the previous existing run', () => {
  const empty = chatBoardLink(state({ chat: [], runs: [run('run-a')], title: 'Новый чат' }))
  assert.deepEqual(empty.chatRunIds, [])
  assert.equal(empty.latestRunId, undefined)
  assert.equal(empty.latestRun, undefined)
  assert.equal(empty.sessionTitle, 'Новый чат')

  const deletedLatest = chatBoardLink(state({ chat: [turn('t1', 'run-a'), turn('t2', 'run-gone')], runs: [run('run-a')] }))
  assert.deepEqual(deletedLatest.chatRunIds, ['run-a'])
  assert.equal(deletedLatest.latestRunId, 'run-a')

  const onlyMissing = chatBoardLink(state({ chat: [turn('t1', 'run-gone')], runs: [] }))
  assert.deepEqual(onlyMissing.chatRunIds, [])
  assert.equal(onlyMissing.latestRunId, undefined)
})

await test('chatBoardLink: tolerates missing state, sessions and titles', () => {
  assert.deepEqual(chatBoardLink(null), { sessionId: '', sessionTitle: '', chatRunIds: [], latestRunId: undefined, latestRun: undefined })
  const noSessions = chatBoardLink({ chat: [turn('t1', 'run-a')], runs: [run('run-a')], chatSessions: [], activeChatSessionId: 'chat-x' } as unknown as OrchestratorState)
  assert.equal(noSessions.latestRunId, 'run-a')
  assert.equal(noSessions.sessionTitle, '')
  assert.equal(noSessions.sessionId, 'chat-x')
})
