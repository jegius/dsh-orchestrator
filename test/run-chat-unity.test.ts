/** Run/chat unity: boot alignment, prompts with runtime comments and one bound thread per run. */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { RoleConfig, Run } from '../src/core/types.ts'
import { buildExpertPrompt, buildFinalReviewPrompt, buildReviewerPrompt } from '../src/core/prompts.ts'
import { ChatStore } from '../src/host/chat-store.ts'
import { selectRunThread, syncChatOnBoot } from '../src/host/chat-boot.ts'
import { StateStore } from '../src/host/store.ts'

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const STAMP = '2026-12-20T00:00:00.000Z'

function runFixture(id: string, request: string): Run {
  return {
    id, request, mode: 'live', demo: false, status: 'completed', playbookId: 'quick_answer',
    routing: { source: 'user', playbookId: 'quick_answer', roleIds: ['system-analyst', 'reviewer'], skillIds: [], reviewDepth: 'strict' },
    tasks: [], finalReview: { required: false, reviewerRoleId: 'reviewer', skillIds: [], maxRevisions: 2 },
    artifact: { summary: 'ok', content: 'ok' },
    counters: { revisions: 0, tasksTotal: 0, tasksDone: 0 },
    limits: { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 },
    createdAt: STAMP, updatedAt: STAMP, revision: 1, eventSeq: 0, events: [],
  }
}

const role: RoleConfig = {
  id: 'backend-dev', title: 'Backend Dev', description: 'Backend expert', kind: 'expert', accent: 'blue', enabled: true, canReview: false,
  systemPrompt: 'You are a backend developer.', skillIds: [], reviewSkillIds: [],
  model: { kind: 'dsh', provider: 'test', model: 'test-model' },
}

