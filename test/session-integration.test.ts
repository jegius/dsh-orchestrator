/** DSH session integration: global prompt policy + extended orchestrator_run tool args. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CreateRunRequest, Run } from '../src/core/index.ts'
import {
  ORCHESTRATOR_SESSION_GUIDANCE,
  ORCHESTRATOR_SESSION_SECTION_NAME,
  ORCHESTRATOR_SESSION_SECTION_ORDER,
  registerOrchestratorSessionPrompt,
} from '../src/host/session-prompt.ts'
import { buildOrchestratorRunInput, registerOrchestratorTools } from '../src/host/tools.ts'

await test('session policy names orchestrator_run, model/cwd options, explicit playbooks and the human gate', () => {
  assert.ok(ORCHESTRATOR_SESSION_GUIDANCE.includes('orchestrator_run'))
  assert.ok(ORCHESTRATOR_SESSION_GUIDANCE.includes('leadProvider'))
  assert.ok(ORCHESTRATOR_SESSION_GUIDANCE.includes('leadModel'))
  assert.ok(ORCHESTRATOR_SESSION_GUIDANCE.includes('cwd'))
  assert.ok(ORCHESTRATOR_SESSION_GUIDANCE.includes('tool_pr'))
  assert.match(ORCHESTRATOR_SESSION_GUIDANCE, /NEVER merges/i)
  assert.match(ORCHESTRATOR_SESSION_GUIDANCE, /Only the root session agent/i)
  assert.ok(ORCHESTRATOR_SESSION_GUIDANCE.includes('orchestrator_status'))
  assert.ok(ORCHESTRATOR_SESSION_GUIDANCE.includes('orchestrator_cancel'))
  assert.ok(ORCHESTRATOR_SESSION_GUIDANCE.includes('skill_review'))
  assert.ok(ORCHESTRATOR_SESSION_GUIDANCE.includes('role_design'))
  assert.equal(ORCHESTRATOR_SESSION_SECTION_NAME, 'orchestrator:session-policy')
  assert.equal(ORCHESTRATOR_SESSION_SECTION_ORDER, 2850)
})

await test('registerOrchestratorSessionPrompt registers a global section, returns its disposer and tolerates missing service', () => {
  const sections: unknown[] = []
  let disposed = 0
  const promptRegistry = { section: (section: unknown) => { sections.push(section); return () => { disposed += 1 } } }
  const ctx = { get: (name: string) => (name === 'systemPrompt' ? promptRegistry : undefined) }
  const dispose = registerOrchestratorSessionPrompt(ctx)
  assert.equal(sections.length, 1)
  assert.deepEqual(sections[0], { name: 'orchestrator:session-policy', order: 2850, text: ORCHESTRATOR_SESSION_GUIDANCE, interpolate: false })
  assert.ok(dispose)
  dispose()
  assert.equal(disposed, 1)
  assert.equal(registerOrchestratorSessionPrompt({}), undefined)
  assert.equal(registerOrchestratorSessionPrompt(null), undefined)
})

await test('buildOrchestratorRunInput maps cwd, playbook and a per-run teamlead model; rejects half/empty model pairs', () => {
  const plain = buildOrchestratorRunInput({ request: 'Do the thing' })
  assert.deepEqual(plain, { request: 'Do the thing' })
  const full = buildOrchestratorRunInput({ request: 'Do the thing', playbookId: ' coding ', mode: 'demo', cwd: ' /tmp ', leadProvider: ' qwen-tailscale ', leadModel: ' Qwen3.8 ' })
  assert.deepEqual(full, {
    request: 'Do the thing',
    playbookId: 'coding',
    mode: 'demo',
    cwd: '/tmp',
    overrides: { leadModel: { provider: 'qwen-tailscale', model: 'Qwen3.8' } },
  })
  assert.throws(() => buildOrchestratorRunInput({ request: 'x', leadProvider: 'qwen-tailscale' }), /together/)
  assert.throws(() => buildOrchestratorRunInput({ request: 'x', leadModel: 'Qwen3.8' }), /together/)
  assert.throws(() => buildOrchestratorRunInput({ request: 'x', leadProvider: ' ', leadModel: 'Qwen3.8' }), /non-empty/)
  assert.equal(buildOrchestratorRunInput({ request: 'x', playbookId: '  ' }).playbookId, undefined)
})

await test('registerOrchestratorTools exposes extended orchestrator_run args and passes overrides/parent to createRun', async () => {
  const defs: { name: string; description: string; parameters: { properties?: Record<string, unknown> }; execute: (args: Record<string, unknown>, exec: Record<string, unknown>) => Promise<Record<string, unknown>> }[] = []
  const sections: unknown[] = []
  const ctx = {
    tools: { register: (definition: unknown) => { defs.push(definition as never); return () => undefined } },
    get: (name: string) => (name === 'systemPrompt' ? { section: (section: unknown) => { sections.push(section); return () => undefined } } : undefined),
    effect: (fn: () => unknown) => { fn(); return () => undefined },
  }
  const calls: { input: CreateRunRequest; options: Record<string, unknown> }[] = []
  const run: Run = {
    id: 'run-session', request: 'Do it', mode: 'live', demo: false, status: 'completed', playbookId: 'coding',
    routing: { source: 'user', playbookId: 'coding', roleIds: ['teamlead'], skillIds: [], reviewDepth: 'strict' },
    tasks: [], finalReview: { required: true, reviewerRoleId: 'teamlead', skillIds: [], maxRevisions: 1 }, counters: {} as never,
    limits: {} as never, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), revision: 1, eventSeq: 0, events: [],
    artifact: { summary: 'Done', content: 'Done' },
  }
  const service = {
    createRun: (input: CreateRunRequest, options: Record<string, unknown> = {}) => { calls.push({ input, options }); return Promise.resolve({ run, state: {} }) },
    waitForRun: () => Promise.resolve(run),
    getRun: () => run,
    getActiveRun: () => run,
    runAction: () => Promise.resolve({ run, state: {} }),
  }
  registerOrchestratorTools(ctx as never, service as never)
  const runTool = defs.find(def => def.name === 'orchestrator_run')
  assert.ok(runTool)
  assert.ok(runTool.parameters.properties?.['leadProvider'])
  assert.ok(runTool.parameters.properties?.['leadModel'])
  assert.ok(runTool.parameters.properties?.['cwd'])
  assert.ok(runTool.description.includes('tool_pr'))
  assert.equal(sections.length, 1, 'the session policy is registered once with the tool registry')
  const agent = { id: 'session-agent' }
  const result = await runTool.execute(
    { request: 'Implement X', playbookId: 'coding', leadProvider: 'qwen-tailscale', leadModel: 'Qwen3.8', cwd: '/tmp/work' },
    { agent, signal: new AbortController().signal },
  )
  assert.equal(result['runId'], 'run-session')
  assert.equal(result['status'], 'completed')
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0]?.input, {
    request: 'Implement X',
    playbookId: 'coding',
    mode: 'live',
    cwd: '/tmp/work',
    overrides: { leadModel: { provider: 'qwen-tailscale', model: 'Qwen3.8' } },
  })
  assert.equal(calls[0]?.options['parent'], agent, 'live runs use the calling session agent as parent')
  await assert.rejects(runTool.execute({ request: 'x', leadProvider: 'qwen-tailscale', mode: 'demo' }, {}), /together/)
})
