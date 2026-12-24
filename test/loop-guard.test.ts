/** Loop guard: detects runaway model steps and repeated tool calls within one task. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_LOOP_LIMITS, emptyLoopGuard, observeLoopEvent, type LoopGuardState } from '../src/core/index.ts'

function feed(state: LoopGuardState, events: { type: 'step' | 'tool'; name?: string; arguments?: string }[]): string | undefined {
  let reason: string | undefined
  for (const event of events) reason = observeLoopEvent(state, event) ?? reason
  return reason
}

const step = { type: 'step' as const }
const tool = (name: string, args: string): { type: 'tool'; name: string; arguments: string } => ({ type: 'tool', name, arguments: args })

await test('loop guard: normal varied progress stays below limits', () => {
  const state = emptyLoopGuard()
  const events = [step, tool('read_file', '{"path":"a.ts"}'), step, tool('grep', '{"pattern":"x"}'), step, tool('read_file', '{"path":"b.ts"}')]
  assert.equal(feed(state, events), undefined)
  assert.equal(state.steps, 3)
  assert.equal(state.toolCalls, 3)
  assert.equal(state.byTool['read_file'], 2)
})

await test('loop guard: too many steps or tool calls is reported', () => {
  const steps = emptyLoopGuard()
  for (let i = 0; i <= DEFAULT_LOOP_LIMITS.maxSteps; i++) observeLoopEvent(steps, step)
  const stepReason = observeLoopEvent(steps, step)
  assert.match(stepReason ?? '', /exceeded 300 steps/)
  const calls = emptyLoopGuard()
  for (let i = 0; i < DEFAULT_LOOP_LIMITS.maxToolCalls; i++) observeLoopEvent(calls, tool('bash', 'echo ' + String(i)))
  assert.match(observeLoopEvent(calls, tool('bash', 'echo last')) ?? '', /more than 600 tool calls/)
})

await test('loop guard: identical calls, consecutive repeats and same-tool hammering are detected', () => {
  const consecutive = emptyLoopGuard()
  for (let i = 0; i < DEFAULT_LOOP_LIMITS.maxConsecutiveSignature; i++) assert.equal(observeLoopEvent(consecutive, tool('read_file', '{"path":"x"}')), undefined)
  assert.match(observeLoopEvent(consecutive, tool('read_file', '{"path":"x"}')) ?? '', /repeated identical tool call read_file.*in a row/)

  const repeated = emptyLoopGuard()
  const call = tool('read_file', '{"path":"x"}')
  for (let i = 0; i < DEFAULT_LOOP_LIMITS.maxRepeatedSignature; i++) {
    observeLoopEvent(repeated, call)
    observeLoopEvent(repeated, tool('bash', 'ls'))
  }
  const repeatReason = observeLoopEvent(repeated, call)
  assert.match(repeatReason ?? '', /identical tool call read_file.*repeated/)

  const sameTool = emptyLoopGuard()
  let reason: string | undefined
  for (let i = 0; i < DEFAULT_LOOP_LIMITS.maxSameTool + 2 && reason === undefined; i++) reason = observeLoopEvent(sameTool, tool('bash', 'echo ' + String(i)))
  assert.match(reason ?? '', /tool bash called 301 times/)
})

await test('loop guard: whitespace-only argument changes count as the same signature; independent states do not leak', () => {
  const state = emptyLoopGuard()
  const a = observeLoopEvent(state, tool('bash', 'echo   hi'))
  assert.equal(a, undefined)
  for (let i = 0; i < DEFAULT_LOOP_LIMITS.maxConsecutiveSignature - 1; i++) observeLoopEvent(state, tool('bash', 'echo hi'))
  assert.match(observeLoopEvent(state, tool('bash', 'echo  hi')) ?? '', /repeated identical tool call bash/)
  const other = emptyLoopGuard()
  assert.equal(feed(other, [step, tool('bash', 'echo hi')]), undefined)
  assert.equal(other.steps, 1)
})