await test('prompt builders include runtime user comments as instructions; empty comments add nothing', () => {
  const run = runFixture('run-1', 'Build a feature')
  const task = {
    id: 't1', runId: 'run-1', key: 'impl', title: 'Implement', description: 'Do it', roleId: 'backend-dev', stage: 'implementation', status: 'in_progress' as const,
    dependsOn: [], skillIds: [], acceptanceCriteria: ['works'], writeScopes: [], review: { required: true, depth: 'strict' as const, reviewerRoleId: 'reviewer', skillIds: [] },
    attempts: 1, reviewRound: 1, reviews: [], createdAt: STAMP, updatedAt: STAMP,
  }
  const comments = ['Keep backward compatibility', 'Add a test for the 00:12 UTC case']
  const expert = buildExpertPrompt({ run, task, role, skills: [], comments })
  assert.match(expert, /# User comments during the run/)
  assert.match(expert, /1\. Keep backward compatibility/)
  assert.match(expert, /2\. Add a test for the 00:12 UTC case/)
  const noComments = buildExpertPrompt({ run, task, role, skills: [] })
  assert.doesNotMatch(noComments, /# User comments during the run/)

  const artifact = { summary: 'done', content: 'artifact' }
  const reviewer = buildReviewerPrompt({ run, task, artifact, role, skills: [], round: 1, comments })
  assert.match(reviewer, /# User comments during the run/)
  assert.match(reviewer, /Keep backward compatibility/)
  assert.doesNotMatch(buildReviewerPrompt({ run, task, artifact, role, skills: [], round: 1 }), /# User comments during the run/)

  const final = buildFinalReviewPrompt({ run, role, skills: [], comments })
  assert.match(final, /# User comments during the run/)
  assert.match(final, /Add a test for the 00:12 UTC case/)
  assert.doesNotMatch(buildFinalReviewPrompt({ run, role, skills: [] }), /# User comments during the run/)
})

await test('selectRunThread: a newly created run gets its own bound thread and becomes the active chat thread', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-orch-activate-'))
  try {
    const store = new StateStore({ rootDir: root, packageRoot: PACKAGE_ROOT })
    await store.init()
    const chatStore = new ChatStore(root)
    await chatStore.init()
    const oldRun = runFixture('run-old', 'Old task')
    const newRun = runFixture('run-new', 'New task')
    await store.saveRun(oldRun); await store.saveRun(newRun)
    await selectRunThread(chatStore, oldRun)
    const oldThread = chatStore.activeSessionId()
    assert.equal(chatStore.activeSession().runId, 'run-old')
    const activated = await selectRunThread(chatStore, newRun)
    assert.equal(activated, 'run-new')
    assert.equal(chatStore.activeSession().runId, 'run-new', 'new run thread becomes active')
    assert.equal(chatStore.activeSession().title, 'New task')
    const newThreads = chatStore.summaries().filter(item => item.runId === 'run-new')
    assert.equal(newThreads.length, 1, 'exactly one bound thread for the new run')
    assert.equal(newThreads[0]?.id, chatStore.activeSessionId())
    assert.equal(chatStore.getSession(oldThread)?.runId, 'run-old', 'older run keeps its own thread')
    await selectRunThread(chatStore, newRun)
    assert.equal(chatStore.summaries().filter(item => item.runId === 'run-new').length, 1, 're-activation is idempotent')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('syncChatOnBoot: the persisted active run wins and repairs a stale or missing chat selection', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-orch-boot-'))
  try {
    const store = new StateStore({ rootDir: root, packageRoot: PACKAGE_ROOT })
    await store.init()
    const chatStore = new ChatStore(root)
    await chatStore.init()
    await store.saveRun(runFixture('run-a', 'First task'))
    await store.saveRun(runFixture('run-b', 'Second task'))
    await store.setActiveRun('run-b')
    const activeRunId = await syncChatOnBoot({ chatStore, store, activeRunId: 'run-b' })
    assert.equal(activeRunId, 'run-b')
    assert.deepEqual(chatStore.summaries().filter(item => item.runId !== undefined).map(item => item.runId).sort(), ['run-a', 'run-b'])
    assert.equal(chatStore.activeSession().runId, 'run-b', 'active run thread is selected even when the old active thread was a draft')
    assert.equal(store.getActiveRunId(), 'run-b')

    const threadA = chatStore.summaries().find(item => item.runId === 'run-a')
    assert.ok(threadA)
    await chatStore.selectSession(threadA.id)
    await store.setActiveRun('run-a')
    const selected = await syncChatOnBoot({ chatStore, store, activeRunId: 'run-a' })
    assert.equal(selected, 'run-a', 'a matching active run and chat thread stay selected')
    assert.equal(chatStore.activeSessionId(), threadA.id)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('syncChatOnBoot: a stale chat thread is repaired to the persisted active run', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-orch-boot-repair-'))
  try {
    const store = new StateStore({ rootDir: root, packageRoot: PACKAGE_ROOT })
    await store.init()
    const chatStore = new ChatStore(root)
    await chatStore.init()
    await store.saveRun(runFixture('run-a', 'First task'))
    await store.saveRun(runFixture('run-b', 'Second task'))
    const threadA = await chatStore.ensureRunSession(runFixture('run-a', 'First task'))
    const threadB = await chatStore.ensureRunSession(runFixture('run-b', 'Second task'))
    await chatStore.selectSession(threadA.id)
    await store.setActiveRun('run-b')
    const repaired = await syncChatOnBoot({ chatStore, store, activeRunId: 'run-b' })
    assert.equal(repaired, 'run-b', 'a stale chat thread is repaired to the persisted active run')
    assert.equal(chatStore.activeSessionId(), threadB.id)
    assert.equal(store.getActiveRunId(), 'run-b')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('syncChatOnBoot: an empty draft is replaced by the active run thread on reload; the draft itself is preserved', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-orch-boot2-'))
  try {
    const store = new StateStore({ rootDir: root, packageRoot: PACKAGE_ROOT })
    await store.init()
    const chatStore = new ChatStore(root)
    await chatStore.init()
    const run = runFixture('run-a', 'First task')
    await store.saveRun(run)
    const thread = await chatStore.ensureRunSession(run)
    const draft = await chatStore.createSession('Новый чат')
    await chatStore.selectSession(draft.id)
    await store.setActiveRun('run-a')
    const before = chatStore.summaries().length
    const activeRunId = await syncChatOnBoot({ chatStore, store, activeRunId: 'run-a' })
    assert.equal(activeRunId, 'run-a')
    assert.equal(chatStore.activeSession().runId, 'run-a')
    assert.equal(chatStore.activeSessionId(), thread.id, 'active thread becomes the run thread')
    assert.equal(chatStore.summaries().length, before, 'draft thread is preserved in history')
    await assert.doesNotReject(Promise.resolve(chatStore.selectSession(draft.id)))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
