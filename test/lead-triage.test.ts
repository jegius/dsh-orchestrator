/** Lead triage: stuck tasks ask the teamlead; teamlead decomposes (retry or supersede), dependents continue; boot auto-resume. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildTriageDescription, buildTriageRetryContext, MAX_TRIAGE_ROUNDS, triageAction, triageDependencyPolicy, triageEligible, triageGuidance, triageSourceId, type TriageTaskState } from '../src/core/lead-triage.ts'
import { taskContextBlock } from '../src/core/task-context.ts'
import { eventTone } from '../src/client/model/reviews.ts'
import { applyLeadTriage, finalizeLeadTriage, sanitizeTriageFollowUps } from '../src/host/lead-triage.ts'
import { canRecoverBlockedTask, MAX_TRIAGE_RECOVERY_ROUNDS, recoverBlockedTask } from '../src/host/blocked-recovery.ts'
import { recoverRunsOnBoot } from '../src/host/boot-recovery.ts'
import { applyTaskFollowUps } from '../src/host/task-followups.ts'
import { ensureDelivery } from '../src/host/pr-delivery.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import type { Run, Task } from '../src/core/types.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

const NOW = '2026-12-24T03:00:00.000Z'
const LOOP = 'Execution failed: Loop guard: model exceeded 300 steps in one task'

function block(run: Run, key: string, error: string): Task {
  const task = taskOf(run, key)
  task.status = 'blocked'; task.error = error; task.blockedReason = error
  return task
}

interface Recorder { events: { type: string; message: string; data?: Record<string, unknown> }[]; persisted: () => number; emit: (type: string, message: string, id?: string, data?: Record<string, unknown>) => void; persist: () => Promise<void> }

function rec(): Recorder {
  const events: Recorder['events'] = []
  let count = 0
  return {
    events, persisted: () => count,
    emit: (type, message, _id, data) => { events.push({ type, message, ...(data !== undefined ? { data } : {}) }) },
    persist: () => { count += 1; return Promise.resolve() },
  }
}

function addFollowUp(run: Run, key: string, dependsOn: string[] = []): Task {
  const task: Task = {
    id: 't' + String(run.tasks.length + 1), runId: run.id, key, title: 'Follow-up ' + key, description: 'Do ' + key,
    roleId: 'system-analyst', stage: 'analysis', status: 'backlog', dependsOn, skillIds: [],
    acceptanceCriteria: ['Clarified'], writeScopes: ['docs/analysis/'],
    review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: ['review-core'], maxRevisions: 2 },
    attempts: 0, reviewRound: 0, reviews: [], createdAt: NOW, updatedAt: NOW,
  }
  run.tasks.push(task)
  return task
}

await test('triageEligible: loop guard and reviewer reject ask lead; transient blocks auto-retry first; config/round limits stay blocked', () => {
  const run = codingRun('/tmp/triage-elig')
  const loop = block(run, 'impl-backend', LOOP)
  assert.equal(triageEligible(run, loop), true, 'loop guard asks the lead immediately')
  const push = block(run, 'tests', 'Git push failed: non-fast-forward')
  assert.equal(triageEligible(run, push), false, 'transient push block auto-retries first')
  ;(push as TriageTaskState).autoRetries = 3
  assert.equal(triageEligible(run, push), true, 'exhausted auto-retry budget asks the lead')
  const reject = block(run, 'analysis', 'reviewer rejected the approach/artifact; escalate to the team lead or human')
  assert.equal(triageEligible(run, reject), true)
  assert.equal(triageEligible(run, block(run, 'architecture', 'No reviewer role is available; mandatory review cannot run.')), false)
  ;(loop as TriageTaskState).triageRounds = 2
  assert.equal(triageEligible(run, loop), false, 'max triage rounds stops recursion')
})

await test('applyLeadTriage: creates a teamlead decomposition task, pauses source with deps, emits events', async () => {
  const run = codingRun('/tmp/triage-apply'); const source = block(run, 'impl-backend', LOOP)
  const r = rec()
  const triage = await applyLeadTriage({ run, now: NOW, emit: r.emit, persist: r.persist }, source, LOOP)
  assert.equal(triage.roleId, 'teamlead'); assert.equal(triage.stage, 'lead_review'); assert.equal(triage.status, 'backlog')
  assert.equal(triage.description.startsWith('[lead-triage] source=' + source.id), true)
  assert.equal(triageSourceId(triage), source.id)
  assert.deepEqual(triage.writeScopes, [])
  assert.equal(source.status, 'backlog'); assert.equal(source.error, undefined); assert.equal(source.blockedReason, undefined)
  assert.ok(source.dependsOn.includes(triage.id)); assert.equal((source as TriageTaskState).triageRounds, 1)
  assert.equal((source as TriageTaskState).autoRetries, 0); assert.equal(source.revisionsUsed, 0)
  assert.match(source.retryContext ?? '', /\[lead-triage\] Teamlead triage/)
  assert.equal(r.events.some(e => e.type === 'task.added' && e.data?.['leadTriage'] === true), true)
  assert.equal(r.events.some(e => e.type === 'task.lead_triage'), true)
  assert.equal(r.persisted(), 1)
  assert.match(buildTriageDescription({ run, source, reason: LOOP }), /TRIAGE_ACTION: supersede/)
})

await test('triage follow-up dependencies: safe = done/independent; unsafe = source + downstream; sanitize strips unsafe deps before the lead gate', async () => {
  const run = codingRun('/tmp/triage-deps'); const source = block(run, 'impl-backend', LOOP)
  for (const key of ['plan', 'analysis', 'architecture']) taskOf(run, key).status = 'done'
  const downstream = taskOf(run, 'lead-review'); downstream.status = 'backlog'; downstream.dependsOn = [source.id]
  const r = rec(); const triage = await applyLeadTriage({ run, now: NOW, emit: r.emit, persist: r.persist }, source, LOOP)
  const policy = triageDependencyPolicy(run, source)
  assert.ok(policy.unsafe.includes(source.key)); assert.ok(policy.unsafe.includes('lead-review'))
  assert.ok(policy.safe.includes('architecture'))
  assert.equal(policy.safe.includes('lead-review'), false)
  taskOf(run, 'tests').writeScopes = ['docs/architecture/']
  taskOf(run, 'tests').roleId = 'solution-architect'; taskOf(run, 'tests').stage = 'documentation'
  const blockText = '```json\n' + JSON.stringify({ followUpTasks: [
    { key: 'fix-batch', title: 'Fix batch', description: 'Do batch', roleId: 'backend-dev', stage: 'implementation', dependsOn: [source.key, 'lead-review', 'plan'], writeScopes: ['src/core/'], acceptanceCriteria: ['Fixed'], producesCode: true },
    { key: 'sync-arch-debt-baselines', title: 'Sync arch baselines', description: 'Duplicate open docs handoff', roleId: 'solution-architect', stage: 'documentation', dependsOn: ['plan'], writeScopes: ['docs/architecture/'], acceptanceCriteria: ['Synced'] },
    { key: 'follow-b', title: 'Follow B', description: 'Depends on follow-up A', roleId: 'backend-dev', stage: 'implementation', dependsOn: ['fix-batch', source.key], writeScopes: ['src/host/'], acceptanceCriteria: ['B done'], producesCode: true },
  ] }) + '\n```'
  triage.artifact = { summary: 'Triage', content: 'TRIAGE_ACTION: supersede\nGuidance for source: verify.\n' + blockText }
  assert.equal(sanitizeTriageFollowUps(run, triage), true)
  const content = triage.artifact.content ?? ''
  const cleaned = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(content)?.[1] ?? '{}') as { followUpTasks: { key?: string; dependsOn: string[] }[] }
  assert.deepEqual(cleaned.followUpTasks.map(item => ({ key: item.key, dependsOn: item.dependsOn })), [
    { key: 'fix-batch', dependsOn: ['plan'] },
    { key: 'follow-b', dependsOn: ['fix-batch'] },
  ], 'duplicate open-scope docs follow-up is dropped; implementation chain remains; new-follow-up dep is kept and unsafe source dep stripped')
  assert.match(content, /Guidance for source: verify/)
})

await test('blocked triage with no auto-retry budget recreates triage with a fresh model/round instead of resting blocked', async () => {
  const run = codingRun('/tmp/triage-recreate'); const source = block(run, 'impl-backend', LOOP); const r = rec()
  const triage = await applyLeadTriage({ run, now: NOW, emit: r.emit, persist: r.persist }, source, LOOP)
  const reason = 'Execution failed: stalled: no activity for 184s (last: step 17, tool edit; 108 steps, 6.04M tokens)'
  Object.assign(triage, { status: 'blocked', error: reason, blockedReason: reason, autoRetries: 3, forceFallbackModel: true, attempts: 13 })
  assert.equal(canRecoverBlockedTask(run, triage), true, 'stuck triage is recoverable')
  assert.equal(await recoverBlockedTask({ run, now: NOW, emit: r.emit, persist: r.persist }), true)
  assert.equal(triage.status, 'cancelled')
  const next = run.tasks.find(task => task.key.startsWith('triage-impl-backend-2'))
  assert.ok(next !== undefined, 'a fresh triage task is created')
  assert.equal(next.status, 'backlog'); assert.equal(source.status, 'backlog')
  assert.equal(source.dependsOn.includes(triage.id), false)
  assert.ok(source.dependsOn.includes(next.id), 'source is paused behind the new triage task')
  assert.equal((source as TriageTaskState).triageRounds, 2)
  const recovery = source as TriageTaskState & { triageRecoveryRounds?: number }
  assert.equal(recovery.triageRecoveryRounds, 1)
  assert.equal(next.forceFallbackModel, false, 'old fallback triage alternates to the primary model')
  assert.ok(r.events.some(event => event.type === 'task.triage_failed'))
  assert.ok(r.events.some(event => event.type === 'task.triage_retry' && event.message.includes('recovery round 1/4')))
})

await test('blocked triage after MAX_TRIAGE_RECOVERY_ROUNDS falls back to its source with fresh budgets and no endless triage loop', async () => {
  const run = codingRun('/tmp/triage-fallback'); const source = block(run, 'impl-backend', LOOP); const r = rec()
  const triage = await applyLeadTriage({ run, now: NOW, emit: r.emit, persist: r.persist }, source, LOOP)
  const reason = 'Execution failed: stalled: no activity for 184s (last: step 17, tool edit; 108 steps, 6.04M tokens)'
  Object.assign(triage, { status: 'blocked', error: reason, blockedReason: reason, autoRetries: 3, forceFallbackModel: true, attempts: 13 })
  Object.assign(source, { triageRecoveryRounds: MAX_TRIAGE_RECOVERY_ROUNDS })
  assert.equal(canRecoverBlockedTask(run, triage), true, 'stuck triage is boot-recoverable')
  assert.equal(await recoverBlockedTask({ run, now: NOW, emit: r.emit, persist: r.persist }), true)
  assert.equal(triage.status, 'cancelled')
  assert.equal(source.status, 'ready')
  assert.equal(source.dependsOn.includes(triage.id), false)
  assert.equal((source as TriageTaskState).triageRounds, MAX_TRIAGE_ROUNDS, 'source will not be triaged again in a loop')
  assert.equal((source as TriageTaskState).autoRetries, 0); assert.equal(source.revisionsUsed, 0)
  assert.match(source.retryContext ?? '', /\[triage-fallback\]/)
  assert.ok(r.events.some(event => event.type === 'task.triage_failed'))
  assert.ok(r.events.some(event => event.type === 'task.auto_retry' && event.message.includes('triage fallback')))
  assert.equal(triageEligible(run, source), false)
})

await test('blocked triage with remaining auto-retry budget is retried as triage (no premature source fallback)', async () => {
  const run = codingRun('/tmp/triage-retry-budget'); const source = block(run, 'impl-backend', LOOP); const r = rec()
  const triage = await applyLeadTriage({ run, now: NOW, emit: r.emit, persist: r.persist }, source, LOOP)
  const reason = 'Execution failed: stalled: no activity for 184s (last: step 1, tool bash; 20 steps, 1M tokens)'
  Object.assign(triage, { status: 'blocked', error: reason, blockedReason: reason, autoRetries: 0 })
  assert.equal(await recoverBlockedTask({ run, now: NOW, emit: r.emit, persist: r.persist }), true)
  assert.equal(triage.status, 'ready')
  assert.equal(source.status, 'backlog')
  assert.ok(r.events.some(event => event.type === 'task.auto_retry' && event.message.includes('Auto-retry triage-impl-backend')))
})

await test('finalizeLeadTriage retry: follow-ups run first, source retries with guidance and fresh budgets; follow-ups cannot depend on source', async () => {
  const run = codingRun('/tmp/triage-retry'); const source = block(run, 'impl-backend', LOOP); const r = rec()
  const triage = await applyLeadTriage({ run, now: NOW, emit: r.emit, persist: r.persist }, source, LOOP)
  triage.status = 'done'; triage.artifact = { summary: 'Triage', content: 'TRIAGE_ACTION: retry\nGuidance for source: run tests before submit and stay in scope.\nNo follow-up tasks are needed' }
  const follow = addFollowUp(run, 'clarify-x', [source.id])
  const ok = await finalizeLeadTriage({ run, triageTask: triage, added: [follow], now: NOW, emit: r.emit, persist: r.persist })
  assert.equal(ok, true)
  assert.deepEqual(follow.dependsOn, [], 'follow-up dependency on source is stripped')
  assert.ok(source.dependsOn.includes(follow.id))
  assert.equal(source.status, 'backlog')
  assert.equal(source.roleId, 'backend-dev')
  assert.equal((source as TriageTaskState).autoRetries, 0)
  assert.deepEqual(source.reviews, [])
  assert.match(source.retryContext ?? '', /\[lead-triage\] Teamlead triage/)
  assert.match(source.retryContext ?? '', /run tests before submit/)
  assert.equal(r.events.some(e => e.type === 'task.triage_completed'), true)
  const prompt = taskContextBlock(run, source).join('\n')
  assert.match(prompt, /# Lead triage completed/)
  assert.match(buildTriageRetryContext({ triageKey: 'triage-x', mode: 'retry', guidance: 'g', followUpKeys: ['a'] }), /Follow-up tasks: a/)
})

await test('finalizeLeadTriage supersede: source becomes tester verification, stale PRs are dropped, source follow-ups stripped, dependents continue', async () => {
  const run = codingRun('/tmp/triage-super'); const source = block(run, 'impl-backend', LOOP); const r = rec()
  const triage = await applyLeadTriage({ run, now: NOW, emit: r.emit, persist: r.persist }, source, LOOP)
  triage.status = 'done'; triage.artifact = { summary: 'Triage', content: 'TRIAGE_ACTION: supersede\nGuidance for source: verify follow-ups.\n' }
  run.delivery = { humanGate: false, prs: [{ id: 'PR-01', runId: run.id, taskId: source.id, taskKey: source.key, roleId: source.roleId, stage: source.stage, part: 1, parts: 1, title: 'old', branch: 'orchestrator/x/impl-backend-p1', baseBranch: 'main', baseCommit: 'abc', commit: 'def', files: [], changedLines: 1, diff: '', summary: 'old', status: 'open', createdAt: NOW }] }
  const follow = addFollowUp(run, 'cleanup-part-1', [source.id])
  const ok = await finalizeLeadTriage({ run, triageTask: triage, added: [follow], now: NOW, emit: r.emit, persist: r.persist })
  assert.equal(ok, true)
  assert.equal(source.roleId, 'tester'); assert.equal(source.stage, 'testing'); assert.match(source.title, /^Verify lead triage: /)
  assert.deepEqual(source.writeScopes, ['test-results/'])
  assert.deepEqual(source.review.skillIds, ['review-core', 'review-tests'])
  assert.equal(source.producesCode, undefined); assert.equal(source.verification, undefined)
  assert.equal(source.status, 'backlog'); assert.ok(source.dependsOn.includes(follow.id))
  assert.deepEqual(follow.dependsOn, [])
  assert.equal(run.delivery?.prs.length, 0)
  assert.equal(r.events.some(e => e.type === 'pr.superseded'), true)
  assert.equal(r.events.some(e => e.type === 'task.superseded'), true)
  assert.match(source.description, /\[lead-triage-verify\]/)
  assert.match(source.retryContext ?? '', /action: supersede/)
})

await test('recoverBlockedTask: loop guard → lead triage immediately; transient push → auto-retry; config → none; canRecover matches', async () => {
  const run = codingRun('/tmp/recover'); const r = rec()
  const push = block(run, 'impl-backend', 'Git push failed: non-fast-forward')
  assert.equal(canRecoverBlockedTask(run, push), true)
  assert.equal(await recoverBlockedTask({ run, now: NOW, emit: r.emit, persist: r.persist }), true)
  assert.equal((push as TriageTaskState & { autoRetries?: number }).autoRetries, 1)
  assert.equal(r.events.some(e => e.type === 'task.auto_retry'), true)
  assert.equal(run.tasks.some(t => t.key.startsWith('triage-')), false, 'transient block retries before asking lead')
  const loop = block(run, 'tests', LOOP)
  assert.equal(await recoverBlockedTask({ run, now: NOW, emit: r.emit, persist: r.persist }), true)
  assert.equal(run.tasks.some(t => t.key === 'triage-tests'), true)
  assert.equal(loop.status, 'backlog')
  const configRun = codingRun('/tmp/recover-config'); const config = block(configRun, 'tests', 'No reviewer role is available; mandatory review cannot run.')
  assert.equal(canRecoverBlockedTask(configRun, config), false)
  assert.equal(await recoverBlockedTask({ run: configRun, now: NOW, emit: rec().emit, persist: rec().persist }), false)
})

await test('boot auto-resume: needs_human with recoverable blocked task resumes; human-gate/pending/input and config-only blocks stay human', async () => {
  const run = codingRun('/tmp/boot-resume'); block(run, 'tests', LOOP); run.status = 'needs_human'; run.statusReason = 'Blocked tasks: tests'
  const r = rec(); const driven: string[] = []
  await recoverRunsOnBoot([run], { now: () => NOW, emit: (_run, type, message, data) => { r.events.push({ type, message, ...(data !== undefined ? { data } : {}) }) }, persist: r.persist, drive: id => { driven.push(id) } })
  assert.equal(run.status, 'running'); assert.equal(run.statusReason, undefined)
  assert.equal(r.events.some(e => e.type === 'run.auto_resumed'), true)
  assert.deepEqual(driven, [run.id])
  const gateRun = codingRun('/tmp/boot-gate'); for (const task of gateRun.tasks) task.status = 'done'; gateRun.status = 'needs_human'; gateRun.delivery = { humanGate: true, prs: [] }
  const gateRec = rec(); const gateDrive: string[] = []
  await recoverRunsOnBoot([gateRun], { now: () => NOW, emit: () => undefined, persist: gateRec.persist, drive: id => { gateDrive.push(id) } })
  assert.equal(gateRun.status, 'needs_human'); assert.deepEqual(gateDrive, [])
})

await test('triage task pass runs applyTaskFollowUps hook: lead follow-up tasks are appended and source rewired; ensureDelivery defaults to auto-merge', async () => {
  const run = codingRun('/tmp/triage-hook'); const source = block(run, 'impl-backend', LOOP); taskOf(run, 'plan').status = 'done'; const r = rec()
  const triage = await applyLeadTriage({ run, now: NOW, emit: r.emit, persist: r.persist }, source, LOOP)
  triage.status = 'done'
  triage.artifact = { summary: 'Triage', content: 'TRIAGE_ACTION: retry\nNo follow-up tasks are needed' }
  const triageKey = triage.key
  const followBlock = '```json\n' + JSON.stringify({ followUpTasks: [{ key: 'clarify-contract', title: 'Clarify contract', description: 'Clarify the API contract for the integration.', roleId: 'system-analyst', stage: 'analysis', dependsOn: ['plan'], writeScopes: ['docs/analysis/'], acceptanceCriteria: ['Contract clarified'], producesCode: false }] }) + '\n```'
  triage.artifact = { summary: 'Triage', content: 'TRIAGE_ACTION: retry\n' + followBlock }
  const applied = await applyTaskFollowUps({ run, task: triage, roles: BUILTIN_ROLES, now: NOW, emit: r.emit, persist: r.persist })
  assert.equal(applied, true)
  const follow = run.tasks.find(task => task.key === 'clarify-contract')
  assert.ok(follow)
  assert.ok(source.dependsOn.includes(follow.id))
  assert.equal(run.tasks.some(task => task.key === 'triage-' + triageKey), false)
  assert.equal(triageAction('TRIAGE_ACTION: supersede'), 'supersede')
  assert.match(triageGuidance('Guidance for source: test first.'), /test first/)
  const deliveryRun = codingRun('/tmp/triage-delivery'); delete deliveryRun.delivery; assert.equal(ensureDelivery(deliveryRun).humanGate, false)
  assert.equal(eventTone('task.lead_triage'), 'warn'); assert.equal(eventTone('run.auto_resumed'), 'info')
})
