/** Core role design: prompt, strict draft parsing, run extraction and role_design playbook DAG. */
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
  parseRoleDraft,
  roleDesignRequest,
  roleDraftFromRun,
  ROLE_ACCENTS,
  ROLE_DESIGN_PLAYBOOK_ID,
  ROLE_DESIGN_ROUTES,
} from '../src/core/index.ts'
import type { ModelCatalogResponse, SkillRecord } from '../src/core/index.ts'

const skills: SkillRecord[] = [
  { id: 'backend', name: 'Backend', description: 'Backend engineering rules.', version: '1.0.0', roles: ['backend-dev'], tags: ['backend'], source: 'builtin', trust: 'curated', content: '# Backend', builtin: true },
  { id: 'testing', name: 'Testing', description: 'TDD rules.', version: '1.0.0', roles: ['tester'], tags: ['tests'], source: 'builtin', trust: 'curated', content: '# Testing', builtin: true },
  { id: 'dangerous', name: 'Dangerous', description: 'Quarantined skill.', version: '1.0.0', roles: ['backend-dev'], tags: [], source: 'imported', trust: 'quarantined', content: '# Danger', builtin: false },
]

const catalog: ModelCatalogResponse = {
  providers: [
    { id: 'alfagen', name: 'ALFAGEN', models: [{ provider: 'alfagen', id: 'VIP-EVC-DeepSeek-V4.1-Flash', name: 'DeepSeek 4.1 Flash' }] },
    { id: 'qwen-tailscale', name: 'Qwen', models: [{ provider: 'qwen-tailscale', id: 'Qwen3.8-Flash-Next', name: 'Qwen 3.8' }] },
  ],
  fetchedAt: '2026-12-19T21:00:00.000Z',
}

const draft = {
  title: 'Data engineer',
  description: 'Designs reliable data pipelines and warehouse models.',
  systemPrompt: 'You are a data engineer. Produce verifiable schemas, migrations and data-quality checks.',
  kind: 'expert',
  canReview: false,
  competencies: ['Dimensional modelling', 'Idempotent ETL', 'Data quality checks'],
  skillIds: ['backend', 'testing'],
  reviewSkillIds: [],
  model: { provider: 'qwen-tailscale', model: 'Qwen3.8-Flash-Next' },
  fallbackModel: { provider: 'alfagen', model: 'VIP-EVC-DeepSeek-V4.1-Flash' },
  accent: 'cyan',
}

const request = roleDesignRequest('Нужен дата-инженер для пайплайнов и витрин', 'ru', skills, catalog)
const playbook = getPlaybook('role_design')
assert.ok(playbook)
const route = heuristicRoute(request, { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills }, { playbookId: 'role_design', roleIds: ['teamlead', 'reviewer'], expertRoleId: 'teamlead' })
const tasks = expandPlaybook(playbook, route, request)
const run = createRun({ id: 'run-role-design', request, mode: 'demo', demo: true, playbook, routing: route, tasks, limits: DEFAULT_SETTINGS.review })
const analyzeTask = run.tasks[0]
assert.ok(analyzeTask)
analyzeTask.status = 'done'
analyzeTask.artifact = { summary: 'Role draft', content: JSON.stringify(draft) }

await test('roleDesignRequest: marker, owner description, available skills/models only, JSON schema and language', () => {
  assert.match(request, /^Role design for a new team member: /)
  assert.match(request, /дата-инженер для пайплайнов/)
  assert.match(request, /"id":"backend"/)
  assert.match(request, /"id":"testing"/)
  assert.doesNotMatch(request, /dangerous/, 'quarantined skills are never offered to the teamlead')
  assert.match(request, /"provider":"qwen-tailscale"/)
  assert.match(request, /"kind":"expert\|lead\|reviewer"/)
  assert.match(request, /"competencies":\["\.\.\."\]/)
  assert.match(request, /"skillIds"/)
  assert.match(request, /"fallbackModel"/)
  assert.match(request, /Russian/)
  assert.match(request, /systemPrompt in English/)
  assert.ok(request.length <= 19_000)
  const en = roleDesignRequest('Need a data engineer', 'en', skills, undefined)
  assert.match(en, /English/)
  assert.match(en, /AVAILABLE MODELS: \[\]/)
})

await test('parseRoleDraft: accepts plain/fenced JSON and enforces kinds, models, skills, caps and defaults', () => {
  const parsed = parseRoleDraft(JSON.stringify(draft))
  assert.ok(parsed)
  assert.equal(parsed.title, 'Data engineer')
  assert.equal(parsed.kind, 'expert')
  assert.equal(parsed.canReview, false)
  assert.deepEqual(parsed.competencies, draft.competencies)
  assert.deepEqual(parsed.skillIds, ['backend', 'testing'])
  assert.deepEqual(parsed.model, draft.model)
  assert.deepEqual(parsed.fallbackModel, draft.fallbackModel)
  assert.equal(parsed.accent, 'cyan')

  const fenced = parseRoleDraft('Here is the draft:\n```json\n' + JSON.stringify({ ...draft, accent: 'unknown' }) + '\n```')
  assert.ok(fenced)
  assert.equal(fenced.accent, 'violet')

  const reviewer = parseRoleDraft(JSON.stringify({ ...draft, kind: 'reviewer', canReview: false, reviewSkillIds: ['review-core'] }))
  assert.ok(reviewer)
  assert.equal(reviewer.canReview, true, 'reviewer kind always reviews')
  assert.deepEqual(reviewer.reviewSkillIds, ['review-core'])
})

