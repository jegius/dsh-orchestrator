/** Final gate traceability: faithful paraphrases match; unrelated/missing criteria fail; stored PASS is re-evaluated on boot. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { evaluateFinalGate } from '../src/core/review.ts'
import { planBootRecovery, recoverFinalPassOnBoot } from '../src/host/stall-recovery.ts'
import type { Review, Run, Task } from '../src/core/index.ts'
import { buildReviewFromPayload } from '../src/core/index.ts'
import { codingRun } from './pr-test-helpers.ts'

const NOW = '2026-12-21T20:30:00.000Z'

function passReviewForTask(task: Task): Review {
  const built = buildReviewFromPayload({
    verdict: 'pass', summary: 'Independent review pass.', confidence: 0.9, findings: [],
    checks: [{ name: 'artifact-check', status: 'passed', required: true, evidence: 'verified artifact and evidence' }],
    criteria: task.acceptanceCriteria.map(criterion => ({ criterion, status: 'met', evidence: 'verified' })),
  }, { taskId: task.id, round: 1, reviewerRoleId: 'reviewer', reviewerModel: 'test/reviewer', source: 'dsh', now: NOW })
  if (!built.ok) throw new Error('bad review fixture: ' + built.errors.join('; '))
  return built.review
}

function paraphrase(task: Task, criterion: string): string {
  if (criterion.includes('Every task is assigned to the right archetype')) return 'plan: every task assigned to the right archetype; no specialist asked to do another role\'s work'
  if (criterion.includes('Handoffs between stages are explicit')) return 'plan: handoffs between stages explicit; follow-ups added only for real gaps (or none needed)'
  if (criterion.includes('implementable by the backend/frontend roles')) return 'architecture: design implementable without guessing; handoff notes name what implementer and QA must do'
  return task.key + ': ' + criterion
}

function completedRun(): Run {
  const run = codingRun('/tmp', true)
  for (const task of run.tasks) {
    task.status = 'done'
    task.reviews.push(passReviewForTask(task))
  }
  return run
}

function finalReviewFor(run: Run, mutate?: (criteria: Review['criteria']) => void): Review {
  const criteria = run.tasks.flatMap(task => task.acceptanceCriteria.map(criterion => ({ criterion: paraphrase(task, criterion), status: 'met' as const, evidence: 'verified against code and QA evidence' })))
  mutate?.(criteria)
  const built = buildReviewFromPayload({
    verdict: 'pass', summary: 'PASS: complete delivery verified.', confidence: 0.9, findings: [],
    checks: [
      { name: 'original-requirements', status: 'passed', required: true, evidence: 'all requirements traced to code + QA evidence' },
      { name: 'code-inspection', status: 'passed', required: true, evidence: 'read server implementation and tests' },
      { name: 'qa-report', status: 'passed', required: true, evidence: 'QA report read and cross-checked with code' },
      { name: 'git-delivery', status: 'passed', required: true, evidence: 'git delivery evidence reviewed' },
    ],
    criteria,
  }, { taskId: run.id, round: 1, reviewerRoleId: 'teamlead', reviewerModel: 'test/teamlead', source: 'dsh', now: NOW })
  if (!built.ok) throw new Error('bad final fixture: ' + built.errors.join('; '))
  return built.review
}

await test('final gate: faithful paraphrases of task criteria are traced; unrelated or missing criteria still fail', () => {
  const run = completedRun()
  const review = finalReviewFor(run)
  const decision = evaluateFinalGate(review, run)
  assert.equal(decision.outcome, 'pass', JSON.stringify(decision.reasons))
  const missing = finalReviewFor(run, criteria => { criteria.splice(1, 1) })
  const missingDecision = evaluateFinalGate(missing, run)
  assert.equal(missingDecision.outcome, 'escalate')
  assert.ok(missingDecision.reasons.some(reason => reason.includes('does not trace task criterion')))
  const unrelated = finalReviewFor(run, criteria => { criteria[0] = { criterion: 'plan: completely unrelated text about bananas and oranges', status: 'met', evidence: 'x' } })
  assert.equal(evaluateFinalGate(unrelated, run).outcome, 'escalate')
})

await test('boot recovery: a stored final PASS verdict is re-evaluated with current gate logic and completes the run with an artifact (no LLM rerun)', () => {
  const run = completedRun()
  const review = finalReviewFor(run)
  run.status = 'needs_human'
  run.statusReason = 'Final gate did not pass: final verdict says pass but the gate found unresolved issues'
  run.finalReviewRecord = review
  run.finalReviewDecision = { outcome: 'escalate', reasons: ['old traceability mismatch'], blockingFindingIds: [] }
  assert.equal(recoverFinalPassOnBoot(run, NOW), true)
  assert.equal(run.status, 'completed')
  assert.ok(run.artifact !== undefined, 'run artifact is built when the re-evaluated final gate passes')
  const run2 = completedRun()
  run2.status = 'needs_human'
  run2.finalReviewRecord = { ...finalReviewFor(run2), verdict: 'revise' }
  assert.equal(recoverFinalPassOnBoot(run2, NOW), false)
  assert.equal(run2.status, 'needs_human', 'revise verdicts still require a human')
  const run3 = completedRun()
  run3.status = 'needs_human'
  const planTask = run3.tasks.find(task => task.key === 'plan')
  if (planTask === undefined) throw new Error('missing plan task')
  planTask.status = 'ready'
  assert.equal(planBootRecovery(run3, NOW).completedFinal, false)
})

await test('boot recovery: an interrupted final gate with all tasks done and no stored verdict resumes; a human-blocked final gate does not', () => {
  const interrupted = completedRun()
  interrupted.status = 'needs_human'
  interrupted.statusReason = 'Run was interrupted by a host restart or unload; unresolved work is blocked for human review.'
  const plan = planBootRecovery(interrupted, NOW)
  assert.equal(plan.resumeFinal, true)
  assert.equal(plan.action, 'recover')
  assert.equal(interrupted.status, 'running')
  const blockedFinal = completedRun()
  blockedFinal.status = 'needs_human'
  blockedFinal.statusReason = 'Final gate did not pass: final reviewer requested changes'
  assert.equal(planBootRecovery(blockedFinal, NOW).resumeFinal, false, 'deliberate final-gate escalation still needs a human')
  const withVerdict = completedRun()
  withVerdict.status = 'needs_human'
  withVerdict.statusReason = 'Run was interrupted by a host restart or unload; unresolved work is blocked for human review.'
  withVerdict.finalReviewRecord = finalReviewFor(withVerdict)
  assert.equal(planBootRecovery(withVerdict, NOW).resumeFinal, false, 'a stored verdict is re-evaluated instead of re-run')
})
