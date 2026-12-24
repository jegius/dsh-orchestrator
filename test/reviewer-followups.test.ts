/** Reviewer follow-up tasks: any reviewer (task review / final gate) requests dependency tasks; reviewed task waits and resumes. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildReviewFromPayload, REVIEW_OUTPUT_SCHEMA } from '../src/core/review.ts'
import { buildFinalReviewPrompt, buildReviewerPrompt } from '../src/core/prompts.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import { promoteReadyTasks, recordReview } from '../src/core/run.ts'
import { countReviewerFollowUps, planReviewerFollowUps, parseReviewerFollowUps } from '../src/core/reviewer-followups.ts'
import type { Review, RoleConfig, Run, Task } from '../src/core/types.ts'
import { applyReviewerFollowUpsForTask, deferFinalForReviewerFollowUps } from '../src/host/reviewer-followups.ts'
import { repairTaskGraph } from '../src/core/task-graph-repair.ts'
import { ReviewBody } from '../src/client/ui-review.tsx'
import { createTranslator } from '../src/client/strings.ts'
import { buildInitialState } from '../preview/mock-data.ts'
import { codingRun, recorder, taskOf, type Recorder } from './pr-test-helpers.ts'

const NOW = '2026-12-22T00:00:00.000Z'
const t = createTranslator('ru')
const state = buildInitialState(1797790000000)

interface FollowUpInput { kind: string; title: string; description: string; reason?: string; targetRoleId?: string; scope?: string; acceptanceCriteria?: string[]; dependsOn?: string[] }

function payload(verdict: 'pass' | 'revise' | 'reject', followUpTasks?: FollowUpInput[]): Record<string, unknown> {
  return {
    verdict, summary: 'Verified.', confidence: 0.9, findings: [], criteria: [],
    checks: [{ name: 'tests', status: 'passed', required: true, evidence: 'node --test: 12 passed' }],
    ...(followUpTasks !== undefined ? { followUpTasks } : {}),
  }
}

function reviewOf(raw: Record<string, unknown>, taskId: string, round = 1): Review {
  const built = buildReviewFromPayload(raw, { taskId, round, reviewerRoleId: 'reviewer', source: 'dsh', now: NOW })
  if (!built.ok) throw new Error('bad review fixture: ' + built.errors.join('; '))
  return built.review
}

function emitOf(rec: Recorder): (type: string, message: string, taskId?: string, data?: Record<string, unknown>) => void {
  return (type, message, _taskId, data) => { rec.emit(type, message, data) }
}

function role(id: string): RoleConfig {
  const found = BUILTIN_ROLES.find(item => item.id === id)
  if (found === undefined) throw new Error('missing role ' + id)
  return found
}

function followUp(overrides: Partial<FollowUpInput> = {}): FollowUpInput {
  return { kind: 'analysis', title: 'Define memory-stability acceptance criterion', description: 'Specify a measurable memory criterion for AC-6/N2 before implementation continues.', reason: 'The current design does not define what memory stability means.', ...overrides }
}

function openAnalysisTask(run: Run): Task {
  const task: Task = {
    id: 't-open-analysis', runId: run.id, key: 'analysis-memory-criterion', title: 'Define memory stability criterion', description: '', roleId: 'system-analyst', stage: 'analysis',
    status: 'in_progress', dependsOn: [], skillIds: [], acceptanceCriteria: ['criterion documented'], writeScopes: ['docs/analysis/'],
    review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: [] }, attempts: 1, reviewRound: 0, reviews: [], createdAt: NOW, updatedAt: NOW,
  }
  run.tasks.push(task)
  return task
}

await test('parse/schema: followUpTasks are validated in the review payload; pass with pending follow-ups is normalized to revise', () => {
  assert.ok(REVIEW_OUTPUT_SCHEMA.properties.followUpTasks !== undefined, 'schema exposes followUpTasks')
  const parsed = parseReviewerFollowUps([followUp(), followUp({ kind: 'fix', title: 'Fix memory probe' })])
  assert.equal(parsed.present, true)
  assert.equal(parsed.requests.length, 2)
  assert.deepEqual(parsed.errors, [])
  assert.ok(parseReviewerFollowUps([followUp(), followUp(), followUp(), followUp()]).errors.some(error => error.includes('max 3')))
  assert.ok(parseReviewerFollowUps([followUp({ kind: 'banana' })]).errors.some(error => error.includes('kind must be one of')))
  assert.ok(parseReviewerFollowUps([followUp({ title: '' })]).errors.some(error => error.includes('title is required')))
  assert.ok(parseReviewerFollowUps([followUp({ dependsOn: 'nope' as never })]).errors.some(error => error.includes('dependsOn')))
  assert.ok(parseReviewerFollowUps([followUp({ scope: '../etc' })]).errors.some(error => error.includes('scope')))
  assert.equal(parseReviewerFollowUps(undefined).present, false)

  const passWithFollowUp = reviewOf(payload('pass', [followUp()]), 't-x')
  assert.equal(passWithFollowUp.verdict, 'revise', 'reviewer cannot pass while follow-up dependencies are pending')
  assert.equal(passWithFollowUp.followUpTasks?.length, 1)
  assert.equal(passWithFollowUp.followUpTasks?.[0]?.kind, 'analysis')
  const invalid = buildReviewFromPayload(payload('revise', [followUp({ kind: 'unknown' })]), { taskId: 't-x', round: 1, reviewerRoleId: 'reviewer', source: 'dsh', now: NOW })
  assert.equal(invalid.ok, false)
})

await test('prompts and skills: every reviewer is told how to request dependency tasks; final gate reopens the run', () => {
  const run = codingRun('/tmp', true)
  const task = taskOf(run, 'impl-backend')
  const reviewerPrompt = buildReviewerPrompt({ run, task, artifact: { summary: 'done', content: 'done' }, role: role('reviewer'), skills: [] })
  assert.match(reviewerPrompt, /Reviewer follow-up tasks \(dependency option\)/)
  assert.match(reviewerPrompt, /followUpTasks/)
  assert.match(reviewerPrompt, /Set verdict "revise"/)
  const finalPrompt = buildFinalReviewPrompt({ run, role: role('teamlead'), skills: [] })
  assert.match(finalPrompt, /Final-gate follow-up tasks \(dependency option\)/)
  assert.match(finalPrompt, /reopens the run/)
  assert.match(readFileSync(new URL('../skills/review-core/SKILL.md', import.meta.url), 'utf8'), /## Follow-up dependency tasks/)
  assert.match(readFileSync(new URL('../skills/review-final/SKILL.md', import.meta.url), 'utf8'), /## Follow-up dependency tasks at the final gate/)
})

await test('planner: missing analysis/design becomes a new task; upstream deps copied; cycles, invalid owners and duplicates are handled', () => {
  const run = codingRun('/tmp', true)
  const impl = taskOf(run, 'impl-backend')
  const arch = taskOf(run, 'architecture')
  impl.dependsOn = [arch.id]
  const planner = (source: Task, requests: FollowUpInput[]): ReturnType<typeof planReviewerFollowUps> => planReviewerFollowUps({ run, roles: BUILTIN_ROLES, requests: requests as never, sourceTask: source, reviewerRoleId: 'reviewer', requestedBy: 'reviewer' })

  const plan = planner(impl, [followUp({ kind: 'architecture', title: 'Design memory-stability measurement contract', description: 'Add the missing measurement contract to the system design.' })])
  assert.deepEqual(plan.errors, [])
  assert.equal(plan.items.length, 1)
  assert.equal(plan.items[0]?.owner.roleId, 'solution-architect')
  assert.equal(plan.items[0]?.owner.stage, 'architecture')
  assert.deepEqual(plan.items[0]?.item.dependsOn, ['architecture'], 'the new task waits for the reviewed task upstream deps, not the reviewed task itself')
  assert.ok(plan.items[0]?.item.description.includes('Requested by reviewer reviewer while reviewing impl-backend'))
  assert.deepEqual(plan.dependencies, [plan.items[0]?.item.key])
  assert.ok(!plan.items[0]?.item.dependsOn.includes(impl.key), 'no cycle: new task never depends on the reviewed task')

  const cycle = planner(impl, [followUp({ kind: 'analysis', title: 'Cycle check', description: 'Bad dep.', dependsOn: [impl.key] })])
  assert.ok(cycle.errors.some(error => error.includes('dependency cycle')))
  assert.equal(cycle.items.length, 0)
  const badOwner = planner(impl, [followUp({ kind: 'analysis', title: 'Wrong owner', description: 'x', targetRoleId: 'backend-dev' })])
  assert.ok(badOwner.errors.some(error => error.includes('targetRoleId backend-dev cannot own')))
  const badDep = planner(impl, [followUp({ kind: 'analysis', title: 'Missing dep', description: 'x', dependsOn: ['no-such-task'] })])
  assert.ok(badDep.errors.some(error => error.includes('not an existing task')))
})

await test('planner: an existing open task with a similar title is linked as a dependency instead of duplicated', () => {
  const run = codingRun('/tmp', true)
  const impl = taskOf(run, 'impl-backend')
  impl.dependsOn = [taskOf(run, 'architecture').id]
  const open = openAnalysisTask(run)
  const plan = planReviewerFollowUps({ run, roles: BUILTIN_ROLES, requests: [followUp({ title: 'Define memory-stability acceptance criterion' }) as never], sourceTask: impl, reviewerRoleId: 'reviewer', requestedBy: 'reviewer' })
  assert.equal(plan.items.length, 0)
  assert.equal(plan.existing[0]?.key, open.key)
  assert.deepEqual(plan.dependencies, [open.key])
  assert.equal(plan.existing.length, 1)
  assert.ok(plan.skipped.some(item => item.reason.includes('linked as dependency')))
})

function inReviewRun(): { run: Run; impl: Task; architecture: Task; rec: Recorder } {
  const run = codingRun('/tmp', true)
  const impl = taskOf(run, 'impl-backend')
  const architecture = taskOf(run, 'architecture')
  impl.dependsOn = [architecture.id]
  impl.status = 'in_review'
  architecture.status = 'done'
  for (const key of ['analysis', 'plan', 'tests', 'lead-review']) taskOf(run, key).status = 'done'
  return { run, impl, architecture, rec: recorder() }
}

async function appliedTaskReview(setup: ReturnType<typeof inReviewRun>): Promise<{ review: Review; applied: Awaited<ReturnType<typeof applyReviewerFollowUpsForTask>> }> {
  const review = reviewOf(payload('revise', [followUp({ kind: 'architecture', title: 'Design memory-stability measurement contract', description: 'Add the missing measurement contract to the design.' })]), setup.impl.id)
  const applied = await applyReviewerFollowUpsForTask({ run: setup.run, task: setup.impl, roles: BUILTIN_ROLES, reviewerRoleId: 'reviewer', review, now: NOW, emit: emitOf(setup.rec), persist: setup.rec.persist })
  return { review, applied }
}

await test('task review: reviewer follow-up is created as a dependency of the reviewed task; events are audited', async () => {
  const setup = inReviewRun()
  const { applied } = await appliedTaskReview(setup)
  assert.equal(applied.deferred, true)
  assert.equal(applied.created.length, 1)
  const created = applied.created[0]
  assert.ok(created !== undefined)
  assert.equal(created.roleId, 'solution-architect')
  assert.equal(created.status, 'ready')
  assert.ok(setup.impl.dependsOn.includes(created.id), 'reviewed task depends on the new task')
  assert.ok(created.dependsOn.includes(setup.architecture.id), 'new task keeps the reviewed task upstream deps')
  assert.ok(!created.dependsOn.includes(setup.impl.id), 'no dependency cycle')
  assert.equal(setup.rec.events.filter(event => event.type === 'task.added' && event.data?.['reviewerFollowup'] === true).length, 1)
  assert.ok(setup.rec.events.some(event => event.type === 'task.added' && event.data?.['dependencyOf'] === setup.impl.key))
})

await test('task review: the reviewed task waits in backlog without spending revision budget and resumes after the dependency completes', async () => {
  const setup = inReviewRun()
  const { review, applied } = await appliedTaskReview(setup)
  const decision = recordReview(setup.run, setup.impl.id, review, { followUpDependencies: applied.ids }, NOW)
  assert.equal(decision.deferred, true)
  assert.equal(decision.outcome, 'revise')
  assert.equal(setup.impl.status, 'backlog')
  assert.equal(setup.impl.revisionsUsed ?? 0, 0, 'deferral does not consume the revision budget')
  assert.equal(setup.run.counters.revisions, 0)
  assert.match(setup.impl.revisionFeedback ?? '', /Reviewer-requested follow-up dependency task\(s\): [a-z0-9-]+/)
  assert.ok(setup.impl.dependsOn.includes(applied.created[0]?.id ?? ''))
  const created = applied.created[0]
  assert.ok(created !== undefined)
  created.status = 'done'
  const promoted = promoteReadyTasks(setup.run, NOW)
  assert.ok(promoted.some(task => task.id === setup.impl.id), 'reviewed task resumes after its follow-up dependency completes')
  assert.equal(setup.impl.status, 'ready')
})

await test('task review: an existing open task is linked as the dependency; a reject verdict keeps the task blocked instead of deferring', async () => {
  const run = codingRun('/tmp', true)
  const impl = taskOf(run, 'impl-backend')
  impl.status = 'in_review'
  const open = openAnalysisTask(run)
  const rec = recorder()
  const review = reviewOf(payload('revise', [followUp()]), impl.id)
  const deps = { run, roles: BUILTIN_ROLES, reviewerRoleId: 'reviewer', now: NOW, emit: emitOf(rec), persist: rec.persist }
  const applied = await applyReviewerFollowUpsForTask({ ...deps, task: impl, review })
  assert.equal(applied.deferred, true)
  assert.equal(applied.created.length, 0)
  assert.deepEqual(applied.ids, [open.id])
  assert.ok(impl.dependsOn.includes(open.id))
  const decision = recordReview(run, impl.id, review, { followUpDependencies: applied.ids }, NOW)
  assert.equal(decision.deferred, true)
  assert.equal(impl.status, 'backlog')

  const run2 = codingRun('/tmp', true)
  const impl2 = taskOf(run2, 'impl-backend')
  impl2.status = 'in_review'
  const rec2 = recorder()
  const rejectReview = reviewOf(payload('reject', [followUp({ kind: 'architecture', title: 'Replan design', description: 'Design must be redone.' })]), impl2.id)
  const applied2 = await applyReviewerFollowUpsForTask({ run: run2, task: impl2, roles: BUILTIN_ROLES, reviewerRoleId: 'reviewer', review: rejectReview, now: NOW, emit: emitOf(rec2), persist: rec2.persist })
  assert.equal(applied2.created.length, 1)
  const rejectDecision = recordReview(run2, impl2.id, rejectReview, { followUpDependencies: applied2.ids }, NOW)
  assert.equal(rejectDecision.deferred, undefined)
  assert.equal(impl2.status, 'blocked', 'reject semantics still escalate instead of auto-deferring')
})

function allDoneFinalRun(): Run {
  const run = codingRun('/tmp', true)
  for (const task of run.tasks) { task.status = 'done'; task.reviews.push({ ...reviewOf(payload('pass'), task.id), id: 'pass-' + task.key, taskId: task.id }) }
  run.artifact = { summary: 'done', content: '# Result' }
  run.status = 'needs_human'
  return run
}

await test('final gate: reviewer follow-ups are created, the run reopens and the final record is cleared', async () => {
  const run = allDoneFinalRun()
  const rec = recorder()
  const finalReview = reviewOf(payload('revise', [followUp({ kind: 'architecture', title: 'Add missing system design for memory criterion', description: 'Design the missing measurement contract before delivery.' })]), run.id)
  const deferred = await deferFinalForReviewerFollowUps({ run, roles: BUILTIN_ROLES, reviewerRoleId: 'teamlead', review: finalReview, now: NOW, emit: emitOf(rec), persist: rec.persist })
  assert.equal(deferred, true)
  assert.equal(run.status, 'running', 'run reopens so the new dependency task can execute')
  assert.equal(run.finalReviewRecord, undefined)
  assert.equal(run.finalReviewDecision, undefined)
  assert.equal(run.tasks.length, 7)
  const created = run.tasks[6]
  assert.ok(created !== undefined)
  assert.equal(created.roleId, 'solution-architect')
  assert.equal(created.status, 'ready')
  assert.ok(rec.events.some(event => event.type === 'run.final_review_deferred' && Array.isArray(event.data?.['keys'])))
  assert.ok(rec.events.some(event => event.type === 'task.added' && event.data?.['reviewerFollowup'] === true))
})

await test('final gate: a follow-up already covered by a done task is skipped and does not reopen or loop', async () => {
  const run = allDoneFinalRun()
  const rec = recorder()
  const existing = run.tasks.find(task => task.stage === 'architecture')
  assert.ok(existing !== undefined)
  existing.title = 'Add missing system design for memory criterion'
  const finalReview = reviewOf(payload('revise', [followUp({ kind: 'architecture', title: 'Add missing system design for memory criterion', description: 'Covered.' })]), run.id)
  const deferred = await deferFinalForReviewerFollowUps({ run, roles: BUILTIN_ROLES, reviewerRoleId: 'teamlead', review: finalReview, now: NOW, emit: emitOf(rec), persist: rec.persist })
  assert.equal(deferred, false)
  assert.equal(run.status, 'needs_human')
  assert.equal(run.tasks.length, 6)
})

await test('planner: reviewer follow-up limit per run (8) skips excess requests with a clear reason', () => {
  const run = codingRun('/tmp', true)
  const impl = taskOf(run, 'impl-backend')
  for (let index = 0; index < 8; index += 1) {
    run.events.push({ seq: index + 1, runId: run.id, at: NOW, type: 'task.added', message: 'reviewer followup ' + String(index), data: { reviewerFollowup: true } })
  }
  assert.equal(countReviewerFollowUps(run), 8)
  const plan = planReviewerFollowUps({ run, roles: BUILTIN_ROLES, requests: [followUp({ kind: 'architecture', title: 'Design memory contract', description: 'x' }) as never], sourceTask: impl, reviewerRoleId: 'reviewer', requestedBy: 'reviewer' })
  assert.equal(plan.items.length, 0)
  assert.ok(plan.skipped.some(item => item.reason.includes('reviewer follow-up limit 8 per run reached')))
})

await test('graph repair: a follow-up cycle is broken and the reviewer-requested dependency edge survives repair', () => {
  const run = codingRun('/tmp/review-fu-repair')
  const impl = taskOf(run, 'impl-backend')
  const architecture = taskOf(run, 'architecture')
  const testsTask = taskOf(run, 'tests')
  architecture.status = 'done'
  // Adversarial state left by earlier revisions: impl was reviewed, a follow-up was added under impl,
  // and both the follow-up and tests accumulated edges that close a cycle impl ↔ fu ↔ tests.
  const followUpTask: Task = { ...architecture, id: 't-fu-cycle', key: 'fu-impl-backend-memory-contract', status: 'backlog', dependsOn: [architecture.id, testsTask.id], attempts: 0, reviews: [] }
  run.tasks.push(followUpTask)
  impl.dependsOn = [architecture.id, followUpTask.id, testsTask.id]
  impl.status = 'backlog'
  testsTask.dependsOn = [impl.id]
  testsTask.status = 'ready'
  // The reviewer dependency edge impl → fu recorded by the app; repair must keep it.
  run.events.push({ seq: 1, runId: run.id, at: NOW, type: 'task.added', message: 'Reviewer follow-up', taskId: followUpTask.id, data: { followup: true, reviewerFollowup: true, from: impl.key, dependencyOf: impl.key } })
  const repair = repairTaskGraph(run)
  assert.ok(repair.removed.length > 0, 'repair drops the cycle edges instead of hanging the run')
  assert.ok(impl.dependsOn.includes(followUpTask.id), 'the reviewer-requested dependency edge survives repair')
  assert.equal(repair.demoted.includes('tests'), true, 'ready task blocked by unfinished deps is demoted')
  assert.equal(testsTask.status, 'backlog')
  assert.equal(repairTaskGraph(run).removed.length, 0, 'second repair is a no-op — the graph is acyclic')
})

await test('review UI: reviewer-requested dependency tasks are listed in the review body', () => {
  const review = reviewOf(payload('revise', [followUp({ kind: 'architecture', title: 'Design memory-stability measurement contract', description: 'Missing design.' })]), 't1')
  const html = renderToStaticMarkup(createElement(ReviewBody, { review, state, t, lang: 'ru' }))
  assert.match(html, /Зависимости, запрошенные ревьюером/)
  assert.match(html, /Design memory-stability measurement contract/)
  assert.match(html, /architecture/)
})
