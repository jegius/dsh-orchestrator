/**
 * Host skill review flow (TDD): start a skill_review run via the teamlead
 * pipeline, validate the teamlead verdict, and approve/delete the skill only
 * on explicit owner action. Uses an in-memory fake service + real core DAG.
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import {
  BUILTIN_PLAYBOOKS,
  BUILTIN_ROLES,
  DEFAULT_SETTINGS,
  createRun,
  expandPlaybook,
  getPlaybook,
  heuristicRoute,
  skillReviewRequest,
} from '../src/core/index.ts'
import type { CreateRunRequest, CreateRunResponse, OrchestratorState, Run, SkillRecord } from '../src/core/index.ts'
import {
  decideSkillReview,
  startSkillReview,
  type SkillReviewService,
} from '../src/host/skill-review.ts'
import { StateStore } from '../src/host/store.ts'

const root = path.resolve(import.meta.dirname, '..')
const CATALOG = { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills: [] }

const imported: SkillRecord = {
  id: 'csv-export-patterns',
  name: 'CSV Export Patterns',
  description: 'Streaming CSV export checklist.',
  version: '1.0.0',
  roles: ['backend-dev'],
  tags: ['csv'],
  source: 'imported',
  trust: 'quarantined',
  sourceUrl: 'https://example.com/SKILL.md',
  content: '# CSV export\n\nStream rows and escape formulas.\n',
  builtin: false,
}

const builtin: SkillRecord = {
  ...imported,
  id: 'requirements',
  name: 'Requirements',
  source: 'builtin',
  trust: 'curated',
  builtin: true,
  roles: ['system-analyst'],
  tags: ['requirements'],
}

const report = {
  verdict: 'approve',
  summary: 'Useful and safe checklist.',
  answer: 'Safe to use; keep it for backend tasks.',
  recommendations: ['Mention UTF-8 BOM for Excel.'],
  risks: ['Formula escaping must remain mandatory.'],
}

interface Fixture {
  run: Run
  state: OrchestratorState
  requests: CreateRunRequest[]
  approved: string[]
  deleted: string[]
}

function makeState(skills: SkillRecord[], runs: Run[]): OrchestratorState {
  return {
    version: 'test',
    revision: 1,
    generatedAt: new Date('2026-12-19T20:00:00.000Z').toISOString(),
    settings: DEFAULT_SETTINGS,
    roles: BUILTIN_ROLES,
    skills,
    playbooks: [],
    runs,
    jev: { configured: false, reachable: false, mode: 'heuristic' },
    capabilities: { demo: true, liveExecution: true, remoteWorkers: false, skillImport: true, skillScout: true },
  }
}

function reviewRun(skill: SkillRecord, content: string): Run {
  const request = skillReviewRequest(skill, 'ru')
  const route = heuristicRoute(request, CATALOG, { playbookId: 'skill_review', roleIds: ['teamlead', 'reviewer'], expertRoleId: 'teamlead' })
  const playbook = getPlaybook('skill_review')
  assert.ok(playbook)
  const tasks = expandPlaybook(playbook, route, request)
  const run = createRun({ id: 'run-skill-review', request, mode: 'live', demo: false, playbook, routing: route, tasks, limits: DEFAULT_SETTINGS.review })
  run.status = 'completed'
  run.finishedAt = new Date('2026-12-19T20:01:00.000Z').toISOString()
  const analyze = run.tasks.find(task => task.key === 'analyze')
  assert.ok(analyze)
  analyze.status = 'done'
  analyze.artifact = { summary: 'Team lead verdict', content }
  run.finalReviewRecord = {
    id: 'rev-final',
    taskId: run.id,
    round: 1,
    reviewerRoleId: 'teamlead',
    verdict: 'pass',
    summary: 'Final gate passed.',
    findings: [],
    checks: [],
    criteria: [],
    source: 'demo',
    createdAt: new Date('2026-12-19T20:01:00.000Z').toISOString(),
  }
  run.artifact = { summary: 'Skill reviewed', content }
  return run
}

function makeService(skills: SkillRecord[], runs: Run[], returnedRun?: Run): { service: SkillReviewService; fixture: Fixture } {
  const fixture: Fixture = { run: returnedRun ?? runs[0] ?? reviewRun(imported, JSON.stringify(report)), state: makeState(skills, runs), requests: [], approved: [], deleted: [] }
  const service: SkillReviewService = {
    getState: () => fixture.state,
    getRun: runId => fixture.state.runs.find(run => run.id === runId),
    createRun: (input: CreateRunRequest): Promise<CreateRunResponse> => {
      fixture.requests.push(input)
      return Promise.resolve({ run: fixture.run, state: fixture.state })
    },
    approveSkill: (skillId: string) => {
      fixture.approved.push(skillId)
      return Promise.resolve({ state: fixture.state })
    },
    deleteSkill: (skillId: string) => {
      fixture.deleted.push(skillId)
      return Promise.resolve({ state: fixture.state })
    },
  }
  return { service, fixture }
}

await test('startSkillReview starts a live skill_review run through the teamlead pipeline and rejects built-ins/unknown', async () => {
  const { service, fixture } = makeService([imported, builtin], [])
  const result = await startSkillReview(service, { skillId: imported.id, lang: 'ru' })
  assert.equal(result.run.playbookId, 'skill_review')
  const request = fixture.requests[0]
  assert.ok(request)
  assert.equal(request.playbookId, 'skill_review')
  assert.equal(request.mode, 'live')
  assert.equal(request.overrides?.expertRoleId, 'teamlead')
  assert.deepEqual(request.overrides?.roleIds, ['teamlead', 'reviewer'])
  assert.match(request.request, /^Skill review for skill csv-export-patterns:/)
  await assert.rejects(startSkillReview(service, { skillId: builtin.id }), /built-in/i)
  await assert.rejects(startSkillReview(service, { skillId: 'missing' }), /unknown skill/i)
  await assert.rejects(startSkillReview(service, { skillId: '' }), /skillId/i)
})

await test('decideSkillReview approve requires a completed review run with a structured non-reject verdict', async () => {
  const approvedRun = reviewRun(imported, JSON.stringify(report))
  const { service, fixture } = makeService([imported], [approvedRun], approvedRun)
  const result = await decideSkillReview(service, { skillId: imported.id, runId: approvedRun.id, action: 'approve' })
  assert.equal(result.action, 'approve')
  assert.equal(result.skillId, imported.id)
  assert.deepEqual(fixture.approved, [imported.id])

  const rejectRun = reviewRun(imported, JSON.stringify({ ...report, verdict: 'reject' }))
  const rejected = makeService([imported], [rejectRun], rejectRun)
  await assert.rejects(decideSkillReview(rejected.service, { skillId: imported.id, runId: rejectRun.id, action: 'approve' }), /reject/i)
  assert.deepEqual(rejected.fixture.approved, [])

  const brokenRun = reviewRun(imported, 'Team lead wrote prose but no JSON')
  const broken = makeService([imported], [brokenRun], brokenRun)
  await assert.rejects(decideSkillReview(broken.service, { skillId: imported.id, runId: brokenRun.id, action: 'approve' }), /structured verdict/i)

  const activeRun = reviewRun(imported, JSON.stringify(report))
  activeRun.status = 'running'
  const active = makeService([imported], [activeRun], activeRun)
  await assert.rejects(decideSkillReview(active.service, { skillId: imported.id, runId: activeRun.id, action: 'approve' }), /not completed/i)

  const otherRun = reviewRun({ ...imported, id: 'other-skill', name: 'Other' }, JSON.stringify(report))
  const other = makeService([imported], [otherRun], otherRun)
  await assert.rejects(decideSkillReview(other.service, { skillId: imported.id, runId: otherRun.id, action: 'approve' }), /does not belong/i)

  const missingRun = makeService([imported], [])
  await assert.rejects(decideSkillReview(missingRun.service, { skillId: imported.id, action: 'approve' }), /runId/i)
})

await test('decideSkillReview delete works with or without a review run and never touches built-ins', async () => {
  const { service, fixture } = makeService([imported, builtin], [])
  const result = await decideSkillReview(service, { skillId: imported.id, action: 'delete' })
  assert.equal(result.action, 'delete')
  assert.deepEqual(fixture.deleted, [imported.id])
  await assert.rejects(decideSkillReview(service, { skillId: builtin.id, action: 'delete' }), /built-in/i)
  await assert.rejects(decideSkillReview(service, { skillId: 'missing', action: 'delete' }), /unknown skill/i)
  await assert.rejects(decideSkillReview(service, { skillId: imported.id, action: 'other' as never }), /action/i)
})

await test('store: removeSkill deletes only user/imported skills and setSkillTrust promotes quarantine', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'orch-skill-review-'))
  try {
    const store = new StateStore({ rootDir: dir, packageRoot: root, builtinSkillsDir: path.resolve(root, 'skills') })
    await store.init()
    const saved = await store.importSkill({ url: 'https://example.com/SKILL.md', raw: '# CSV\n\nStream rows.\n' })
    assert.equal(saved.skill.trust, 'quarantined')
    assert.equal(await store.removeSkill('requirements'), false, 'builtin skills are never removed')
    const promoted = await store.setSkillTrust(saved.skill.id, 'community')
    assert.equal(promoted.trust, 'community')
    assert.equal(await store.removeSkill(saved.skill.id), true)
    assert.equal(store.getSkill(saved.skill.id), undefined)
    assert.equal(await store.removeSkill(saved.skill.id), false)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
