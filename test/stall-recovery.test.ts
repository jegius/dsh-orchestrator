/** Stall recovery: a silent child is retried automatically on the role fallback model; manual Retry after a stall starts on fallback. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { retryTask } from '../src/core/index.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import type { ModelBinding, RoleConfig, Run, Task } from '../src/core/types.ts'
import { eventTone } from '../src/client/model/reviews.ts'
import { bindingLabel } from '../src/host/runner-utils.ts'
import { applyStallRecovery, effectiveRoleForTask, isStallError, markStallFallback, planStallRecovery, recoverStalledTask, resumeStalledOnBoot } from '../src/host/stall-recovery.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

const STALL = new Error('stalled: no activity for 181s (last: step 3, tool read; 115 steps, 4.07M tokens)')
type StallTaskState = Task & { stallRetries?: number | undefined }

const PRIMARY: ModelBinding = { kind: 'dsh', provider: 'provider-a', model: 'model-a' }
const FALLBACK: ModelBinding = { kind: 'dsh', provider: 'provider-b', model: 'model-b' }

function roleOf(id: string): RoleConfig {
  const found = BUILTIN_ROLES.find(role => role.id === id)
  if (found === undefined) throw new Error('missing role ' + id)
  return found.modelAuto === true ? { ...found, model: PRIMARY, fallbackModel: FALLBACK, modelAuto: false } : found
}

function stalledTask(): { run: Run; task: Task } {
  const run = codingRun('/tmp', true)
  const task = taskOf(run, 'architecture')
  task.status = 'blocked'
  task.blockedReason = 'Execution failed: ' + STALL.message
  task.error = task.blockedReason
  task.attempts = 14
  task.revisionFeedback = 'Reviewer: fix T1/T2/T3 and base cases'
  task.reviewRound = 2
  task.revisionsUsed = 0
  return { run, task }
}

await test('stall plan: alternates primary↔fallback with bounded stall retries; wrapped errors recognized; no retry without fallback or after cap', () => {
  const architect = roleOf('solution-architect')
  assert.ok(architect.fallbackModel !== undefined, 'architect must have a documented fallback model')
  const { task } = stalledTask()
  assert.equal(isStallError(STALL), true)
  assert.equal(isStallError(new Error('Execution failed: ' + STALL.message)), true, 'wrapped stall errors are recognized too')
  assert.equal(isStallError(new Error('boom')), false)
  const plan = planStallRecovery(task, architect, STALL)
  assert.equal(plan.retry, true)
  assert.equal(plan.fallback, true)
  assert.match(plan.message, /Agent stalled on provider-a\/model-a/)
  assert.match(plan.message, /fallback model provider-b\/model-b/)
  assert.match(plan.message, /attempt 15/)
  assert.match(plan.message, /stall retry 1\/4/)
  assert.equal(planStallRecovery(task, architect, new Error('other failure')).retry, false)
})

await test('stall plan: a stall on fallback alternates back to primary; retry budget is bounded; no-fallback roles do not auto-retry', () => {
  const architect = roleOf('solution-architect')
  const { task } = stalledTask()
  task.forceFallbackModel = true
  const back = planStallRecovery(task, architect, STALL)
  assert.equal(back.retry, true, 'a stall on fallback alternates back to the primary model')
  assert.equal(back.fallback, false)
  assert.match(back.message, /fallback model provider-b\/model-b/)
  assert.match(back.message, /primary model provider-a\/model-a/)
  assert.match(back.message, /stall retry 1\/4/)
  ;(task as StallTaskState).stallRetries = 4
  assert.equal(planStallRecovery(task, architect, STALL).retry, false, 'stall retry budget is bounded')
  delete (task as StallTaskState).stallRetries
  delete task.forceFallbackModel
  const noFallback: RoleConfig = { ...architect }
  delete noFallback.fallbackModel
  assert.equal(planStallRecovery(task, noFallback, STALL).retry, false)
})

await test('stall apply: requeues task, preserves feedback/budget and marks fallback; effective role switches to fallback', () => {
  const architect = roleOf('solution-architect')
  const { task } = stalledTask()
  const plan = planStallRecovery(task, architect, STALL)
  applyStallRecovery(task, plan, '2026-12-21T17:50:00.000Z')
  assert.equal(task.status, 'ready')
  assert.equal(task.blockedReason, undefined)
  assert.equal(task.error, undefined)
  assert.equal(task.finishedAt, undefined)
  assert.equal(task.forceFallbackModel, true)
  assert.equal((task as StallTaskState).stallRetries, 1)
  assert.equal(task.attempts, 14)
  assert.equal(task.reviewRound, 2)
  assert.equal(task.revisionFeedback, 'Reviewer: fix T1/T2/T3 and base cases')
  assert.equal(task.revisionsUsed, 0)
  const effective = effectiveRoleForTask(architect, task)
  assert.deepEqual(effective.model, architect.fallbackModel)
  assert.equal(effective.fallbackModel, undefined)
  assert.equal(effective.id, 'solution-architect')
  assert.equal(bindingLabel(architect.model), 'provider-a/model-a')
  const primary = effectiveRoleForTask(architect, { ...task, forceFallbackModel: false })
  assert.deepEqual(primary.model, architect.model)
  const noFallback: RoleConfig = { ...architect }
  delete noFallback.fallbackModel
  assert.equal(effectiveRoleForTask(noFallback, task), noFallback)
})

await test('stall apply: a second stall toggles back to the primary model and increments the stall retry counter', () => {
  const architect = roleOf('solution-architect')
  const { task } = stalledTask()
  applyStallRecovery(task, planStallRecovery(task, architect, STALL), '2026-12-21T17:50:00.000Z')
  const backPlan = planStallRecovery(task, architect, STALL)
  assert.equal(backPlan.retry, true); assert.equal(backPlan.fallback, false)
  applyStallRecovery(task, backPlan, '2026-12-21T17:51:00.000Z')
  assert.equal(task.forceFallbackModel, false)
  assert.equal((task as StallTaskState).stallRetries, 2)
  assert.deepEqual(effectiveRoleForTask(architect, task).model, architect.model)
})

await test('recoverStalledTask alternates models up to MAX_STALL_RETRIES, recognizes wrapped errors and returns false for non-stall errors', async () => {
  const architect = roleOf('solution-architect')
  const { task } = stalledTask()
  const events: string[] = []
  let persisted = 0
  const ctx = { task, role: architect, error: STALL, now: '2026-12-21T17:50:00.000Z', emit: (type: string): void => { events.push(type) }, persist: (): Promise<void> => { persisted += 1; return Promise.resolve() } }
  assert.equal(await recoverStalledTask(ctx), true)
  assert.equal(task.forceFallbackModel, true); assert.equal((task as StallTaskState).stallRetries, 1)
  assert.equal(await recoverStalledTask({ ...ctx, error: new Error('Execution failed: ' + STALL.message) }), true, 'wrapped stall error also triggers recovery')
  assert.equal(task.forceFallbackModel, false); assert.equal((task as StallTaskState).stallRetries, 2)
  assert.equal(await recoverStalledTask(ctx), true); assert.equal(task.forceFallbackModel, true)
  assert.equal(await recoverStalledTask(ctx), true); assert.equal(task.forceFallbackModel, false)
  assert.equal(await recoverStalledTask(ctx), false, 'stall retries are bounded')
  assert.deepEqual(events, ['task.stall_retry', 'task.stall_retry', 'task.stall_retry', 'task.stall_retry'])
  assert.equal(persisted, 4)
  const other = stalledTask().task
  assert.equal(await recoverStalledTask({ ...ctx, task: other, error: new Error('execution exploded') }), false)
  assert.equal(eventTone('task.stall_retry'), 'warn')
})

await test('manual Retry after a stall starts on fallback and keeps revision feedback; non-stall Retry stays on primary', () => {
  const { run, task } = stalledTask()
  const retried = retryTask(run, task.id)
  assert.equal(retried.status, 'ready')
  assert.equal(task.forceFallbackModel, true)
  assert.equal(task.revisionFeedback, 'Reviewer: fix T1/T2/T3 and base cases')
  assert.equal(task.blockedReason, undefined)
  assert.equal(run.status, 'running')
  const second = stalledTask()
  second.task.blockedReason = 'blocking findings: f-t3-r2-1 [blocker] design is wrong'
  second.task.error = second.task.blockedReason
  assert.equal(second.task.forceFallbackModel, undefined)
  markStallFallback(second.task)
  assert.equal(second.task.forceFallbackModel, undefined)
})

await test('boot recovery: resumes stalled blocked tasks on the fallback model; skips non-stall blocks and non-needs_human runs', () => {
  const { run, task } = stalledTask()
  run.status = 'needs_human'
  run.statusReason = 'Blocked tasks: architecture (Execution failed: stalled: ...)'
  const resumed = resumeStalledOnBoot(run, '2026-12-21T17:52:00.000Z')
  assert.deepEqual(resumed.map(item => item.id), [task.id])
  assert.equal(run.status, 'running')
  assert.equal(run.statusReason, undefined)
  assert.equal(task.status, 'ready')
  assert.equal(task.forceFallbackModel, true)
  assert.equal(task.revisionsUsed, 0)
  assert.equal(task.revisionFeedback, 'Reviewer: fix T1/T2/T3 and base cases')
  assert.equal(task.blockedReason, undefined)
  const other = stalledTask()
  other.run.status = 'needs_human'
  other.task.blockedReason = 'blocking findings: f-t3-r2-1 [blocker] design is wrong'
  other.task.error = other.task.blockedReason
  assert.deepEqual(resumeStalledOnBoot(other.run, '2026-12-21T17:52:00.000Z'), [])
  assert.equal(other.run.status, 'needs_human')
  assert.equal(other.task.status, 'blocked')
  const running = stalledTask()
  running.run.status = 'running'
  assert.deepEqual(resumeStalledOnBoot(running.run, '2026-12-21T17:52:00.000Z'), [])
})
