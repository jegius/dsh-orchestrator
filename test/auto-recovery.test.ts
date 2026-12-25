/** Auto-recovery: non-user blocks re-queue with fresh budgets and targeted hints instead of resting in `blocked`. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canAutoRecover, canRecoverBlockedTask, MAX_RUN_RECOVERY_ROUNDS, MAX_TASK_RECOVERY_ROUNDS, recoverBlockedTask } from '../src/host/blocked-recovery.ts'
import type { Run, Task } from '../src/core/types.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

const NOW = '2026-12-24T23:55:00.000Z'
const SMALL_PR = 'Small PR limit: src/core/review.ts: 515 changed lines exceeds 300 per file; split/refactor it into smaller files or smaller changes.'
const GUARD = 'Guard redirect loop protection: the same role boundary violation repeated after a redirect (backend-dev|implementation|docs/architecture/lint-baseline.json|); stopping the loop.'
const TIMEOUT = 'Execution failed: timeout after 900000ms during task refactor-core-land-wip'

type RecoveryState = Task & { recoveryRounds?: number | undefined; triageRecoveryRounds?: number | undefined; triageRounds?: number | undefined; autoRetries?: number | undefined }

interface Recorder { events: { type: string; message: string; data?: Record<string, unknown> }[]; persisted: () => number; emit: (type: string, message: string, id?: string, data?: Record<string, unknown>) => void; persist: () => Promise<void> }

function rec(): Recorder {
  const events: Recorder['events'] = []
  let count = 0
  return { events, persisted: () => count, emit: (type, message, _id, data) => { events.push({ type, message, ...(data !== undefined ? { data } : {}) }) }, persist: () => { count += 1; return Promise.resolve() } }
}

function stuck(reason: string): { run: Run; task: RecoveryState } {
  const run = codingRun('/tmp/auto-recovery')
  run.counters.revisions = 12
  const task = taskOf(run, 'impl-backend') as RecoveryState
  task.status = 'blocked'; task.error = reason; task.blockedReason = reason
  task.autoRetries = 3; task.triageRounds = 2
  return { run, task }
}

await test('small PR block: auto-recovery re-queues with fresh budgets, hints to split WIP, resets run revision budget and toggles the model', async () => {
  const { run, task } = stuck(SMALL_PR)
  const r = rec()
  assert.equal(canRecoverBlockedTask(run, task), true)
  assert.equal(canAutoRecover(run, task), true)
  assert.equal(await recoverBlockedTask({ run, now: NOW, emit: r.emit, persist: r.persist }), true)
  assert.equal(task.status, 'ready')
  assert.equal(task.error, undefined); assert.equal(task.blockedReason, undefined)
  assert.equal(task.recoveryRounds, 1)
  assert.equal(task.autoRetries, 0); assert.equal(task.triageRounds, 0); assert.equal(task.revisionsUsed, 0)
  assert.equal(task.forceFallbackModel, true, 'primary → fallback on first recovery')
  assert.equal(run.counters.revisions, 0, 'run revision budget is refreshed for the recovery round')
  assert.match(task.retryContext ?? '', /\[auto-recovery\] Automatic recovery round 1\/12/)
  assert.match(task.retryContext ?? '', /300 changed lines per non-exempt file/)
  assert.match(task.retryContext ?? '', /300 changed lines per non-exempt file/)
  const event = r.events.find(item => item.type === 'task.auto_recovery')
  assert.ok(event !== undefined)
  assert.match(event.message, /Auto-recovery impl-backend \(round 1\/12\)/)
  assert.equal(event.data?.['round'], 1)
})

await test('guard redirect loop: recovery names the forbidden target and tells the agent to skip/handoff it', async () => {
  const { run, task } = stuck(GUARD)
  const r = rec()
  assert.equal(await recoverBlockedTask({ run, now: NOW, emit: r.emit, persist: r.persist }), true)
  assert.equal(task.status, 'ready')
  assert.match(task.retryContext ?? '', /forbidden path\/action/)
  assert.match(task.retryContext ?? '', /docs\/architecture\/lint-baseline\.json/)
  assert.match(task.retryContext ?? '', /record a handoff\/follow-up/)
})

await test('timeout block: recovery hints to continue from existing WIP and finish the smallest deliverable', async () => {
  const { run, task } = stuck(TIMEOUT)
  const r = rec()
  assert.equal(await recoverBlockedTask({ run, now: NOW, emit: r.emit, persist: r.persist }), true)
  assert.equal(task.status, 'ready')
  assert.match(task.retryContext ?? '', /wall-clock cap/)
  assert.match(task.retryContext ?? '', /existing WIP/)
})

await test('guard policy block: recovery explains host-owned git, allows read-only/fetch and forbids mutating commands', async () => {
  const { run, task } = stuck('Execution failed: guard policy violation: shared git state is host-owned — git write/mutating command.')
  const r = rec()
  assert.equal(await recoverBlockedTask({ run, now: NOW, emit: r.emit, persist: r.persist }), true)
  assert.match(task.retryContext ?? '', /host owns git state/)
  assert.match(task.retryContext ?? '', /fetch/)
  assert.match(task.retryContext ?? '', /do NOT run git stash/)
})

await test('second recovery toggles back to the primary model and increments the recovery round', async () => {
  const { run, task } = stuck(SMALL_PR)
  const r = rec()
  await recoverBlockedTask({ run, now: NOW, emit: r.emit, persist: r.persist })
  Object.assign(task, { status: 'blocked', error: SMALL_PR, blockedReason: SMALL_PR, autoRetries: 3, triageRounds: 2 })
  assert.equal(await recoverBlockedTask({ run, now: NOW, emit: r.emit, persist: r.persist }), true)
  assert.equal(task.forceFallbackModel, false)
  assert.equal(task.recoveryRounds, 2)
  assert.match(task.retryContext ?? '', /recovery round 2\/12/)
})

await test('one recover pass recovers every recoverable blocked task (no task waits behind another)', async () => {
  const { run, task } = stuck(SMALL_PR)
  const second = taskOf(run, 'tests') as RecoveryState
  second.status = 'blocked'; second.error = TIMEOUT; second.blockedReason = TIMEOUT
  second.autoRetries = 3; second.triageRounds = 2
  const r = rec()
  assert.equal(await recoverBlockedTask({ run, now: NOW, emit: r.emit, persist: r.persist }), true)
  assert.equal(task.status, 'ready')
  assert.equal(second.status, 'ready', 'a second blocked task is recovered in the same pass')
  assert.equal(r.events.filter(event => event.type === 'task.auto_recovery').length, 2)
  assert.match(second.retryContext ?? '', /wall-clock cap/)
})

await test('waiting for user input stays blocked and is never auto-recovered', async () => {
  const { run, task } = stuck("Waiting for the user's answer in chat: Which option?")
  task.inputRequestId = 'input-1'
  const r = rec()
  assert.equal(canRecoverBlockedTask(run, task), false)
  assert.equal(canAutoRecover(run, task), false)
  assert.equal(await recoverBlockedTask({ run, now: NOW, emit: r.emit, persist: r.persist }), false)
  assert.equal(task.status, 'blocked'); assert.equal(task.recoveryRounds, undefined)
  assert.equal(r.events.length, 0)
})

await test('configuration blocks stay blocked; exhausted recovery caps stop auto-recovery', async () => {
  const config = stuck('No reviewer role is available; mandatory review cannot run.'); const r = rec()
  assert.equal(canRecoverBlockedTask(config.run, config.task), false)
  assert.equal(await recoverBlockedTask({ run: config.run, now: NOW, emit: r.emit, persist: r.persist }), false)
  assert.equal(config.task.status, 'blocked')
  const capped = stuck(SMALL_PR); capped.task.recoveryRounds = MAX_TASK_RECOVERY_ROUNDS
  assert.equal(canRecoverBlockedTask(capped.run, capped.task), false)
  assert.equal(await recoverBlockedTask({ run: capped.run, now: NOW, emit: r.emit, persist: r.persist }), false)
  assert.equal(capped.task.status, 'blocked')
  const runCapped = stuck(SMALL_PR)
  runCapped.run.tasks.push({ ...runCapped.task, id: 't99', key: 'other', status: 'blocked', recoveryRounds: MAX_RUN_RECOVERY_ROUNDS, autoRetries: 3, triageRounds: 2 } as RecoveryState)
  assert.equal(canAutoRecover(runCapped.run, runCapped.task), false, 'run recovery cap bounds total recovery rounds')
})
