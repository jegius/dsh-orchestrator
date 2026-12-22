/** Chat answer to ask_lead: a needs_human run with a pending request stays commentable; the comment resolves it and resumes the driver. */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { answerPendingInputRequests, raiseInputRequest } from '../src/core/input-requests.ts'
import type { OrchestratorState } from '../src/core/types.ts'
import { ChatStore } from '../src/host/chat-store.ts'
import { buildChatDeps, type ChatWiringDeps } from '../src/host/chat-wiring.ts'
import { sendChatMessage } from '../src/host/chat-service.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

const STAMP = '2026-12-23T01:00:00.000Z'

function pendingRun(): ReturnType<typeof codingRun> {
  const run = codingRun('/tmp/ask-lead-chat')
  const task = taskOf(run, 'impl-backend')
  task.status = 'in_progress'
  task.attempts = 1
  raiseInputRequest(run, task, { id: 'input-1', question: 'Нужен GH_TOKEN: gh auth возвращает 401', kind: 'credential' }, STAMP)
  run.status = 'needs_human'
  run.statusReason = 'Run was interrupted; the teamlead is waiting for your answer.'
  return run
}

interface Recorder {
  emitted: { type: string; message: string }[]
  persisted: number
  drive: string[]
  created: number
  revisions: number
}

async function chatHarness(run: ReturnType<typeof codingRun>): Promise<{ root: string; store: ChatStore; rec: Recorder; deps: Parameters<typeof sendChatMessage>[0] }> {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-orch-ask-chat-'))
  const store = new ChatStore(root)
  await store.init()
  const session = await store.ensureRunSession(run)
  await store.appendTurn({ id: 'chat-' + run.id.slice(-8), roleId: 'teamlead', text: run.request, runId: run.id, mode: 'live', createdAt: STAMP, kind: 'request' }, session.id)
  await store.selectSession(session.id)
  const rec: Recorder = { emitted: [], persisted: 0, drive: [], created: 0, revisions: 0 }
  const wiring: ChatWiringDeps = {
    chatStore: store,
    createRun: () => { rec.created += 1; return Promise.reject(new Error('must not start a fresh run')) },
    requestRevision: () => { rec.revisions += 1; return Promise.reject(new Error('must not start a revision')) },
    emit: (_run, type, message) => { rec.emitted.push({ type, message }) },
    persist: () => { rec.persisted += 1; return Promise.resolve() },
    getRun: id => (id === run.id ? run : undefined),
    selectRun: () => Promise.resolve(),
    getState: () => ({ runs: [run], chat: store.activeTurns(), chatSessions: store.summaries(), activeChatSessionId: store.activeSessionId() } as unknown as OrchestratorState),
    bumpRevision: () => undefined,
    drive: runId => { rec.drive.push(runId) },
  }
  return { root, store, rec, deps: buildChatDeps(wiring) }
}

await test('chat answer on a needs_human run with a pending ask_lead resolves the request and resumes the driver', async () => {
  const run = pendingRun()
  const task = taskOf(run, 'impl-backend')
  const { root, rec, deps } = await chatHarness(run)
  try {
    const result = await sendChatMessage(deps, { message: 'Готово, gh авторизован' })
    assert.equal(result.turn.kind, 'comment')
    assert.equal(rec.created, 0, 'no fresh run: pending ask_lead keeps the comment flow')
    assert.equal(rec.revisions, 0, 'no revision run: pending ask_lead keeps the comment flow')
    assert.equal(run.status, 'running')
    assert.equal(task.status, 'ready')
    assert.equal(task.inputRequestId, undefined)
    assert.equal(task.inputAnswer?.answer, 'Готово, gh авторизован')
    assert.equal(task.inputAnswer?.question, 'Нужен GH_TOKEN: gh auth возвращает 401')
    assert.deepEqual(rec.drive, [run.id], 'the driver resumes the paused task')
    assert.ok(rec.emitted.some(event => event.type === 'run.input_answered'))
    assert.ok(rec.emitted.some(event => event.type === 'run.comment'))
    assert.ok(rec.persisted >= 1)
    assert.equal(rec.emitted.find(event => event.type === 'run.input_answered')?.message, 'User answered the teamlead request: Готово, gh авторизован')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('a normal comment without a pending request does not emit input_answered and does not drive', async () => {
  const run = codingRun('/tmp/ask-lead-chat2')
  run.status = 'running'
  taskOf(run, 'impl-backend').status = 'in_progress'
  const { root, rec, deps } = await chatHarness(run)
  try {
    await sendChatMessage(deps, { message: 'Просто комментарий' })
    assert.equal(rec.drive.length, 0)
    assert.equal(rec.emitted.some(event => event.type === 'run.input_answered'), false)
    assert.ok(rec.emitted.some(event => event.type === 'run.comment'))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('after the answer resolves, a second message is a plain comment with no input events or driver resume', async () => {
  const run = pendingRun()
  answerPendingInputRequests(run, 'Готово', STAMP)
  const task = taskOf(run, 'impl-backend')
  task.status = 'in_progress'
  const { root, rec, deps } = await chatHarness(run)
  try {
    await sendChatMessage(deps, { message: 'И ещё проверь тесты' })
    assert.equal(rec.drive.length, 0, 'no pending input: no driver resume')
    assert.equal(rec.emitted.some(event => event.type === 'run.input_answered'), false, 'no pending input: no answer event')
    assert.equal(rec.created + rec.revisions, 0, 'an active run takes a plain comment')
    assert.equal(run.inputRequests?.[0]?.answer, 'Готово', 'the earlier answer is unchanged')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
