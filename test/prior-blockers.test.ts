/** Prior blockers: closed once any later review acknowledges them; later reviews do not re-reference closed history. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildReviewFromPayload, evaluateGate } from '../src/core/index.ts'
import { unresolvedPriorBlockers } from '../src/core/prior-blockers.ts'
import type { Finding, Review, ReviewLimits, Task } from '../src/core/index.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

const LIMITS: ReviewLimits = { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 }
const NOW = '2026-12-21T18:00:00.000Z'
const BLOCKER: Finding = { id: 'f-r1-1', severity: 'blocker', category: 'correctness', title: 'Base case rejects remaining letters', evidence: 'design §3', requiredFix: 'allow absorbed tails' }

function bareReview(round: number, summary: string, findings: Finding[] = []): Review {
  const blocking = findings.some(finding => finding.severity === 'blocker' || finding.severity === 'major')
  return { id: 'rev-' + String(round), taskId: 't1', round, reviewerRoleId: 'reviewer', verdict: blocking ? 'revise' : 'pass', summary, findings, checks: [{ name: 'design-check', status: 'passed', required: false, evidence: 'checked' }], criteria: [], confidence: 0.9, source: 'dsh', createdAt: NOW }
}

function passReviewFor(task: Task, round: number): Review {
  const built = buildReviewFromPayload({
    verdict: 'pass', summary: 'Verified design; all criteria met.', confidence: 0.9, findings: [],
    checks: [{ name: 'design-check', status: 'passed', required: true, evidence: 'reviewed design and examples' }],
    criteria: task.acceptanceCriteria.map(criterion => ({ criterion, status: 'met', evidence: 'verified in design' })),
  }, { taskId: task.id, round, reviewerRoleId: 'reviewer', reviewerModel: 'test/reviewer', source: 'dsh', now: NOW })
  if (!built.ok) throw new Error('bad fixture: ' + built.errors.join('; '))
  return built.review
}

await test('unresolvedPriorBlockers: acknowledgement in any later review closes the blocker forever', () => {
  const r1 = bareReview(1, 'Design missing', [BLOCKER])
  const ack = bareReview(2, 'Prior blocker f-r1-1 (/base case rejects remaining letters/) is resolved and verified.')
  const laterPass = bareReview(3, 'Verified the updated design; looks complete.')
  assert.deepEqual(unresolvedPriorBlockers([r1, ack], laterPass), [], 'r2 acknowledgement closes r1 blocker; r3 need not repeat it')
  assert.deepEqual(unresolvedPriorBlockers([r1], laterPass), [BLOCKER], 'without any acknowledgement the blocker stays open')
  assert.deepEqual(unresolvedPriorBlockers([r1, bareReview(2, 'Looks fine.')], laterPass), [BLOCKER])
  const noAckButCurrentAck = bareReview(3, 'Resolved previous blocker: base case rejects remaining letters — now fixed.')
  assert.deepEqual(unresolvedPriorBlockers([r1, bareReview(2, 'Looks fine.')], noAckButCurrentAck), [])
})

await test('gate: old blocker acknowledged in an earlier round no longer blocks a later pass review', () => {
  const run = codingRun('/tmp', true)
  const task = taskOf(run, 'architecture')
  const r1 = bareReview(1, 'Design missing', [BLOCKER])
  const ack = bareReview(2, 'Prior blocker f-r1-1 is resolved; base case rejects remaining letters was fixed and verified.')
  const current = passReviewFor(task, 3)
  const closed = evaluateGate(current, task, LIMITS, { revisionsUsed: 0, priorReviews: [r1, ack] })
  assert.equal(closed.outcome, 'pass')
  const open = evaluateGate(passReviewFor(task, 4), task, LIMITS, { revisionsUsed: 0, priorReviews: [r1] })
  assert.equal(open.outcome, 'revise')
  assert.ok(open.reasons.some(reason => reason.includes('prior blocker finding was not addressed or referenced: f-r1-1')))
})
