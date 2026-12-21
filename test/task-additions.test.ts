/** Teamlead follow-up tasks: parse contract, validate against role/stage/scopes/DAG and append live tasks. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BUILTIN_PLAYBOOKS } from '../src/core/playbooks-catalog.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import { createRun, expandPlaybook, getPlaybook, heuristicRoute, promoteReadyTasks } from '../src/core/index.ts'
import { parseFollowUpTasks } from '../src/core/task-additions.ts'
import { appendFollowUpTasks, planFollowUpTasks } from '../src/core/task-additions.ts'
import { applyLeadFollowUps } from '../src/host/lead-additions.ts'
import type { Run, Task } from '../src/core/types.ts'
import { DEFAULT_DEMO_REQUEST } from '../src/core/demo.ts'

const catalog = { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills: [] as never[] }
const LIMITS = { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 12, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 }

function playbookOf(id: string): NonNullable<ReturnType<typeof getPlaybook>> {
  const found = getPlaybook(id)
  if (found === undefined) throw new Error('missing playbook ' + id)
  return found
}

function taskByKey(run: Run, key: string): Task {
  const found = run.tasks.find(task => task.key === key)
  if (found === undefined) throw new Error('missing task ' + key)
  return found
}

function codingRun(): Run {
  const playbook = playbookOf('coding')
  const request = 'Implement a rate limiter for the public API'
  const route = heuristicRoute(request, catalog, { playbookId: 'coding' })
  return createRun({ id: 'run-add', request, mode: 'demo', demo: true, playbook, routing: route, tasks: expandPlaybook(playbook, route, request), limits: LIMITS })
}

function block(tasks: unknown[]): string {
  return 'Plan artifact.\n\n' + '```json\n' + JSON.stringify({ followUpTasks: tasks }) + '\n```\n'
}

function extraTask(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    key: 'extra-e2e', title: 'Add end-to-end rate limit test', description: 'QA: verify 429 + Retry-After end to end and report defects; do not edit production code.',
    roleId: 'tester', stage: 'testing', dependsOn: ['lead-review'], writeScopes: ['test/'], acceptanceCriteria: ['429 response includes Retry-After', 'Evidence includes command output'], producesCode: true,
    ...overrides,
  }
}

function teamleadTask(run: Run, key = 'plan'): Task {
  const task = run.tasks.find(candidate => candidate.key === key)
  assert.ok(task)
  task.status = 'done'
  task.artifact = { summary: 'Teamlead result', content: block([extraTask()]) }
  return task
}

interface Rec { events: { type: string; message: string; taskId?: string; data?: Record<string, unknown> }[]; persisted: number }

function recorder(): Rec {
  return { events: [], persisted: 0 }
}

function hasError(errors: readonly string[], needle: string): boolean {
  return errors.some(error => error.includes(needle))
}

function deps(run: Run, task: Task, rec: Rec): Parameters<typeof applyLeadFollowUps>[0] {
  return {
    run, task, roles: BUILTIN_ROLES, now: '2026-12-21T12:00:00.000Z',
    emit: (type, message, taskId, data) => { rec.events.push({ type, message, ...(taskId !== undefined ? { taskId } : {}), ...(data !== undefined ? { data } : {}) }) },
    persist: () => { rec.persisted += 1; return Promise.resolve() },
  }
}

await test('parseFollowUpTasks: reads the last fenced followUpTasks block, ignores unrelated JSON and reports invalid blocks', () => {
  assert.deepEqual(parseFollowUpTasks(undefined), { present: false, tasks: [], errors: [] })
  assert.deepEqual(parseFollowUpTasks('no json here'), { present: false, tasks: [], errors: [] })
  assert.equal(parseFollowUpTasks('{"followUpTasks":[{"key":"x"}]}').present, false, 'unfenced JSON is ignored')
  assert.equal(parseFollowUpTasks('```json\n{"other":1}\n```').present, false)
  const parsed = parseFollowUpTasks(block([extraTask()]) + '\n```json\n{"followUpTasks":[{"key":"second"}]}\n```')
  assert.equal(parsed.present, true)
  assert.deepEqual(parsed.tasks, [{ key: 'second' }], 'the last follow-up block wins')
  const invalid = parseFollowUpTasks('```json\n{"followUpTasks":[not json]}\n```')
  assert.equal(invalid.present, false)
  assert.match(invalid.errors[0] ?? '', /followUpTasks JSON is invalid/)
})

await test('plan/append follow-up tasks: valid teamlead additions become backlog/ready tasks inside the chain', () => {
  const run = codingRun()
  const planned = planFollowUpTasks(run, BUILTIN_ROLES, block([extraTask()]))
  assert.deepEqual(planned.errors, [])
  assert.equal(planned.seeds.length, 1)
  assert.deepEqual(planned.seeds[0]?.dependsOnKeys, ['lead-review'])
  const outcome = appendFollowUpTasks(run, BUILTIN_ROLES, block([extraTask()]), '2026-12-21T12:00:00.000Z')
  assert.equal(outcome.added.length, 1)
  const added = outcome.added[0]
  assert.ok(added)
  assert.equal(added.roleId, 'tester')
  assert.equal(added.stage, 'testing')
  assert.equal(added.status, 'backlog', 'waits for lead-review')
  assert.equal(added.dependsOn.length, 1)
  assert.equal(run.tasks.at(-1)?.key, 'extra-e2e')
  assert.equal(run.counters.tasksTotal, 7)
  assert.equal(run.tasks.find(task => task.key === 'lead-review')?.status, 'backlog', 'original DAG untouched')
  const leadReview = taskByKey(run, 'lead-review')
  leadReview.status = 'done'
  promoteReadyTasks(run)
  assert.equal(added.status, 'ready', 'follow-up unlocks when lead-review is done')
})

await test('follow-up validation: wrong role/stage, cross-role scope, missing deps/criteria and bad budgets are rejected all-or-nothing', () => {
  const run = codingRun()
  const cases: [Record<string, unknown>, RegExp][] = [
    [{ roleId: 'solution-architect', stage: 'implementation' }, /cannot own stage implementation/],
    [{ roleId: 'backend-dev', stage: 'implementation', writeScopes: ['src/client/'] }, /outside the competence of backend-dev/],
    [{ roleId: 'backend-dev', stage: 'implementation', writeScopes: ['test/'] }, /outside the competence of backend-dev/],
    [{ roleId: 'tester', stage: 'testing', writeScopes: ['server/'] }, /outside the competence of tester/],
    [{ dependsOn: [] }, /dependsOn is required/],
    [{ acceptanceCriteria: [] }, /acceptanceCriteria is required/],
    [{ key: 'plan' }, /duplicate task key/],
    [{ stage: 'lead_review', roleId: 'teamlead' }, /needs stage/],
    [{ key: 'Bad Key' }, /slug key/],
  ]
  for (const [patch, expected] of cases) {
    const planned = planFollowUpTasks(run, BUILTIN_ROLES, block([extraTask(patch)]))
    assert.equal(planned.seeds.length, 0, JSON.stringify(patch))
    assert.ok(planned.errors.some(error => expected.test(error)), 'expected ' + expected.source + ' in ' + planned.errors.join(' | '))
  }
  const mixed = planFollowUpTasks(run, BUILTIN_ROLES, block([extraTask(), extraTask({ key: 'bad', roleId: 'solution-architect', stage: 'implementation' })]))
  assert.equal(mixed.seeds.length, 0, 'one invalid task rejects the whole batch')
  assert.ok(hasError(mixed.errors, 'cannot own stage implementation'))
  const cycle = planFollowUpTasks(run, BUILTIN_ROLES, block([extraTask({ key: 'task-a', dependsOn: ['task-b'] }), extraTask({ key: 'task-b', dependsOn: ['task-a'] })]))
  assert.ok(hasError(cycle.errors, 'dependency cycle'), 'cycle rejected: ' + cycle.errors.join(' | '))
  const noDeps = planFollowUpTasks(run, BUILTIN_ROLES, block([extraTask({ dependsOn: ['missing-key'] })]))
  assert.ok(hasError(noDeps.errors, 'unknown task missing-key'))
  const many = planFollowUpTasks(run, BUILTIN_ROLES, block(Array.from({ length: 9 }, (_, i) => extraTask({ key: 'extra-' + String(i) }))))
  assert.ok(hasError(many.errors, 'too many follow-up tasks'))
  const tiny = { ...run, limits: { ...run.limits, maxTasksPerRun: 6 } }
  const capped = planFollowUpTasks(tiny, BUILTIN_ROLES, block([extraTask()]))
  assert.ok(hasError(capped.errors, 'exceed maxTasksPerRun'))
})

await test('follow-up defaults: backend gets backend scopes, tester gets test scopes, root-cause is read-only, globs are rejected', () => {
  const run = codingRun()
  const backend = planFollowUpTasks(run, BUILTIN_ROLES, block([extraTask({ key: 'extra-backend', roleId: 'backend-dev', stage: 'implementation', writeScopes: undefined, dependsOn: ['plan'] })]))
  assert.deepEqual(backend.errors, [])
  assert.ok(backend.seeds[0]?.writeScopes.some(scope => scope.startsWith('server/')), 'default backend scope: ' + (backend.seeds[0]?.writeScopes ?? []).join(','))
  assert.equal(backend.seeds[0]?.producesCode, true)
  const rootCause = planFollowUpTasks(run, BUILTIN_ROLES, block([extraTask({ key: 'extra-diag', roleId: 'backend-dev', stage: 'rootcause', writeScopes: undefined, dependsOn: ['impl-backend'] })]))
  assert.deepEqual(rootCause.errors, [])
  assert.deepEqual(rootCause.seeds[0]?.writeScopes, [], 'root-cause default is read-only')
  assert.equal(rootCause.seeds[0]?.producesCode, undefined)
  const glob = planFollowUpTasks(run, BUILTIN_ROLES, block([extraTask({ writeScopes: ['**/*.test.*'] })]))
  assert.ok(hasError(glob.errors, 'outside the competence'), 'glob scopes must be explicit dirs from the role domain: ' + glob.errors.join(' | '))
})

