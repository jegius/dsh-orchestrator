/** Final-gate runtime: live trace accumulation, progress events/persistence and local usage. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ModelUsage } from '../src/core/model-usage.ts'
import type { AgentTrace } from '../src/core/agent-trace.ts'
import type { Run } from '../src/core/types.ts'
import { finalGatePhase } from '../src/client/final-gate-live.ts'
import { createFinalGateRuntime } from '../src/host/final-gate-runtime.ts'
import { codingRun, markAllDone } from './pr-test-helpers.ts'

function usage(steps: number, totalTokens: number): ModelUsage {
  return { inputTokens: totalTokens - 10, outputTokens: 10, totalTokens, requests: 1, steps, toolCalls: 1, models: ['deepseek/teamlead'] }
}

function traceOf(run: Run): AgentTrace | undefined {
  return run.finalReviewTrace
}

interface Emitted { type: string; message: string; data?: Record<string, unknown> }

function setup(): { run: Run; emitted: Emitted[]; persisted: () => number; clock: { now: number }; runtime: ReturnType<typeof createFinalGateRuntime> } {
  const run: Run = codingRun('/tmp/final-gate-live')
  run.status = 'running'
  markAllDone(run)
  run.finalReview.required = true
  run.finalReviewTrace = { entries: [{ id: 'old', kind: 'reasoning', at: '2026-12-22T18:00:00.000Z', stage: 'review', roleId: 'teamlead', text: 'old' }] }
  const emitted: Emitted[] = []
  let persisted = 0
  const clock = { now: 1_000_000 }
  const runtime = createFinalGateRuntime({
    run, roleId: 'teamlead', emitEveryMs: 3_000, now: () => clock.now,
    emit: (type, message, data) => { emitted.push({ type, message, ...(data !== undefined ? { data } : {}) }) },
    persist: () => { persisted += 1; return Promise.resolve() },
  })
  return { run, emitted, persisted: () => persisted, clock, runtime }
}

await test('final-gate runtime: resets trace, appends reviewer event, emits first progress and persists', () => {
  const { run, emitted, persisted, clock, runtime } = setup()
  assert.equal(run.finalReviewTrace, undefined, 'previous trace is reset')
  runtime.onUsage(usage(1, 100))
  assert.equal(emitted.length, 0, 'usage alone before any step does not emit progress')
  runtime.onTrace({ kind: 'reasoning', step: 2, model: 'deepseek/teamlead', text: 'Проверяю критерии' })
  assert.equal(traceOf(run)?.entries.length, 1)
  assert.equal(traceOf(run)?.entries[0]?.stage, 'review')
  assert.equal(traceOf(run)?.entries[0]?.roleId, 'teamlead')
  assert.equal(emitted.length, 1)
  assert.equal(emitted[0]?.type, 'run.final_review_progress')
  assert.match(emitted[0]?.message ?? '', /model deepseek\/teamlead, step 2, 1 record\(s\), 100 tokens/)
  assert.equal(persisted(), 1)
  assert.equal(run.updatedAt, new Date(clock.now).toISOString())
  assert.equal(finalGatePhase(run), 'preparing', 'without start event the gate is preparing while running')
})

await test('final-gate runtime: tool activity is throttled, then emits; gate-local usage is merged and returned', () => {
  const { run, emitted, persisted, clock, runtime } = setup()
  runtime.onUsage(usage(1, 100))
  runtime.onTrace({ kind: 'reasoning', step: 2, model: 'deepseek/teamlead', text: 'Проверяю критерии' })
  clock.now += 500
  runtime.onTrace({ kind: 'tool_call', toolName: 'bash', step: 3, model: 'deepseek/teamlead', arguments: '{"command":"ls"}' })
  assert.equal(emitted.length, 1, 'progress is throttled inside the window')
  clock.now += 3_000
  runtime.onUsage(usage(1, 50))
  assert.equal(emitted.length, 2)
  assert.match(emitted[1]?.message ?? '', /step 3, tool bash, 2 record\(s\), 150 tokens/)
  assert.equal(emitted[1]?.data?.['entries'], 2)
  assert.equal(emitted[1]?.data?.['tool'], 'bash')
  runtime.onTrace({ kind: 'tool_result', toolName: 'bash', step: 3, model: 'deepseek/teamlead', text: 'ok', ok: true })
  assert.equal(traceOf(run)?.entries.length, 3, 'tool result is appended even when progress is throttled')
  assert.equal(persisted(), 2)
  assert.equal(runtime.take()?.totalTokens, 150, 'gate-local usage is returned for review.usage')
  assert.equal(run.usage?.totalTokens, 150, 'run usage merges final-gate usage')
})

await test('final-gate runtime: multiple usage samples merge locally; no progress event without trace or step', () => {
  const run: Run = codingRun('/tmp/final-gate-live2')
  run.status = 'running'
  const emitted: string[] = []
  const runtime = createFinalGateRuntime({ run, roleId: 'teamlead', emit: type => { emitted.push(type) }, persist: () => Promise.resolve(), now: () => 5_000, emitEveryMs: 0 })
  runtime.onUsage(usage(1, 40))
  runtime.onUsage(usage(2, 60))
  assert.equal(runtime.take()?.totalTokens, 100)
  assert.equal(runtime.take()?.steps, 3)
  assert.equal(emitted.length, 0)
})
