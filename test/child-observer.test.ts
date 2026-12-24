/** Child-session observer: incremental token/activity usage and loop detection. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { observeChildSession, type ChildObserver } from '../src/host/child-observer.ts'
import { DEFAULT_LOOP_LIMITS, type ModelUsage } from '../src/core/index.ts'

type Handler = (session: { id?: string }, event: { type: string; data?: unknown }) => void

interface Harness {
  observer: ChildObserver
  usages: ModelUsage[]
  loops: string[]
  emit: (event: { type: string; data?: unknown }, id?: string) => void
  offs: () => number
}

function harness(): Harness {
  const handlers: Handler[] = []
  let offs = 0
  const ctx = { on: (_event: string, handler: Handler) => { handlers.push(handler); return () => { offs += 1 } } }
  const usages: ModelUsage[] = []
  const loops: string[] = []
  const observer = observeChildSession(ctx, { childId: 'child-1', model: 'qwen/Q', onUsage: usage => { usages.push(usage) }, onLoop: reason => { loops.push(reason) } })
  const emit = (event: { type: string; data?: unknown }, id = 'child-1'): void => { for (const handler of handlers) handler({ id }, event) }
  return { observer, usages, loops, emit, offs: () => offs }
}

await test('observer: accumulates token/reasoning/cache samples, steps and tool calls from the child session only', () => {
  const { observer, usages, emit } = harness()
  emit({ type: 'step/start' })
  emit({ type: 'tool/call', data: { name: 'read_file', arguments: '{"path":"a.ts"}' } })
  emit({ type: 'assistant/message', data: { usage: { inputTokens: 100, outputTokens: 40, reasoningTokens: 20, cacheReadTokens: 10 }, message: { source: { provider: 'qwen-tailscale', model: 'Qwen3.8' } } } })
  emit({ type: 'assistant/attempt', data: { stream: [{ type: 'text', text: 'partial' }, { type: 'usage', usage: { inputTokens: 5, outputTokens: 2 } }] } })
  emit({ type: 'assistant/message', data: { usage: { inputTokens: 999, outputTokens: 999 } } }, 'other-child')
  const usage = observer.usage()
  assert.ok(usage)
  assert.equal(usage.requests, 2)
  assert.equal(usage.steps, 1)
  assert.equal(usage.toolCalls, 1)
  assert.equal(usage.inputTokens, 105)
  assert.equal(usage.outputTokens, 42)
  assert.equal(usage.reasoningTokens, 20)
  assert.equal(usage.reasoningRequests, 1)
  assert.equal(usage.cacheReadTokens, 10)
  assert.equal(usage.totalTokens, 100 + 10 + 40 + 5 + 2)
  assert.deepEqual(usage.models, ['qwen-tailscale/Qwen3.8', 'qwen/Q'])
  assert.equal(usages.length, 4, 'deltas are delivered per event (2 activity + 2 token samples)')
  assert.equal(usages[0]?.steps, 1)
  assert.equal(usages[1]?.toolCalls, 1)
  assert.equal(usages[2]?.requests, 1)
  assert.equal(usages[3]?.requests, 1)
  observer.dispose()
})

await test('observer: triggers onLoop once on repeated identical tool calls and ignores events after dispose', () => {
  const { observer, loops, emit, offs } = harness()
  for (let index = 0; index < 6; index += 1) emit({ type: 'tool/call', data: { name: 'bash', arguments: 'echo hi' } })
  assert.equal(loops.length, 1)
  assert.match(loops[0] ?? '', /repeated identical tool call bash.*in a row/)
  assert.ok(observer.loopReason())
  for (let index = 0; index < 10; index += 1) emit({ type: 'tool/call', data: { name: 'bash', arguments: 'echo hi' } })
  assert.equal(loops.length, 1, 'loop callback fires only once')
  observer.dispose()
  assert.equal(offs(), 1)
  observer.dispose()
  assert.equal(offs(), 1, 'dispose is idempotent')
  const before = observer.usage()
  emit({ type: 'assistant/message', data: { usage: { inputTokens: 10, outputTokens: 10 } } })
  assert.deepEqual(observer.usage(), before, 'events after dispose are ignored')
})

await test('observer: loop guard catches step exhaustion too (no tool calls)', () => {
  const { observer, loops, emit } = harness()
  for (let index = 0; index <= DEFAULT_LOOP_LIMITS.maxSteps; index += 1) emit({ type: 'step/start' })
  assert.equal(loops.length, 1)
  assert.match(loops[0] ?? '', /exceeded 300 steps/)
  observer.dispose()
})
