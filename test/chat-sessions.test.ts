/** Chat threads: one bound thread per run (runtime comments) plus draft sessions (new chat). */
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

const STAMP = '2026-12-20T01:00:00.000Z'
const turn = (id: string, text: string, runId: string, kind: ChatTurn['kind'] = 'request'): ChatTurn => ({ id, roleId: 'teamlead', text, runId, mode: 'live', createdAt: STAMP, kind })

interface DepsHarness {
  deps: ChatDeps
  state: { runs: number; started: string[]; comments: string[]; followUps: string[]; activeRun: string | undefined }
}

interface DepsOptions {
  fresh?: boolean
  followUp?: (run: Run, message: string) => Promise<{ run: Run; fresh: boolean } | undefined>
}

function makeDeps(store: ChatStore, options: DepsOptions = {}): DepsHarness {
  const state = { runs: 0, started: [] as string[], comments: [] as string[], followUps: [] as string[], activeRun: undefined as string | undefined }
  const runs = new Map<string, Run>()
  let seq = 0
  const addRun = (request: string, mode: string): Run => {
    seq += 1
    state.runs += 1
    const run = { id: 'run-' + String(seq), request, mode, status: 'running', origin: 'chat', createdAt: STAMP, updatedAt: STAMP, tasks: [], events: [] } as unknown as Run
    runs.set(run.id, run)
    return run
  }
  const deps: ChatDeps = {
    chatStore: store,
    createRun: input => {
      const run = addRun(input.request, input.mode ?? 'live')
      return Promise.resolve({ run, state: {} as never })
    },
    onRunStarted: (run, message) => { state.started.push(run.id + ':' + message); return Promise.resolve() },
    onComment: (run, message) => { state.comments.push(run.id + ':' + message); return Promise.resolve() },
    onFollowUp: async (run, message) => {
      state.followUps.push(run.id + ':' + message)
      if (options.followUp !== undefined) return await options.followUp(run, message)
      const next = addRun('follow-up: ' + message, run.mode)
      return { run: next, fresh: options.fresh ?? false }
    },
    getRun: runId => runs.get(runId),
    selectRun: runId => { state.activeRun = runId; return Promise.resolve() },
    getState: () => ({ chat: store.activeTurns(), chatSessions: store.summaries(), activeChatSessionId: store.activeSessionId() } as unknown as OrchestratorState),
    bumpRevision: () => undefined,
  }
  return { deps, state }
}

