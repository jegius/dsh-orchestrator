/** Deleting chat sessions: cascade terminal runs, keep active-run safety, and remove deleted runs from every transcript. */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { OrchestratorState, Run } from '../src/core/types.ts'
import type { ChatTurn } from '../src/core/runtime-types.ts'
import { ChatStore } from '../src/host/chat-store.ts'
import { deleteChatSessionOp, type ChatDeleteDeps } from '../src/host/chat-delete.ts'
import { deleteRunRecord } from '../src/host/run-delete.ts'
import { StateStore } from '../src/host/store.ts'

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const STAMP = '2026-12-20T00:00:00.000Z'

function runFixture(id: string, status: Run['status']): Run {
  return {
    id, request: 'Запрос ' + id, mode: 'live', demo: false, status, playbookId: 'quick_answer',
    routing: { source: 'user', playbookId: 'quick_answer', roleIds: ['system-analyst', 'reviewer'], skillIds: [], reviewDepth: 'strict' },
    tasks: [], finalReview: { required: false, reviewerRoleId: 'reviewer', skillIds: [], maxRevisions: 2 },
    counters: { revisions: 0, tasksTotal: 0, tasksDone: 0 },
    limits: { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 },
    createdAt: STAMP, updatedAt: STAMP, revision: 1, eventSeq: 0, events: [],
  }
}

function turn(id: string, runId: string): ChatTurn {
  return { id, roleId: 'teamlead', text: 'Сообщение ' + id, runId, mode: 'live', createdAt: STAMP }
}

async function setup(): Promise<{ root: string; store: StateStore; chatStore: ChatStore; deps: ChatDeleteDeps; revisionCount: () => number }> {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-orch-chatdel-'))
  const store = new StateStore({ rootDir: root, packageRoot: PACKAGE_ROOT })
  await store.init()
  const chatStore = new ChatStore(root)
  await chatStore.init()
  let revisions = 0
  const deps: ChatDeleteDeps = {
    store, chatStore, releaseRunner: () => undefined,
    getState: () => ({ chat: chatStore.activeTurns(), chatSessions: chatStore.summaries(), activeChatSessionId: chatStore.activeSessionId() } as unknown as OrchestratorState),
    bumpRevision: () => { revisions += 1 },
  }
  return { root, store, chatStore, deps, revisionCount: () => revisions }
}

async function removeSessions(ctx: { deps: ChatDeleteDeps }, ids: readonly string[]): Promise<void> {
  await Promise.all(ids.map(sessionId => deleteChatSessionOp(ctx.deps, { sessionId })))
}

function assertFirstChatDeleted(ctx: { chatStore: ChatStore; store: StateStore; root: string }, firstId: string, secondId: string, state: OrchestratorState): void {
  assert.equal(ctx.chatStore.getSession(firstId), undefined, 'session removed')
  assert.equal(ctx.chatStore.getSession(secondId)?.title, 'Второй чат', 'other session stays')
  assert.equal(ctx.chatStore.activeSessionId(), secondId, 'active chat switches to the remaining session')
  assert.deepEqual(ctx.chatStore.activeTurns().map(item => item.id), ['t3'])
  assert.equal(ctx.store.getRun('run-a'), undefined)
  assert.equal(ctx.store.getRun('run-b'), undefined)
  assert.equal(ctx.store.getRun('run-c')?.id, 'run-c', 'run of another chat stays')
  assert.equal(existsSync(path.join(ctx.root, 'runs', 'run-a')), false, 'run files are purged')
  assert.equal(state.chat?.length, 1)
  assert.equal(state.activeChatSessionId, secondId)
}

