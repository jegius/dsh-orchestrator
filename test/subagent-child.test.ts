/** Live child execution: usage deltas, loop-guard abort, deadline cancellation and fallback chain. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BUILTIN_ROLES, DEFAULT_SETTINGS, createRun, expandPlaybook, getPlaybook, heuristicRoute, type ModelUsage, type RoleConfig, type Run, type Task } from '../src/core/index.ts'
import { runSubagentChild } from '../src/host/subagent-child.ts'

type Handler = (session: { id?: string }, event: { type: string; data?: unknown }) => void

interface ActivationControl {
  resolve: (value: { output?: unknown[]; structured?: unknown; stopReason: string; diagnostic?: string }) => void
  reject: (error: Error) => void
}

interface FakeHost {
  ctx: never
  specs: Record<string, unknown>[]
  disposed: () => number
  handler: (event: { type: string; data?: unknown }) => void
  activations: ActivationControl[]
}

function makeHost(autoResolve?: { output?: unknown[]; stopReason: string }): FakeHost {
  const handlers: Handler[] = []
  const specs: Record<string, unknown>[] = []
  const controls: ActivationControl[] = []
  let disposed = 0
  const ctx = {
    on: (_name: string, handler: Handler) => { handlers.push(handler); return () => undefined },
    subagents: {
      startActivation: (spec: Record<string, unknown>) => {
        specs.push(spec)
        let resolveFn: ActivationControl['resolve'] = () => undefined
        let rejectFn: ActivationControl['reject'] = () => undefined
        const result = new Promise<{ output?: unknown[]; structured?: unknown; stopReason: string; diagnostic?: string }>((resolve, reject) => { resolveFn = resolve; rejectFn = reject })
        const control: ActivationControl = { resolve: resolveFn, reject: rejectFn }
        controls.push(control)
        if (autoResolve) resolveFn(autoResolve)
        return Promise.resolve({
          childId: 'child-1',
          result,
          dispose: () => {
            disposed += 1
            resolveFn({ output: [{ type: 'text', text: 'cancelled' }], stopReason: 'cancelled' })
            return Promise.resolve()
          },
        })
      },
    },
  }
  return {
    ctx: ctx as never,
    specs,
    activations: controls,
    disposed: () => disposed,
    handler: event => { for (const handler of handlers) handler({ id: 'child-1' }, event) },
  }
}

function fixtures(): { run: Run; task: Task; role: RoleConfig } {
  const base = BUILTIN_ROLES.find(item => item.id === 'backend-dev')
  assert.ok(base)
  const role: RoleConfig = { ...base, id: 'backend-dev', model: { kind: 'dsh', provider: 'qwen-tailscale', model: 'Qwen3.8' }, fallbackModel: { kind: 'dsh', provider: 'deepseek-account', model: 'deepseek-flash' } }
  const request = 'Implement a small change.'
  const route = heuristicRoute(request, { playbooks: [], roles: BUILTIN_ROLES, skills: [] }, { playbookId: 'coding', roleIds: ['teamlead', 'backend-dev', 'reviewer'], expertRoleId: 'backend-dev' })
  const playbook = getPlaybook('coding')
  assert.ok(playbook)
  const tasks = expandPlaybook(playbook, route, request)
  const run = createRun({ id: 'run-child', request, mode: 'live', demo: false, playbook, routing: route, tasks, limits: DEFAULT_SETTINGS.review })
  const task = run.tasks[0]
  assert.ok(task)
  task.roleId = 'backend-dev'
  return { run, task, role }
}

await test('runSubagentChild: reports token/activity usage, returns text/binding and disposes the activation', async () => {
  const host = makeHost()
  const { run, task, role } = fixtures()
  const usages: ModelUsage[] = []
  const promise = runSubagentChild({ ctx: host.ctx, memberProvider: 'spawn', parent: {} as never, run, task, role, namePrefix: 'expert', prompt: 'do it', signal: new AbortController().signal, onUsage: usage => { usages.push(usage) } })
  await new Promise(resolve => setTimeout(resolve, 0))
  host.handler({ type: 'step/start' })
  host.handler({ type: 'assistant/message', data: { usage: { inputTokens: 120, outputTokens: 30, reasoningTokens: 12 }, message: { source: { provider: 'qwen-tailscale', model: 'Qwen3.8' } } } })
  assert.equal(host.specs.length, 1)
  assert.equal(host.specs[0]?.['delivery'], 'caller')
  host.activations[0]?.resolve({ output: [{ type: 'text', text: 'done' }], structured: { ok: true }, stopReason: 'completed' })
  const result = await promise
  assert.equal(result.text, 'done')
  assert.deepEqual(result.structured, { ok: true })
  assert.equal(result.stopReason, 'completed')
  assert.deepEqual(result.binding, { kind: 'dsh', provider: 'qwen-tailscale', model: 'Qwen3.8' })
  assert.equal(result.fallbackFrom, undefined)
  assert.equal(usages.length, 2, 'one activity delta + one token sample')
  assert.equal(usages[1]?.reasoningTokens, 12)
  assert.equal(host.disposed(), 1)
})

await test('runSubagentChild: fallback model is tried after a failed primary and both attempts report usage', async () => {
  const host = makeHost()
  const { run, task, role } = fixtures()
  const usages: ModelUsage[] = []
  const promise = runSubagentChild({ ctx: host.ctx, memberProvider: 'spawn', parent: {} as never, run, task, role, namePrefix: 'expert', prompt: 'do it', signal: new AbortController().signal, onUsage: usage => { usages.push(usage) } })
  await new Promise(resolve => setTimeout(resolve, 0))
  host.handler({ type: 'assistant/message', data: { usage: { inputTokens: 50, outputTokens: 10 }, message: { source: { provider: 'qwen-tailscale', model: 'Qwen3.8' } } } })
  host.activations[0]?.reject(new Error('primary route failed'))
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(host.specs.length, 2, 'fallback activation is started')
  const fallbackLabel = host.specs[1]?.['label']
  assert.equal(typeof fallbackLabel, 'string')
  assert.match(fallbackLabel as string, /:fallback$/)
  host.activations[1]?.resolve({ output: [{ type: 'text', text: 'fallback text' }], stopReason: 'completed' })
  const result = await promise
  assert.equal(result.text, 'fallback text')
  assert.deepEqual(result.binding, { kind: 'dsh', provider: 'deepseek-account', model: 'deepseek-flash' })
  assert.equal(result.fallbackFrom?.kind === 'dsh' ? result.fallbackFrom.provider : undefined, 'qwen-tailscale')
  assert.equal(usages.length, 1)
  assert.equal(host.disposed(), 2)
})

await test('runSubagentChild: loop guard rejects promptly and disposes the looping activation', async () => {
  const host = makeHost()
  const { run, task, role } = fixtures()
  const promise = runSubagentChild({ ctx: host.ctx, memberProvider: 'spawn', parent: {} as never, run, task, role, namePrefix: 'expert', prompt: 'do it', signal: new AbortController().signal })
  await new Promise(resolve => setTimeout(resolve, 0))
  for (let index = 0; index < 6; index += 1) host.handler({ type: 'tool/call', data: { name: 'bash', arguments: 'while true; do echo x; done' } })
  await assert.rejects(promise, /Loop guard: repeated identical tool call bash/)
  assert.equal(host.disposed(), 1)
  assert.equal(host.specs.length, 1, 'no fallback retry after a loop guard abort')
})

await test('runSubagentChild: abort (task deadline/cancel) disposes the activation and rejects with the abort reason', async () => {
  const host = makeHost()
  const { run, task, role } = fixtures()
  const controller = new AbortController()
  const promise = runSubagentChild({ ctx: host.ctx, memberProvider: 'spawn', parent: {} as never, run, task, role, namePrefix: 'review', prompt: 'review it', signal: controller.signal })
  await new Promise(resolve => setTimeout(resolve, 0))
  controller.abort(new Error('timeout after 5ms during task x'))
  await assert.rejects(promise, /timeout after 5ms during task x/)
  assert.equal(host.disposed(), 1)
  assert.equal(host.specs.length, 1, 'aborted attempts are not retried with the fallback model')
})