await test('parseRoleDraft: rejects malformed drafts and caps list sizes', () => {
  assert.equal(parseRoleDraft('just prose'), undefined)
  assert.equal(parseRoleDraft(JSON.stringify({ ...draft, kind: 'manager' })), undefined)
  assert.equal(parseRoleDraft(JSON.stringify({ ...draft, model: { provider: 'x' } })), undefined)
  assert.equal(parseRoleDraft(JSON.stringify({ ...draft, skillIds: [] })), undefined)
  assert.equal(parseRoleDraft(JSON.stringify({ ...draft, competencies: ['a', 7] })), undefined)
  const capped = parseRoleDraft(JSON.stringify({ ...draft, skillIds: Array.from({ length: 20 }, (_, i) => 's' + String(i)), competencies: Array.from({ length: 20 }, (_, i) => 'c' + String(i)) }))
  assert.ok(capped)
  assert.equal(capped.skillIds.length, 8)
  assert.equal(capped.competencies.length, 10)
})

await test('roleDraftFromRun prefers the analyze artifact and falls back to the run artifact', () => {
  const fromRun = roleDraftFromRun(run)
  assert.ok(fromRun.draft)
  assert.equal(fromRun.draft.title, 'Data engineer')
  assert.match(fromRun.raw, /Data engineer/)
  const fallbackRun = structuredClone(run)
  const analyze = fallbackRun.tasks.find(task => task.key === 'analyze')
  assert.ok(analyze)
  delete analyze.artifact
  fallbackRun.artifact = { summary: 'Role draft', content: JSON.stringify({ ...draft, title: 'Fallback title' }) }
  const fallback = roleDraftFromRun(fallbackRun)
  assert.ok(fallback.draft)
  assert.equal(fallback.draft.title, 'Fallback title')
  const broken = structuredClone(run)
  const brokenAnalyze = broken.tasks.find(task => task.key === 'analyze')
  assert.ok(brokenAnalyze)
  brokenAnalyze.artifact = { summary: 'Prose only', content: 'no json' }
  assert.equal(roleDraftFromRun(broken).draft, undefined)
})

await test('role_design playbook: teamlead designs, independent reviewer verifies, teamlead final gate; review_only still expands', () => {
  assert.equal(ROLE_DESIGN_PLAYBOOK_ID, 'role_design')
  assert.equal(playbook.id, 'role_design')
  assert.equal(playbook.reviewDepth, 'strict')
  assert.equal(playbook.finalReview.required, true)
  assert.equal(playbook.finalReview.reviewerRoleId, 'teamlead')
})

await test('role_design DAG: teamlead designs, reviewer verifies and teamlead runs the final gate', () => {
  const analyze = run.tasks.find(task => task.key === 'analyze')
  const verify = run.tasks.find(task => task.key === 'verify')
  assert.ok(analyze)
  assert.ok(verify)
  assert.equal(analyze.roleId, 'teamlead')
  assert.equal(analyze.stage, 'role_design')
  assert.deepEqual(analyze.skillIds, ['planning', 'review-core', 'delivery'])
  assert.equal(analyze.review.reviewerRoleId, 'reviewer')
  assert.equal(verify.roleId, 'reviewer')
  assert.deepEqual(verify.dependsOn, [analyze.id])
  assert.equal(verify.review.reviewerRoleId, 'teamlead')
  assert.equal(verify.review.depth, 'strict')
  assert.equal(run.tasks.some(task => task.producesCode === true), false)
  assert.ok(ROLE_DESIGN_ROUTES.createRole.startsWith('/api/orchestrator/roles/'))
  assert.ok(ROLE_DESIGN_ROUTES.designRole.startsWith('/api/orchestrator/roles/'))

  const reviewOnly = getPlaybook('review_only')
  assert.ok(reviewOnly)
  const reviewRoute = heuristicRoute('Review this pull request for security issues', { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills }, { playbookId: 'review_only' })
  const reviewTasks = expandPlaybook(reviewOnly, reviewRoute, 'Review this pull request for security issues')
  assert.deepEqual(reviewTasks.map(task => task.key), ['review'])
  assert.equal(reviewTasks[0]?.roleId, 'reviewer')
  assert.equal(reviewTasks[0]?.review.reviewerRoleId, 'teamlead')
})

await test('review_only expands to the reviewer + teamlead gate; role_design is never auto-routed', () => {
  const auto = heuristicRoute('Add a CSV export endpoint', { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills })
  assert.notEqual(auto.playbookId, 'role_design', 'role_design is an explicit playbook, never auto-routed')
  assert.ok(ROLE_ACCENTS.includes('violet'))
})
