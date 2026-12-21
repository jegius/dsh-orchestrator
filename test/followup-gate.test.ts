/** Lead follow-up contract gate (prose promises must be machine-readable) + boot resume for pending tasks. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildReviewFromPayload, evaluateGate } from '../src/core/index.ts'
import { declaresFollowUpsInProse, leadFollowUpGateOptions, leadFollowUpGateReasons } from '../src/core/followup-gate.ts'
import { resumePendingOnBoot } from '../src/host/stall-recovery.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import type { Review, ReviewLimits, Task } from '../src/core/index.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

const LIMITS: ReviewLimits = { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 }
const NOW = '2026-12-21T19:00:00.000Z'

function block(tasks: unknown[]): string {
  return 'Lead review.\n\n' + '\u0060\u0060\u0060json\n' + JSON.stringify({ followUpTasks: tasks }) + '\n\u0060\u0060\u0060'
}

const FOLLOW_UP = {
  key: 'analysis-ac6-fix', title: 'Restate AC-6 criterion', description: 'Restate the memory wording and fix the arithmetic typo; do not edit code.',
  roleId: 'system-analyst', stage: 'analysis', dependsOn: ['lead-review'], writeScopes: ['docs/analysis/'], acceptanceCriteria: ['AC-6 is measurable'], producesCode: false,
}

function passReviewFor(task: Task): Review {
  const built = buildReviewFromPayload({
    verdict: 'pass', summary: 'Lead review verified.', confidence: 0.9, findings: [],
    checks: [{ name: 'lead-check', status: 'passed', required: true, evidence: 'reviewed the lead artifact' }],
    criteria: task.acceptanceCriteria.map(criterion => ({ criterion, status: 'met', evidence: 'verified in lead review' })),
  }, { taskId: task.id, round: 1, reviewerRoleId: 'reviewer', reviewerModel: 'test/reviewer', source: 'dsh', now: NOW })
  if (!built.ok) throw new Error('bad fixture: ' + built.errors.join('; '))
  return built.review
}

await test('declaresFollowUpsInProse: catches prose promises, ignores explicit no-follow-up statements', () => {
  assert.equal(declaresFollowUpsInProse('Two follow-up tasks are added:\n1. analysis-ac6-fix'), true)
  assert.equal(declaresFollowUpsInProse('I will add two follow-up tasks for QA.'), true)
  assert.equal(declaresFollowUpsInProse('Follow-up tasks:\n- analysis-ac6-fix'), true)
  assert.equal(declaresFollowUpsInProse('Unfenced {"followUpTasks": []} mentioned here'), true)
  assert.equal(declaresFollowUpsInProse('No follow-up tasks are needed; all criteria are met.'), false)
  assert.equal(declaresFollowUpsInProse('No follow-ups required.'), false)
  assert.equal(declaresFollowUpsInProse('Everything was verified; no follow-ups are needed.'), false)
})

await test('leadFollowUpGateReasons: prose-only follow-ups are rejected; valid fenced block passes; invalid/empty blocks are reported', () => {
  const run = codingRun('/tmp', true)
  const lead = taskOf(run, 'lead-review')
  lead.artifact = { summary: 'Lead review', content: 'Lead review complete. Two follow-up tasks are added:\n1. analysis-ac6-fix — restate AC-6.' }
  const prose = leadFollowUpGateReasons(lead)
  assert.equal(prose.some(reason => reason.includes('declares follow-up tasks in prose but has no fenced followUpTasks JSON block')), true, JSON.stringify(prose))
  lead.artifact = { summary: 'Lead review', content: 'Lead review complete.\n\n' + block([FOLLOW_UP]) }
  assert.deepEqual(leadFollowUpGateReasons(lead), [])
  lead.artifact = { summary: 'Lead review', content: 'Lead review.\n\n' + block([{ key: 'bad', roleId: 'teamlead', stage: 'plan' }]) }
  assert.deepEqual(leadFollowUpGateReasons(lead), [], 'structurally valid JSON is checked semantically by the host gate options')
  const semantic = leadFollowUpGateOptions(run, lead, BUILTIN_ROLES)
  assert.ok((semantic?.followUpErrors ?? []).some(reason => reason.startsWith('follow-up tasks invalid:')), JSON.stringify(semantic))
  const semanticGate = evaluateGate(passReviewFor(lead), lead, LIMITS, { revisionsUsed: 0, ...semantic })
  assert.equal(semanticGate.outcome, 'revise')
  assert.ok(semanticGate.reasons.some(reason => reason.includes('follow-up tasks invalid:')), JSON.stringify(semanticGate.reasons))
  lead.artifact = { summary: 'Lead review', content: 'Lead review.\n\n' + block([FOLLOW_UP]) }
  assert.equal(leadFollowUpGateOptions(run, lead, BUILTIN_ROLES), undefined)
  lead.artifact = { summary: 'Lead review', content: 'Lead review.\n\n' + block([]) }
  assert.ok(leadFollowUpGateReasons(lead).some(reason => reason.includes('followUpTasks block is empty')))
  lead.artifact = { summary: 'Lead review', content: 'Lead review complete. No follow-up tasks are needed.' }
  assert.deepEqual(leadFollowUpGateReasons(lead), [])
})

await test('leadFollowUpGateReasons: only teamlead plan/lead-review artifacts are checked', () => {
  const run = codingRun('/tmp', true)
  const impl = taskOf(run, 'impl-backend')
  impl.artifact = { summary: 'impl', content: 'Two follow-up tasks are added: nothing.' }
  assert.deepEqual(leadFollowUpGateReasons(impl), [])
  const plan = taskOf(run, 'plan')
  plan.artifact = { summary: 'Plan', content: 'Add two follow-up tasks for QA: none.' }
  assert.ok(leadFollowUpGateReasons(plan).some(reason => reason.includes('declares follow-up tasks in prose')))
})

await test('gate: a pass review of a lead-review artifact with prose-only follow-ups becomes revise; adding the JSON block lets it pass', () => {
  const run = codingRun('/tmp', true)
  const lead = taskOf(run, 'lead-review')
  lead.artifact = { summary: 'Lead review', content: 'Lead review complete. Two follow-up tasks are added:\n1. analysis-ac6-fix.' }
  const rejected = evaluateGate(passReviewFor(lead), lead, LIMITS, { revisionsUsed: 0 })
  assert.equal(rejected.outcome, 'revise')
  assert.ok(rejected.reasons.some(reason => reason.includes('declares follow-up tasks in prose')), JSON.stringify(rejected.reasons))
  lead.artifact = { summary: 'Lead review', content: 'Lead review complete.\n\n' + block([FOLLOW_UP]) }
  const accepted = evaluateGate(passReviewFor(lead), lead, LIMITS, { revisionsUsed: 0 })
  assert.equal(accepted.outcome, 'pass', JSON.stringify(accepted.reasons))
})

await test('resumePendingOnBoot: needs_human run with ready pending work and no blocked/failed/in-flight tasks resumes; others stay human', () => {
  const run = codingRun('/tmp', true)
  run.status = 'needs_human'
  run.statusReason = 'Final gate did not pass'
  for (const task of run.tasks) task.status = 'done'
  taskOf(run, 'analysis').status = 'ready'
  assert.equal(resumePendingOnBoot(run, NOW).length, 1)
  assert.equal(run.status, 'running')
  assert.equal(run.statusReason, undefined)
  const blockedRun = codingRun('/tmp', true)
  blockedRun.status = 'needs_human'
  for (const task of blockedRun.tasks) task.status = 'done'
  taskOf(blockedRun, 'analysis').status = 'ready'
  taskOf(blockedRun, 'tests').status = 'blocked'
  assert.equal(resumePendingOnBoot(blockedRun, NOW).length, 0)
  assert.equal(blockedRun.status, 'needs_human')
  const finishedRun = codingRun('/tmp', true)
  finishedRun.status = 'needs_human'
  for (const task of finishedRun.tasks) task.status = 'done'
  assert.equal(resumePendingOnBoot(finishedRun, NOW).length, 0, 'final-gate revise with no pending work still needs a human')
  const inflightRun = codingRun('/tmp', true)
  inflightRun.status = 'needs_human'
  for (const task of inflightRun.tasks) task.status = 'done'
  taskOf(inflightRun, 'analysis').status = 'ready'
  taskOf(inflightRun, 'tests').status = 'in_review'
  assert.equal(resumePendingOnBoot(inflightRun, NOW).length, 0)
})
