/** Human final-gate actions: manual acceptance override and retrying the final review. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Review, Run, RunEvent, Task, TaskId } from '../src/core/types.ts'
import { appendEvent } from '../src/core/run.ts'
import type { RunActionDeps } from '../src/host/run-actions.ts'
import { executeRunAction } from '../src/host/run-actions.ts'
import { finalGateReasonState, finalGateView } from '../src/client/board-model.ts'
import { manualFinalAcceptance } from '../src/client/model/pipeline.ts'

const STAMP = '2026-12-20T00:00:00.000Z'

function doneTask(id: string, key: string, title: string): Task {
  return {
    id, runId: 'run-final', key, title, description: '', roleId: 'backend-dev', stage: 'implementation', status: 'done', dependsOn: [],
    skillIds: [], acceptanceCriteria: ['criterion'], writeScopes: [], review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: [] },
    attempts: 1, reviewRound: 1, reviews: [{ id: 'rv-' + id, taskId: id, round: 1, reviewerRoleId: 'reviewer', verdict: 'pass', summary: 'passed', findings: [], checks: [], criteria: [], source: 'dsh', createdAt: STAMP }],
    artifact: { summary: 'summary ' + key, content: '# ' + key + '\n\nFull content for ' + key }, createdAt: STAMP, updatedAt: STAMP,
  }
}

function finalReview(verdict: Review['verdict']): Review {
  return { id: 'final-1', taskId: 'run-final', round: 1, reviewerRoleId: 'teamlead', verdict, summary: 'Final review ' + verdict, findings: [], checks: [], criteria: [], source: 'dsh', createdAt: STAMP }
}

function baseRun(overrides: Partial<Run> = {}): Run {
  return {
    id: 'run-final', request: 'Ship the feature', mode: 'live', demo: false, status: 'needs_human', playbookId: 'fullstack',
    routing: { source: 'user', playbookId: 'fullstack', roleIds: ['teamlead', 'backend-dev', 'reviewer'], skillIds: [], reviewDepth: 'strict' },
    tasks: [doneTask('t1', 'impl-backend', 'Backend'), doneTask('t2', 'tests', 'Tests')],
    finalReview: { required: true, reviewerRoleId: 'teamlead', skillIds: ['review-core', 'review-final'], maxRevisions: 1 },
    finalReviewRecord: finalReview('revise'),
    finalReviewDecision: { outcome: 'escalate', reasons: ['final reviewer requested changes'], blockingFindingIds: [] },
    counters: { revisions: 0, tasksTotal: 2, tasksDone: 2 },
    limits: { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 },
    createdAt: STAMP, updatedAt: STAMP, revision: 1, eventSeq: 0, events: [], ...overrides,
  }
}

interface Harness {
  deps: RunActionDeps
  calls: { persisted: number; released: number; notified: number; driven: number }
}

function emitEvent(run: Run, ...args: [RunEvent['type'], string, TaskId?, Record<string, unknown>?]): RunEvent {
  const [type, message, taskId, data] = args
  return appendEvent(run, type, message, { ...(taskId !== undefined ? { taskId } : {}), ...(data !== undefined ? { data } : {}) })
}

function harness(run: Run): Harness {
  const calls = { persisted: 0, released: 0, notified: 0, driven: 0 }
  const deps: RunActionDeps = {
    store: { getRun: (id: string) => (id === run.id ? run : undefined) } as never,
    chatStore: {} as never,
    drivers: new Map(),
    emit: emitEvent,
    persist: () => { calls.persisted += 1; return Promise.resolve() },
    releaseRunner: () => { calls.released += 1 },
    blockTask: () => Promise.resolve(),
    syncRevisionStatus: () => Promise.resolve(),
    drive: () => { calls.driven += 1 },
    notifyWaiters: () => { calls.notified += 1 },
    setActiveRunId: () => undefined,
    bumpRevision: () => undefined,
  }
  return { deps, calls }
}

function assertArtifactAccepted(result: Run, reason: string): void {
  assert.equal(result.status, 'completed')
  const artifact = result.artifact
  assert.ok(artifact)
  assert.match(artifact.summary, /Accepted manually by owner/)
  assert.match(artifact.content ?? '', /Full content for impl-backend/)
  assert.match(artifact.content ?? '', /Full content for tests/)
  assert.equal(manualFinalAcceptance(result), reason)
}

function assertAuditAccepted(result: Run, reason: string): void {
  assert.equal(result.finalReviewDecision?.outcome, 'escalate', 'gate decision stays in the audit')
  assert.equal(result.finalReviewRecord?.verdict, 'revise')
  const manual = result.events.find(event => event.type === 'run.manual_accept')
  assert.equal(manual?.data?.['reason'], reason)
  assert.equal(manual?.data?.['finalGateOutcome'], 'escalate')
  assert.ok(result.events.some(event => event.type === 'run.completed'))
}

await test('accept_final: owner override completes a needs_human run after the final gate, builds the artifact and keeps the gate audit', async () => {
  const run = baseRun()
  const { deps, calls } = harness(run)
  const reason = 'Owner accepts the known limitation; tracked in TICKET-42.'
  const result = await executeRunAction(deps, run.id, { runId: run.id, action: 'accept_final', reason })
  assertArtifactAccepted(result, reason)
  assertAuditAccepted(result, reason)
  assert.deepEqual(calls, { persisted: 1, released: 1, notified: 1, driven: 0 })
  const view = finalGateView(result)
  assert.equal(view.manualReason, reason)
  assert.equal(view.summaryKey, 'run.finalGateManual')
  assert.equal(view.canAccept, false)
})

await test('accept_final: rejects wrong status, unfinished tasks and missing/short reasons', async () => {
  const running = baseRun({ status: 'running' })
  await assert.rejects(executeRunAction(harness(running).deps, running.id, { runId: running.id, action: 'accept_final', reason: 'Owner accepts the result.' }), /only when the run needs a human decision/)
  const unfinished = baseRun({ tasks: [doneTask('t1', 'impl-backend', 'Backend'), { ...doneTask('t2', 'tests', 'Tests'), status: 'blocked' }] })
  await assert.rejects(executeRunAction(harness(unfinished).deps, unfinished.id, { runId: unfinished.id, action: 'accept_final', reason: 'Owner accepts the result.' }), /Resolve unfinished tasks before manual final acceptance: tests \(blocked\)/)
  const run = baseRun()
  await assert.rejects(executeRunAction(harness(run).deps, run.id, { runId: run.id, action: 'accept_final' }), /A reason \(at least 3 characters\) is required/)
  await assert.rejects(executeRunAction(harness(run).deps, run.id, { runId: run.id, action: 'accept_final', reason: ' no ' }), /at least 3 characters/)
  assert.equal(run.status, 'needs_human', 'failed attempts do not mutate the run')
})

await test('accept_final: also resolves needs_human runs whose playbook has no separate final gate (all tasks done)', async () => {
  const run = baseRun({ playbookId: 'quick_answer', status: 'needs_human', finalReview: { required: false, reviewerRoleId: 'reviewer', skillIds: [], maxRevisions: 1 } })
  delete run.finalReviewRecord
  delete run.finalReviewDecision
  const view = finalGateView(run)
  assert.equal(view.canAccept, true)
  assert.equal(view.canRetry, false)
  assert.equal(view.summaryKey, 'run.finalGateHumanDecision')
  const result = await executeRunAction(harness(run).deps, run.id, { runId: run.id, action: 'accept_final', reason: 'Explicit delivery decision by owner.' })
  assert.equal(result.status, 'completed')
  assert.equal(finalGateView(result).summaryKey, 'run.finalGateManual')
})

await test('retry_final_gate: clears the old gate records, requeues the final reviewer and preserves tasks', async () => {
  const run = baseRun()
  const { deps, calls } = harness(run)
  const result = await executeRunAction(deps, run.id, { runId: run.id, action: 'retry_final_gate' })
  assert.equal(result.status, 'running')
  assert.equal(result.finishedAt, undefined)
  assert.equal(result.statusReason, undefined)
  assert.equal(result.finalReviewRecord, undefined, 'old final review cleared so the new one is authoritative')
  assert.equal(result.finalReviewDecision, undefined)
  assert.ok(result.tasks.every(task => task.status === 'done'), 'tasks are not reopened')
  assert.ok(result.events.some(event => event.type === 'run.final_gate_retry'))
  assert.deepEqual(calls, { persisted: 1, released: 0, notified: 0, driven: 1 })
})

await test('retry_final_gate: rejects runs without a final gate', async () => {
  const noGate = baseRun({ finalReview: { required: false, reviewerRoleId: 'reviewer', skillIds: [], maxRevisions: 1 } })
  await assert.rejects(executeRunAction(harness(noGate).deps, noGate.id, { runId: noGate.id, action: 'retry_final_gate' }), /no separate final gate/)
})

await test('retry_final_gate: rejects non-needs_human runs and unfinished tasks', async () => {
  const running = baseRun({ status: 'running' })
  await assert.rejects(executeRunAction(harness(running).deps, running.id, { runId: running.id, action: 'retry_final_gate' }), /only when the run needs a human decision/)
  const unfinished = baseRun({ tasks: [{ ...doneTask('t1', 'impl-backend', 'Backend'), status: 'in_review' }] })
  await assert.rejects(executeRunAction(harness(unfinished).deps, unfinished.id, { runId: unfinished.id, action: 'retry_final_gate' }), /All tasks must be done/)
})

await test('final gate view + reason validation: decision/escalation is actionable only when every task is done', () => {
  const run = baseRun()
  const view = finalGateView(run)
  assert.equal(view.canAccept, true)
  assert.equal(view.canRetry, true)
  assert.equal(view.allTasksDone, true)
  assert.equal(view.summaryKey, 'run.finalGateEscalate')
  assert.equal(view.manualReason, undefined)
  assert.deepEqual(finalGateReasonState(''), { tooShort: false, canSubmit: false })
  assert.deepEqual(finalGateReasonState('  ab '), { tooShort: true, canSubmit: false })
  assert.deepEqual(finalGateReasonState('  abc '), { tooShort: false, canSubmit: true })
  const blocked = baseRun({ tasks: [{ ...doneTask('t1', 'impl-backend', 'Backend'), status: 'blocked' }] })
  const blockedView = finalGateView(blocked)
  assert.equal(blockedView.canAccept, false)
  assert.equal(blockedView.canRetry, false)
  assert.equal(blockedView.allTasksDone, false)
})