await test('applyLeadFollowUps: emits task.added with the new task id and persists once', async () => {
  const run = codingRun()
  const plan = teamleadTask(run)
  const rec = recorder()
  const applied = await applyLeadFollowUps(deps(run, plan, rec))
  assert.equal(applied, true)
  assert.equal(rec.persisted, 1)
  const added = run.tasks.find(task => task.key === 'extra-e2e')
  assert.ok(added)
  assert.equal(rec.events.length, 1)
  assert.equal(rec.events[0]?.type, 'task.added')
  assert.equal(rec.events[0]?.taskId, added.id)
  assert.match(rec.events[0]?.message ?? '', /Teamlead plan added tester task extra-e2e \(testing\)/)
  assert.equal(rec.events[0]?.data?.['from'], 'plan')
  assert.equal(rec.events[0]?.data?.['stage'], 'testing')
})

await test('applyLeadFollowUps: rejected batches emit task.add_rejected and append nothing; no block means no-op', async () => {
  const badRun = codingRun()
  const badPlan = teamleadTask(badRun)
  badPlan.artifact = { summary: 'bad', content: block([extraTask({ roleId: 'solution-architect', stage: 'implementation' })]) }
  const badRec = recorder()
  assert.equal(await applyLeadFollowUps(deps(badRun, badPlan, badRec)), true)
  assert.equal(badRun.tasks.length, 6, 'nothing appended on a rejected batch')
  assert.equal(badRec.events[0]?.type, 'task.add_rejected')
  assert.match(badRec.events[0]?.message ?? '', /follow-up tasks rejected/)
  assert.equal(badRec.persisted, 1)
  const noBlockRun = codingRun()
  const noBlockPlan = teamleadTask(noBlockRun)
  noBlockPlan.artifact = { summary: 'No gaps', content: 'All good; no follow-ups needed.' }
  const noRec = recorder()
  assert.equal(await applyLeadFollowUps(deps(noBlockRun, noBlockPlan, noRec)), false)
  assert.equal(noRec.events.length, 0)
  assert.equal(noRec.persisted, 0)
})

