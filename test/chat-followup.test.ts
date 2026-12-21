/** Chat follow-ups: a message to a finished run restarts the pipeline (revision run or fresh run), with 1:1 threads. */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import type { ArtifactRevisionRequest, CreateRunRequest } from '../src/core/protocol.ts'
import type { OrchestratorState, Run } from '../src/core/types.ts'
import { ChatStore } from '../src/host/chat-store.ts'
import { createChatSession, sendChatMessage } from '../src/host/chat-service.ts'
import { buildChatDeps, followUpRun, type ChatWiringDeps } from '../src/host/chat-wiring.ts'
import { codingRun } from './pr-test-helpers.ts'

const STAMP = '2026-12-22T01:00:00.000Z'

async function tempDir(): Promise<string> {
  return mkdtemp(path.join(tmpdir(), 'dsh-orch-chat-followup-'))
}

function completedSource(): Run {
  const run = codingRun('/tmp', true)
  run.status = 'completed'
  run.artifact = { summary: 'Solved with O(n^2)', content: '# Solution' }
  return run
}

function revisionRun(source: Run, id = 'run-rev-1'): Run {
  const run = codingRun('/tmp', true)
  run.id = id
  run.revisionOf = source.id
  run.status = 'running'
  run.request = source.request
  delete run.artifact
  const [firstTask] = run.tasks
  if (firstTask !== undefined) run.tasks = [{ ...firstTask, title: 'Revise the solution', status: 'in_progress' }]
  return run
}

interface WiringRecorder {
  deps: ChatWiringDeps
  created: CreateRunRequest[]
  revisions: ArtifactRevisionRequest[]
  emitted: { runId: string; type: string; message: string; data?: Record<string, unknown> }[]
  persisted: string[]
  active: string | undefined
  bumps: number
}

function wiringRecorder(source: Run, revision: Run): WiringRecorder {
  const rec: WiringRecorder = {
    deps: undefined as unknown as ChatWiringDeps, created: [], revisions: [], emitted: [], persisted: [], active: undefined, bumps: 0,
  }
  rec.deps = {
    chatStore: undefined as unknown as ChatWiringDeps['chatStore'],
    createRun: input => { rec.created.push(input); return Promise.resolve({ run: revision, state: {} as OrchestratorState }) },
    requestRevision: input => {
      rec.revisions.push(input)
      source.artifactRevisions = [...(source.artifactRevisions ?? []), { id: 'rev-1', sourceRunId: source.id, revisionRunId: revision.id, comments: input.comments.map((comment, index) => ({ id: 'c-' + String(index), text: comment.text, createdAt: STAMP })), createdAt: STAMP, status: 'running', planSource: 'heuristic', plannedRoleId: 'backend-dev', plannedSkillIds: [], planRationale: 'test', taskTitle: 'Revise' }]
      return Promise.resolve({ run: revision, state: {} as OrchestratorState })
    },
    emit: (run, type, message, data) => { rec.emitted.push({ runId: run.id, type, message, ...(data !== undefined ? { data } : {}) }) },
    persist: run => { rec.persisted.push(run.id); return Promise.resolve() },
    getRun: runId => (runId === source.id ? source : runId === revision.id ? revision : undefined),
    selectRun: runId => { rec.active = runId; return Promise.resolve() },
    getState: () => ({ runs: [source, revision] } as unknown as OrchestratorState),
    bumpRevision: () => { rec.bumps += 1 },
  }
  return rec
}

await test('followUpRun: a finished run with an artifact starts a revision run with the chat message as comment + note', async () => {
  const source = completedSource()
  const revision = revisionRun(source)
  const rec = wiringRecorder(source, revision)
  const longMessage = 'A'.repeat(4000)
  const result = await followUpRun(rec.deps, source, longMessage)
  assert.equal(result.fresh, false)
  assert.equal(result.run.id, revision.id)
  assert.equal(rec.revisions.length, 1)
  assert.equal(rec.created.length, 0, 'revision, not a fresh run')
  const request = rec.revisions[0]
  assert.equal(request?.runId, source.id)
  assert.equal(request?.comments.length, 1)
  assert.equal(request?.comments[0]?.text.length, 2000, 'revision comment is clipped to 2000 chars')
  assert.equal(request?.note, longMessage, 'the full chat message is kept as the revision note')
})

await test('followUpRun: needs_human with an artifact is revised; terminal runs without an artifact start a fresh run in the source mode', async () => {
  const source = completedSource()
  source.status = 'needs_human'
  const revision = revisionRun(source)
  const rec = wiringRecorder(source, revision)
  const first = await followUpRun(rec.deps, source, 'Поправь вывод')
  assert.equal(first.fresh, false)
  assert.equal(rec.revisions.length, 1)

  const failed = completedSource()
  failed.status = 'failed'
  delete failed.artifact
  failed.mode = 'demo'
  const fresh = revisionRun(failed, 'run-fresh')
  const rec2 = wiringRecorder(failed, fresh)
  const second = await followUpRun(rec2.deps, failed, 'Перезапусти')
  assert.equal(second.fresh, true)
  assert.equal(second.run.id, 'run-fresh')
  assert.equal(rec2.revisions.length, 0, 'no revision without a final artifact')
  assert.deepEqual(rec2.created, [{ request: 'Перезапусти', mode: 'demo' }])
})

