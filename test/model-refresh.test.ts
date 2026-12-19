/** Team-model replacement applies to old runs: leadModel pins are dropped, roles resolve live. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BUILTIN_ROLES, type ModelBinding, type RoleConfig, type Run } from '../src/core/index.ts'
import { clearLeadModelOverrides, resolveRoleForRun } from '../src/host/role-overrides.ts'

const NEW: ModelBinding = { kind: 'dsh', provider: 'deepseek-account', model: 'deepseek-flash' }

function runFixture(id: string, status: Run['status'], withOverride: boolean): Run {
  return {
    id,
    request: 'Do it',
    mode: 'live',
    demo: false,
    status,
    playbookId: 'coding',
    routing: {
      source: 'user',
      playbookId: 'coding',
      roleIds: ['teamlead', 'backend-dev', 'reviewer'],
      expertRoleId: 'backend-dev',
      skillIds: [],
      reviewDepth: 'strict',
      ...(withOverride ? { overrides: { leadModel: { provider: 'qwen-station', model: 'LocalLead' }, reviewDepth: 'strict' as const } } : {}),
    },
    tasks: [],
    finalReview: { required: true, reviewerRoleId: 'teamlead', skillIds: [], maxRevisions: 2 },
    counters: {} as never,
    limits: {} as never,
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    revision: 1,
    eventSeq: 0,
    events: [],
  }
}

await test('clearLeadModelOverrides: Team Lead change drops old run override for running/needs_human runs, keeps terminal history and other overrides', () => {
  const running = runFixture('run-running', 'running', true)
  const waiting = runFixture('run-waiting', 'needs_human', true)
  const completed = runFixture('run-done', 'completed', true)
  const plain = runFixture('run-plain', 'running', false)
  const changed = clearLeadModelOverrides([running, waiting, completed, plain], 'teamlead')
  assert.deepEqual(changed.map(run => run.id), ['run-running', 'run-waiting'])
  assert.equal(running.routing.overrides?.leadModel, undefined)
  assert.equal(running.routing.overrides?.reviewDepth, 'strict', 'other per-run overrides survive')
  assert.equal(waiting.routing.overrides?.leadModel, undefined)
  assert.deepEqual(completed.routing.overrides?.leadModel, { provider: 'qwen-station', model: 'LocalLead' }, 'completed runs keep audit history')
  assert.equal(plain.routing.overrides, undefined)
})

await test('clearLeadModelOverrides: only Team Lead changes clear lead pins; changing another role is a no-op', () => {
  const running = runFixture('run-running', 'running', true)
  assert.deepEqual(clearLeadModelOverrides([running], 'backend-dev'), [])
  assert.deepEqual(running.routing.overrides?.leadModel, { provider: 'qwen-station', model: 'LocalLead' })
})

await test('resolveRoleForRun/resolveReviewerForRun: after a team model replacement old runs resolve the new role models', () => {
  const oldLead = BUILTIN_ROLES.find(role => role.id === 'teamlead')
  const oldDev = BUILTIN_ROLES.find(role => role.id === 'backend-dev')
  assert.ok(oldLead && oldDev)
  const run = runFixture('run-old', 'running', true)
  const before = resolveRoleForRun(BUILTIN_ROLES, run, 'backend-dev')
  assert.deepEqual(before?.model, oldDev.model)
  const changed = clearLeadModelOverrides([run], 'teamlead')
  assert.equal(changed.length, 1)
  const updatedRoles: RoleConfig[] = BUILTIN_ROLES.map(role => role.id === 'teamlead' ? { ...role, model: NEW } : role.id === 'backend-dev' ? { ...role, model: NEW } : role)
  const leadAfter = resolveRoleForRun(updatedRoles, run, 'teamlead')
  const devAfter = resolveRoleForRun(updatedRoles, run, 'backend-dev')
  assert.deepEqual(leadAfter?.model, NEW)
  assert.deepEqual(devAfter?.model, NEW)
  assert.equal(leadAfter?.fallbackModel?.kind, 'dsh', 'fallback is preserved')
})
