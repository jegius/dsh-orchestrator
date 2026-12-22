/** Strict role archetypes and the chain contract: stage→role mapping, handoffs, boundaries and reviewer checks. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ADDABLE_STAGES, ROLE_COMPETENCIES, competenceFor, stageRoleAllowed, stageRule } from '../src/core/competencies.ts'
import { BUILTIN_ROLES, migrateRoleOverride } from '../src/core/roles.ts'
import { buildExpertPrompt, buildFinalReviewPrompt, buildReviewerPrompt, createRun, expandPlaybook, getPlaybook, heuristicRoute } from '../src/core/index.ts'
import { BUILTIN_PLAYBOOKS } from '../src/core/playbooks-catalog.ts'
import { DEFAULT_DEMO_REQUEST } from '../src/core/demo.ts'
import type { Playbook, RoleConfig, RoutingDecision, RoutingOverrides, Run, Task, TaskSeed } from '../src/core/types.ts'

const catalog = { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills: [] as never[] }
const LIMITS = { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 }

function routeFor(request: string, overrides: RoutingOverrides = {}): RoutingDecision {
  return heuristicRoute(request, catalog, overrides)
}

function playbook(id: string): Playbook {
  const found = getPlaybook(id)
  if (found === undefined) throw new Error('missing playbook ' + id)
  return found
}

function expand(id: string, request: string): TaskSeed[] {
  return expandPlaybook(playbook(id), routeFor(request, { playbookId: id }), request)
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

function runFor(id: string, request: string): Run {
  const pb = playbook(id)
  const route = routeFor(request, { playbookId: pb.id })
  return createRun({ id: 'run-chain', request, mode: 'demo', demo: true, playbook: pb, routing: route, tasks: expandPlaybook(pb, route, request), limits: LIMITS })
}

function forbiddenText(id: string): string {
  return (ROLE_COMPETENCIES[id]?.forbidden ?? []).join(' | ')
}

await test('role archetypes: every built-in owns one stage, forbids other roles\' work and declares its handoff', () => {
  for (const builtin of BUILTIN_ROLES) {
    const comp = competenceFor(builtin.id)
    assert.ok(comp, builtin.id + ' competence')
    assert.ok(comp.owns.length > 0, builtin.id + ' owns')
    assert.ok(comp.forbidden.length > 0, builtin.id + ' forbidden')
    assert.ok(comp.handoff.length > 0, builtin.id + ' handoff')
    assert.ok(builtin.systemPrompt.length > 100, builtin.id + ' prompt')
    assert.equal(builtin.archetypeVersion, 5, builtin.id + ' revision')
  }
})

await test('role archetypes: forbidden lists and stage mapping match the strict chain', () => {
  assert.match(forbiddenText('solution-architect'), /implementing code/i)
  assert.match(forbiddenText('frontend-dev'), /backend/i)
  assert.match(forbiddenText('backend-dev'), /frontend/i)
  assert.match(forbiddenText('tester'), /production code/i)
  assert.match(forbiddenText('teamlead'), /writing product code/i)
  assert.match(forbiddenText('system-analyst'), /architecture/i)
  assert.equal(ROLE_COMPETENCIES['reviewer']?.readOnly, true)
  assert.equal(stageRoleAllowed('solution-architect', 'implementation'), false)
  assert.equal(stageRoleAllowed('backend-dev', 'testing'), false)
  assert.equal(stageRoleAllowed('frontend-dev', 'fix'), true)
  for (const stage of ADDABLE_STAGES) assert.ok(stageRule(stage).length > 20, stage)
})

await test('archetype migration: old stored prompts upgrade once; later edits and team model overrides survive', () => {
  const base = role('solution-architect')
  const old = { id: base.id, systemPrompt: 'OLD PROMPT', description: 'OLD DESC', model: { kind: 'dsh' as const, provider: 'custom', model: 'm' }, skillIds: ['architecture' as const] }
  const migrated = migrateRoleOverride(base, old)
  assert.equal(migrated.systemPrompt, base.systemPrompt)
  assert.equal(migrated.description, base.description)
  assert.equal(migrated.archetypeVersion, 5)
  assert.ok(migrated.skillIds.includes('design-patterns'), 'migration unions new built-in skills into old overrides')
  assert.ok(migrated.skillIds.includes('algorithmic-complexity'))
  assert.ok(migrated.skillIds.includes('microfrontends-module-federation'))
  assert.ok(migrated.skillIds.includes('feature-sliced-design'))
  assert.ok(migrated.skillIds.includes('backend-driven-ui'))
  assert.equal(migrated.model.kind === 'dsh' ? migrated.model.provider : undefined, '', 'v5 migration resets old saved model pins to auto DSH selection')
  assert.equal(migrated.modelAuto, true)
  assert.equal(migrated.fallbackModel, undefined, 'v5 migration drops old saved fallback pins')
  assert.equal(migrated.fallbackAuto, true)
  const edited = migrateRoleOverride(base, { ...migrated, systemPrompt: 'MY EDIT', archetypeVersion: 5, model: { kind: 'dsh', provider: 'custom', model: 'm' }, modelAuto: false })
  assert.equal(edited.systemPrompt, 'MY EDIT')
  assert.equal(edited.model.kind === 'dsh' ? edited.model.provider : undefined, 'custom', 'current-version model edits survive')
  assert.equal(edited.modelAuto, false)
})

await test('coding chain: teamlead plan → analyst → architect → developer → QA → lead review', () => {
  const tasks = expand('coding', 'Implement a rate limiter for the public API')
  assert.deepEqual(tasks.map(task => task.key), ['plan', 'analysis', 'architecture', 'impl-backend', 'tests', 'lead-review'])
  assert.deepEqual(tasks.map(task => task.roleId), ['teamlead', 'system-analyst', 'solution-architect', 'backend-dev', 'tester', 'teamlead'])
  const byKey = new Map(tasks.map(task => [task.key, task]))
  const deps = (key: string): readonly string[] => byKey.get(key)?.dependsOnKeys ?? []
  assert.deepEqual(deps('analysis'), ['plan'])
  assert.deepEqual(deps('architecture'), ['analysis'])
  assert.deepEqual(deps('impl-backend'), ['architecture'])
  assert.deepEqual(deps('tests'), ['impl-backend'])
  assert.deepEqual(deps('lead-review'), ['tests'])
  for (const task of tasks) {
    assert.equal(stageRoleAllowed(task.roleId, task.stage), true, task.key)
    assert.equal(task.review.required, true)
    assert.notEqual(task.roleId, task.review.reviewerRoleId)
    assert.ok(task.acceptanceCriteria.length > 0)
    for (const dep of task.dependsOnKeys) assert.ok(byKey.has(dep), task.key + ' dep ' + dep)
  }
})

await test('coding chain write scopes: docs-only for analyst/architect/teamlead, layer-only for developers, tests for QA', () => {
  const tasks = expand('coding', 'Implement a rate limiter for the public API')
  const byKey = new Map(tasks.map(task => [task.key, task]))
  const docOnly = (key: string): boolean => (byKey.get(key)?.writeScopes ?? []).every(scope => scope.startsWith('docs/') || scope.startsWith('notes/'))
  assert.equal(docOnly('plan'), true)
  assert.equal(docOnly('analysis'), true)
  assert.equal(docOnly('architecture'), true)
  assert.equal(docOnly('lead-review'), true)
  assert.ok((byKey.get('impl-backend')?.writeScopes ?? []).every(scope => !scope.startsWith('test')), 'developer never owns tests when QA exists')
  assert.ok((byKey.get('tests')?.writeScopes ?? []).every(scope => scope.startsWith('test') || scope.startsWith('e2e')))
  assert.match(byKey.get('architecture')?.description ?? '', /Do NOT write product code/)
  assert.match(byKey.get('lead-review')?.description ?? '', /followUpTasks/)
})

await test('fullstack chain: plan → analysis → architecture → backend + frontend → QA end-to-end → lead review', () => {
  const tasks = expand('fullstack', DEFAULT_DEMO_REQUEST)
  assert.deepEqual(tasks.map(task => task.key), ['plan', 'analysis', 'architecture', 'impl-backend', 'impl-frontend', 'tests', 'lead-review'])
  assert.deepEqual(tasks.map(task => task.roleId), ['teamlead', 'system-analyst', 'solution-architect', 'backend-dev', 'frontend-dev', 'tester', 'teamlead'])
  const byKey = new Map(tasks.map(task => [task.key, task]))
  assert.deepEqual(byKey.get('tests')?.dependsOnKeys, ['impl-backend', 'impl-frontend'])
  assert.equal((byKey.get('impl-frontend')?.writeScopes ?? []).some(scope => /server|src\/host|src\/api|src\/backend/.test(scope)), false)
  assert.equal((byKey.get('impl-backend')?.writeScopes ?? []).some(scope => /src\/client|src\/frontend|src\/components/.test(scope)), false)
})

await test('bugfix chain: QA reproduces, developer diagnoses read-only and fixes production only, QA adds regression, teamlead reviews', () => {
  const tasks = expand('bugfix', 'Fix the bug: login returns 500')
  assert.deepEqual(tasks.map(task => task.key), ['plan', 'reproduce', 'root-cause', 'fix', 'regression', 'lead-review'])
  assert.deepEqual(tasks.map(task => task.roleId), ['teamlead', 'tester', 'backend-dev', 'backend-dev', 'tester', 'teamlead'])
  const byKey = new Map(tasks.map(task => [task.key, task]))
  assert.deepEqual(byKey.get('root-cause')?.writeScopes, [])
  assert.ok((byKey.get('fix')?.writeScopes ?? []).every(scope => !scope.startsWith('test')))
  assert.ok((byKey.get('regression')?.writeScopes ?? []).every(scope => scope.startsWith('test') || scope.startsWith('e2e')))
  assert.equal(stageRoleAllowed('tester', 'reproduce') && stageRoleAllowed('tester', 'regression'), true)
})

await test('design chain: teamlead plan → analyst → architect design-only → teamlead review; no implementation', () => {
  const tasks = expand('design', 'Design a notification service')
  assert.deepEqual(tasks.map(task => task.key), ['plan', 'analysis', 'architecture', 'lead-review'])
  assert.deepEqual(tasks.map(task => task.roleId), ['teamlead', 'system-analyst', 'solution-architect', 'teamlead'])
  for (const task of tasks) {
    assert.equal(stageRoleAllowed(task.roleId, task.stage), true, task.key)
    assert.equal(task.producesCode, undefined, task.key + ' is not a code task')
    assert.ok(task.writeScopes.every(scope => scope.startsWith('docs/') || scope.startsWith('notes/')), task.key + ' docs only')
  }
})

await test('expert prompt: strict boundary, stage contract, allowed writes and upstream handoff are injected', () => {
  const run = runFor('coding', 'Implement a rate limiter for the public API')
  const analysis = taskOf(run, 'analysis')
  analysis.status = 'done'
  analysis.artifact = { summary: 'Requirements: 100 rps; 429 with Retry-After', content: 'ANALYSIS HANDOFF: token bucket, 100 rps, 429 + Retry-After' }
  const prompt = buildExpertPrompt({ run, task: taskOf(run, 'architecture'), role: role('solution-architect'), skills: [] })
  assert.match(prompt, /# Competence boundary \(strict — enforced\)/)
  assert.match(prompt, /You own: architecture design/)
  assert.match(prompt, /MUST NOT do other roles' work: implementing code/)
  assert.match(prompt, /Stage contract \(architecture\): Produce the architecture\/design for the developer only/)
  assert.match(prompt, /Allowed file writes \(hard guard\): docs\/architecture\/, docs\/design\/, docs\/adr\//)
  assert.match(prompt, /Do not edit files outside the task write scope/)
  assert.match(prompt, /# Handoff from previous stages/)
  assert.match(prompt, /ANALYSIS HANDOFF: token bucket/)
  assert.match(prompt, /analysis — System analysis/)
})

await test('expert prompt: developers get layer scopes and no tests; root-cause is read-only; QA owns tests', () => {
  const run = runFor('coding', 'Implement a rate limiter for the public API')
  const implPrompt = buildExpertPrompt({ run, task: taskOf(run, 'impl-backend'), role: role('backend-dev'), skills: [] })
  assert.match(implPrompt, /Allowed file writes \(hard guard\): server\//)
  assert.doesNotMatch(implPrompt, /test\/.*hard guard/)
  const testerPrompt = buildExpertPrompt({ run, task: taskOf(run, 'tests'), role: role('tester'), skills: [] })
  assert.match(testerPrompt, /QA \/ tester/)
  assert.match(testerPrompt, /MUST NOT do other roles' work: changing production code/)
  assert.match(testerPrompt, /Allowed file writes \(hard guard\): test\/, tests\//)
  const bugRun = runFor('bugfix', 'Fix the bug: login returns 500')
  const rootPrompt = buildExpertPrompt({ run: bugRun, task: taskOf(bugRun, 'root-cause'), role: role('backend-dev'), skills: [] })
  assert.match(rootPrompt, /NONE \(read-only stage\/role\)/)
})

await test('reviewer prompt: checks the owner role boundary, stage contract and handoff quality', () => {
  const run = runFor('coding', 'Implement a rate limiter for the public API')
  const reviewPrompt = buildReviewerPrompt({ run, task: taskOf(run, 'architecture'), artifact: { summary: 'Design', content: 'Design doc' }, role: role('reviewer'), skills: [], round: 1 })
  assert.match(reviewPrompt, /# Role boundary and chain check \(blocking\)/)
  assert.match(reviewPrompt, /Task owner: Solution architect \(solution-architect\) · stage: architecture/)
  assert.match(reviewPrompt, /Owner must NOT: implementing code/)
  assert.match(reviewPrompt, /Doing another role's work.*BLOCKING finding/is)
})

await test('final-gate prompt: checks chain and boundary compliance', () => {
  const run = runFor('coding', 'Implement a rate limiter for the public API')
  const finalPrompt = buildFinalReviewPrompt({ run, role: role('teamlead'), skills: [] })
  assert.match(finalPrompt, /# Chain and boundary compliance \(blocking\)/)
  assert.match(finalPrompt, /out-of-competence work, missing handoffs/i)
})

await test('teamlead plan and lead-review carry the follow-up contract and a strict no-implementation rule', () => {
  for (const [id, request] of [['coding', 'Implement a rate limiter for the public API'], ['fullstack', DEFAULT_DEMO_REQUEST], ['bugfix', 'Fix the bug: login returns 500'], ['design', 'Design a notification service']] as const) {
    const tasks = expand(id, request)
    const plan = tasks.find(task => task.key === 'plan')
    const leadReview = tasks.find(task => task.key === 'lead-review')
    assert.match(plan?.description ?? '', /followUpTasks/, id + ' plan')
    assert.match(leadReview?.description ?? '', /followUpTasks/, id + ' lead-review')
    assert.match(plan?.description ?? '', /Do not write code|Do not write the analysis|Do not debug|do not write code|Do not write code/i, id + ' teamlead boundary')
  }
})
