/** Deleting chat threads: one bound run per thread, cascade terminal runs, safety for active runs, thread/run sync. */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { ChatSession } from '../src/core/runtime-types.ts'
import type { OrchestratorState, Run } from '../src/core/types.ts'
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

function turn(id: string, runId: string): ChatSession['turns'][number] {
  return { id, roleId: 'teamlead', text: 'Запрос ' + id, runId, mode: 'live', createdAt: STAMP, kind: 'request' }
}

interface Ctx {
  root: string
  store: StateStore
  chatStore: ChatStore
  deps: ChatDeleteDeps
  activeRun: string | undefined
  revisions: () => number
}

async function setup(): Promise<Ctx> {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-orch-chatdel-'))
  const store = new StateStore({ rootDir: root, packageRoot: PACKAGE_ROOT })
  await store.init()
  const chatStore = new ChatStore(root)
  await chatStore.init()
  let revisions = 0
  const ctx: Ctx = {
    root, store, chatStore, activeRun: undefined, revisions: () => revisions,
    deps: {
      store, chatStore, releaseRunner: () => undefined,
      selectRun: runId => { ctx.activeRun = runId; return Promise.resolve() },
      getState: () => ({ chat: chatStore.activeTurns(), chatSessions: chatStore.summaries(), activeChatSessionId: chatStore.activeSessionId() } as unknown as OrchestratorState),
      bumpRevision: () => { revisions += 1 },
    },
  }
  return ctx
}

async function boundThread(ctx: Ctx, run: Run, turnId: string, title: string): Promise<ChatSession> {
  const session = await ctx.chatStore.createSession(title, run.id)
  await ctx.chatStore.appendTurn(turn(turnId, run.id), session.id)
  return session
}

async function dropInitialDraft(ctx: Ctx): Promise<void> {
  const draft = ctx.chatStore.summaries().find(item => item.runId === undefined)
  if (draft !== undefined) await deleteChatSessionOp(ctx.deps, { sessionId: draft.id })
}

await test('deleteChatSession: removes the bound thread and its run, switches the active thread/run and keeps unrelated runs', async () => {
  const ctx = await setup()
  try {
    const a = runFixture('run-a', 'completed')
    const b = runFixture('run-b', 'cancelled')
    const c = runFixture('run-c', 'completed')
    await ctx.store.saveRun(a); await ctx.store.saveRun(b); await ctx.store.saveRun(c)
    const first = await boundThread(ctx, a, 't1', 'Первый чат')
    const second = await boundThread(ctx, b, 't2', 'Второй чат')
    await boundThread(ctx, c, 't3', 'Третий чат')
    await ctx.chatStore.selectSession(first.id)
    await dropInitialDraft(ctx)
    await ctx.chatStore.selectSession(first.id)
    await deleteChatSessionOp(ctx.deps, { sessionId: first.id })
    assert.equal(ctx.chatStore.getSession(first.id), undefined, 'thread removed')
    assert.equal(ctx.chatStore.getSession(second.id)?.runId, 'run-b', 'other thread stays')
    assert.equal(ctx.chatStore.activeSessionId(), second.id, 'active thread switches to the next remaining thread')
    assert.equal(ctx.activeRun, 'run-b', 'active run follows the active thread')
    assert.equal(ctx.store.getRun('run-a'), undefined, 'bound run removed')
    assert.equal(ctx.store.getRun('run-b')?.id, 'run-b')
    assert.equal(ctx.store.getRun('run-c')?.id, 'run-c')
    assert.equal(existsSync(path.join(ctx.root, 'runs', 'run-a')), false, 'run files purged')
    assert.equal(ctx.store.getActiveRunId(), 'run-b')
  } finally {
    await rm(ctx.root, { recursive: true, force: true })
  }
})

await test('deleteChatSession: bound run is deleted even when the thread has no turns (non-chat run); last thread is protected', async () => {
  const ctx = await setup()
  try {
    const a = runFixture('run-a', 'completed')
    const b = runFixture('run-b', 'completed')
    await ctx.store.saveRun(a); await ctx.store.saveRun(b)
    const emptyThread = await ctx.chatStore.ensureRunSession(a)
    const second = await boundThread(ctx, b, 't2', 'Второй')
    await dropInitialDraft(ctx)
    await ctx.chatStore.selectSession(second.id)
    await deleteChatSessionOp(ctx.deps, { sessionId: emptyThread.id })
    assert.equal(ctx.store.getRun('run-a'), undefined, 'run bound to an empty thread is deleted too')
    assert.equal(ctx.store.getRun('run-b')?.id, 'run-b')
    assert.equal(ctx.chatStore.activeSessionId(), second.id, 'active thread unchanged')
    assert.equal(ctx.activeRun, 'run-b')
    await assert.rejects(deleteChatSessionOp(ctx.deps, { sessionId: second.id }), /Cannot delete the only chat session/)
    await assert.rejects(deleteChatSessionOp(ctx.deps, { sessionId: 'chat-missing' }), /Unknown chat session/)
    await assert.rejects(deleteChatSessionOp(ctx.deps, { sessionId: '  ' }), /sessionId is required/)
  } finally {
    await rm(ctx.root, { recursive: true, force: true })
  }
})

