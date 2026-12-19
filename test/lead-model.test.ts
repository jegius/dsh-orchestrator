/** Per-run teamlead model override: routing persistence, resolution and scoping to teamlead roles. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  BUILTIN_PLAYBOOKS,
  BUILTIN_ROLES,
  DEFAULT_SETTINGS,
  applyRoutingOverrides,
  createRun,
  expandPlaybook,
  getPlaybook,
  heuristicRoute,
  type RoutingOverrides,
  type Run,
  type Task,
  type TaskSeed,
} from '../src/core/index.ts'
import {
  resolveFinalReviewerForRun,
  resolveReviewerForRun,
  resolveRoleForRun,
} from '../src/host/role-overrides.ts'

const CATALOG = { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills: [] }
const LEAD = { provider: 'qwen-tailscale', model: 'Qwen3.8-Flash-Next-MLX-Serve-iQ-MLX-4.7bpw' }

function fixture(overrides: RoutingOverrides | undefined, tasks?: TaskSeed[]): Run {
  const request = 'Explain the deployment checklist.'
  const route = heuristicRoute(request, CATALOG, overrides ?? {})
  const playbook = getPlaybook(route.playbookId)
  assert.ok(playbook)
  const run = createRun({
    id: 'run-lead-model',
    request,
    mode: 'demo',
    demo: true,
    playbook,
    routing: route,
    tasks: tasks ?? expandPlaybook(playbook, route, request),
    limits: DEFAULT_SETTINGS.review,
  })
  return run
}

await test('leadModel override survives heuristic routing and applyRoutingOverrides in run.routing.overrides', () => {
  const overrides: RoutingOverrides = { leadModel: LEAD, reviewDepth: 'strict' }
  const route = heuristicRoute('Add a feature', CATALOG, overrides)
  assert.deepEqual(route.overrides?.leadModel, LEAD)
  assert.equal(route.reviewDepth, 'strict')
  const applied = applyRoutingOverrides(route, overrides)
  assert.deepEqual(applied.overrides?.leadModel, LEAD)
  const run = fixture(overrides)
  assert.deepEqual(run.routing.overrides?.leadModel, LEAD)
  assert.equal(run.routing.reviewDepth, 'strict')
})

await test('resolveRoleForRun applies leadModel to teamlead only and keeps fallback + other roles intact', () => {
  const run = fixture({ leadModel: LEAD })
  const lead = resolveRoleForRun(BUILTIN_ROLES, run, 'teamlead')
  assert.ok(lead)
  assert.deepEqual(lead.model, { kind: 'dsh', provider: LEAD.provider, model: LEAD.model })
  assert.deepEqual(lead.fallbackModel, BUILTIN_ROLES.find(role => role.id === 'teamlead')?.fallbackModel)
  assert.equal(lead.id, 'teamlead')
  const expert = resolveRoleForRun(BUILTIN_ROLES, run, 'backend-dev')
  assert.deepEqual(expert?.model, BUILTIN_ROLES.find(role => role.id === 'backend-dev')?.model)
  assert.equal(resolveRoleForRun(BUILTIN_ROLES, run, 'missing'), undefined)
  const plain = fixture({})
  assert.deepEqual(resolveRoleForRun(BUILTIN_ROLES, plain, 'teamlead')?.model, BUILTIN_ROLES.find(role => role.id === 'teamlead')?.model)
})

await test('resolveReviewerForRun applies leadModel when teamlead reviews, not when another reviewer does', () => {
  const run = fixture({ leadModel: LEAD })
  const task: Task = {
    id: 't1', runId: run.id, key: 'impl', title: 'Implement', description: 'x', roleId: 'backend-dev', stage: 'implementation',
    status: 'in_review', attempts: 1, dependsOn: [], skillIds: [], acceptanceCriteria: [], writeScopes: [],
    review: { required: true, depth: 'strict', reviewerRoleId: 'teamlead', skillIds: [] }, reviews: [],
    reviewRound: 0, createdAt: run.createdAt, updatedAt: run.updatedAt,
  }
  const teamleadReviewer = resolveReviewerForRun(BUILTIN_ROLES, run, task)
  assert.equal(teamleadReviewer?.id, 'teamlead')
  assert.deepEqual(teamleadReviewer?.model, { kind: 'dsh', provider: LEAD.provider, model: LEAD.model })

  const reviewerTask: Task = { ...task, review: { ...task.review, reviewerRoleId: 'reviewer' } }
  const independent = resolveReviewerForRun(BUILTIN_ROLES, run, reviewerTask)
  assert.equal(independent?.id, 'reviewer')
  assert.deepEqual(independent?.model, BUILTIN_ROLES.find(role => role.id === 'reviewer')?.model)

  const selfReview = resolveReviewerForRun(BUILTIN_ROLES, run, { ...task, roleId: 'teamlead' })
  assert.notEqual(selfReview?.id, 'teamlead', 'the author role never reviews its own task')
})

await test('resolveFinalReviewerForRun applies leadModel to the teamlead final gate and leaves reviewer role untouched', () => {
  const run = fixture({ leadModel: LEAD, playbookId: 'coding' })
  assert.equal(run.finalReview.reviewerRoleId, 'teamlead')
  const lead = resolveFinalReviewerForRun(BUILTIN_ROLES, run)
  assert.equal(lead?.id, 'teamlead')
  assert.deepEqual(lead?.model, { kind: 'dsh', provider: LEAD.provider, model: LEAD.model })

  const disabledLead = BUILTIN_ROLES.map(role => (role.id === 'teamlead' ? { ...role, enabled: false } : role))
  const fallback = resolveFinalReviewerForRun(disabledLead, run)
  assert.notEqual(fallback, undefined)
  assert.notEqual(fallback?.id, 'teamlead')
  const plain = fixture({})
  assert.deepEqual(resolveFinalReviewerForRun(BUILTIN_ROLES, plain)?.model, BUILTIN_ROLES.find(role => role.id === 'teamlead')?.model)
})
