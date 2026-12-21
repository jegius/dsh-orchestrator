/** Whole-application mandate: QA and review verify the entire app/solution in context, not only task-local criteria/diff. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ROLE_COMPETENCIES, stageRule } from '../src/core/competencies.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import { buildExpertPrompt, buildFinalReviewPrompt, buildReviewerPrompt, createRun, expandPlaybook, getPlaybook, heuristicRoute } from '../src/core/index.ts'
import { BUILTIN_PLAYBOOKS } from '../src/core/playbooks-catalog.ts'
import { DEFAULT_DEMO_REQUEST } from '../src/core/demo.ts'
import type { Playbook, RoleConfig, Run, Task, TaskSeed } from '../src/core/types.ts'

const catalog = { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills: [] as never[] }
const LIMITS = { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 }
const REQUESTS: Record<string, string> = {
  coding: 'Implement a rate limiter for the public API',
  fullstack: DEFAULT_DEMO_REQUEST,
  bugfix: 'Fix the bug: login returns 500',
  design: 'Design a notification service',
}

function playbook(id: string): Playbook {
  const found = getPlaybook(id)
  if (found === undefined) throw new Error('missing playbook ' + id)
  return found
}

function expand(id: string): TaskSeed[] {
  const pb = playbook(id)
  const request = REQUESTS[id] ?? DEFAULT_DEMO_REQUEST
  return expandPlaybook(pb, heuristicRoute(request, catalog, { playbookId: pb.id }), request)
}

function runFor(id: string): Run {
  const pb = playbook(id)
  const request = REQUESTS[id] ?? DEFAULT_DEMO_REQUEST
  const route = heuristicRoute(request, catalog, { playbookId: pb.id })
  return createRun({ id: 'run-app', request, mode: 'demo', demo: true, playbook: pb, routing: route, tasks: expandPlaybook(pb, route, request), limits: LIMITS })
}

function role(id: string): RoleConfig {
  const found = BUILTIN_ROLES.find(item => item.id === id)
  if (found === undefined) throw new Error('missing role ' + id)
  return found
}

function taskOf(run: Run, key: string): Task {
  const found = run.tasks.find(item => item.key === key)
  if (found === undefined) throw new Error('missing task ' + key)
  return found
}

function seedOf(id: string, key: string): TaskSeed {
  const found = expand(id).find(item => item.key === key)
  if (found === undefined) throw new Error('missing seed ' + id + '/' + key)
  return found
}

function joinField(roleId: string, field: 'owns' | 'forbidden' | 'handoff'): string {
  const value = ROLE_COMPETENCIES[roleId]?.[field]
  return Array.isArray(value) ? value.join(' | ') : (value ?? '')
}

await test('QA owns whole-application verification: new behavior + existing regression/build/typecheck + adjacent flows', () => {
  const run = runFor('coding')
  const prompt = buildExpertPrompt({ run, task: taskOf(run, 'tests'), role: role('tester'), skills: [] })
  assert.match(prompt, /Stage contract \(testing\): Own QA for the WHOLE APPLICATION/)
  assert.match(prompt, /existing regression suite\/build\/typecheck/)
  assert.match(prompt, /adjacent flows/)
  assert.match(prompt, /app-level defects/)
  assert.match(prompt, /Do not limit QA to the task diff or acceptance criteria/)
  assert.match(prompt, /QA whole-app scope: verify the new behavior AND the existing application/)
  assert.match(role('tester').systemPrompt, /WHOLE APPLICATION/)
  assert.match(role('tester').systemPrompt, /existing regression suite\/build\/typecheck/)
  assert.match(joinField('tester', 'owns'), /QA of the whole application/)
  assert.match(joinField('tester', 'owns'), /adjacent flows/)
  assert.match(joinField('tester', 'forbidden'), /task-local criteria as green while app-level regression\/checks/)
  assert.match(role('tester').description, /whole application/i)
})

await test('reviewer reviews the solution in the whole-application context, not only the task diff', () => {
  const run = runFor('coding')
  const prompt = buildReviewerPrompt({ run, task: taskOf(run, 'impl-backend'), artifact: { summary: 'Impl', content: 'Implemented' }, role: role('reviewer'), skills: [], round: 1 })
  assert.match(prompt, /# Whole-application review \(blocking\)/)
  assert.match(prompt, /Do NOT review only the task artifact or the task-local diff/)
  assert.match(prompt, /Inspect the surrounding application/)
  assert.match(prompt, /relevant modules, callers\/dependents, shared contracts\/types/)
  assert.match(prompt, /Judge the quality of the solution in the context of the whole app/)
  assert.match(prompt, /task-local pass that breaks or degrades the whole app/)
  assert.match(prompt, /mark it unverified\/failed and do not pass when it matters/)
  assert.match(prompt, /run existing read-only checks\/tests/)
  assert.match(role('reviewer').systemPrompt, /WHOLE APPLICATION, not only the task diff/)
  assert.match(role('reviewer').systemPrompt, /Task-local acceptance criteria alone are not enough/)
  assert.match(joinField('reviewer', 'owns'), /whole application context/)
  assert.match(joinField('reviewer', 'owns'), /regression\/blast radius/)
  assert.match(joinField('reviewer', 'forbidden'), /in isolation from the rest of the application/)
  assert.match(joinField('reviewer', 'forbidden'), /breaks or degrades the whole application/)
  assert.match(role('reviewer').description, /whole application context/i)
})

await test('final gate evaluates the whole application delivery, not only task-local criteria', () => {
  const run = runFor('fullstack')
  const prompt = buildFinalReviewPrompt({ run, role: role('teamlead'), skills: [] })
  assert.match(prompt, /# Whole-application delivery gate \(blocking\)/)
  assert.match(prompt, /Evaluate the whole application delivery, not only task-local acceptance criteria/)
  assert.match(prompt, /cross-task integration\/consistency, existing behavior and regression risk/)
  assert.match(prompt, /Require app-level evidence: existing test suite\/typecheck\/build/)
  assert.match(prompt, /task-local pass that leaves the app broken, degraded or inconsistent must not pass/)
  assert.match(prompt, /Verify the COMPLETE application delivery/)
  assert.match(role('teamlead').systemPrompt, /whole application delivery/)
  assert.match(joinField('teamlead', 'owns'), /whole application delivery/)
  assert.match(joinField('teamlead', 'forbidden'), /breaks or degrades the whole application/)
})

await test('planning, analysis, architecture and implementation work in the context of the existing application', () => {
  const run = runFor('coding')
  const arch = buildExpertPrompt({ run, task: taskOf(run, 'architecture'), role: role('solution-architect'), skills: [] })
  assert.match(arch, /Design for the EXISTING application/)
  assert.match(arch, /integration points, compatibility\/migration, blast radius and regression risks for the whole app/)
  assert.match(arch, /Whole-application context: your work is judged in the context of the ENTIRE application/)
  const analysis = buildExpertPrompt({ run, task: taskOf(run, 'analysis'), role: role('system-analyst'), skills: [] })
  assert.match(analysis, /Analyse in the context of the existing application: affected flows, adjacent features/)
  const plan = buildExpertPrompt({ run, task: taskOf(run, 'plan'), role: role('teamlead'), skills: [] })
  assert.match(plan, /Plan with the whole application in mind/)
  const impl = buildExpertPrompt({ run, task: taskOf(run, 'impl-backend'), role: role('backend-dev'), skills: [] })
  assert.match(impl, /in the context of the whole application: inspect surrounding modules\/contracts\/conventions, keep adjacent app flows working/)
  for (const id of ['teamlead', 'system-analyst', 'solution-architect', 'frontend-dev', 'backend-dev']) {
    assert.match(role(id).systemPrompt, /existing application|whole application|EXISTING application/i, id + ' prompt app context')
  }
})

await test('QA and lead-review seeds require whole-app verification and delivery across coding/fullstack/bugfix/design', () => {
  for (const id of ['coding', 'fullstack']) {
    const tests = seedOf(id, 'tests')
    assert.match(tests.description, /WHOLE APPLICATION/, id + ' tests description')
    assert.match(tests.description, /existing test suite\/build\/typecheck/)
    assert.match(tests.description, /Do not limit QA to the task diff or task acceptance criteria/)
    assert.match(tests.acceptanceCriteria.join(' | '), /Existing application checks were actually run/)
    assert.match(tests.acceptanceCriteria.join(' | '), /app-level defects and regressions/i)
    const review = seedOf(id, 'lead-review')
    assert.match(review.description, /whole application delivery/i, id + ' lead-review')
    assert.match(review.acceptanceCriteria.join(' | '), /Whole-application delivery is reviewed/)
  }
  const regression = seedOf('bugfix', 'regression')
  assert.match(regression.description, /broader application-level checks/)
  assert.match(regression.acceptanceCriteria.join(' | '), /existing suite\/build\/typecheck/)
  const bugReview = seedOf('bugfix', 'lead-review')
  assert.match(bugReview.description, /whole application delivery/i)
  assert.match(bugReview.acceptanceCriteria.join(' | '), /fix does not regress adjacent flows/)
  assert.match(seedOf('bugfix', 'reproduce').description, /real application flow\/context/)
  assert.match(seedOf('bugfix', 'fix').description, /impact on the whole application/)
})

await test('architecture/analysis/fix/design seeds state existing-app fit, integration, blast radius and regression risk', () => {
  for (const id of ['coding', 'fullstack']) {
    const arch = seedOf(id, 'architecture')
    assert.match(arch.description, /for the existing application/i)
    assert.match(arch.description, /integration points, compatibility\/migration, blast radius and app-level regression risks/)
    assert.match(arch.acceptanceCriteria.join(' | '), /fits the existing application architecture\/contracts\/conventions/)
    assert.match(seedOf(id, 'plan').acceptanceCriteria.join(' | '), /WHOLE application/)
    assert.match(seedOf(id, 'analysis').description, /context of the existing application/i)
    assert.match(seedOf(id, 'tests').acceptanceCriteria.join(' | '), /adjacent flows/)
  }
  assert.match(seedOf('bugfix', 'lead-review').acceptanceCriteria.join(' | '), /app-level checks\/evidence/)
  assert.match(seedOf('design', 'architecture').description, /for the EXISTING application/)
  assert.match(seedOf('design', 'architecture').acceptanceCriteria.join(' | '), /fits the existing application architecture\/contracts\/conventions/)
  assert.match(seedOf('design', 'lead-review').acceptanceCriteria.join(' | '), /Whole-application fit is reviewed/)
  assert.match(seedOf('design', 'plan').acceptanceCriteria.join(' | '), /WHOLE application/)
})

await test('stage rules: testing/review/lead-review carry the whole-application mandate; reviewer/tester stages are not execution-blocked', () => {
  assert.match(stageRule('testing'), /WHOLE APPLICATION/)
  assert.match(stageRule('review'), /whole application context/i)
  assert.match(stageRule('review'), /Task-local criteria alone are not enough/)
  assert.match(stageRule('lead_review'), /whole application delivery/i)
  assert.match(stageRule('lead_review'), /Task-local criteria alone are not enough/)
  assert.match(stageRule('architecture'), /EXISTING application/)
  assert.match(stageRule('regression'), /application-level checks/)
})
