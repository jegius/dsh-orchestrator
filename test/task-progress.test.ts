/** Task progress: throttled activity events, silence heartbeats, stall abort and activity reset. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Task } from '../src/core/types.ts'
import { createTaskProgress, resolveStallTimeoutMs, STALL_ENV, STALL_TIMEOUT_MS, type TaskActivityEvent } from '../src/host/task-progress.ts'

const NOW = '2026-12-21T08:00:00.000Z'

function task(): Task {
  return {
    id: 't1', runId: 'run-1', key: 'architecture', title: 'Architecture', description: '', roleId: 'solution-architect', stage: 'architecture',
    status: 'in_progress', dependsOn: [], skillIds: [], acceptanceCriteria: [], writeScopes: [],
    review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: [] },
    attempts: 2, reviewRound: 1, reviews: [], createdAt: NOW, updatedAt: NOW,
    usage: { inputTokens: 25334, outputTokens: 37973, totalTokens: 2852454, requests: 66, steps: 66, toolCalls: 66, models: ['qwen'] },
  }
}

interface Recorder {
  events: { type: TaskActivityEvent; message: string; data: Record<string, unknown> }[]
  persisted: number
  stalls: Error[]
}

function recorder(): Recorder {
  return { events: [], persisted: 0, stalls: [] }
}

function emitInto(rec: Recorder): (type: TaskActivityEvent, message: string, data: Record<string, unknown>) => void {
  return (type, message, data) => { rec.events.push({ type, message, data }) }
}

function waitFor(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (predicate()) { clearInterval(timer); resolve(); return }
      if (Date.now() > deadline) { clearInterval(timer); reject(new Error('waitFor timed out')) }
    }, 5)
  })
}

await test('resolveStallTimeoutMs: explicit override, env override and safe default', () => {
  assert.equal(resolveStallTimeoutMs(undefined, {}), STALL_TIMEOUT_MS)
  assert.equal(resolveStallTimeoutMs(30_000, {}), 30_000)
  assert.equal(resolveStallTimeoutMs(undefined, { [STALL_ENV]: '45000' }), 45_000)
  assert.equal(resolveStallTimeoutMs(undefined, { [STALL_ENV]: 'not-a-number' }), STALL_TIMEOUT_MS)
  assert.equal(resolveStallTimeoutMs(undefined, { [STALL_ENV]: '100' }), STALL_TIMEOUT_MS, 'too-small env values fall back to the default')
})

await test('task progress: tool calls emit throttled progress events, update task.updatedAt and persist for live logs', () => {
  const rec = recorder()
  const target = task()
  const progress = createTaskProgress({ task: target, emit: emitInto(rec), persist: () => { rec.persisted += 1; return Promise.resolve() }, emitEveryMs: 0, stallMs: 5_000, heartbeatMs: 4_000 })
  try {
    const before = new Date().toISOString()
    progress.onTrace({ kind: 'tool_call', toolName: 'job_output', step: 48, arguments: '{"wait":true,"timeout_ms":900000}' })
    progress.onTrace({ kind: 'reasoning', step: 49, model: 'qwen' })
    assert.equal(rec.events.length, 2, 'two tool/step events emit progress')
    assert.equal(rec.events[0]?.type, 'task.progress')
    assert.match(rec.events[0]?.message ?? '', /Agent active: step 48, tool job_output \(66 steps, 2\.85M tokens\)/)
    assert.equal(rec.events[0]?.data['step'], 48)
    assert.equal(rec.events[0]?.data['tool'], 'job_output')
    assert.equal(rec.events[0]?.data['steps'], 66)
    const after = new Date().toISOString()
    assert.ok(target.updatedAt !== undefined && target.updatedAt >= before && target.updatedAt <= after, 'task.updatedAt reflects live activity')
    assert.equal(rec.persisted, 2, 'each progress event persists the run')
    progress.onUsage()
    assert.equal(rec.events.length, 3, 'activity samples also count as progress')
  } finally {
    progress.stop()
  }
})

await test('task progress: silent child emits waiting heartbeats with last step/tool, then aborts as stalled', async () => {
  const rec = recorder()
  const target = task()
  const progress = createTaskProgress({
    task: target, emit: emitInto(rec), persist: () => Promise.resolve(), onStall: error => { rec.stalls.push(error) },
    emitEveryMs: 0, stallMs: 90, heartbeatMs: 30,
  })
  try {
    progress.onTrace({ kind: 'tool_call', toolName: 'job_output', step: 48, arguments: '{"wait":true}' })
    await waitFor(() => rec.events.some(event => event.message.includes('Agent silent for')))
    const waiting = rec.events.find(event => event.message.includes('Agent silent for'))
    assert.ok(waiting)
    assert.equal(waiting.data['tool'], 'job_output')
    assert.match(waiting.message, /step 48, tool job_output/)
    assert.equal(progress.stalled(), false, 'heartbeat alone does not abort')
    await waitFor(() => progress.signal.aborted)
    assert.equal(progress.stalled(), true)
    assert.equal(rec.stalls.length, 1, 'stall callback fires once')
    assert.match(rec.stalls[0]?.message ?? '', /^stalled: no activity for \d+s \(last: step 48, tool job_output; 66 steps, 2\.85M tokens\)/)
    const stalledEvent = rec.events.find(event => event.type === 'task.stalled')
    assert.ok(stalledEvent, 'a task.stalled event is emitted for the run log')
    assert.match(stalledEvent.message, /Agent stalled: no activity/)
    const reason: unknown = progress.signal.reason
    assert.ok(reason instanceof Error)
    assert.match(reason.message, /^stalled: no activity/)
  } finally {
    progress.stop()
  }
})

await test('task progress: ongoing activity resets the stall watchdog; stop() prevents later aborts', async () => {
  const rec = recorder()
  const progress = createTaskProgress({ task: task(), emit: emitInto(rec), persist: () => Promise.resolve(), onStall: error => { rec.stalls.push(error) }, emitEveryMs: 0, stallMs: 70, heartbeatMs: 25 })
  try {
    await new Promise<void>(resolve => {
      let count = 0
      const timer = setInterval(() => {
        progress.onUsage()
        count += 1
        if (count >= 8) { clearInterval(timer); resolve() }
      }, 20)
    })
    assert.equal(progress.signal.aborted, false, 'activity every 20ms keeps a 70ms stall timeout from firing')
    assert.equal(rec.stalls.length, 0)
  } finally {
    progress.stop()
  }
  await new Promise(resolve => setTimeout(resolve, 80))
  assert.equal(progress.signal.aborted, false, 'stopped progress never aborts or emits after completion')
})
