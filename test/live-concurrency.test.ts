/** Live adapter starts multiple child activations concurrently (fake DSH runtime). */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BUILTIN_ROLES, DEFAULT_SETTINGS, createRun, expandPlaybook, getPlaybook, heuristicRoute, type RoleConfig, type Run, type Task } from '../src/core/index.ts'
import { DshSubagentAdapter } from '../src/host/runner-dsh.ts'

type Handler = (session: { id?: string }, event: { type: string; data?: unknown }) => void

function fixtures(): { run: Run; tasks: Task[]; role: RoleConfig } {
  const base = BUILTIN_ROLES.find(item => item.id === 'backend-dev')
  assert.ok(base)
  const role: RoleConfig = { ...base, id: 'backend-dev', model: { kind: 'dsh', provider: 'qwen-tailscale', model: 'Qwen3.8' } }
  const request = 'Implement a small change.'
  const route = heuristicRoute(request, { playbooks: [], roles: BUILTIN_ROLES, skills: [] }, { playbookId: 'coding', roleIds: ['teamlead', 'backend-dev', 'reviewer'], expertRoleId: 'backend-dev' })
  const playbook = getPlaybook('coding')
  assert.ok(playbook)
  const tasks = expandPlaybook(playbook, route, request)
  const run = createRun({ id: 'run-conc', request, mode: 'live', demo: false, playbook, routing: route, tasks, limits: DEFAULT_SETTINGS.review })
  const first = run.tasks[0]
  const second = run.tasks[1]
  assert.ok(first && second)
  first.roleId = 'backend-dev'
  second.roleId = 'backend-dev'
  return { run, tasks: [first, second], role }
}

await test('DshSubagentAdapter: two tasks running in parallel spawn two child activations concurrently', async () => {
  const handlers: Handler[] = []
  const specs: Record<string, unknown>[] = []
  const resolvers: ((value: unknown) => void)[] = []
  const parent = { id: 'root-agent' }
  const ctx = {
    on: (_name: string, handler: Handler) => { handlers.push(handler); return () => undefined },
    agents: { create: () => Promise.reject(new Error('external parent must be used, no anchor')) },
    subagents: {
      startActivation: (spec: Record<string, unknown>) => {
        specs.push(spec)
        const result = new Promise<unknown>(resolve => { resolvers.push(resolve) })
        return Promise.resolve({ childId: 'child-' + String(specs.length), result, dispose: () => Promise.resolve() })
      },
    },
  }
  const adapter = new DshSubagentAdapter(ctx as never, { memberProvider: 'spawn', anchorBinding: () => ({ kind: 'dsh', provider: 'qwen-tailscale', model: 'Qwen3.8' }) })
  const { run, tasks, role } = fixtures()
  adapter.registerParent(run.id, parent as never)
  const pending = tasks.map(task => adapter.executeTask({ run, task, role, skills: [], signal: new AbortController().signal }))
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(specs.length, 2, 'both child activations were started before either finished')
  assert.equal(specs.every(spec => spec['parent'] === parent), true, 'both children use the live caller as parent')
  assert.notEqual(specs[0]?.['name'], specs[1]?.['name'], 'children get distinct names/labels')
  resolvers.forEach((resolve, index) => { resolve({ output: [{ type: 'text', text: 'artifact ' + String(index) }], stopReason: 'completed' }) })
  const artifacts = await Promise.all(pending)
  assert.deepEqual(artifacts.map(artifact => artifact.content), ['artifact 0', 'artifact 1'])
  await adapter.releaseRun(run.id)
  await adapter.dispose()
})

await test('DshSubagentAdapter: four parallel task activations are admitted at once (concurrency 4)', async () => {
  const handlers: Handler[] = []
  const specs: Record<string, unknown>[] = []
  const resolvers: ((value: unknown) => void)[] = []
  const ctx = {
    on: (_name: string, handler: Handler) => { handlers.push(handler); return () => undefined },
    agents: { create: () => Promise.reject(new Error('no anchor')) },
    subagents: {
      startActivation: (spec: Record<string, unknown>) => {
        specs.push(spec)
        const result = new Promise<unknown>(resolve => { resolvers.push(resolve) })
        return Promise.resolve({ childId: 'child-' + String(specs.length), result, dispose: () => Promise.resolve() })
      },
    },
  }
  const adapter = new DshSubagentAdapter(ctx as never, { memberProvider: 'spawn', anchorBinding: () => ({ kind: 'dsh', provider: 'qwen-tailscale', model: 'Qwen3.8' }) })
  const { run, tasks, role } = fixtures()
  adapter.registerParent(run.id, { id: 'root-agent' } as never)
  const [first, second] = tasks
  assert.ok(first && second)
  const four: Task[] = [first, second, { ...first, id: 'task-3', key: 'third' }, { ...first, id: 'task-4', key: 'fourth' }]
  const pending = four.map(task => adapter.executeTask({ run, task, role, skills: [], signal: new AbortController().signal }))
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(specs.length, 4, 'all four child activations are in flight together')
  resolvers.forEach((resolve, index) => { resolve({ output: [{ type: 'text', text: 'artifact ' + String(index) }], stopReason: 'completed' }) })
  await Promise.all(pending)
  await adapter.releaseRun(run.id)
  await adapter.dispose()
})
