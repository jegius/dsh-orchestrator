/**
 * Reproduction (RED): orchestrator_run must technically reject nested calls
 * from delegated subagents (session header delegationDepth > 0).
 *
 * Bug report: the only protection today is prompt policy (session-prompt.ts);
 * src/host/tools.ts checks only "mode === 'live' && !exec.agent", so a subagent
 * at delegation depth 1+ can start live/demo runs unbounded.
 * Expected: reject before createRun/waitForRun with a clear message.
 * Actual (pre-fix): createRun is called and waitForRun blocks on the new run.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Run } from '../src/core/index.ts'
import { registerOrchestratorTools } from '../src/host/tools.ts'

interface ToolDef {
  name: string
  execute: (args: Record<string, unknown>, exec: Record<string, unknown>) => Promise<Record<string, unknown>>
}

interface Harness {
  runTool: ToolDef
  createRunCalls: () => number
}

/** One orchestrator_run tool captured from a fake context with a counting fake service. */
function harness(): Harness {
  const defs: ToolDef[] = []
  const ctx = {
    tools: { register: (definition: unknown) => { defs.push(definition as ToolDef); return () => undefined } },
    get: (name: string) => (name === 'systemPrompt' ? { section: () => () => undefined } : undefined),
    effect: (fn: () => unknown) => { fn(); return () => undefined },
  }
  const run: Run = {
    id: 'run-nested', request: 'Do it', mode: 'live', demo: false, status: 'completed', playbookId: 'coding',
    routing: { source: 'user', playbookId: 'coding', roleIds: ['teamlead'], skillIds: [], reviewDepth: 'strict' },
    tasks: [], finalReview: { required: true, reviewerRoleId: 'teamlead', skillIds: [], maxRevisions: 1 }, counters: {} as never,
    limits: {} as never, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), revision: 1, eventSeq: 0, events: [],
    artifact: { summary: 'Done', content: 'Done' },
  }
  let createRunCalls = 0
  const service = {
    createRun: () => { createRunCalls += 1; return Promise.resolve({ run, state: {} }) },
    waitForRun: () => Promise.resolve(run),
    getRun: () => run,
    getActiveRun: () => run,
    runAction: () => Promise.resolve({ run, state: {} }),
  }
  registerOrchestratorTools(ctx as never, service as never)
  const runTool = defs.find(def => def.name === 'orchestrator_run')
  assert.ok(runTool)
  return { runTool, createRunCalls: () => createRunCalls }
}

/** A session-backed agent fake mirroring Agent.session.header.delegationDepth. */
function sessionAgent(depth: number | undefined): Record<string, unknown> {
  return {
    id: 'agent-under-test',
    session: { header: { id: 'session-under-test', version: 4, createdAt: 0, isSeeded: false, ...(depth === undefined ? {} : { delegationDepth: depth }) } },
  }
}

async function expectNestedRejection(depth: number): Promise<void> {
  const h = harness()
  await assert.rejects(
    h.runTool.execute({ request: 'nested work' }, { agent: sessionAgent(depth), signal: new AbortController().signal }),
    (error: unknown) => {
      assert.match((error as Error).message, /nested/i)
      assert.match((error as Error).message, new RegExp('delegation depth ' + String(depth)))
      return true
    },
  )
  assert.equal(h.createRunCalls(), 0, 'createRun must NOT be called for a nested caller')
}

await test('REPRO: nested orchestrator_run from a delegation-depth-1 subagent must reject without createRun', async () => {
  await expectNestedRejection(1)
})

await test('REPRO: nested orchestrator_run from a delegation-depth-2 subagent must reject without createRun', async () => {
  await expectNestedRejection(2)
})

await test('REPRO guard: nested demo-mode call from a depth-1 subagent must also reject', async () => {
  const h = harness()
  await assert.rejects(
    h.runTool.execute({ request: 'nested demo', mode: 'demo' }, { agent: sessionAgent(1), signal: new AbortController().signal }),
    /nested/i,
  )
  assert.equal(h.createRunCalls(), 0, 'createRun must NOT be called for a nested demo caller')
})

await test('control: root callers (depth 0/undefined, sessionless fake agent, demo without agent) stay allowed', async () => {
  const h = harness()
  const root = await h.runTool.execute({ request: 'root live' }, { agent: sessionAgent(0), signal: new AbortController().signal })
  assert.equal(root['runId'], 'run-nested')
  const noDepth = await h.runTool.execute({ request: 'root no depth' }, { agent: sessionAgent(undefined), signal: new AbortController().signal })
  assert.equal(noDepth['runId'], 'run-nested')
  const legacy = await h.runTool.execute({ request: 'legacy fake agent' }, { agent: { id: 'session-agent' }, signal: new AbortController().signal })
  assert.equal(legacy['runId'], 'run-nested')
  const noAgent = await h.runTool.execute({ request: 'demo no agent', mode: 'demo' }, { signal: new AbortController().signal })
  assert.equal(noAgent['runId'], 'run-nested')
  assert.equal(h.createRunCalls(), 4, 'all four root paths must reach createRun')
})