await test('buildChatDeps: run start and comment events are wired to the service callbacks', async () => {
  const source = completedSource()
  const rec = wiringRecorder(source, revisionRun(source))
  const deps = buildChatDeps(rec.deps)
  await deps.onRunStarted(source, 'Задача из чата')
  assert.equal(source.origin, 'chat')
  assert.equal(rec.emitted[0]?.type, 'run.started')
  assert.equal(rec.emitted[0]?.data?.['origin'], 'chat')
  assert.deepEqual(rec.persisted, [source.id])
  await deps.onComment(source, 'Учти тесты', { id: 'c1', roleId: 'teamlead', text: 'Учти тесты', runId: source.id, mode: 'live', createdAt: STAMP, kind: 'comment' })
  assert.equal(rec.emitted[1]?.type, 'run.comment')
  assert.equal(rec.emitted[1]?.data?.['comment'], 'Учти тесты')
  assert.deepEqual(rec.persisted, [source.id, source.id])
})

await test('buildChatDeps: follow-up routing and run selection delegate to the service callbacks', async () => {
  const source = completedSource()
  const revision = revisionRun(source)
  const rec = wiringRecorder(source, revision)
  const deps = buildChatDeps(rec.deps)
  const routed = await deps.onFollowUp?.(source, 'Улучши сложность', { mode: 'live' })
  assert.equal(routed?.fresh, false)
  assert.equal(routed?.run.id, revision.id)
  assert.equal(rec.revisions[0]?.note, 'Улучши сложность')
  await deps.selectRun(revision.id)
  assert.equal(rec.active, revision.id)
  assert.equal(deps.getRun?.(source.id)?.id, source.id)
  deps.bumpRevision()
  assert.equal(rec.bumps, 1)
})

interface FollowUpHarness {
  dir: string
  store: ChatStore
  rec: WiringRecorder
  deps: ReturnType<typeof buildChatDeps>
  revision: Run
}

async function followUpHarness(): Promise<FollowUpHarness> {
  const dir = await tempDir()
  const store = new ChatStore(dir)
  await store.init()
  const source = completedSource()
  source.request = 'Реши задачу'
  const revision = revisionRun(source)
  const rec = wiringRecorder(source, revision)
  const created = new Map<string, Run>()
  const deps = buildChatDeps({
    ...rec.deps,
    chatStore: store,
    createRun: input => {
      rec.created.push(input)
      const run = { ...source, id: 'run-created-' + String(created.size + 1), request: input.request, mode: input.mode ?? 'live', status: 'running', origin: 'chat' } as unknown as Run
      delete run.artifact
      delete run.revisionOf
      created.set(run.id, run)
      return Promise.resolve({ run, state: {} as OrchestratorState })
    },
    getRun: runId => created.get(runId),
    getState: () => ({ chat: store.activeTurns(), chatSessions: store.summaries(), activeChatSessionId: store.activeSessionId(), activeRunId: rec.active } as unknown as OrchestratorState),
  })
  return { dir, store, rec, deps, revision }
}

await test('chat-service + wiring: follow-up after completion binds the revision thread, preserves the source chat and selects the revision run', async () => {
  const h = await followUpHarness()
  try {
    const draft = await createChatSession(h.deps, {})
    const first = await sendChatMessage(h.deps, { message: 'Реши задачу', mode: 'live', sessionId: draft.session.id })
    const firstRun = h.deps.getRun?.(first.run.id)
    assert.ok(firstRun)
    firstRun.status = 'completed'
    firstRun.artifact = { summary: 'O(n^2)', content: '# Solution' }
    const follow = await sendChatMessage(h.deps, { message: 'Сделай O(n log n)', mode: 'live', sessionId: draft.session.id })
    assert.equal(follow.run.id, h.revision.id)
    assert.equal(follow.turn.kind, 'request')
    assert.equal(follow.turn.runId, h.revision.id)
    assert.equal(h.rec.revisions.length, 1, 'the terminal message started a revision')
    assert.equal(h.rec.revisions[0]?.runId, first.run.id)
    const sourceSession = h.store.summaries().find(item => item.runId === first.run.id)
    const revisionSession = h.store.summaries().find(item => item.runId === h.revision.id)
    assert.ok(sourceSession)
    assert.ok(revisionSession)
    assert.equal(h.store.activeSessionId(), revisionSession.id, 'revision thread is active')
    assert.equal(h.rec.active, h.revision.id, 'active run follows the follow-up run')
    assert.deepEqual(h.store.activeTurns().map(item => item.text), ['Сделай O(n log n)'])
    await h.store.selectSession(sourceSession.id)
    assert.deepEqual(h.store.activeTurns().map(item => item.text), ['Реши задачу'], 'source thread keeps the original request')
  } finally {
    await rm(h.dir, { recursive: true, force: true })
  }
})
