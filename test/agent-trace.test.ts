/** Agent trace: extraction from DSH child events, observer wiring, per-task sink and caps. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { appendAgentTrace, AGENT_TRACE_LIMITS, type AgentTraceEvent } from '../src/core/agent-trace.ts'
import { assistantTraceEvents, attemptTraceEvents, toolCallTraceEvent, toolResultTraceEvent } from '../src/host/agent-trace-events.ts'
import { observeChildSession } from '../src/host/child-observer.ts'
import { createRunUsageHandle } from '../src/host/run-usage.ts'
import type { Run, Task } from '../src/core/types.ts'

const MODEL = 'deepseek-account/deepseek-flash'
const STAMP = '2026-12-20T00:00:00.000Z'

function task(): Task {
  return {
    id: 't1', runId: 'run-trace', key: 'answer', title: 'Answer', description: '', roleId: 'backend-dev', stage: 'implementation', status: 'in_progress', dependsOn: [],
    skillIds: [], acceptanceCriteria: [], writeScopes: [], review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: [] },
    attempts: 2, reviewRound: 1, reviews: [{ id: 'rv1', taskId: 't1', round: 1, reviewerRoleId: 'reviewer', verdict: 'pass', summary: 'ok', findings: [], checks: [], criteria: [], source: 'dsh', createdAt: STAMP }],
    createdAt: STAMP, updatedAt: STAMP,
  }
}

function run(): Run {
  return {
    id: 'run-trace', request: 'Trace me', mode: 'live', demo: false, status: 'running', playbookId: 'quick_answer',
    routing: { source: 'user', playbookId: 'quick_answer', roleIds: ['backend-dev', 'reviewer'], skillIds: [], reviewDepth: 'strict' },
    tasks: [], finalReview: { required: false, reviewerRoleId: 'reviewer', skillIds: [], maxRevisions: 1 },
    counters: { revisions: 0, tasksTotal: 1, tasksDone: 0 },
    limits: { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 },
    createdAt: STAMP, updatedAt: STAMP, revision: 1, eventSeq: 0, events: [],
  }
}

function assertContentEvents(events: AgentTraceEvent[]): void {
  assert.deepEqual(events.map(event => event.kind), ['reasoning', 'message'])
  assert.equal(events[0]?.text, 'Let me think.')
  assert.equal(events[0]?.model, MODEL)
  assert.equal(events[0]?.step, 2)
  assert.equal(events[1]?.text, 'Final answer')
}

function assertStreamEvents(events: AgentTraceEvent[]): void {
  assert.equal(events[0]?.text, 'ab')
  assert.equal(events[0]?.model, 'qwen/model')
  assert.equal(events[1]?.text, 'cd')
}

function assertObserverTrace(trace: AgentTraceEvent[]): void {
  assert.deepEqual(trace.map(event => event.kind), ['tool_call', 'tool_result', 'reasoning', 'message'])
  assert.equal(trace[0]?.toolName, 'bash')
  assert.equal(trace[1]?.toolName, 'bash')
  assert.equal(trace[1]?.text, 'files')
  assert.equal(trace[2]?.text, 'do it')
  assert.equal(trace[3]?.text, 'done')
}

await test('assistantTraceEvents: extracts reasoning + text + model from message content, falling back to stream chunks', () => {
  const fromContent = assistantTraceEvents({
    step: 2,
    message: { source: { provider: 'deepseek-account', model: 'deepseek-flash' }, content: [{ type: 'reasoning', text: 'Let me think.' }, { type: 'text', text: 'Final answer' }, { type: 'tool-call', id: 'c1', name: 'run_code' }] },
    stream: [],
  }, 'fallback/model')
  assertContentEvents(fromContent)

  const fromStream = assistantTraceEvents({
    step: 3,
    message: { content: [] },
    stream: [{ type: 'reasoning-chunks', texts: ['a', 'b'] }, { type: 'text-chunks', texts: ['c', 'd'] }],
  }, 'qwen/model')
  assertStreamEvents(fromStream)

  const reasoningOnly = assistantTraceEvents({ step: 1, message: { content: [{ type: 'reasoning', text: 'only thinking' }] } }, 'x/y')
  assert.deepEqual(reasoningOnly.map(event => event.kind), ['reasoning'])
  assert.deepEqual(assistantTraceEvents(undefined, 'x/y'), [])
})

await test('attemptTraceEvents: marks uncommitted stream fragments as incomplete', () => {
  const events = attemptTraceEvents({ step: 4, stream: [{ type: 'reasoning-chunks', texts: ['hmm'] }, { type: 'text-chunks', texts: ['partial'] }] }, 'qwen/model')
  assert.equal(events.length, 2)
  assert.equal(events[0]?.kind, 'reasoning')
  assert.equal(events[0]?.incomplete, true)
  assert.equal(events[0]?.text, 'hmm')
  assert.equal(events[1]?.kind, 'message')
  assert.equal(events[1]?.incomplete, true)
  assert.deepEqual(attemptTraceEvents({ stream: [] }, 'm'), [])
})

await test('tool events: names, arguments, callId, result text/error and isError mapping', () => {
  const call = toolCallTraceEvent({ step: 2, callId: 'c1', name: 'run_code', arguments: '{"code":"1+1"}' }, MODEL)
  assert.equal(call?.kind, 'tool_call')
  assert.equal(call?.toolName, 'run_code')
  assert.equal(call?.arguments, '{"code":"1+1"}')
  assert.equal(call?.toolCallId, 'c1')
  assert.equal(toolCallTraceEvent(undefined, MODEL), undefined)

  assertToolResult()
})

function assertToolResult(): void {
  const ok = toolResultTraceEvent({ step: 2, message: { isError: false, toolCallId: 'c1', content: [{ type: 'text', text: 'result-text' }] } }, 'run_code', MODEL)
  assert.equal(ok?.kind, 'tool_result')
  assert.equal(ok?.ok, true)
  assert.equal(ok?.text, 'result-text')
  assert.equal(ok?.toolName, 'run_code')
  assert.equal(ok?.toolCallId, 'c1')

  const failed = toolResultTraceEvent({ step: 2, message: { isError: true, content: [] }, error: { name: 'ToolError', reason: 'boom' } }, 'bash', MODEL)
  assert.equal(failed?.ok, false)
  assert.equal(failed?.text, 'boom')
  assert.equal(toolResultTraceEvent(undefined, 'bash', MODEL), undefined)
}

await test('observeChildSession: emits trace events for reasoning, tool calls/results and messages of the child only', () => {
  let handler: ((session: { id?: string }, event: { type: string; data?: unknown }) => void) | undefined
  const ctx = { on: (_event: string, listener: typeof handler) => { handler = listener; return () => { handler = undefined } } }
  const trace: AgentTraceEvent[] = []
  const observer = observeChildSession(ctx, { childId: 'child-1', model: MODEL, onTrace: event => { trace.push(event) } })
  const send = (type: string, data: unknown, id = 'child-1'): void => { handler?.({ id }, { type, data }) }
  send('tool/call', { step: 1, callId: 'c1', name: 'bash', arguments: '{"command":"ls"}' })
  send('tool/result', { step: 1, message: { isError: false, toolCallId: 'c1', content: [{ type: 'text', text: 'files' }] } })
  send('assistant/message', { step: 1, message: { source: { provider: 'deepseek-account', model: 'deepseek-flash' }, content: [{ type: 'reasoning', text: 'do it' }, { type: 'text', text: 'done' }] }, stream: [] })
  send('tool/call', { step: 2, callId: 'c2', name: 'ignored', arguments: '{}' }, 'other-child')
  assertObserverTrace(trace)
  observer.dispose()
  send('assistant/message', { step: 3, message: { content: [{ type: 'reasoning', text: 'after dispose' }] } })
  assert.equal(trace.length, 4)
})

function assertEntryMeta(entry: NonNullable<ReturnType<typeof appendAgentTrace>['entries'][number]>): void {
  assert.equal(entry.id, 'author:backend-dev:a2:1')
  assert.equal(entry.stage, 'author')
  assert.equal(entry.attempt, 2)
  assert.equal(entry.round, undefined)
  assert.equal(entry.text?.length, AGENT_TRACE_LIMITS.maxEntryChars + 1, 'clipped with ellipsis')
}

function assertSlidingWindow(trace: ReturnType<typeof appendAgentTrace> | undefined): void {
  assert.equal(trace?.truncated, true)
  assert.ok((trace?.entries.length ?? 0) < 20, 'character cap keeps a sliding window')
  const after = appendAgentTrace(trace, { stage: 'author', roleId: 'backend-dev', attempt: 1 }, { kind: 'message', text: 'late' })
  assert.equal(after.truncated, true, 'truncation flag stays set once old entries were dropped')
  assert.equal(after.entries.at(-1)?.text, 'late', 'the newest event is always retained')
  assert.equal(after.entries.length, trace?.entries.length, 'window size stays within the cap')
  assert.equal(new Set(after.entries.map(entry => entry.id)).size, after.entries.length, 'entry ids stay unique after dropping oldest')
}

function assertAppendCaps(first: ReturnType<typeof appendAgentTrace>): void {
  const review = appendAgentTrace(first, { stage: 'review', roleId: 'reviewer', round: 2 }, { kind: 'tool_call', toolName: 'bash', arguments: 'y'.repeat(AGENT_TRACE_LIMITS.maxArgumentChars + 10) })
  assert.equal(review.entries[1]?.id, 'review:reviewer:r2:2')
  assert.equal(review.entries[1]?.round, 2)
  assert.equal(review.entries[1]?.arguments?.length, AGENT_TRACE_LIMITS.maxArgumentChars + 1)
  const heavy: AgentTraceEvent = { kind: 'reasoning', text: 'z'.repeat(AGENT_TRACE_LIMITS.maxEntryChars) }
  let trace = undefined as ReturnType<typeof appendAgentTrace> | undefined
  for (let index = 0; index < 20; index += 1) trace = appendAgentTrace(trace, { stage: 'author', roleId: 'backend-dev', attempt: 1 }, heavy)
  assertSlidingWindow(trace)
}

/** Cross-attempt sliding window: a retry's events keep replacing the oldest entries instead of being dropped. */
function assertRetryTrace(first: ReturnType<typeof appendAgentTrace>): void {
  let trace = first
  const heavy: AgentTraceEvent = { kind: 'reasoning', text: 'z'.repeat(AGENT_TRACE_LIMITS.maxEntryChars) }
  for (let index = 0; index < 20; index += 1) trace = appendAgentTrace(trace, { stage: 'author', roleId: 'backend-dev', attempt: 1 }, heavy)
  for (let index = 0; index < 6; index += 1) trace = appendAgentTrace(trace, { stage: 'author', roleId: 'backend-dev', attempt: 2 }, { kind: 'tool_call', toolName: 'job_output', step: 48, arguments: '{"wait":true}' })
  const attempt2 = trace.entries.filter(entry => entry.attempt === 2)
  assert.equal(attempt2.length, 6, 'attempt 2 events are recorded even after attempt 1 filled the budget')
  assert.equal(new Set(trace.entries.map(entry => entry.id)).size, trace.entries.length, 'attempt 2 ids do not collide with attempt 1')
  assert.equal(trace.truncated, true)
  assert.equal(trace.entries.at(-1)?.attempt, 2, 'latest attempt stays visible in the trace window')
  assert.ok(trace.entries.every(entry => entry.id.endsWith(':' + entry.id.slice(entry.id.lastIndexOf(':') + 1))), 'ids keep the sequence suffix')
}

