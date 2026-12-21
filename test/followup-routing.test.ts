/** Expert follow-up requests: parse/validate, heuristic owners, dedupe, task items, Jev payload/answer routing. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BUILTIN_PLAYBOOKS } from '../src/core/playbooks-catalog.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import { createRun, expandPlaybook, getPlaybook, heuristicRoute } from '../src/core/index.ts'
import { buildFollowUpJevPayload, routeFollowUpAnswers } from '../src/core/followup-jev.ts'
import { buildFollowUpTaskItem, duplicateForOwner } from '../src/core/followup-owners.ts'
import { parseFollowUpRequests, planFollowUpRequests, type FollowUpRequest } from '../src/core/followup-requests.ts'
import type { Run, Task } from '../src/core/types.ts'

const catalog = { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills: [] as never[] }
const LIMITS = { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 20, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 }

function runOf(): Run {
  const playbook = getPlaybook('coding')
  if (playbook === undefined) throw new Error('missing coding playbook')
  const request = 'Implement a rate limiter for the public API'
  return createRun({ id: 'run-followup', request, mode: 'demo', demo: true, playbook, routing: heuristicRoute(request, catalog, { playbookId: 'coding' }), tasks: expandPlaybook(playbook, heuristicRoute(request, catalog, { playbookId: 'coding' }), request), limits: LIMITS })
}

function taskOf(run: Run, key: string): Task {
  const found = run.tasks.find(task => task.key === key)
  if (found === undefined) throw new Error('missing task ' + key)
  return found
}

function block(requests: unknown[]): string {
  return 'Artifact.\n\n' + '\u0060\u0060\u0060json\n' + JSON.stringify({ followUpRequests: requests }) + '\n\u0060\u0060\u0060'
}

function request(overrides: Partial<FollowUpRequest> = {}): FollowUpRequest {
  return { kind: 'fix', title: 'Fix rate limit reset boundary', description: 'The limiter resets too early; fix the window boundary.', reason: 'QA saw requests pass after reset.', targetRoleId: 'backend-dev', scope: 'server/', ...overrides }
}

function done(run: Run, key: string): Task {
  const task = taskOf(run, key)
  task.status = 'done'
  return task
}

await test('parseFollowUpRequests: reads the last fenced block, ignores unfenced/unrelated JSON and reports invalid shapes', () => {
  assert.equal(parseFollowUpRequests('no block').present, false)
  assert.equal(parseFollowUpRequests('{"followUpRequests":[{"kind":"fix"}]}').present, false, 'unfenced JSON is ignored')
  const parsed = parseFollowUpRequests(block([request()]) + '\n' + '\u0060\u0060\u0060json\n{"followUpRequests":[{"kind":"test","title":"Add QA","description":"Verify the limiter"}]}\n\u0060\u0060\u0060')
  assert.equal(parsed.present, true)
  assert.equal(parsed.raw.length, 1)
  assert.equal(parsed.errors.length, 0)
  assert.match(parseFollowUpRequests('\u0060\u0060\u0060json\n{"followUpRequests":[not json]}\n\u0060\u0060\u0060').errors[0] ?? '', /JSON is invalid/)
  assert.match(parseFollowUpRequests('\u0060\u0060\u0060json\n{"followUpRequests":{}}\n\u0060\u0060\u0060').errors[0] ?? '', /must be an array/)
  const tooMany = parseFollowUpRequests(block(Array.from({ length: 5 }, (_, index) => request({ title: 'Task ' + String(index) }))))
  assert.match(tooMany.errors[0] ?? '', /too many follow-up requests/)
})

await test('planFollowUpRequests: validates fields, kinds, scopes, dependencies and target hints', () => {
  const run = runOf()
  const tests = taskOf(run, 'tests')
  const badKind = planFollowUpRequests(run, BUILTIN_ROLES, block([{ kind: 'deploy', title: 'X', description: 'Y' }]), tests)
  assert.match(badKind.errors[0] ?? '', /kind must be one of/)
  const missing = planFollowUpRequests(run, BUILTIN_ROLES, block([{ kind: 'fix' }]), tests)
  assert.ok(missing.errors.some(error => error.includes('title is required')))
  const badScope = planFollowUpRequests(run, BUILTIN_ROLES, block([{ ...request(), scope: '/etc' }]), tests)
  assert.ok(badScope.errors.some(error => error.includes('scope must be a relative path')))
  const badDeps = planFollowUpRequests(run, BUILTIN_ROLES, block([{ ...request(), dependsOn: ['missing-task'] }]), tests)
  assert.ok(badDeps.errors.some(error => error.includes('not an existing task')))
  const ok = planFollowUpRequests(run, BUILTIN_ROLES, block([{ ...request(), kind: 'test', targetRoleId: undefined, scope: undefined, dependsOn: undefined }]), tests)
  assert.equal(ok.errors.length, 0)
  assert.equal(ok.proposals[0]?.request.kind, 'testing', 'test alias normalizes to testing')
})

await test('heuristic owners: tester→developer fix and developer→QA (testing or regression)', () => {
  const run = runOf()
  const tests = done(run, 'tests')
  const fix = planFollowUpRequests(run, BUILTIN_ROLES, block([request()]), tests)
  assert.equal(fix.proposals[0]?.heuristic.roleId, 'backend-dev')
  assert.equal(fix.proposals[0]?.heuristic.stage, 'fix')
  assert.deepEqual(fix.proposals[0]?.dependsOn, ['tests'])
  assert.deepEqual(fix.proposals[0]?.options.map(option => option.roleId + ':' + option.stage), ['backend-dev:fix', 'frontend-dev:fix'])
  const impl = done(run, 'impl-backend')
  const regression = planFollowUpRequests(run, BUILTIN_ROLES, block([{ kind: 'testing', title: 'Add regression for reset boundary', description: 'Verify the fix after QA found the defect.' }]), impl)
  assert.equal(regression.proposals[0]?.heuristic.roleId, 'tester')
  assert.equal(regression.proposals[0]?.heuristic.stage, 'regression', 'QA already ran: a new test task becomes regression')
  const fresh = runOf()
  fresh.tasks = fresh.tasks.filter(task => task.key !== 'tests' && task.key !== 'lead-review')
  const testing = planFollowUpRequests(fresh, BUILTIN_ROLES, block([{ kind: 'testing', title: 'Add QA coverage for limiter', description: 'No QA task exists yet.' }]), taskOf(fresh, 'impl-backend'))
  assert.equal(testing.proposals[0]?.heuristic.stage, 'testing')
})

await test('heuristic owners: developer→architect, frontend hint, target spoof fallback', () => {
  const run = runOf()
  const tests = done(run, 'tests')
  const impl = done(run, 'impl-backend')
  const architecture = planFollowUpRequests(run, BUILTIN_ROLES, block([{ kind: 'architecture', title: 'Decide limiter storage', description: 'Unsure whether to use memory or Redis.', targetRoleId: undefined, scope: undefined }]), impl)
  assert.equal(architecture.proposals[0]?.heuristic.roleId, 'solution-architect')
  assert.equal(architecture.proposals[0]?.heuristic.stage, 'architecture')
  const frontend = planFollowUpRequests(run, BUILTIN_ROLES, block([{ ...request(), targetRoleId: 'frontend-dev', scope: 'src/client/' }]), tests)
  assert.equal(frontend.proposals[0]?.heuristic.roleId, 'frontend-dev')
  const spoof = planFollowUpRequests(run, BUILTIN_ROLES, block([{ ...request(), targetRoleId: 'teamlead' }]), tests)
  assert.equal(spoof.errors.length, 0)
  assert.equal(spoof.proposals[0]?.heuristic.roleId, 'backend-dev', 'unknown target hint falls back to a competent owner')
})

await test('dedupe: open QA task covers testing/regression; done QA allows regression; similar titles and same-batch requests are dropped', () => {
  const run = runOf()
  const tests = taskOf(run, 'tests')
  tests.status = 'in_review'
  const openQa = planFollowUpRequests(run, BUILTIN_ROLES, block([{ kind: 'testing', title: 'Add QA coverage for limiter', description: 'Verify.' }]), done(run, 'impl-backend'))
  assert.equal(openQa.proposals.length, 0)
  assert.equal(openQa.duplicates[0]?.duplicateOf, 'tests')
  const similarOpen = duplicateForOwner(run, request({ title: 'Fix rate limit reset boundary bug' }), { roleId: 'backend-dev', stage: 'fix' }, tests.id)
  assert.equal(similarOpen, undefined)
  const openDev = runOf()
  const devTask = done(openDev, 'impl-backend')
  devTask.title = 'Fix rate limit reset boundary'
  devTask.status = 'in_progress'
  assert.equal(duplicateForOwner(openDev, request(), { roleId: 'backend-dev', stage: 'fix' }, tests.id), 'impl-backend')
  const batchRun = runOf()
  const batch = planFollowUpRequests(batchRun, BUILTIN_ROLES, block([request(), request({ title: 'Fix rate limit reset boundary in the window' }), request({ title: 'Add audit log for blocked requests', scope: 'server/audit/' })]), done(batchRun, 'tests'))
  assert.equal(batch.proposals.length, 2, 'duplicate titles collapse; distinct fix stays')
  assert.equal(batch.duplicates[0]?.duplicateOf.startsWith('batch:'), true)
  assert.equal(batch.proposals[1]?.request.title, 'Add audit log for blocked requests')
})

await test('buildFollowUpTaskItem: key, scopes, criteria, provenance and unique keys', () => {
  const run = runOf()
  const tests = done(run, 'tests')
  const planned = planFollowUpRequests(run, BUILTIN_ROLES, block([request(), request({ title: 'Handle burst requests above quota', targetRoleId: undefined, scope: undefined })]), tests)
  const used = new Set(run.tasks.map(task => task.key))
  const first = planned.proposals[0]
  const second = planned.proposals[1]
  assert.ok(first !== undefined && second !== undefined)
  const item = buildFollowUpTaskItem({ run, sourceTask: tests, proposal: first, owner: first.heuristic, routedBy: 'heuristic', usedKeys: used })
  assert.match(item.key, /^fu-fix-backend-/)
  assert.equal(item.roleId, 'backend-dev')
  assert.equal(item.stage, 'fix')
  assert.deepEqual(item.dependsOn, ['tests'])
  assert.ok(item.writeScopes.includes('server/') && item.writeScopes.every(scope => !scope.startsWith('/')))
  assert.equal(item.producesCode, true)
  assert.ok(item.acceptanceCriteria.length >= 2)
  assert.match(item.description, /Requested by tests \(tester, testing\) via followUpRequests; routed by heuristic to backend-dev:fix\./)
  assert.match(item.description, /Why: QA saw requests pass after reset\./)
  used.add(item.key)
  const item2 = buildFollowUpTaskItem({ run, sourceTask: tests, proposal: second, owner: second.heuristic, routedBy: 'jev', usedKeys: used })
  assert.notEqual(item2.key, item.key)
})

await test('buildFollowUpTaskItem: architecture item keeps scope hint and producesCode=false', () => {
  const run = runOf()
  const used = new Set(run.tasks.map(task => task.key))
  const impl = done(run, 'impl-backend')
  const architecture = planFollowUpRequests(run, BUILTIN_ROLES, block([{ kind: 'architecture', title: 'Decide limiter storage', description: 'ADR needed', scope: 'docs/adr/' }]), impl)
  const archProposal = architecture.proposals[0]
  assert.ok(archProposal !== undefined)
  const archItem = buildFollowUpTaskItem({ run, sourceTask: impl, proposal: archProposal, owner: archProposal.heuristic, routedBy: 'jev', usedKeys: used })
  assert.equal(archItem.producesCode, false)
  assert.ok(archItem.writeScopes.includes('docs/adr/'), 'scope hint respected for architecture')
})

await test('Jev payload: create/skip and owner role:stage questions per proposal with a bounded state', () => {
  const run = runOf()
  const tests = done(run, 'tests')
  const planned = planFollowUpRequests(run, BUILTIN_ROLES, block([request()]), tests)
  const proposal = planned.proposals[0]
  assert.ok(proposal !== undefined)
  const payload = buildFollowUpJevPayload(run, tests, [proposal])
  assert.equal(payload.questions.length, 2)
  assert.equal(payload.questions[0]?.id, 'fu_0_create')
  assert.deepEqual(payload.questions[0]?.choices, ['create', 'skip'])
  assert.equal(payload.questions[1]?.id, 'fu_0_owner')
  assert.deepEqual(payload.questions[1]?.choices, ['backend-dev:fix', 'frontend-dev:fix'])
  assert.ok((payload.questions[0]?.prompt ?? '').length > 10)
  assert.equal(typeof payload.state['request'], 'string')
  assert.ok((payload.state['request'] as string).length <= 120)
  assert.deepEqual(payload.state['heuristicHint'], { playbookId: 'coding', reviewDepth: 'strict' })
})

await test('routeFollowUpAnswers: Jev overrides owner, skips with confidence, falls back on invalid/absent answers', () => {
  const run = runOf()
  const tests = done(run, 'tests')
  const planned = planFollowUpRequests(run, BUILTIN_ROLES, block([request(), request({ title: 'Refactor limiter guard', targetRoleId: undefined, scope: undefined })]), tests)
  const proposals = planned.proposals
  assert.equal(proposals.length, 2)
  const overridden = routeFollowUpAnswers({ fu_0_create: { choice: 'create', confidence: 0.9 }, fu_0_owner: { choice: 'frontend-dev:fix', confidence: 0.8 }, fu_1_create: { choice: 'skip', confidence: 0.9 } }, proposals)
  assert.equal(overridden.usedJev, true)
  assert.equal(overridden.decisions[0]?.owner.roleId, 'frontend-dev')
  assert.equal(overridden.decisions[0]?.routedBy, 'jev')
  assert.equal(overridden.decisions[1]?.create, false)
  assert.equal(overridden.decisions[1]?.reason, 'Jev chose skip')
  const invalid = routeFollowUpAnswers({ fu_0_create: { choice: 'create', confidence: 0.9 }, fu_0_owner: { choice: 'teamlead:planning', confidence: 0.9 }, fu_1_create: { choice: 'skip', confidence: 0.2 } }, proposals)
  assert.equal(invalid.decisions[0]?.owner.roleId, 'backend-dev', 'invalid owner falls back to heuristic')
  assert.equal(invalid.decisions[1]?.create, true, 'low-confidence skip is ignored')
  const absent = routeFollowUpAnswers(undefined, proposals)
  assert.equal(absent.usedJev, false)
  assert.ok(absent.decisions.every(decision => decision.routedBy === 'heuristic' && decision.create))
})
