/** Live parent wiring: external caller agent vs anchor composed with the deployment preset. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BUILTIN_ROLES, DEFAULT_SETTINGS, createRun, expandPlaybook, getPlaybook, heuristicRoute, type RoleConfig, type Run, type Task } from '../src/core/index.ts'
import { DshSubagentAdapter } from '../src/host/runner-dsh.ts'

type Handler = (session: { id?: string }, event: { type: string; data?: unknown }) => void

interface FakeHost {
  ctx: never
  created: Record<string, unknown>[]
  mounts: { id: string; ctx: unknown }[]
  startSpec: () => Record<string, unknown> | undefined
  anchorAgent: { id: string }
  started: Promise<void>
  resolveChild: (value: unknown) => void
}

function makeHost(): FakeHost {
  const handlers: Handler[] = []
  const created: Record<string, unknown>[] = []
  const mounts: { id: string; ctx: unknown }[] = []
  let startSpec: Record<string, unknown> | undefined
  let resolveChild: ((value: unknown) => void) | undefined
  let startedResolve: (() => void) | undefined
  const started = new Promise<void>(resolve => { startedResolve = resolve })
  const anchorAgent = { id: 'anchor-agent' }
  const presets = {
    resolve: (): Promise<{ id: string }> => Promise.resolve({ id: 'standard' }),
    mount: (agentCtx: unknown, id: string): Promise<void> => { mounts.push({ id, ctx: agentCtx }); return Promise.resolve() },
  }
  const ctx = {
    get: (name: string) => name === 'agentPresets' ? presets : undefined,
    on: (_name: string, handler: Handler) => { handlers.push(handler); return () => undefined },
    agents: {
      create: (options: Record<string, unknown>): Promise<{ agent: { id: string }; dispose: () => Promise<void> }> => {
        created.push(options)
        const setup = options['setup'] as ((agentCtx: unknown) => Promise<void>) | undefined
        const handle = { agent: anchorAgent, dispose: (): Promise<void> => Promise.resolve() }
        return setup === undefined ? Promise.resolve(handle) : setup({ scoped: 'anchor' }).then(() => handle)
      },
    },
    subagents: {
      startActivation: (spec: Record<string, unknown>): Promise<{ childId: string; result: Promise<unknown>; dispose: () => Promise<void> }> => {
        startSpec = spec
        const result = new Promise<unknown>(resolve => { resolveChild = resolve })
        startedResolve?.()
        return Promise.resolve({ childId: 'child-1', result, dispose: (): Promise<void> => Promise.resolve() })
      },
    },
  }
  return {
    ctx: ctx as never,
    created,
    mounts,
    startSpec: () => startSpec,
    anchorAgent,
    started,
    resolveChild: value => resolveChild?.(value),
  }
}

function fixtures(): { run: Run; task: Task; role: RoleConfig } {
  const base = BUILTIN_ROLES.find(item => item.id === 'backend-dev')
  assert.ok(base)
  const role: RoleConfig = { ...base, id: 'backend-dev', model: { kind: 'dsh', provider: 'qwen-tailscale', model: 'Qwen3.8' } }
  const request = 'Implement a small change.'
  const route = heuristicRoute(request, { playbooks: [], roles: BUILTIN_ROLES, skills: [] }, { playbookId: 'coding', roleIds: ['teamlead', 'backend-dev', 'reviewer'], expertRoleId: 'backend-dev' })
  const playbook = getPlaybook('coding')
  assert.ok(playbook)
  const tasks = expandPlaybook(playbook, route, request)
  const run = createRun({ id: 'run-parent', request, mode: 'live', demo: false, playbook, routing: route, tasks, limits: DEFAULT_SETTINGS.review })
  const task = run.tasks[0]
  assert.ok(task)
  task.roleId = 'backend-dev'
  return { run, task, role }
}

await test('live adapter: a run without a caller gets an anchor composed with the default preset (tools for children)', async () => {
  const host = makeHost()
  const adapter = new DshSubagentAdapter(host.ctx, { memberProvider: 'spawn', anchorBinding: () => ({ kind: 'dsh', provider: 'qwen-tailscale', model: 'Qwen3.8' }) })
  const { run, task, role } = fixtures()
  const pending = adapter.executeTask({ run, task, role, skills: [], signal: new AbortController().signal })
  await host.started
  assert.equal(host.created.length, 1, 'anchor agent created')
  const meta = host.created[0]?.['meta'] as Record<string, unknown> | undefined
  assert.equal(meta?.['agentPreset'], 'standard', 'anchor records the resolved preset')
  assert.equal(meta?.['cwd'], run.cwd, 'anchor inherits the run cwd')
  assert.deepEqual(host.mounts, [{ id: 'standard', ctx: { scoped: 'anchor' } }], 'preset is mounted into the anchor scope during setup')
  assert.equal(host.startSpec()?.['parent'], host.anchorAgent, 'child activation uses the anchor as parent')
  host.resolveChild({ output: [{ type: 'text', text: 'artifact from anchor' }], stopReason: 'completed' })
  const artifact = await pending
  assert.equal(artifact.content, 'artifact from anchor')
  await adapter.dispose()
})

await test('live adapter: a caller agent registered via orchestrator_run is used directly as parent (inherits caller preset, no extra anchor)', async () => {
  const host = makeHost()
  const adapter = new DshSubagentAdapter(host.ctx, { memberProvider: 'spawn', anchorBinding: () => ({ kind: 'dsh', provider: 'qwen-tailscale', model: 'Qwen3.8' }) })
  const { run, task, role } = fixtures()
  const externalParent = { id: 'root-session-agent' }
  adapter.registerParent(run.id, externalParent as never)
  const pending = adapter.executeTask({ run, task, role, skills: [], signal: new AbortController().signal })
  await host.started
  assert.equal(host.created.length, 0, 'no anchor created when the caller is live')
  assert.deepEqual(host.mounts, [], 'no preset mounted on a separate anchor')
  assert.equal(host.startSpec()?.['parent'], externalParent, 'child activation uses the live caller as parent')
  host.resolveChild({ output: [{ type: 'text', text: 'artifact from caller' }], stopReason: 'completed' })
  const artifact = await pending
  assert.equal(artifact.content, 'artifact from caller')
  await adapter.releaseRun(run.id)
  await adapter.dispose()
})