await test('deleteChatSession: removes the session and its terminal runs, switches the active chat and keeps unrelated runs', async () => {
  const ctx = await setup()
  try {
    await ctx.store.saveRun(runFixture('run-a', 'completed'))
    await ctx.store.saveRun(runFixture('run-b', 'cancelled'))
    await ctx.store.saveRun(runFixture('run-c', 'completed'))
    const initial = ctx.chatStore.summaries().map(item => item.id)
    const first = await ctx.chatStore.createSession('Первый чат')
    await ctx.chatStore.appendTurn(turn('t1', 'run-a'), first.id)
    await ctx.chatStore.appendTurn(turn('t2', 'run-b'), first.id)
    const second = await ctx.chatStore.createSession('Второй чат')
    await ctx.chatStore.appendTurn(turn('t3', 'run-c'), second.id)
    await ctx.chatStore.selectSession(first.id)
    await removeSessions(ctx, initial)
    const result = await deleteChatSessionOp(ctx.deps, { sessionId: first.id })
    assertFirstChatDeleted(ctx, first.id, second.id, result.state)
    assert.equal(ctx.revisionCount(), 1 + initial.length)
  } finally {
    await rm(ctx.root, { recursive: true, force: true })
  }
})

await test('deleteChatSession: deleting a non-active chat keeps the active chat; last chat cannot be deleted; unknown chat is rejected', async () => {
  const ctx = await setup()
  try {
    await ctx.store.saveRun(runFixture('run-a', 'completed'))
    await ctx.store.saveRun(runFixture('run-b', 'completed'))
    const initial = ctx.chatStore.summaries().map(item => item.id)
    const first = await ctx.chatStore.createSession('Первый')
    await ctx.chatStore.appendTurn(turn('t1', 'run-a'), first.id)
    const second = await ctx.chatStore.createSession('Второй')
    await ctx.chatStore.appendTurn(turn('t2', 'run-b'), second.id)
    await ctx.chatStore.selectSession(second.id)
    await removeSessions(ctx, initial)
    await deleteChatSessionOp(ctx.deps, { sessionId: first.id })
    assert.equal(ctx.chatStore.activeSessionId(), second.id, 'active chat unchanged')
    assert.equal(ctx.store.getRun('run-a'), undefined, 'deleted chat run removed')
    assert.equal(ctx.store.getRun('run-b')?.id, 'run-b')
    await assert.rejects(deleteChatSessionOp(ctx.deps, { sessionId: second.id }), /Cannot delete the only chat session/)
    await assert.rejects(deleteChatSessionOp(ctx.deps, { sessionId: 'chat-missing' }), /Unknown chat session/)
    await assert.rejects(deleteChatSessionOp(ctx.deps, { sessionId: '  ' }), /sessionId is required/)
    assert.equal(ctx.store.getRun('run-b')?.id, 'run-b', 'failed deletes leave the run intact')
  } finally {
    await rm(ctx.root, { recursive: true, force: true })
  }
})

await test('deleteChatSession: a chat with an active run is rejected before anything is removed', async () => {
  const ctx = await setup()
  try {
    await ctx.store.saveRun(runFixture('run-live', 'running'))
    await ctx.store.saveRun(runFixture('run-other', 'completed'))
    const busy = await ctx.chatStore.createSession('Активный')
    await ctx.chatStore.appendTurn(turn('t1', 'run-live'), busy.id)
    const other = await ctx.chatStore.createSession('Другой')
    await ctx.chatStore.appendTurn(turn('t2', 'run-other'), other.id)
    await assert.rejects(deleteChatSessionOp(ctx.deps, { sessionId: busy.id }), /Cancel the active run before deleting this chat: run-live/)
    assert.equal(ctx.chatStore.getSession(busy.id)?.title, 'Активный')
    assert.equal(ctx.store.getRun('run-live')?.status, 'running')
    assert.equal(ctx.store.getRun('run-other')?.id, 'run-other')
    assert.equal(ctx.chatStore.activeSessionId(), other.id, 'active chat stays')
    assert.equal(ctx.revisionCount(), 0)
  } finally {
    await rm(ctx.root, { recursive: true, force: true })
  }
})

