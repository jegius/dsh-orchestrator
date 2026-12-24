/** Bounded self-healing: auto-retry blocked tasks with targeted feedback; skip loops/rejects/config; budgeted per task/run. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { autoRetryVerdict, buildAutoRetryContext, totalAutoRetries, MAX_AUTO_RETRIES_PER_RUN, MAX_AUTO_RETRIES_PER_TASK, type AutoRetryTask } from '../src/core/auto-retry.ts'
import { taskContextBlock } from '../src/core/task-context.ts'
import { eventTone } from '../src/client/model/reviews.ts'
import { applyTaskAutoRetry, autoRetryBlockedTask, type AutoRetryDeps } from '../src/host/auto-retry.ts'
import type { Run, Task } from '../src/core/types.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

const NOW = '2026-12-23T09:57:00.000Z'

function blocked(run: Run, key: string, error: string): Task {
  const task = taskOf(run, key)
  task.status = 'blocked'
  task.blockedReason = error
  task.error = error
  return task
}

function deps(run: Run): { deps: AutoRetryDeps; events: { type: string; message: string; data?: Record<string, unknown> }[]; persisted: () => number } {
  const events: { type: string; message: string; data?: Record<string, unknown> }[] = []
  let persisted = 0
  return {
    deps: { run, now: NOW, emit: (type, message, _id, data) => { events.push({ type, message, ...(data !== undefined ? { data } : {}) }) }, persist: () => { persisted += 1; return Promise.resolve() } },
    events, persisted: () => persisted,
  }
}

await test('autoRetryVerdict: recoverable blocks retry with targeted hints; loops, reviewer rejects and config errors are not retried', () => {
  const run = codingRun('/tmp/auto-retry')
  const push = blocked(run, 'impl-backend', 'Git push failed for orchestrator/x/impl-frontend-p1: non-fast-forward')
  assert.equal(autoRetryVerdict(run, push).retry, true)
  assert.match(autoRetryVerdict(run, push).hint ?? '', /force-pushes|recreates/)
  const small = blocked(run, 'tests', 'Small PR limit: spikes/x/verify.mjs: 326 changed lines exceeds 300 per file')
  assert.match(autoRetryVerdict(run, small).hint ?? '', /lockfiles .*deleted files are exempt/)
  const artifact = blocked(run, 'architecture', 'Incomplete artifact after 2 retries: artifact content is only 87 chars')
  assert.match(autoRetryVerdict(run, artifact).hint ?? '', /COMPLETE deliverable/)
  const review = blocked(run, 'impl-backend', 'Reviewer failed to produce a valid verdict after retries: reviewer execution failed: timeout after 360000ms')
  assert.equal(autoRetryVerdict(run, review).retry, true)
  const gate = blocked(run, 'analysis', 'verdict says pass but the gate found unresolved issues: criterion unverified: Git delivery; revision budget exhausted (task 2/2, run 8/12)')
  assert.match(autoRetryVerdict(run, gate).hint ?? '', /address every reviewer finding/)
  const guardLoop = autoRetryVerdict(run, blocked(run, 'plan', 'Guard redirect loop protection: task plan reached 3 guard redirects'))
  assert.equal(guardLoop.retry, true, 'guard loop gets a bounded auto-retry with a do-not-repeat hint')
  assert.match(guardLoop.hint ?? '', /do NOT attempt that action again/)
  assert.equal(autoRetryVerdict(run, blocked(run, 'plan', 'reviewer rejected the approach/artifact; escalate to the team lead or human')).retry, false)
  assert.equal(autoRetryVerdict(run, blocked(run, 'plan', 'Role not found or disabled: x')).retry, false)
  const stalled = blocked(run, 'plan', 'Execution failed: stalled: no activity for 184s (last: step 17, tool edit; 108 steps, 6.04M tokens)')
  const stalledVerdict = autoRetryVerdict(run, stalled)
  assert.equal(stalledVerdict.retry, true)
  assert.match(stalledVerdict.hint ?? '', /stalled with no activity/)


  assert.equal(autoRetryVerdict(run, blocked(run, 'plan', '')).retry, false)
})

await test('autoRetryVerdict: a reviewer-rejected triage task is retried with a followUpTasks-fix hint instead of staying blocked', () => {
  const run = codingRun('/tmp/auto-retry-triage'); const triage = taskOf(run, 'analysis')
  triage.description = '[lead-triage] source=t4 key=analysis\nTriage task'; triage.status = 'blocked'
  triage.error = 'blocking findings: followUpTasks invalid: dependency cycle; reviewer rejected the approach/artifact; escalate to the team lead or human'
  triage.blockedReason = triage.error
  const verdict = autoRetryVerdict(run, triage)
  assert.equal(verdict.retry, true)
  assert.match(verdict.hint ?? '', /fix followUpTasks/)
})

await test('autoRetryVerdict: per-task and per-run budgets stop runaway retries', () => {
  const run = codingRun('/tmp/auto-retry-budget')
  const task = blocked(run, 'impl-backend', 'Git push failed: non-fast-forward')
  ;(task as AutoRetryTask).autoRetries = MAX_AUTO_RETRIES_PER_TASK
  const verdict = autoRetryVerdict(run, task)
  assert.equal(verdict.retry, false)
  assert.match(verdict.skip ?? '', /task auto-retry budget/)
  const run2 = codingRun('/tmp/auto-retry-budget2')
  for (const candidate of run2.tasks.slice(0, 4)) (candidate as AutoRetryTask).autoRetries = 3
  const other = blocked(run2, 'lead-review', 'Git push failed: non-fast-forward')
  const runVerdict = autoRetryVerdict(run2, other)
  assert.equal(totalAutoRetries(run2), MAX_AUTO_RETRIES_PER_RUN)
  assert.equal(runVerdict.retry, false)
  assert.match(runVerdict.skip ?? '', /run auto-retry budget/)
})

await test('applyTaskAutoRetry: resets budgets/guard/artifact counters, keeps reason in auto-retry context, clears block fields', () => {
  const run = codingRun('/tmp/auto-retry-apply')
  const task = blocked(run, 'tests', 'Incomplete artifact after 2 retries: artifact content is a progress note')
  task.artifactRejects = 2; task.revisionsUsed = 2; task.guardRedirects = 1; task.guardSignatures = ['sig']; task.finishedAt = NOW
  const applied = applyTaskAutoRetry(run, task, NOW)
  assert.ok(applied)
  assert.equal(applied.attempt, 1)
  assert.equal(applied.max, 3)
  assert.equal(task.status, 'ready')
  assert.equal((task as AutoRetryTask).autoRetries, 1)
  assert.equal(task.revisionsUsed, 0)
  assert.equal(task.artifactRejects, 0)
  assert.equal(task.guardRedirects, 0)
  assert.deepEqual(task.guardSignatures, [])
  assert.equal(task.finishedAt, undefined)
  assert.equal(task.error, undefined)
  assert.equal(task.blockedReason, undefined)
  assert.match(task.retryContext ?? '', /\[auto-retry\] Automatic retry 1\/3/)
  assert.match(task.retryContext ?? '', /COMPLETE deliverable/)
  const prompt = taskContextBlock(run, task).join('\n')
  assert.match(prompt, /# Automatic retry after block/)
  assert.match(buildAutoRetryContext({ taskKey: 'x', reason: 'r', attempt: 2, max: 3, hint: 'h' }), /Automatic retry 2\/3/)
})

await test('autoRetryBlockedTask: requeues the first eligible blocked task, emits task.auto_retry once and persists; skips loops/rejects and returns false when nothing eligible', async () => {
  const run = codingRun('/tmp/auto-retry-run')
  blocked(run, 'plan', 'reviewer rejected the approach/artifact; escalate to the team lead or human')
  const stuck = blocked(run, 'tests', 'Small PR limit: test/a.ts: 301 changed lines exceeds 300 per file')
  const { deps: d, events, persisted } = deps(run)
  assert.equal(await autoRetryBlockedTask(d), true)
  assert.equal(stuck.status, 'ready')
  assert.equal(events.length, 1)
  assert.equal(events[0]?.type, 'task.auto_retry')
  assert.equal(events[0]?.data?.['attempt'], 1)
  assert.equal(events[0]?.data?.['max'], 3)
  assert.equal(persisted(), 1)
  assert.equal(taskOf(run, 'plan').status, 'blocked', 'reviewer-reject block is not auto-retried')
  const second = deps(run)
  assert.equal(await autoRetryBlockedTask(second.deps), false, 'no eligible blocked task remains')
  assert.equal(second.events.length, 0)
  assert.equal(eventTone('task.auto_retry'), 'warn')
})
