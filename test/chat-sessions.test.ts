/** Chat sessions: durable store (migration/persistence) and session-scoped chat service. */
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import type { ChatTurn } from '../src/core/runtime-types.ts'
import type { OrchestratorState, Run } from '../src/core/types.ts'
import { ChatStore } from '../src/host/chat-store.ts'
import { createChatSession, selectChatSession, sendChatMessage, type ChatDeps } from '../src/host/chat-service.ts'

async function tempDir(): Promise<string> {
  return mkdtemp(path.join(tmpdir(), 'dsh-orch-chat-'))
}

const turn = (id: string, text: string, runId: string): ChatTurn => ({ id, roleId: 'teamlead', text, runId, mode: 'live', createdAt: '2026-12-20T01:00:00.000Z' })

interface DepsHarness {
  deps: ChatDeps
  state: { runs: number; started: string[] }
}

function makeDeps(store: ChatStore): DepsHarness {
  const state = { runs: 0, started: [] as string[] }
  const deps: ChatDeps = {
    chatStore: store,
    createRun: () => {
      state.runs += 1
      const run = { id: 'run-' + String(state.runs), mode: 'live', origin: 'chat' } as Run
      return Promise.resolve({ run, state: {} as never })
    },
    onRunStarted: (run, message) => { state.started.push(run.id + ':' + message); return Promise.resolve() },
    getState: () => ({ chat: store.activeTurns(), chatSessions: store.summaries(), activeChatSessionId: store.activeSessionId() } as unknown as OrchestratorState),
    bumpRevision: () => undefined,
  }
  return { deps, state }
}

await test('ChatStore: migrates legacy turns, creates an empty session, auto-titles and restores transcripts on select', async () => {
  const dir = await tempDir()
  try {
    const legacy = [turn('chat-1', 'Первый вопрос про деплой', 'run-a'), turn('chat-2', 'Второй вопрос', 'run-b')]
    await writeFile(path.join(dir, 'chat.json'), JSON.stringify(legacy), 'utf8')
    const store = new ChatStore(dir, () => new Date('2026-12-20T01:05:00.000Z'))
    await store.init()
    assert.equal(store.activeTurns().length, 2, 'legacy flat turns survive migration')
    assert.equal(store.summaries().length, 1)
    assert.equal(store.summaries()[0]?.title, 'Первый вопрос про деплой')
    assert.equal(store.summaries()[0]?.turnCount, 2)
    const fresh = await store.createSession()
    assert.deepEqual(store.activeTurns(), [], 'new session starts with an empty context')
    assert.equal(store.summaries().length, 2)
    await store.appendTurn(turn('chat-3', 'Новая сессия: вопрос про тесты', 'run-c'), fresh.id)
    assert.equal(store.getSession(fresh.id)?.title, 'Новая сессия: вопрос про тесты')
    const legacyId = store.summaries().find(item => item.id !== fresh.id)?.id
    assert.ok(legacyId)
    await store.selectSession(legacyId)
    assert.equal(store.activeTurns().length, 2, 'old transcript is restored')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

await test('ChatStore: versioned persistence reloads sessions; unknown session select rejects', async () => {
  const dir = await tempDir()
  try {
    const store = new ChatStore(dir)
    await store.init()
    const firstId = store.activeSessionId()
    await store.appendTurn(turn('chat-1', 'Сохрани меня', 'run-a'))
    const second = await store.createSession()
    await store.appendTurn(turn('chat-2', 'Вторая сессия', 'run-b'), second.id)
    const persisted = JSON.parse(await readFile(path.join(dir, 'chat.json'), 'utf8')) as { version: number; activeSessionId: string; sessions: unknown[] }
    assert.equal(persisted.version, 2)
    assert.equal(persisted.sessions.length, 2)
    const reloaded = new ChatStore(dir)
    await reloaded.init()
    assert.equal(reloaded.activeSessionId(), second.id)
    assert.equal(reloaded.activeTurns()[0]?.text, 'Вторая сессия')
    await reloaded.selectSession(firstId)
    assert.equal(reloaded.activeTurns()[0]?.text, 'Сохрани меня')
    await assert.rejects(reloaded.selectSession('missing-session'), /Unknown chat session/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

await test('chat-service: message creates a run and lands in the active session with auto-title', async () => {
  const dir = await tempDir()
  try {
    const store = new ChatStore(dir)
    await store.init()
    const { deps, state } = makeDeps(store)
    const first = await sendChatMessage(deps, { message: 'Проверь сборку', mode: 'live' })
    assert.equal(first.turn.text, 'Проверь сборку')
    assert.equal(first.turn.runId, 'run-1')
    assert.deepEqual(state.started, ['run-1:Проверь сборку'])
    assert.equal(first.state.chat?.length, 1)
    assert.equal(first.state.chatSessions?.[0]?.title, 'Проверь сборку')
    assert.equal(state.runs, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

await test('chat-service: new session resets visible transcript; select restores it; invalid input never creates a run', async () => {
  const dir = await tempDir()
  try {
    const store = new ChatStore(dir)
    await store.init()
    const { deps, state } = makeDeps(store)
    await sendChatMessage(deps, { message: 'Старый контекст', mode: 'live' })
    const firstSession = store.activeSessionId()
    const created = await createChatSession(deps, {})
    assert.equal(created.session.turnCount, 0)
    assert.equal(created.state.chat?.length, 0, 'new session resets visible context')
    assert.equal(created.state.chatSessions?.length, 2)
    const second = await sendChatMessage(deps, { message: 'Новая задача', mode: 'demo' })
    assert.equal(second.state.chat?.length, 1)
    assert.equal(second.state.chat?.[0]?.text, 'Новая задача')
    const restored = await selectChatSession(deps, { sessionId: firstSession })
    assert.equal(restored.state.activeChatSessionId, firstSession)
    assert.equal(restored.state.chat?.[0]?.text, 'Старый контекст')
    await assert.rejects(selectChatSession(deps, { sessionId: 'missing' }), /Unknown chat session/)
    await assert.rejects(sendChatMessage(deps, { message: 'x', sessionId: '' }), /sessionId is required/)
    await assert.rejects(sendChatMessage(deps, { message: '   ' }), /message is required/)
    await assert.rejects(sendChatMessage(deps, { message: 'x', sessionId: 'missing' }), /Unknown chat session/)
    assert.equal(state.runs, 2, 'invalid messages/sessions never create runs')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