await test('applyLeadFollowUps: only teamlead planning/lead_review tasks can add tasks; lead-review follow-ups run after the review', async () => {
  const run = codingRun()
  const developer = taskByKey(run, 'impl-backend')
  developer.status = 'done'
  developer.artifact = { summary: 'impl', content: block([extraTask()]) }
  const rec = recorder()
  assert.equal(await applyLeadFollowUps(deps(run, developer, rec)), false, 'developer artifacts cannot add tasks')
  assert.equal(run.tasks.length, 6)
  const leadReview = taskByKey(run, 'lead-review')
  leadReview.status = 'done'
  leadReview.artifact = { summary: 'review', content: block([extraTask({ key: 'follow-up-after-review', dependsOn: ['lead-review'] }), extraTask({ key: 'follow-up-later', roleId: 'backend-dev', stage: 'implementation', dependsOn: ['follow-up-after-review'], writeScopes: ['server/'] })]) }
  const rec2 = recorder()
  assert.equal(await applyLeadFollowUps(deps(run, leadReview, rec2)), true)
  assert.equal(rec2.events.length, 2)
  assert.equal(rec2.events[0]?.data?.['from'], 'lead-review')
  const first = run.tasks.find(task => task.key === 'follow-up-after-review')
  const second = run.tasks.find(task => task.key === 'follow-up-later')
  assert.equal(first?.status, 'ready', 'depends on completed lead-review')
  assert.equal(second?.status, 'backlog', 'depends on the new follow-up task')
  assert.equal(second?.dependsOn[0], first?.id)
})

// Keep DEFAULT_DEMO_REQUEST referenced for parity with the other chain tests.
assert.ok(DEFAULT_DEMO_REQUEST.length > 0)
