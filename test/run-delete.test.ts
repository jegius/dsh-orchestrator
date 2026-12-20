/** Deleting runs: purge files, remove the bound chat thread, clean revision links, keep active thread/run in sync. */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { ArtifactRevision, Run } from '../src/core/types.ts'
import type { ChatTurn } from '../src/core/runtime-types.ts'
import { StateStore } from '../src/host/store.ts'
import { ChatStore } from '../src/host/chat-store.ts'
import { deleteRunRecord } from '../src/host/run-delete.ts'

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function runFixture(id: string, status: Run['status'], revisions?: ArtifactRevision[]): Run {
  return {
    id, request: 'Запрос ' + id, mode: 'live', demo: false, status, playbookId: 'quick_answer',
    routing: { source: 'user', playbookId: 'quick_answer', roleIds: ['system-analyst', 'reviewer'], skillIds: [], reviewDepth: 'strict' },
    tasks: [], finalReview: { required: false, reviewerRoleId: 'reviewer', skillIds: [], maxRevisions: 2 },
    ...(revisions !== undefined ? { artifactRevisions: revisions } : {}),
    artifact: { summary: 'Ответ ' + id, content: 'Полный текст ' + id },
    counters: { revisions: 0, tasksTotal: 1, tasksDone: 1 },
    limits: { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 },
    createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z', revision: 1, eventSeq: 0, events: [],
  }
}

function chatTurn(id: string, runId: string): ChatTurn {
  return { id, roleId: 'teamlead', text: 'Сообщение ' + id, runId, mode: 'live', createdAt: new Date().toISOString(), kind: 'request' }
}

function revision(id: string, revisionRunId: string): ArtifactRevision {
  return { id, sourceRunId: 'run-source', revisionRunId, comments: [{ id: 'c1', text: 'Поправь', createdAt: '2026-12-20T00:00:00.000Z' }], createdAt: '2026-12-20T00:00:00.000Z', status: 'completed', planSource: 'heuristic', plannedRoleId: 'backend-dev', plannedSkillIds: [], planRationale: 'test', taskTitle: 'Поправь ответ' }
}

function assertRevDeleted(input: { store: StateStore; chatStore: ChatStore; root: string; threadRev: { id: string }; threadSource: { id: string }; threadOther: { id: string } }): void {
  const { store, chatStore, root, threadRev, threadSource, threadOther } = input
  assert.equal(store.getRun('run-rev'), undefined)
  assert.equal(existsSync(path.join(root, 'runs', 'run-rev')), false, 'run files are purged from disk')
  assert.equal(existsSync(path.join(root, 'runs', 'run-source')), true, 'other runs stay on disk')
  assert.equal(chatStore.getSession(threadRev.id), undefined, 'bound chat thread is removed with the run')
  assert.notEqual(chatStore.activeSessionId(), threadRev.id, 'active thread switches away from the deleted run')
  assert.ok(chatStore.getSession(chatStore.activeSessionId()) !== undefined)
  assert.equal(store.getActiveRunId(), chatStore.activeSession().runId, 'active run follows the active chat thread')
  assert.equal(chatStore.getSession(threadSource.id)?.runId, 'run-source')
  assert.equal(chatStore.getSession(threadOther.id)?.runId, 'run-other')
  assert.deepEqual(store.getRun('run-source')?.artifactRevisions?.map(item => item.id), ['rev-2'], 'revision link to the deleted run is removed; other revisions survive')
}

await test('deleteRunRecord: purges run dir, removes its chat thread, clears revision links and syncs active thread/run', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-orch-del-'))
  try {
    const store = new StateStore({ rootDir: root, packageRoot: PACKAGE_ROOT })
    await store.init()
    const chatStore = new ChatStore(root)
    await chatStore.init()
    const source = runFixture('run-source', 'completed', [revision('rev-1', 'run-rev'), revision('rev-2', 'run-other')])
    const rev = runFixture('run-rev', 'completed')
    const other = runFixture('run-other', 'completed')
    await store.saveRun(source); await store.saveRun(rev); await store.saveRun(other)
    const threadSource = await chatStore.ensureRunSession(source)
    const threadRev = await chatStore.ensureRunSession(rev)
    const threadOther = await chatStore.ensureRunSession(other)
    await chatStore.appendTurn(chatTurn('chat-1', 'run-rev'), threadRev.id)
    await chatStore.selectSession(threadRev.id)
    const removed = await deleteRunRecord({ store, chatStore, releaseRunner: () => undefined }, 'run-rev')
    assert.equal(removed?.id, 'run-rev')
    assertRevDeleted({ store, chatStore, root, threadRev, threadSource, threadOther })
    assert.equal(await deleteRunRecord({ store, chatStore, releaseRunner: () => undefined }, 'run-missing'), undefined)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('deleteRunRecord: deleting a source run keeps independent revision runs and their threads; active selection stays valid', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-orch-del2-'))
  try {
    const store = new StateStore({ rootDir: root, packageRoot: PACKAGE_ROOT })
    await store.init()
    const chatStore = new ChatStore(root)
    await chatStore.init()
    const source = runFixture('run-source', 'completed')
    const rev = runFixture('run-rev', 'completed')
    await store.saveRun(source); await store.saveRun(rev)
    const threadSource = await chatStore.ensureRunSession(source)
    const threadRev = await chatStore.ensureRunSession(rev)
    await chatStore.appendTurn(chatTurn('chat-1', 'run-source'), threadSource.id)
    await chatStore.appendTurn(chatTurn('chat-2', 'run-rev'), threadRev.id)
    await chatStore.selectSession(threadSource.id)
    await deleteRunRecord({ store, chatStore, releaseRunner: () => undefined }, 'run-source')
    assert.equal(store.getRun('run-source'), undefined)
    assert.equal(store.getRun('run-rev') !== undefined, true, 'revision runs are independent and stay')
    assert.equal(chatStore.getSession(threadSource.id), undefined, 'deleted source thread is removed')
    assert.equal(chatStore.getSession(threadRev.id)?.runId, 'run-rev', 'revision thread stays')
    assert.equal(chatStore.activeSessionId(), threadRev.id, 'active thread falls back to the remaining run thread')
    assert.equal(store.getActiveRunId(), 'run-rev', 'active run matches the active thread')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