function assertTaskTrace(target: Task): void {
  const trace = target.agentTrace
  assert.ok(trace)
  assert.equal(trace.entries.length, 2)
  const author = trace.entries[0]
  const review = trace.entries[1]
  assert.ok(author)
  assert.ok(review)
  assert.equal(author.stage, 'author')
  assert.equal(author.roleId, 'backend-dev')
  assert.equal(author.attempt, 2)
  assert.equal(review.stage, 'review')
  assert.equal(review.roleId, 'reviewer')
  assert.equal(review.round, 2, 'next review round derived from existing reviews')
}

await test('appendAgentTrace: metadata, clipping, entry/character caps and truncation flag', () => {
  const first = appendAgentTrace(undefined, { stage: 'author', roleId: 'backend-dev', attempt: 2 }, { kind: 'reasoning', model: MODEL, step: 1, text: 'x'.repeat(AGENT_TRACE_LIMITS.maxEntryChars + 50) })
  const entry = first.entries[0]
  assert.ok(entry)
  assertEntryMeta(entry)
  assertAppendCaps(first)
  assertRetryTrace(first)
})

await test('run-usage: trace sink records author/reviewer entries with attempt/round metadata on the task', () => {
  const target = task()
  const usage = createRunUsageHandle(run()).forTask(target)
  usage.author.trace({ kind: 'reasoning', text: 'author thought', model: MODEL })
  const reviewUsage = usage.review()
  reviewUsage.trace({ kind: 'message', text: 'reviewer verdict', model: MODEL })
  assertTaskTrace(target)
})
