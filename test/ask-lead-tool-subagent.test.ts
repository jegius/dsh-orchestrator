/** ask_lead wiring: tool registration/handler and author-child binding/stop without fallback retry. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import { InputRequestStop, orchestratorChildFor } from '../src/host/active-children.ts'
import { runSubagentChild, type ChildRunRequest } from '../src/host/subagent-child.ts'
import { registerOrchestratorTools } from '../src/host/tools.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

interface RegisteredTool {
  name: string
  execute: (args: Record<string, unknown>, exec: Record<string, unknown>) => Promise<unknown>
}

await test('registerOrchestratorTools registers ask_lead and forwards the calling agent id + input to service.askLead', async () => {
  const registered = new Map<string, RegisteredTool>()
  const calls: { agentId: string; input: Record<string, unknown> }[] = []
  const ctx = {
    tools: { register: (tool: RegisteredTool) => { registered.set(tool.name, tool); return () => undefined } },
    effect: (callback: () => (() => void) | undefined) => { callback(); return () => undefined },
    get: () => undefined,
  }
  const service = {
    askLead: (agentId: string, input: Record<string, unknown>) => {
      calls.push({ agentId, input })
      return Promise.resolve({ requestId: 'input-1', status: 'waiting', message: 'STOP now' })
    },
  }
  registerOrchestratorTools(ctx as never, service as never)
  const tool = registered.get('ask_lead')
  assert.ok(tool !== undefined, 'ask_lead tool is registered')
  const result = await tool.execute({ question: 'Нужен GH_TOKEN?', kind: 'credential', details: 'gh auth login' }, { agent: { id: 'child-1' } })
  assert.deepEqual(result, { requestId: 'input-1', status: 'waiting', message: 'STOP now' })
  assert.deepEqual(calls, [{ agentId: 'child-1', input: { question: 'Нужен GH_TOKEN?', kind: 'credential', details: 'gh auth login' } }])
  await assert.rejects(() => tool.execute({ question: 'x' }, {}), /only available to agents working inside an orchestrator task/)
})

interface FakeActivation {
  childId: string
  result: Promise<{ output: readonly unknown[]; stopReason: string }>
  dispose: () => Promise<void>
}

function fakeRuntime(onStart?: (signal: AbortSignal) => void): { ctx: never; starts: () => number } {
  let starts = 0
  const startActivation = (spec: Record<string, unknown>): Promise<FakeActivation> => {
    starts += 1
    const signal = spec['signal'] as AbortSignal
    onStart?.(signal)
    return Promise.resolve({
      childId: 'child-1',
      result: new Promise(resolve => {
        signal.addEventListener('abort', () => { resolve({ output: [], stopReason: 'aborted' }) }, { once: true })
      }),
      dispose: () => Promise.resolve(),
    })
  }
  return { ctx: { on: () => () => undefined, subagents: { startActivation } } as never, starts: () => starts }
}

await test('author child with askLead registers a binding; stopping it aborts only the child and rejects with InputRequestStop (no fallback retry)', async () => {
  const run = codingRun('/tmp/ask-lead-child')
  run.status = 'running'
  const task = taskOf(run, 'impl-backend')
  task.status = 'in_progress'
  const baseRole = BUILTIN_ROLES.find(role => role.id === 'backend-dev')
  assert.ok(baseRole !== undefined)
  const role = { ...baseRole, model: { kind: 'dsh' as const, provider: 'test-provider', model: 'test-model' }, fallbackModel: { kind: 'dsh' as const, provider: 'fallback-provider', model: 'fallback-model' }, modelAuto: false }
  const runtime = fakeRuntime()
  const controller = new AbortController()
  const request = {
    ctx: runtime.ctx, memberProvider: 'spawn', parent: { id: 'parent' } as unknown as Agent, run, task, role,
    namePrefix: 'expert', prompt: 'do the task', signal: controller.signal, askLead: true,
  } as unknown as ChildRunRequest
  const pending = runSubagentChild(request)
  await new Promise(resolve => setTimeout(resolve, 20))
  const binding = orchestratorChildFor('child-1')
  assert.ok(binding !== undefined, 'the child session is bound to its run/task')
  assert.equal(binding.runId, run.id)
  assert.equal(binding.taskId, task.id)
  binding.stop()
  const error = await pending.then(() => undefined, (caught: unknown) => caught)
  assert.ok(error instanceof InputRequestStop, 'stop surfaces InputRequestStop, got: ' + String(error))
  assert.equal(runtime.starts(), 1, 'no fallback retry after ask_lead stop')
  assert.equal(orchestratorChildFor('child-1'), undefined, 'binding is released after teardown')
})

await test('review/final children (askLead not set) are not bound and see no stop signal', async () => {
  const run = codingRun('/tmp/ask-lead-child2')
  const task = taskOf(run, 'impl-backend')
  const baseRole = BUILTIN_ROLES.find(candidate => candidate.id === 'reviewer')
  assert.ok(baseRole !== undefined)
  const role = { ...baseRole, model: { kind: 'dsh' as const, provider: 'test-provider', model: 'test-model' }, modelAuto: false }
  const runtime = fakeRuntime()
  const controller = new AbortController()
  const pending = runSubagentChild({
    ctx: runtime.ctx, memberProvider: 'spawn', parent: { id: 'parent' } as unknown as Agent, run, task, role,
    namePrefix: 'reviewer', prompt: 'review', signal: controller.signal,
  })
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(orchestratorChildFor('child-1'), undefined)
  controller.abort()
  await assert.rejects(pending)
})
