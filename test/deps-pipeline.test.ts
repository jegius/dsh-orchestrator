/** Dependency readiness: QA may pipeline behind in-review code artifacts, but waits for analysis/design review. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { depsSatisfied } from '../src/core/deps.ts'
import type { Run, Task } from '../src/core/types.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

function analyzeFollowUp(run: Run, dependsOn: string[]): Task {
  run.tasks.push({ id: 't-analysis-fu', runId: run.id, key: 'analysis-fu', title: 'Restate criterion', description: 'analysis follow-up', roleId: 'system-analyst', stage: 'analysis', status: 'backlog', dependsOn, skillIds: [], acceptanceCriteria: ['criterion restated'], writeScopes: ['docs/analysis/'], review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: ['review-core'], maxRevisions: 2 }, attempts: 0, reviewRound: 0, reviews: [], createdAt: '2026-12-21T19:00:00.000Z', updatedAt: '2026-12-21T19:00:00.000Z' })
  const created = run.tasks.at(-1)
  if (created === undefined) throw new Error('missing created task')
  return created
}

await test('QA starts behind an in-review implementation artifact (pipelining preserved)', () => {
  const run = codingRun('/tmp', true)
  const impl = taskOf(run, 'impl-backend')
  impl.status = 'in_review'
  impl.artifact = { summary: 'impl', content: 'impl' }
  assert.equal(depsSatisfied(run, taskOf(run, 'tests')), true)
})

await test('QA follow-up waits for an in-review analysis artifact; starts once analysis is done', () => {
  const run = codingRun('/tmp', true)
  const analysis = taskOf(run, 'analysis')
  analysis.status = 'in_review'
  analysis.artifact = { summary: 'analysis', content: 'analysis' }
  const qa = analyzeFollowUp(run, [analysis.id])
  qa.stage = 'testing'
  qa.roleId = 'tester'
  qa.key = 'qa-fu'
  qa.status = 'ready'
  assert.equal(depsSatisfied(run, qa), false, 'in-review analysis may still be revised; QA must not race it')
  analysis.status = 'done'
  assert.equal(depsSatisfied(run, qa), true)
})