await test('ChatStore: splits legacy multi-run turns into one bound thread per run; drafts are unbound and bind on first request', async () => {
  const dir = await tempDir()
  try {
    const legacy = [turn('chat-1', 'Первый вопрос про деплой', 'run-a'), turn('chat-2', 'Второй вопрос', 'run-b'), turn('chat-3', 'Ещё про деплой', 'run-a')]
    await writeFile(path.join(dir, 'chat.json'), JSON.stringify(legacy), 'utf8')
    const store = new ChatStore(dir, () => new Date('2026-12-20T01:05:00.000Z'))
    await store.init()
    const summaries = store.summaries()
    assert.equal(summaries.length, 2, 'multi-run legacy transcript splits into two threads')
    assert.deepEqual(summaries.map(item => item.runId).sort(), ['run-a', 'run-b'])
    assert.equal(store.summaries().find(item => item.runId === 'run-a')?.turnCount, 2)
    assert.equal(store.activeTurns().length, 2, 'active thread keeps the first run turns')
    const other = summaries.find(item => item.runId === 'run-b')
    assert.ok(other)
    await store.selectSession(other.id)
    assert.deepEqual(store.activeTurns().map(item => item.id), ['chat-2'])

    const draft = await store.createSession()
    assert.equal(draft.runId, undefined, 'new chat is a draft without a run')
    assert.deepEqual(store.activeTurns(), [])
    await store.bindSession(draft.id, 'run-c', 'Новая задача')
    await store.appendTurn(turn('chat-4', 'Новая задача', 'run-c'), draft.id)
    assert.equal(store.getSession(draft.id)?.runId, 'run-c')
    assert.equal(store.getSession(draft.id)?.title, 'Новая задача')
    assert.equal(store.summaries().find(item => item.runId === 'run-c')?.id, draft.id)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

await test('ChatStore: persists bound run ids and comments across reload; unknown select rejects', async () => {
  const dir = await tempDir()
  try {
    const store = new ChatStore(dir)
    await store.init()
    const draft = await store.createSession()
    await store.bindSession(draft.id, 'run-a', 'Задача A')
    await store.appendTurn(turn('chat-1', 'Задача A', 'run-a'), draft.id)
    await store.appendTurn(turn('c1', 'Учти часовой пояс', 'run-a', 'comment'), draft.id)
    const second = await store.createSession('Черновик')
    const persisted = JSON.parse(await readFile(path.join(dir, 'chat.json'), 'utf8')) as { version: number; sessions: { runId?: string; turns: { kind?: string }[] }[] }
    assert.equal(persisted.version, 2)
    assert.equal(persisted.sessions.length, 3, 'initial draft + bound run thread + second draft')
    const bound = persisted.sessions.find(item => item.runId === 'run-a')
    assert.ok(bound)
    assert.equal(bound.turns[1]?.kind, 'comment')
    const reloaded = new ChatStore(dir)
    await reloaded.init()
    assert.equal(reloaded.activeSessionId(), second.id)
    assert.equal(reloaded.getSession(draft.id)?.runId, 'run-a')
    await reloaded.selectSession(draft.id)
    assert.deepEqual(reloaded.activeTurns().map(item => item.text), ['Задача A', 'Учти часовой пояс'])
    assert.deepEqual(reloaded.commentsForRun('run-a'), ['Учти часовой пояс'])
    await assert.rejects(reloaded.selectSession('missing-session'), /Unknown chat session/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

await test('chat-service: first message starts a run bound to the thread with a request turn', async () => {
  const dir = await tempDir()
  try {
    const store = new ChatStore(dir)
    await store.init()
    const { deps, state } = makeDeps(store)
    const draft = await createChatSession(deps, {})
    assert.equal(draft.session.runId, undefined)
    assert.equal(state.activeRun, undefined, 'draft clears the active run')
    const first = await sendChatMessage(deps, { message: 'Проверь сборку', mode: 'live' })
    assert.equal(first.turn.kind, 'request')
    assert.equal(first.turn.runId, 'run-1')
    assert.deepEqual(state.started, ['run-1:Проверь сборку'])
    assert.equal(state.activeRun, 'run-1')
    const bound = first.state.chatSessions?.find(item => item.runId === 'run-1')
    assert.ok(bound)
    assert.equal(bound.title, 'Проверь сборку')
    assert.equal(state.runs, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

await test('chat-service: a message to an active bound run is a runtime comment, never a new run', async () => {
  const dir = await tempDir()
  try {
    const store = new ChatStore(dir)
    await store.init()
    const { deps, state } = makeDeps(store)
    await sendChatMessage(deps, { message: 'Проверь сборку', mode: 'live' })
    const comment = await sendChatMessage(deps, { message: 'Учти, что тесты уже зелёные', mode: 'demo' })
    assert.equal(comment.turn.kind, 'comment')
    assert.equal(comment.turn.runId, 'run-1', 'comment stays on the same run')
    assert.equal(comment.run.id, 'run-1')
    assert.equal(state.runs, 1, 'comment never creates a run')
    assert.deepEqual(state.followUps, [], 'active runs take comments, not follow-ups')
    assert.deepEqual(state.comments, ['run-1:Учти, что тесты уже зелёные'])
    assert.equal(comment.state.chat?.length, 2)
    assert.equal(comment.state.chat?.[1]?.kind, 'comment')
    assert.equal(state.activeRun, 'run-1')
    assert.deepEqual(store.commentsForRun('run-1'), ['Учти, что тесты уже зелёные'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

await test('chat-service: a message to a completed run restarts the pipeline as a revision run with its own thread; the source chat is preserved', async () => {
  const dir = await tempDir()
  try {
    const store = new ChatStore(dir)
    await store.init()
    const { deps, state } = makeDeps(store)
    const first = await sendChatMessage(deps, { message: 'Исходная задача', mode: 'live' })
    Object.assign(first.run, { status: 'completed', artifact: { summary: 'done', content: '# Done' } })
    const follow = await sendChatMessage(deps, { message: 'Оптимизируй решение', mode: 'live' })
    assert.deepEqual({ kind: follow.turn.kind, turnRun: follow.turn.runId, run: follow.run.id }, { kind: 'request', turnRun: 'run-2', run: 'run-2' })
    assert.deepEqual(state.followUps, ['run-1:Оптимизируй решение'])
    assert.deepEqual(state.comments, [], 'a terminal message is not recorded as a comment')
    assert.equal(state.activeRun, 'run-2')
    assert.deepEqual(state.started, ['run-1:Исходная задача'], 'revision run emits its own start; no duplicate chat start')
    const sourceSession = follow.state.chatSessions?.find(item => item.runId === 'run-1')
    const revisionSession = follow.state.chatSessions?.find(item => item.runId === 'run-2')
    assert.ok(sourceSession)
    assert.ok(revisionSession)
    assert.notEqual(sourceSession.id, revisionSession.id, 'revision gets its own chat thread')
    assert.equal(follow.state.activeChatSessionId, revisionSession.id)
    await store.selectSession(sourceSession.id)
    assert.deepEqual(store.activeTurns().map(item => item.text), ['Исходная задача'], 'source chat keeps its history')
    await store.selectSession(revisionSession.id)
    assert.deepEqual(store.activeTurns().map(item => item.text), ['Оптимизируй решение'], 'revision thread starts with the follow-up message')
    assert.equal(store.activeTurns()[0]?.kind, 'request')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

await test('chat-service: a terminal run without a revision (fresh:true) starts a fresh run bound to a new thread and marks it chat-origin', async () => {
  const dir = await tempDir()
  try {
    const store = new ChatStore(dir)
    await store.init()
    const { deps, state } = makeDeps(store, { fresh: true })
    const first = await sendChatMessage(deps, { message: 'Сломанная задача', mode: 'live' })
    first.run.status = 'failed'
    const next = await sendChatMessage(deps, { message: 'Перезапусти и исправь', mode: 'live' })
    assert.equal(next.run.id, 'run-2')
    assert.equal(next.turn.kind, 'request')
    assert.equal(next.turn.runId, 'run-2')
    assert.deepEqual(state.followUps, ['run-1:Перезапусти и исправь'])
    assert.deepEqual(state.started, ['run-1:Сломанная задача', 'run-2:Перезапусти и исправь'], 'fresh follow-up is marked chat-origin via onRunStarted')
    assert.equal(state.activeRun, 'run-2')
    assert.equal(store.summaries().length, 2, 'source and fresh threads coexist')
    const freshSession = next.state.chatSessions?.find(item => item.runId === 'run-2')
    assert.ok(freshSession)
    assert.equal(next.state.activeChatSessionId, freshSession.id)
    assert.deepEqual(store.activeTurns().map(item => item.text), ['Перезапусти и исправь'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

await test('chat-service: a terminal message falls back to a comment when follow-up cannot start', async () => {
  const dir = await tempDir()
  try {
    const store = new ChatStore(dir)
    await store.init()
    const { deps, state } = makeDeps(store, { followUp: () => Promise.resolve(undefined) })
    const first = await sendChatMessage(deps, { message: 'Исходная задача', mode: 'live' })
    first.run.status = 'completed'
    first.run.artifact = { summary: 'done', content: '# Done' }
    const fallback = await sendChatMessage(deps, { message: 'Комментарий', mode: 'live' })
    assert.equal(fallback.turn.kind, 'comment')
    assert.equal(fallback.run.id, 'run-1')
    assert.equal(state.runs, 1, 'no follow-up run was created')
    assert.equal(state.activeRun, 'run-1')
    assert.deepEqual(state.comments, ['run-1:Комментарий'])
    assert.deepEqual(state.followUps, ['run-1:Комментарий'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

await test('chat-service: new chat draft creates a second run; selecting by runId or sessionId switches thread and active run', async () => {
  const dir = await tempDir()
  try {
    const store = new ChatStore(dir)
    await store.init()
    const { deps, state } = makeDeps(store)
    const first = await sendChatMessage(deps, { message: 'Старый контекст', mode: 'live' })
    await createChatSession(deps, {})
    const second = await sendChatMessage(deps, { message: 'Новая задача', mode: 'demo' })
    assert.equal(state.runs, 2)
    assert.equal(second.run.id, 'run-2')
    assert.equal(state.activeRun, 'run-2')
    assert.equal(second.state.chatSessions?.length, 2)
    const firstSession = second.state.chatSessions?.find(item => item.runId === first.run.id)
    assert.ok(firstSession)

    const byRun = await selectChatSession(deps, { runId: 'run-1' })
    assert.equal(byRun.state.activeChatSessionId, firstSession.id)
    assert.equal(state.activeRun, 'run-1')
    assert.equal(byRun.state.chat?.[0]?.text, 'Старый контекст')

    const draft = await createChatSession(deps, {})
    assert.equal(state.activeRun, undefined, 'draft selection clears active run')
    const restored = await selectChatSession(deps, { sessionId: draft.session.id })
    assert.equal(restored.state.activeChatSessionId, draft.session.id)
    assert.equal(state.activeRun, undefined)

  } finally {
    await rm(dir, { recursive: true, force: true })
  }
await test('chat-service: invalid messages and selections never create runs', async () => {
  const dir = await tempDir()
  try {
    const store = new ChatStore(dir)
    await store.init()
    const { deps, state } = makeDeps(store)
    await assert.rejects(selectChatSession(deps, { runId: 'run-missing' }), /Unknown run/)
    await assert.rejects(selectChatSession(deps, { sessionId: 'missing' }), /Unknown chat session/)
    await assert.rejects(selectChatSession(deps, {}), /sessionId is required/)
    await assert.rejects(sendChatMessage(deps, { message: 'x', sessionId: '' }), /sessionId is required/)
    await assert.rejects(sendChatMessage(deps, { message: '   ' }), /message is required/)
    await assert.rejects(sendChatMessage(deps, { message: 'x', sessionId: 'missing' }), /Unknown chat session/)
    assert.equal(state.runs, 0, 'invalid messages/sessions never create runs')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

})
