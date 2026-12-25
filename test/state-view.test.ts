/** Polling state projection: heavy traces/raw payloads/archived-task data never reach the browser; full runs stay in the store. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildOrchestratorState, stateRunView } from '../src/host/state-view.ts'
import type { OrchestratorState, Review, Run, Task } from '../src/core/types.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

const NOW = '2026-12-25T07:00:00.000Z'

function review(id: string): Review {
  return {
    id, taskId: 't2', round: 1, reviewerRoleId: 'reviewer', verdict: 'revise',
    summary: 'S'.repeat(4000),
    findings: [{ id: 'f1', severity: 'major', category: 'correctness', title: 'Finding', evidence: 'E'.repeat(2000), requiredFix: 'F'.repeat(2000) }],
    checks: [{ name: 'test', status: 'pass', required: true, evidence: 'C'.repeat(2000) }],
    criteria: [{ criterion: 'Criterion '.repeat(100), status: 'pass', evidence: 'K'.repeat(2000) }],
    source: 'dsh', createdAt: NOW, raw: { huge: 'R'.repeat(50000) }, usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
  } as unknown as Review
}

function heavyRun(status: Run['status']): Run {
  const run = codingRun('/tmp/state-view')
  run.status = status
  const task = taskOf(run, 'impl-backend')
  Object.assign(task, { agentTrace: { entries: [{ kind: 'message', text: 'T'.repeat(5000) }] }, latestReviewId: 'r2', artifact: { summary: 'summary', content: 'A'.repeat(50000), files: ['a.ts'] } })
  task.reviews = [review('r1'), review('r2')]
  run.events = Array.from({ length: 260 }, (_, index) => ({ seq: index + 1, runId: run.id, at: NOW, type: 'task.progress', message: 'event ' + String(index) }))
  run.delivery = { prs: [{ id: 'PR-01', diff: 'D'.repeat(20000) }] } as unknown as NonNullable<Run['delivery']>
  return run
}

function taskIn(view: Run): Task {
  const task = view.tasks.find(item => item.key === 'impl-backend')
  assert.ok(task !== undefined)
  return task
}

await test('active run: agent traces and raw reviewer payloads are never polled; earlier rounds drop checks/criteria, latest keeps them clipped', () => {
  const run = heavyRun('running')
  const view = stateRunView(run)
  const task = taskIn(view)
  assert.equal((task as { agentTrace?: unknown }).agentTrace, undefined)
  assert.notEqual((taskIn(run) as { agentTrace?: unknown }).agentTrace, undefined, 'store keeps trace')
  const [first, latest] = task.reviews
  assert.ok(first !== undefined && latest !== undefined)
  assert.equal(first.checks.length, 0)
  assert.equal(first.criteria.length, 0)
  assert.equal(latest.checks.length, 1)
  assert.equal(latest.criteria.length, 1)
  assert.ok(latest.summary.length <= 1500)
  assert.ok(latest.findings[0]?.evidence.length !== undefined && latest.findings[0].evidence.length <= 400)
  assert.ok(latest.findings[0]?.requiredFix !== undefined && latest.findings[0].requiredFix.length <= 600)
  assert.equal('raw' in latest, false)
  assert.equal('usage' in latest, false)
})

await test('active run: events are bounded, PR diffs omitted, artifact content kept; original store objects stay untouched', () => {
  const run = heavyRun('running')
  const view = stateRunView(run)
  const task = taskIn(view)
  assert.equal(task.artifact?.content?.length, 50000)
  assert.equal(view.events.length, 200)
  assert.equal(view.events[0]?.seq, 61)
  assert.equal(view.delivery?.prs[0]?.diff, '')
  assert.equal(run.events.length, 260)
  assert.equal(run.delivery?.prs[0]?.diff.length, 20000)
})

await test('cancelled tasks and completed runs: archived data is compact; historical events/final trace are not polled', () => {
  const run = heavyRun('completed')
  const task = taskOf(run, 'impl-backend')
  task.status = 'cancelled'
  Object.assign(run, { finalReviewTrace: { entries: [{ kind: 'message', text: 'F'.repeat(5000) }] } })
  const view = stateRunView(run)
  const archived = taskIn(view)
  assert.equal(view.events.length, 0)
  assert.equal((view as { finalReviewTrace?: unknown }).finalReviewTrace, undefined)
  assert.equal(archived.reviews.length, 1)
  assert.equal(archived.reviews[0]?.checks.length, 0)
  assert.equal(archived.reviews[0]?.criteria.length, 0)
  assert.equal(archived.artifact?.content, undefined)
  assert.equal(archived.artifact?.summary, 'summary')
  assert.equal(task.artifact?.content?.length, 50000)
  assert.equal(view.delivery?.prs[0]?.diff, '')
})

await test('buildOrchestratorState maps every run through the projection', () => {
  const run = heavyRun('running')
  const state = buildOrchestratorState({ version: 'x', revision: 1, settings: {} as OrchestratorState['settings'], roles: [], skills: [], playbooks: [], runs: [run], chat: [], jev: { status: 'idle' } as unknown as OrchestratorState['jev'] })
  const task = state.runs[0]?.tasks.find(item => item.key === 'impl-backend')
  assert.equal((task as { agentTrace?: unknown }).agentTrace, undefined)
  assert.equal(state.runs[0]?.events.length, 200)
  assert.notEqual(state.runs[0], run)
})