await test('deleting a run from history removes its turns from every chat session (not only the active one)', async () => {
  const ctx = await setup()
  try {
    await ctx.store.saveRun(runFixture('run-a', 'completed'))
    await ctx.store.saveRun(runFixture('run-b', 'completed'))
    const first = await ctx.chatStore.createSession('Первый')
    await ctx.chatStore.appendTurn(turn('t1', 'run-a'), first.id)
    await ctx.chatStore.appendTurn(turn('t2', 'run-b'), first.id)
    const second = await ctx.chatStore.createSession('Второй')
    await ctx.chatStore.appendTurn(turn('t3', 'run-a'), second.id)
    await ctx.chatStore.selectSession(first.id)
    await deleteRunRecord({ store: ctx.store, chatStore: ctx.chatStore, releaseRunner: () => undefined }, 'run-a')
    assert.deepEqual(ctx.chatStore.getSession(first.id)?.turns.map(item => item.id), ['t2'], 'turn removed from its own session')
    assert.deepEqual(ctx.chatStore.getSession(second.id)?.turns, [], 'turn removed from the non-active session too')
    assert.equal(ctx.chatStore.activeSessionId(), first.id, 'active chat unchanged')
    assert.equal(ctx.store.getRun('run-a'), undefined)
    assert.equal(ctx.store.getRun('run-b')?.id, 'run-b')
    assert.equal(ctx.chatStore.getSession(first.id)?.title, 'Первый', 'chat itself is kept when only a run is deleted')
  } finally {
    await rm(ctx.root, { recursive: true, force: true })
  }
})

await test('reconcileRunLinks: prunes missing-run turns, drops orphaned sessions, keeps mixed/empty sessions and repairs the active chat', async () => {
  const ctx = await setup()
  try {
    await ctx.store.saveRun(runFixture('run-keep', 'completed'))
    const empty = ctx.chatStore.summaries()[0]
    assert.ok(empty)
    const orphan = await ctx.chatStore.createSession('Осиротевший')
    await ctx.chatStore.appendTurn(turn('t1', 'run-gone-a'), orphan.id)
    await ctx.chatStore.appendTurn(turn('t2', 'run-gone-b'), orphan.id)
    const mixed = await ctx.chatStore.createSession('Смешанный')
    await ctx.chatStore.appendTurn(turn('t3', 'run-gone-a'), mixed.id)
    await ctx.chatStore.appendTurn(turn('t4', 'run-keep'), mixed.id)
    await ctx.chatStore.selectSession(orphan.id)
    const result = await ctx.chatStore.reconcileRunLinks(new Set(['run-keep']))
    assert.deepEqual(result, { removedTurns: 3, removedSessions: 1 })
    assert.equal(ctx.chatStore.getSession(orphan.id), undefined, 'session with only dangling turns is removed')
    assert.deepEqual(ctx.chatStore.getSession(mixed.id)?.turns.map(item => item.id), ['t4'], 'valid turn survives')
    assert.deepEqual(ctx.chatStore.getSession(empty.id)?.turns, [], 'originally empty session is kept')
    assert.equal(ctx.chatStore.activeSessionId(), empty.id, 'deleted active chat falls back to a kept session')
    assert.equal(ctx.chatStore.summaries().length, 2)
  } finally {
    await rm(ctx.root, { recursive: true, force: true })
  }
})

await test('reconcileRunLinks: keeps one empty chat when every session is orphaned and is idempotent', async () => {
  const ctx = await setup()
  try {
    const initial = ctx.chatStore.summaries()[0]
    assert.ok(initial)
    await ctx.chatStore.appendTurn(turn('t0', 'run-gone-a'), initial.id)
    const orphan = await ctx.chatStore.createSession('Осиротевший')
    await ctx.chatStore.appendTurn(turn('t1', 'run-gone-b'), orphan.id)
    await ctx.chatStore.selectSession(orphan.id)
    const first = await ctx.chatStore.reconcileRunLinks(new Set())
    assert.deepEqual(first, { removedTurns: 2, removedSessions: 1 })
    assert.equal(ctx.chatStore.summaries().length, 1, 'one empty chat remains')
    assert.deepEqual(ctx.chatStore.activeTurns(), [])
    const onlyId = ctx.chatStore.activeSessionId()
    assert.ok(ctx.chatStore.getSession(onlyId) !== undefined)
    const second = await ctx.chatStore.reconcileRunLinks(new Set())
    assert.deepEqual(second, { removedTurns: 0, removedSessions: 0 }, 'second pass changes nothing')
    assert.equal(ctx.chatStore.activeSessionId(), onlyId)
  } finally {
    await rm(ctx.root, { recursive: true, force: true })
  }
})
