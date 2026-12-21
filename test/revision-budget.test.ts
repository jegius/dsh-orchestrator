/** Review revision budget: only review-driven revisions count; guard/manual attempts do not exhaust it; manual retry resets it. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { beginTask, buildReviewFromPayload, recordReview, retryTask, submitArtifact } from '../src/core/index.ts'
import type { Review, Run, Task } from '../src/core/index.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

function artifactOf(): { summary: string; content: string; files: string[]; evidence: { kind: 'command'; label: string; value: string; passed: boolean }[] } {
  return {
    summary: 'Implementation',
    content: 'Implemented the rate limiter in server/app.js',
    files: ['server/app.js'],
    evidence: [{ kind: 'command', label: 'unit checks', value: '1 passed', passed: true }],
  }
}

function reviewFor(task: Task, round: number, verdict: 'revise' | 'pass'): Review {
  const payload = {
    verdict,
    summary: verdict === 'pass' ? 'Verified the implementation and checks.' : 'Revise: the edge-case test is missing.',
    confidence: 0.8,
    findings: verdict === 'pass' ? [] : [{ severity: 'major', category: 'tests', title: 'Missing edge case test', evidence: 'test/rate-limit.test.js', requiredFix: 'Add the edge-case test' }],
    checks: [
      { name: 'code-evidence', status: 'passed', required: true, evidence: 'diff reviewed; files changed: server/app.js' },
      { name: 'tests', status: 'passed', required: true, command: 'npm test', evidence: '1 passed, 0 failed' },
    ],
    criteria: task.acceptanceCriteria.map(criterion => ({ criterion, status: 'met', evidence: 'verified' })),
  }
  const built = buildReviewFromPayload(payload, { taskId: task.id, round, reviewerRoleId: 'reviewer', reviewerModel: 'test/reviewer', source: 'dsh' })
  if (!built.ok) throw new Error('invalid review fixture: ' + built.errors.join('; '))
  return built.review
}

/** A coder task that already had many guard-failed/manual attempts (attempts=12) but zero review revisions. */
function freshTaskWithAttempts(): { run: Run; task: Task } {
  const run = codingRun('/tmp', true)
  const task = taskOf(run, 'impl-backend')
  task.attempts = 12
  for (const other of run.tasks) { if (other.id !== task.id) other.status = 'done' }
  task.status = 'ready'
  beginTask(run, task.id)
  submitArtifact(run, task.id, artifactOf())
  return { run, task }
}

function nextAttempt(run: Run, task: Task): void {
  beginTask(run, task.id)
  submitArtifact(run, task.id, artifactOf())
}

function exhaustBudget(run: Run, task: Task): { last: ReturnType<typeof recordReview>; first: ReturnType<typeof recordReview> } {
  const first = recordReview(run, task.id, reviewFor(task, 1, 'revise'))
  nextAttempt(run, task)
  recordReview(run, task.id, reviewFor(task, 2, 'revise'))
  nextAttempt(run, task)
  const last = recordReview(run, task.id, reviewFor(task, 3, 'revise'))
  return { first, last }
}

await test('execution/guard failures (attempts=12) do not consume the review revision budget', () => {
  const { run, task } = freshTaskWithAttempts()
  const first = recordReview(run, task.id, reviewFor(task, 1, 'revise'))
  assert.equal(first.outcome, 'revise')
  assert.equal(first.budgetExhausted, false)
  assert.equal(task.revisionsUsed, 1)
  assert.ok(first.reasons.some(reason => reason.includes('revision budget: 1/2 per task, 0/12 per run')))
  nextAttempt(run, task)
  const second = recordReview(run, task.id, reviewFor(task, 2, 'revise'))
  assert.equal(second.outcome, 'revise')
  assert.equal(task.revisionsUsed, 2)
  assert.ok(second.reasons.some(reason => reason.includes('revision budget: 2/2 per task, 1/12 per run')))
  nextAttempt(run, task)
  const third = recordReview(run, task.id, reviewFor(task, 3, 'revise'))
  assert.equal(third.outcome, 'escalate')
  assert.equal(third.budgetExhausted, true)
  assert.equal(task.status, 'blocked')
  assert.equal(task.revisionsUsed, 2)
  assert.equal(run.counters.revisions, 2)
  assert.ok(third.reasons.some(reason => reason.includes('revision budget exhausted (task 2/2, run 2/12)')))
  assert.ok(!third.reasons.some(reason => reason.includes('task 12/2')), 'attempts/guard failures must not appear as the task revision count')
})

await test('manual retry resets the task review budget, keeps last review feedback and the run-level cap', () => {
  const { run, task } = freshTaskWithAttempts()
  const { last } = exhaustBudget(run, task)
  assert.equal(last.outcome, 'escalate')
  const feedback = task.revisionFeedback
  assert.match(String(feedback), /Missing edge case test/)
  const before = run.counters.revisions
  const retried = retryTask(run, task.id)
  assert.equal(retried.status, 'ready')
  assert.equal(task.revisionsUsed, 0)
  assert.equal(task.revisionFeedback, feedback, 'manual retry must carry the latest review findings into the next attempt')
  assert.equal(task.reviewRound, 3)
  assert.equal(run.status, 'running')
  nextAttempt(run, task)
  const fourth = recordReview(run, task.id, reviewFor(task, 4, 'revise'))
  assert.equal(fourth.outcome, 'revise')
  assert.equal(task.revisionsUsed, 1)
  assert.equal(run.counters.revisions, before + 1, 'run-level revision budget still counts revisions')
  assert.ok(fourth.reasons.some(reason => reason.includes('revision budget: 1/2 per task')))
})

await test('legacy tasks without revisionsUsed count prior non-pass reviews, not attempts', () => {
  const { run, task } = freshTaskWithAttempts()
  task.reviews.push(reviewFor(task, 1, 'revise'))
  task.reviewRound = 1
  const second = recordReview(run, task.id, reviewFor(task, 2, 'revise'))
  assert.equal(second.outcome, 'revise')
  assert.equal(task.revisionsUsed, 2)
  nextAttempt(run, task)
  const third = recordReview(run, task.id, reviewFor(task, 3, 'revise'))
  assert.equal(third.outcome, 'escalate')
  assert.equal(third.budgetExhausted, true)
  assert.ok(third.reasons.some(reason => reason.includes('revision budget exhausted (task 2/2')))
})
