/** Expert follow-ups end-to-end: host apply (Jev/heuristic), backlog/lead deps, skips/rejects/limits, prompts, real Jev transport. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BUILTIN_PLAYBOOKS } from '../src/core/playbooks-catalog.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import { createRun, expandPlaybook, findRunnableTasks, getPlaybook, heuristicRoute, promoteReadyTasks } from '../src/core/index.ts'
import { buildFollowUpJevPayload } from '../src/core/followup-jev.ts'
import { planFollowUpRequests } from '../src/core/followup-requests.ts'
import { applyLeadFollowUps } from '../src/host/lead-additions.ts'
import { applyTaskFollowUps } from '../src/host/task-followups.ts'
import { JevClient } from '../src/host/jev-client.ts'
import type { JevAnswers, JevRequestPayload, Run, Task } from '../src/core/types.ts'

const catalog = { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills: [] as never[] }
const LIMITS = { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 20, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 }

function codingRun(): Run {
  const playbook = getPlaybook('coding')
  if (playbook === undefined) throw new Error('missing coding playbook')
  const request = 'Implement a rate limiter for the public API'
  const route = heuristicRoute(request, catalog, { playbookId: 'coding' })
  return createRun({ id: 'run-followup-host', request, mode: 'demo', demo: true, playbook, routing: route, tasks: expandPlaybook(playbook, route, request), limits: LIMITS })
}

function taskOf(run: Run, key: string): Task {
  const found = run.tasks.find(task => task.key === key)
  if (found === undefined) throw new Error('missing task ' + key)
  return found
}

function block(requests: unknown[]): string {
  return 'Artifact.\n\n' + '\u0060\u0060\u0060json\n' + JSON.stringify({ followUpRequests: requests }) + '\n\u0060\u0060\u0060'
}

function fixRequest(title = 'Fix rate limit reset boundary'): Record<string, unknown> {
  return { kind: 'fix', title, description: 'The limiter resets too early; fix the window boundary.', reason: 'QA saw requests pass after reset.', targetRoleId: 'backend-dev', scope: 'server/' }
}

function testRequest(kind = 'testing'): Record<string, unknown> {
  return { kind, title: 'Add regression for reset boundary', description: 'Verify the fix after QA found the defect.' }
}

interface Rec {
  events: { type: string; message: string; taskId?: string; data?: Record<string, unknown> }[]
  persisted: number
}

function recorder(): Rec {
  return { events: [], persisted: 0 }
}

function fakeJev(decide: (payload: JevRequestPayload) => { ok: boolean; answers?: JevAnswers; error?: string }): JevClient {
  return { decidePayload: (payload: JevRequestPayload) => Promise.resolve(decide(payload)) } as unknown as JevClient
}

function apply(run: Run, task: Task, rec: Rec, jev?: JevClient): Promise<boolean> {
  const content = task.artifact?.content ?? ''
  task.status = 'done'
  task.artifact = { summary: 'Artifact', content }
  return applyTaskFollowUps({
    run, task, roles: BUILTIN_ROLES, ...(jev !== undefined ? { jev } : {}), now: '2026-12-21T12:00:00.000Z',
    emit: (type, message, taskId, data) => { rec.events.push({ type, message, ...(taskId !== undefined ? { taskId } : {}), ...(data !== undefined ? { data } : {}) }) },
    persist: () => { rec.persisted += 1; return Promise.resolve() },
  })
}

function newTasks(run: Run): Task[] {
  return run.tasks.filter(task => task.key.startsWith('fu-'))
}

await test('tester→developer: a QA artifact files a fix; task lands in backlog/ready with review, provenance and a follow-up event', async () => {
  const run = codingRun()
  const tests = taskOf(run, 'tests')
  tests.artifact = { summary: 'QA report', content: block([fixRequest()]) }
  const rec = recorder()
  assert.equal(await apply(run, tests, rec), true)
  const added = newTasks(run)
  assert.equal(added.length, 1)
  const task = added[0]
  assert.ok(task !== undefined)
  assert.equal(task.roleId, 'backend-dev')
  assert.equal(task.stage, 'fix')
  assert.deepEqual(task.dependsOn, [tests.id])
  assert.equal(task.status, 'ready')
  assert.match(task.description, /Requested by tests \(tester, testing\) via followUpRequests; routed by heuristic to backend-dev:fix\./)
  assert.equal(task.review.required, true)
  assert.equal(task.producesCode, true)
  const addedEvent = rec.events.find(event => event.type === 'task.added')
  assert.equal(addedEvent?.data?.['followup'], true)
  assert.equal(addedEvent?.data?.['routedBy'], 'heuristic')
  assert.equal(addedEvent?.data?.['from'], 'tests')
  assert.equal(addedEvent?.data?.['kind'], 'fix')
  assert.ok(rec.persisted >= 1)
})

await test('tester→developer follow-up: lead-review depends on it and the scheduler unlocks lead-review only after it completes', async () => {
  const run = codingRun()
  const tests = taskOf(run, 'tests')
  tests.artifact = { summary: 'QA report', content: block([fixRequest()]) }
  assert.equal(await apply(run, tests, recorder()), true)
  const task = newTasks(run)[0]
  assert.ok(task !== undefined)
  const lead = taskOf(run, 'lead-review')
  assert.ok(lead.dependsOn.includes(task.id), 'lead-review depends on the new follow-up')
  assert.equal(lead.status, 'backlog')
  assert.equal(findRunnableTasks(run).some(candidate => candidate.id === lead.id), false)
  assert.equal(findRunnableTasks(run).some(candidate => candidate.id === task.id), true)
  task.status = 'done'
  promoteReadyTasks(run, '2026-12-21T12:01:00.000Z')
  assert.equal(lead.status, 'ready', 'lead-review unlocks only after the follow-up completes')
})

await test('developer→QA: after QA ran, a developer request creates a regression task; while QA is still open it is skipped as duplicate', async () => {
  const run = codingRun()
  const tests = taskOf(run, 'tests')
  tests.status = 'done'
  const impl = taskOf(run, 'impl-backend')
  impl.artifact = { summary: 'Fix', content: block([testRequest('testing')]) }
  const rec = recorder()
  assert.equal(await apply(run, impl, rec), true)
  const added = newTasks(run)
  assert.equal(added.length, 1)
  assert.equal(added[0]?.roleId, 'tester')
  assert.equal(added[0]?.stage, 'regression')
  assert.deepEqual(added[0]?.dependsOn, [impl.id])
  const openRun = codingRun()
  const openTests = taskOf(openRun, 'tests')
  openTests.status = 'in_review'
  const openImpl = taskOf(openRun, 'impl-backend')
  openImpl.artifact = { summary: 'Impl', content: block([testRequest('testing')]) }
  const openRec = recorder()
  assert.equal(await apply(openRun, openImpl, openRec, fakeJev(() => ({ ok: true, answers: {} }))), true)
  assert.equal(newTasks(openRun).length, 0)
  const skip = openRec.events.find(event => event.type === 'task.followup_skipped')
  assert.ok(skip !== undefined)
  assert.match(skip.message, /already covered by open task tests/)
})

await test('developer→architect: an unsure developer gets an architecture task; lead-review waits for it', async () => {
  const run = codingRun()
  const impl = taskOf(run, 'impl-backend')
  impl.artifact = { summary: 'Impl', content: block([{ kind: 'architecture', title: 'Decide limiter storage', description: 'Unsure whether to use memory or Redis.', scope: 'docs/adr/' }]) }
  const rec = recorder()
  assert.equal(await apply(run, impl, rec), true)
  const arch = newTasks(run)[0]
  assert.equal(arch?.roleId, 'solution-architect')
  assert.equal(arch?.stage, 'architecture')
  assert.notEqual(arch?.producesCode, true)
  assert.ok(taskOf(run, 'lead-review').dependsOn.includes(arch?.id ?? ''))
})

await test('Jev owner routing: Jev can assign a tester fix request to frontend-dev:fix instead of the heuristic backend owner', async () => {
  const run = codingRun()
  const tests = taskOf(run, 'tests')
  tests.status = 'done'
  tests.artifact = { summary: 'QA', content: block([fixRequest()]) }
  const rec = recorder()
  const jev = fakeJev(() => ({ ok: true, answers: { fu_0_create: { choice: 'create', confidence: 0.9 }, fu_0_owner: { choice: 'frontend-dev:fix', confidence: 0.85 } } }))
  assert.equal(await apply(run, tests, rec, jev), true)
  const added = newTasks(run)[0]
  assert.equal(added?.roleId, 'frontend-dev')
  assert.equal(added?.stage, 'fix')
  const event = rec.events.find(item => item.type === 'task.added')
  assert.equal(event?.data?.['routedBy'], 'jev')
  assert.match(event?.message ?? '', /Follow-up \(Jev\)/)
})

await test('Jev skip and unavailable fallback: skip creates nothing; an error falls back to heuristic and emits a route-fallback event', async () => {
  const run = codingRun()
  const tests = taskOf(run, 'tests')
  tests.status = 'done'
  tests.artifact = { summary: 'QA', content: block([fixRequest()]) }
  const rec = recorder()
  const skipJev = fakeJev(() => ({ ok: true, answers: { fu_0_create: { choice: 'skip', confidence: 0.95 } } }))
  assert.equal(await apply(run, tests, rec, skipJev), true)
  assert.equal(newTasks(run).length, 0)
  const skipped = rec.events.find(event => event.type === 'task.followup_skipped')
  assert.equal(skipped?.data?.['reason'], 'Jev chose skip')
  const fallbackRun = codingRun()
  const fallbackTests = taskOf(fallbackRun, 'tests')
  fallbackTests.status = 'done'
  fallbackTests.artifact = { summary: 'QA', content: block([fixRequest()]) }
  const fallbackRec = recorder()
  const brokenJev = fakeJev(() => ({ ok: false, error: 'timeout' }))
  assert.equal(await apply(fallbackRun, fallbackTests, fallbackRec, brokenJev), true)
  assert.equal(newTasks(fallbackRun).length, 1, 'heuristic fallback still creates the follow-up')
  const fallbackEvent = fallbackRec.events.find(event => event.type === 'task.followup_route_fallback')
  assert.match(fallbackEvent?.message ?? '', /Jev follow-up routing unavailable \(timeout\); heuristic routing used/)
  assert.equal(fallbackRec.events.find(event => event.type === 'task.added')?.data?.['routedBy'], 'heuristic')
})

await test('invalid/broken artifacts are rejected without blocking the run; malformed JSON, unknown kind and too many requests append nothing', async () => {
  const run = codingRun()
  const tests = taskOf(run, 'tests')
  tests.artifact = { summary: 'QA', content: '\u0060\u0060\u0060json\n{"followUpRequests":[not json]}\n\u0060\u0060\u0060' }
  const rec = recorder()
  assert.equal(await apply(run, tests, rec), true)
  assert.equal(newTasks(run).length, 0)
  assert.equal(run.status, 'running', 'rejection does not block the run')
  const rejected = rec.events.find(event => event.type === 'task.add_rejected')
  assert.match(rejected?.message ?? '', /Follow-up requests from tests rejected/)
  assert.ok((rejected?.data?.['errors'] as string[] | undefined)?.some(error => error.includes('JSON is invalid')))
  const run2 = codingRun()
  const tests2 = taskOf(run2, 'tests')
  tests2.artifact = { summary: 'QA', content: block([{ kind: 'deploy', title: 'X', description: 'Y' }, { kind: 'fix', title: 'T', description: 'D' }, { kind: 'fix', title: 'T2', description: 'D2' }, { kind: 'fix', title: 'T3', description: 'D3' }, { kind: 'fix', title: 'T4', description: 'D4' }]) }
  const rec2 = recorder()
  assert.equal(await apply(run2, tests2, rec2, fakeJev(() => ({ ok: false, error: 'jev-disabled' }))), true)
  assert.equal(newTasks(run2).length, 0)
  assert.ok(rec2.events.some(event => event.type === 'task.add_rejected'))
})

await test('no block/no artifact is a no-op; teamlead wrapper still handles followUpTasks and experts cannot use the teamlead block', async () => {
  const run = codingRun()
  const impl = taskOf(run, 'impl-backend')
  impl.artifact = { summary: 'Impl', content: 'No follow-ups needed.' }
  const rec = recorder()
  assert.equal(await apply(run, impl, rec), false)
  assert.equal(rec.persisted, 0)
  const leadRun = codingRun()
  const plan = taskOf(leadRun, 'plan')
  plan.status = 'done'
  plan.artifact = { summary: 'Plan', content: 'Plan.\n\n' + '\u0060\u0060\u0060json\n' + JSON.stringify({ followUpTasks: [{ key: 'extra-e2e', title: 'Add E2E test', description: 'QA E2E', roleId: 'tester', stage: 'testing', dependsOn: ['lead-review'], writeScopes: ['test/'], acceptanceCriteria: ['Evidence recorded'] }] }) + '\n\u0060\u0060\u0060' }
  const leadRec = recorder()
  assert.equal(await applyTaskFollowUps({ run: leadRun, task: plan, roles: BUILTIN_ROLES, now: '2026-12-21T12:00:00.000Z', emit: (type, message, taskId, data) => { leadRec.events.push({ type, message, ...(taskId !== undefined ? { taskId } : {}), ...(data !== undefined ? { data } : {}) }) }, persist: () => { leadRec.persisted += 1; return Promise.resolve() } }), true)
  assert.ok(leadRun.tasks.some(task => task.key === 'extra-e2e'), 'teamlead followUpTasks still append')
  assert.equal(leadRec.events.find(event => event.type === 'task.added')?.data?.['followup'], undefined, 'teamlead additions keep the legacy event shape')
  const devRun = codingRun()
  const dev = taskOf(devRun, 'impl-backend')
  dev.status = 'done'
  dev.artifact = { summary: 'Impl', content: '\u0060\u0060\u0060json\n{"followUpTasks":[{"key":"extra-e2e","title":"X","description":"Y","roleId":"tester","stage":"testing","dependsOn":["lead-review"],"writeScopes":["test/"],"acceptanceCriteria":["C"]}]}\n\u0060\u0060\u0060' }
  const devRec = recorder()
  assert.equal(await applyLeadFollowUps({ run: devRun, task: dev, roles: BUILTIN_ROLES, now: '2026-12-21T12:00:00.000Z', emit: (type, message, taskId, data) => { devRec.events.push({ type, message, ...(taskId !== undefined ? { taskId } : {}), ...(data !== undefined ? { data } : {}) }) }, persist: () => { devRec.persisted += 1; return Promise.resolve() } }), false)
  assert.equal(newTasks(devRun).length, 0)
})

await test('per-run limit: after 12 expert follow-ups, further requests are skipped with a limit reason', async () => {
  const run = codingRun()
  const tests = taskOf(run, 'tests')
  tests.status = 'done'
  for (let index = 0; index < 12; index += 1) {
    run.events.push({ id: 'ev-fu-' + String(index), at: '2026-12-21T11:00:00.000Z', type: 'task.added', message: 'Follow-up', data: { followup: true } } as never)
  }
  tests.artifact = { summary: 'QA', content: block([fixRequest()]) }
  const rec = recorder()
  assert.equal(await apply(run, tests, rec), true)
  assert.equal(newTasks(run).length, 0)
  const skipped = rec.events.find(event => event.type === 'task.followup_skipped')
  assert.match(skipped?.message ?? '', /follow-up limit 12 per run reached/)
})

await test('prompts: expert tasks include the followUpRequests contract + criterion; lead-review keeps followUpTasks and audits expert follow-ups', () => {
  const run = codingRun()
  for (const key of ['impl-backend', 'tests', 'architecture']) {
    assert.match(taskOf(run, key).description, /followUpRequests/, key + ' description')
    assert.match(taskOf(run, key).description, /Jev decides for each request/, key + ' Jev contract')
    assert.ok(taskOf(run, key).acceptanceCriteria.some(criterion => criterion.includes('followUpRequests')), key + ' criterion')
  }
  assert.doesNotMatch(taskOf(run, 'plan').description, /FOLLOW_UP|followUpRequests\b/, 'teamlead plan keeps only followUpTasks')
  assert.match(taskOf(run, 'plan').description, /followUpTasks/)
  assert.match(taskOf(run, 'lead-review').description, /followUpTasks/)
  assert.ok(taskOf(run, 'lead-review').acceptanceCriteria.some(criterion => criterion.includes('Expert follow-up requests (followUpRequests)')))
})

await test('JevClient.decidePayload: a custom follow-up payload is posted as /decide questions and normalized into typed answers', async () => {
  const run = codingRun()
  const tests = taskOf(run, 'tests')
  tests.status = 'done'
  const planned = planFollowUpRequests(run, BUILTIN_ROLES, block([fixRequest()]), tests)
  const proposal = planned.proposals[0]
  assert.ok(proposal !== undefined)
  const payload = buildFollowUpJevPayload(run, tests, [proposal])
  const calls: { state: string; questions: Record<string, unknown>[] }[] = []
  const jsonResponse = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
  const fetchImpl: typeof fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.endsWith('/health')) return Promise.resolve(jsonResponse({ ok: true, ready: true, model: 'JEV-9B-CoreML', bucket: 256, compute: 'gpu' }))
    if (url.endsWith('/decide')) {
      const sent = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as { state: string; questions: Record<string, unknown>[] }
      calls.push(sent)
      return Promise.resolve(jsonResponse({ ok: true, decisions: [
        { options: ['create', 'skip'], probabilities: [0.92, 0.08], choice: 'create' },
        { options: ['backend-dev:fix', 'frontend-dev:fix'], probabilities: [0.2, 0.8], choice: 'frontend-dev:fix' },
      ] }))
    }
    return Promise.resolve(new Response('not found', { status: 404 }))
  }
  const client = new JevClient({
    config: () => ({ enabled: true, mode: 'auto', baseUrl: 'http://jev.test', systemOnePath: '/v1/systemone', model: 'JEV-9B-CoreML', apiKeyEnv: '', timeoutMs: 5000, confidenceThreshold: 0.7 }),
    fetchImpl,
  })
  const attempt = await client.decidePayload(payload)
  assert.equal(attempt.ok, true, attempt.error)
  assert.equal(attempt.mode, 'decide')
  assert.equal(attempt.answers?.['fu_0_create']?.choice, 'create')
  assert.equal(attempt.answers?.['fu_0_owner']?.choice, 'frontend-dev:fix')
  assert.equal(calls.length, 1)
  assert.equal(calls[0]?.questions.length, 2)
  assert.equal(calls[0]?.questions[0]?.['kind'], 'choice')
})
