/**
 * Host role design (TDD): manual role creation validation, teamlead role_design
 * run start, and idempotent application of a completed, validated draft.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  BUILTIN_PLAYBOOKS,
  BUILTIN_ROLES,
  DEFAULT_SETTINGS,
  createRun,
  expandPlaybook,
  getPlaybook,
  heuristicRoute,
  roleDesignRequest,
  type CreateRunRequest,
  type CreateRunResponse,
  type ModelCatalogResponse,
  type OrchestratorState,
  type RoleConfig,
  type RoleCreateRequest,
  type RoleCreateResponse,
  type RoleDesignStartRequest,
  type Run,
  type SkillRecord,
} from '../src/core/index.ts'
import {
  applyRoleDesignRun,
  createCustomRole,
  startRoleDesign,
  type RoleDesignService,
} from '../src/host/role-design.ts'

const skills: SkillRecord[] = [
  { id: 'backend', name: 'Backend', description: 'Backend rules.', version: '1.0.0', roles: ['backend-dev'], tags: [], source: 'builtin', trust: 'curated', content: '# Backend', builtin: true },
  { id: 'testing', name: 'Testing', description: 'Testing rules.', version: '1.0.0', roles: ['tester'], tags: [], source: 'builtin', trust: 'curated', content: '# Testing', builtin: true },
  { id: 'review-core', name: 'Review core', description: 'Review rules.', version: '1.0.0', roles: ['reviewer'], tags: [], source: 'builtin', trust: 'curated', content: '# Review', builtin: true },
  { id: 'imported-quarantine', name: 'Imported', description: 'Untrusted.', version: '1.0.0', roles: ['backend-dev'], tags: [], source: 'imported', trust: 'quarantined', content: '# Imported', builtin: false },
]

const catalog: ModelCatalogResponse = {
  providers: [
    { id: 'qwen-tailscale', name: 'Qwen', models: [{ provider: 'qwen-tailscale', id: 'Qwen3.8-Flash-Next', name: 'Qwen 3.8' }] },
    { id: 'alfagen', name: 'ALFAGEN', models: [{ provider: 'alfagen', id: 'VIP-EVC-DeepSeek-V4.1-Flash', name: 'DeepSeek 4.1 Flash' }] },
  ],
  fetchedAt: '2026-12-19T21:00:00.000Z',
}

const draft = {
  title: 'Data engineer',
  description: 'Designs reliable data pipelines and warehouse models.',
  systemPrompt: 'You are a data engineer. Produce verifiable schemas, migrations and data-quality checks.',
  kind: 'expert' as const,
  canReview: false,
  competencies: ['Dimensional modelling', 'Idempotent ETL', 'Data quality checks'],
  skillIds: ['backend', 'testing'],
  reviewSkillIds: [],
  model: { provider: 'qwen-tailscale', model: 'Qwen3.8-Flash-Next' },
  fallbackModel: { provider: 'alfagen', model: 'VIP-EVC-DeepSeek-V4.1-Flash' },
  accent: 'cyan',
}

const manual: RoleCreateRequest = {
  title: 'Data engineer',
  description: draft.description,
  systemPrompt: draft.systemPrompt,
  kind: 'expert',
  canReview: false,
  competencies: draft.competencies,
  skillIds: ['backend', 'testing'],
  reviewSkillIds: [],
  model: draft.model,
  fallbackModel: draft.fallbackModel,
  accent: 'cyan',
}

function baseState(roles: RoleConfig[] = BUILTIN_ROLES): OrchestratorState {
  return {
    version: 'test',
    revision: 1,
    generatedAt: '2026-12-19T21:00:00.000Z',
    settings: DEFAULT_SETTINGS,
    roles,
    skills,
    playbooks: [],
    runs: [],
    jev: { configured: false, reachable: false, mode: 'heuristic' },
    capabilities: { demo: true, liveExecution: true, remoteWorkers: false, skillImport: true, skillScout: true },
  }
}

function designRun(content = JSON.stringify(draft)): Run {
  const request = roleDesignRequest('Нужен дата-инженер для пайплайнов и витрин', 'ru', skills, catalog)
  const route = heuristicRoute(request, { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills }, { playbookId: 'role_design', roleIds: ['teamlead', 'reviewer'], expertRoleId: 'teamlead' })
  const playbook = getPlaybook('role_design')
  assert.ok(playbook)
  const tasks = expandPlaybook(playbook, route, request)
  const run = createRun({ id: 'run-role-design-1', request, mode: 'live', demo: false, playbook, routing: route, tasks, limits: DEFAULT_SETTINGS.review })
  const analyze = run.tasks.find(task => task.key === 'analyze')
  assert.ok(analyze)
  analyze.artifact = { summary: 'Role draft', content }
  run.status = 'completed'
  run.finishedAt = '2026-12-19T21:02:00.000Z'
  run.finalReviewRecord = { id: 'rev-role-design', taskId: run.id, round: 1, reviewerRoleId: 'teamlead', verdict: 'pass', summary: 'Role draft verified.', findings: [], checks: [], criteria: [], source: 'demo', createdAt: '2026-12-19T21:02:00.000Z' }
  return run
}

interface FakeFixture {
  service: RoleDesignService
  state: OrchestratorState
  created: RoleCreateRequest[]
  runs: CreateRunRequest[]
  requests: RoleDesignStartRequest[]
}

function makeService(runs: Run[] = [], catalogOverride: ModelCatalogResponse | undefined = catalog): FakeFixture {
  const fixture: FakeFixture = { state: baseState(), created: [], runs: [], requests: [], service: undefined as never }
  fixture.state.runs = runs
  const service: RoleDesignService = {
    getState: () => fixture.state,
    getRun: runId => fixture.state.runs.find(run => run.id === runId),
    listModels: () => Promise.resolve(catalogOverride ?? { providers: [], fetchedAt: '2026-12-19T21:00:00.000Z' }),
    createRun: (input: CreateRunRequest): Promise<CreateRunResponse> => {
      fixture.runs.push(input)
      const run: Run = { ...designRun(), id: 'run-role-design-new', request: input.request }
      fixture.state.runs = [...fixture.state.runs, run]
      return Promise.resolve({ run, state: fixture.state })
    },
    createRole: (input: RoleCreateRequest): Promise<RoleCreateResponse> => {
      fixture.created.push(input)
      const role: RoleConfig = {
        id: 'data-engineer',
        title: input.title,
        description: input.description,
        kind: input.kind,
        systemPrompt: input.systemPrompt,
        model: { kind: 'dsh', ...input.model },
        ...(input.fallbackModel !== undefined ? { fallbackModel: { kind: 'dsh', ...input.fallbackModel } } : {}),
        skillIds: input.skillIds,
        ...(input.reviewSkillIds !== undefined ? { reviewSkillIds: input.reviewSkillIds } : {}),
        canReview: input.canReview,
        ...(input.competencies !== undefined ? { competencies: input.competencies } : {}),
        ...(input.originRunId !== undefined ? { originRunId: input.originRunId } : {}),
        custom: true,
        enabled: true,
        ...(input.accent !== undefined ? { accent: input.accent } : {}),
      }
      fixture.state.roles = [...fixture.state.roles, role]
      return Promise.resolve({ role, state: fixture.state })
    },
  }
  fixture.service = service
  return fixture
}

await test('createCustomRole validates manual input and rejects builtin ids, unknown/quarantined skills and bad models', async () => {
  const { service, created } = makeService()
  const result = await createCustomRole(service, manual)
  assert.equal(result.role.title, 'Data engineer')
  assert.equal(created.length, 1)
  assert.deepEqual(created[0]?.competencies, draft.competencies)
  assert.equal(created[0]?.model.provider, 'qwen-tailscale')
  assert.equal(created[0]?.originRunId, undefined, 'manual roles have no origin run')
  await assert.rejects(createCustomRole(service, { ...manual, title: '' }), /title/i)
  await assert.rejects(createCustomRole(service, { ...manual, description: '  ' }), /description/i)
  await assert.rejects(createCustomRole(service, { ...manual, systemPrompt: '' }), /systemPrompt/i)
  await assert.rejects(createCustomRole(service, { ...manual, kind: 'boss' as never }), /kind/i)
  await assert.rejects(createCustomRole(service, { ...manual, skillIds: [] }), /skillIds/i)
  await assert.rejects(createCustomRole(service, { ...manual, skillIds: ['missing'] }), /unknown skill/i)
  await assert.rejects(createCustomRole(service, { ...manual, skillIds: ['imported-quarantine'] }), /quarantined/i)
  await assert.rejects(createCustomRole(service, { ...manual, reviewSkillIds: ['missing'] }), /unknown skill/i)
  await assert.rejects(createCustomRole(service, { ...manual, model: { provider: '', model: 'x' } }), /model/i)
  await assert.rejects(createCustomRole(service, { ...manual, kind: 'reviewer', canReview: false }), /canReview/i)
  await assert.rejects(createCustomRole(service, { ...manual, title: 'Team lead' }), /built-in|already/i)
  assert.equal(created.length, 1, 'invalid requests never reach createRole')
})

await test('startRoleDesign starts a role_design run through teamlead+reviewer and passes skills/models in the prompt', async () => {
  const { service, runs } = makeService()
  const result = await startRoleDesign(service, { description: 'Нужен дата-инженер для пайплайнов и витрин', lang: 'ru' })
  assert.equal(result.run.playbookId, 'role_design')
  const request = runs[0]
  assert.ok(request)
  assert.equal(request.playbookId, 'role_design')
  assert.equal(request.mode, 'live')
  assert.equal(request.overrides?.expertRoleId, 'teamlead')
  assert.deepEqual(request.overrides?.roleIds, ['teamlead', 'reviewer'])
  assert.match(request.request, /^Role design for a new team member: /)
  assert.match(request.request, /"id":"backend"/)
  assert.doesNotMatch(request.request, /imported-quarantine/)
  assert.match(request.request, /"provider":"qwen-tailscale"/)
  await assert.rejects(startRoleDesign(service, { description: '   ' }), /description/i)
  await assert.rejects(startRoleDesign(service, { description: 'x'.repeat(4000) }), /description/i)
})

await test('applyRoleDesignRun applies a completed pass draft once, idempotently, with originRunId', async () => {
  const run = designRun()
  const fixture = makeService([run])
  const applied = await applyRoleDesignRun(fixture.service, run.id)
  assert.ok(applied)
  assert.equal(applied.role.title, 'Data engineer')
  const input = fixture.created[0]
  assert.ok(input)
  assert.equal(input.originRunId, run.id)
  assert.deepEqual(input.skillIds, ['backend', 'testing'])
  assert.equal(input.model.provider, 'qwen-tailscale')
  assert.equal(input.fallbackModel?.provider, 'alfagen')
  assert.deepEqual(input.competencies, draft.competencies)
  const again = await applyRoleDesignRun(fixture.service, run.id)
  assert.equal(again, undefined, 'a run never creates two roles')
  assert.equal(fixture.created.length, 1)
})

await test('applyRoleDesignRun refuses unparsed, unverified, non-role_design and invalid-catalogue drafts', async () => {
  const unparsed = designRun('Just prose, no JSON')
  const a = makeService([unparsed])
  assert.equal(await applyRoleDesignRun(a.service, unparsed.id), undefined)
  assert.equal(a.created.length, 0)

  const unverified = designRun(JSON.stringify(draft))
  delete unverified.finalReviewRecord
  const b = makeService([unverified])
  assert.equal(await applyRoleDesignRun(b.service, unverified.id), undefined)
  assert.equal(b.created.length, 0)

  const running = designRun()
  running.status = 'running'
  const c = makeService([running])
  assert.equal(await applyRoleDesignRun(c.service, running.id), undefined)
  assert.equal(c.created.length, 0)
})

await test('applyRoleDesignRun rejects drafts with quarantined skills or unavailable models', async () => {
  const badSkill = designRun(JSON.stringify({ ...draft, skillIds: ['imported-quarantine'] }))
  const d = makeService([badSkill])
  assert.equal(await applyRoleDesignRun(d.service, badSkill.id), undefined)
  assert.equal(d.created.length, 0)

  const badModel = designRun(JSON.stringify({ ...draft, model: { provider: 'ghost', model: 'nope' } }))
  const e = makeService([badModel])
  assert.equal(await applyRoleDesignRun(e.service, badModel.id), undefined)
  assert.equal(e.created.length, 0)

  const badFallback = designRun(JSON.stringify({ ...draft, fallbackModel: { provider: 'qwen-tailscale', model: 'ghost' } }))
  const f = makeService([badFallback])
  assert.equal(await applyRoleDesignRun(f.service, badFallback.id), undefined)
  assert.equal(f.created.length, 0)

  const other = designRun()
  other.playbookId = 'quick_answer'
  const g = makeService([other])
  assert.equal(await applyRoleDesignRun(g.service, other.id), undefined)
})
