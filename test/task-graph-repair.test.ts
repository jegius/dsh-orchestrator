/** Task graph repair: reviewer follow-up deferral cycles are broken (keeping reviewer dependency tasks), blocked ready tasks demoted. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { repairTaskGraph } from '../src/core/task-graph-repair.ts'
import { deferTaskForFollowUps } from '../src/core/review-defer.ts'
import type { Review } from '../src/core/types.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

await test('repairTaskGraph breaks impl-backend ↔ tests/t19 cycle by keeping the reviewer dependency edge and dropping downstream deps; demotes ready tests', () => {
  const run = codingRun('/tmp/graph-repair')
  const frontend = taskOf(run, 'impl-backend'); const tests = taskOf(run, 'tests'); const review = taskOf(run, 'lead-review')
  const architecture = taskOf(run, 'architecture'); architecture.status = 'done'; taskOf(run, 'analysis').status = 'done'; taskOf(run, 'plan').status = 'done'
  const backend = { ...architecture, id: 't19', key: 'fu-implem-backend-backend-lookup-i', status: 'backlog' as const, dependsOn: [architecture.id, tests.id], attempts: 0 }
  run.tasks.push(backend)
  frontend.dependsOn = [architecture.id, backend.id, tests.id]
  tests.dependsOn = [frontend.id]; tests.status = 'ready'
  review.dependsOn = [tests.id]
  // Reviewer follow-up event: impl-frontend depends on the new backend task (preferred edge).
  run.events.push({ seq: 1, runId: run.id, at: '2026-12-24T08:00:00.000Z', type: 'task.added', message: 'Reviewer follow-up', taskId: backend.id, data: { followup: true, reviewerFollowup: true, from: frontend.key, dependencyOf: frontend.key } })
  const repair = repairTaskGraph(run)
  assert.deepEqual(repair.removed.sort(), ['impl-backend->tests', 'fu-implem-backend-backend-lookup-i->tests'].sort())
  assert.ok(frontend.dependsOn.includes(backend.id), 'reviewer dependency task edge is preserved')
  assert.equal(frontend.dependsOn.includes(tests.id), false)
  assert.equal(backend.dependsOn.includes(tests.id), false)
  assert.equal(repair.demoted.includes('tests'), true, 'ready task with unfinished frontend dep is demoted')
  assert.equal(tests.status, 'backlog')
  assert.equal(repairTaskGraph(run).removed.length, 0, 'second repair is a no-op')
})

await test('deferTaskForFollowUps refuses to defer a task onto its own downstream task (cycle prevention)', () => {
  const run = codingRun('/tmp/graph-defer'); const frontend = taskOf(run, 'impl-backend'); const tests = taskOf(run, 'tests')
  tests.dependsOn = [frontend.id]
  const decision = { outcome: 'revise' as const, reasons: ['needs tests'], blockingFindingIds: ['f1'], nextStatus: 'backlog' as const, budgetExhausted: false }
  const review = { id: 'r1', taskId: frontend.id, round: 1, verdict: 'revise' as const, summary: 'needs tests', findings: [{ id: 'f1', severity: 'major' as const, title: 'x', detail: 'y', blocking: true, criterion: 'c' }], createdAt: '2026-12-24T08:00:00.000Z' } as unknown as Review
  const deferred = deferTaskForFollowUps({ run, task: frontend, review, followUpDependencies: [tests.id], decision, revisionsUsed: 1 })
  assert.equal(deferred, undefined, 'downstream-only dependency is rejected instead of creating a cycle')
  assert.equal(frontend.dependsOn.includes(tests.id), false)
})