await test('deleteChatSession: a thread with an active run is rejected before anything is removed', async () => {
  const ctx = await setup()
  try {
    const live = runFixture('run-live', 'running')
    const other = runFixture('run-other', 'completed')
    await ctx.store.saveRun(live); await ctx.store.saveRun(other)
    const busy = await boundThread(ctx, live, 't1', 'Активный')
    const idle = await boundThread(ctx, other, 't2', 'Другой')
    await dropInitialDraft(ctx)
    await ctx.chatStore.selectSession(idle.id)
    await assert.rejects(deleteChatSessionOp(ctx.deps, { sessionId: busy.id }), /Cancel the active run before deleting this chat: run-live/)
    assert.equal(ctx.chatStore.getSession(busy.id)?.title, 'Активный')
    assert.equal(ctx.store.getRun('run-live')?.status, 'running')
    assert.equal(ctx.chatStore.activeSessionId(), idle.id)
    assert.equal(ctx.revisions(), 1, 'only the initial draft cleanup bumped revision')
  } finally {
    await rm(ctx.root, { recursive: true, force: true })
  }
})

await test('deleting a run removes its own chat thread and keeps the active thread/run in sync', async () => {
  const ctx = await setup()
  try {
    const a = runFixture('run-a', 'completed')
    const b = runFixture('run-b', 'completed')
    await ctx.store.saveRun(a); await ctx.store.saveRun(b)
    const threadA = await boundThread(ctx, a, 't1', 'Чат A')
    const threadB = await boundThread(ctx, b, 't2', 'Чат B')
    await dropInitialDraft(ctx)
    await ctx.chatStore.selectSession(threadA.id)
    await deleteRunRecord({ store: ctx.store, chatStore: ctx.chatStore, releaseRunner: () => undefined }, 'run-a')
    assert.equal(ctx.store.getRun('run-a'), undefined)
    assert.equal(ctx.chatStore.getSession(threadA.id), undefined, 'deleted run thread is removed')
    assert.equal(ctx.chatStore.activeSessionId(), threadB.id, 'active thread falls back to the remaining thread')
    assert.equal(ctx.store.getActiveRunId(), 'run-b', 'active run follows the active thread')
    assert.equal(ctx.chatStore.getSession(threadB.id)?.runId, 'run-b')
    await ctx.chatStore.selectSession(threadB.id)
    const other = runFixture('run-c', 'completed')
    await ctx.store.saveRun(other)
    const threadC = await boundThread(ctx, other, 't3', 'Чат C')
    await deleteRunRecord({ store: ctx.store, chatStore: ctx.chatStore, releaseRunner: () => undefined }, 'run-c')
    assert.equal(ctx.chatStore.getSession(threadC.id), undefined)
    assert.equal(ctx.chatStore.activeSessionId(), threadB.id, 'deleting a non-active run leaves the active thread')
    assert.equal(ctx.store.getActiveRunId(), 'run-b')
  } finally {
    await rm(ctx.root, { recursive: true, force: true })
  }
})

await test('reconcileRunLinks: keeps bound threads of live runs even when empty, drops orphan threads, binds legacy turns and repairs active', async () => {
  const ctx = await setup()
  try {
    await ctx.store.saveRun(runFixture('run-keep', 'completed'))
    const boundKeep = await ctx.chatStore.ensureRunSession(runFixture('run-keep', 'completed'))
    const orphanThread = await ctx.chatStore.createSession('Осиротевший', 'run-gone')
    await ctx.chatStore.appendTurn(turn('t1', 'run-gone'), orphanThread.id)
    const legacy = await ctx.chatStore.createSession('Легаси')
    await ctx.chatStore.appendTurn(turn('t2', 'run-keep'), legacy.id)
    const draft = await ctx.chatStore.createSession('Черновик')
    await ctx.chatStore.selectSession(orphanThread.id)
    const result = await ctx.chatStore.reconcileRunLinks(new Set(['run-keep']))
    assert.deepEqual(result, { removedTurns: 1, removedSessions: 1 })
    assert.equal(ctx.chatStore.getSession(orphanThread.id), undefined, 'thread of a missing run is removed')
    assert.equal(ctx.chatStore.getSession(boundKeep.id)?.runId, 'run-keep', 'empty bound thread of a live run survives')
    assert.equal(ctx.chatStore.getSession(legacy.id)?.runId, 'run-keep', 'legacy unbound turns bind to their run')
    assert.equal(ctx.chatStore.getSession(draft.id)?.runId, undefined, 'draft stays unbound')
    assert.ok(ctx.chatStore.getSession(ctx.chatStore.activeSessionId()) !== undefined, 'active thread is valid')
    assert.notEqual(ctx.chatStore.activeSessionId(), orphanThread.id)
  } finally {
    await rm(ctx.root, { recursive: true, force: true })
  }
})

await test('reconcileRunLinks: all-orphaned state keeps one empty draft and is idempotent', async () => {
  const ctx = await setup()
  try {
    const orphan = await ctx.chatStore.createSession('Осиротевший', 'run-gone')
    await ctx.chatStore.appendTurn(turn('t1', 'run-gone'), orphan.id)
    await ctx.chatStore.selectSession(orphan.id)
    const first = await ctx.chatStore.reconcileRunLinks(new Set())
    assert.equal(first.removedSessions, 1)
    assert.equal(first.removedTurns, 1)
    assert.equal(ctx.chatStore.summaries().length, 1, 'one draft remains')
    assert.equal(ctx.chatStore.activeTurns().length, 0)
    assert.equal(ctx.chatStore.activeSession().runId, undefined)
    const onlyId = ctx.chatStore.activeSessionId()
    const second = await ctx.chatStore.reconcileRunLinks(new Set())
    assert.deepEqual(second, { removedTurns: 0, removedSessions: 0 }, 'second pass changes nothing')
    assert.equal(ctx.chatStore.activeSessionId(), onlyId)
  } finally {
    await rm(ctx.root, { recursive: true, force: true })
  }
})
