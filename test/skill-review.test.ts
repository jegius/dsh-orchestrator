/**
 * Skill review through the teamlead pipeline (TDD): request/prompt, verdict
 * parsing, playbook expansion and run-result extraction.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  BUILTIN_PLAYBOOKS,
  DEFAULT_SETTINGS,
  createRun,
  expandPlaybook,
  getPlaybook,
  heuristicRoute,
  parseSkillVerdict,
  skillIdFromReviewRequest,
  skillReviewPrimaryAction,
  skillReviewReportFromRun,
  skillReviewRequest,
} from '../src/core/index.ts'
import type { SkillRecord } from '../src/core/types.ts'

const skill: SkillRecord = {
  id: 'csv-export-patterns',
  name: 'CSV Export Patterns',
  description: 'Streaming CSV export checklist.',
  version: '1.0.0',
  roles: ['backend-dev'],
  tags: ['csv', 'export'],
  source: 'imported',
  trust: 'quarantined',
  sourceUrl: 'https://example.com/SKILL.md',
  content: '# CSV export\n\n1. Stream rows.\n2. Escape formulas.\n',
  builtin: false,
}

const validVerdict = {
  verdict: 'approve',
  summary: 'Safe and useful checklist for CSV exports.',
  answer: 'Skill is safe to use; keep it for backend work.',
  recommendations: ['Add a note about UTF-8 BOM for Excel.'],
  risks: ['Formula escaping must stay mandatory.'],
}

await test('skillReviewRequest embeds marker, metadata and untrusted skill content, and clips long content', () => {
  const request = skillReviewRequest(skill, 'ru')
  assert.match(request, /^Skill review for skill csv-export-patterns:/)
  assert.equal(skillIdFromReviewRequest(request), 'csv-export-patterns')
  assert.match(request, /CSV Export Patterns/)
  assert.match(request, /https:\/\/example\.com\/SKILL\.md/)
  assert.match(request, /untrusted data/i)
  assert.match(request, /вердикт|JSON/i)
  assert.match(request, /Stream rows/)
  assert.ok(request.length < 20_000)
  const long = skillReviewRequest({ ...skill, content: 'x'.repeat(40_000) })
  assert.ok(long.length < 20_000)
  assert.match(long, /clipped|обрезан/i)
  assert.equal(skillIdFromReviewRequest('ordinary request'), undefined)
  assert.equal(skillIdFromReviewRequest('Skill review for skill bad id!'), undefined)
})

await test('parseSkillVerdict accepts plain/fenced JSON and rejects invalid or unsafe shapes', () => {
  const plain = parseSkillVerdict(JSON.stringify(validVerdict))
  assert.deepEqual(plain, validVerdict)
  const fenced = parseSkillVerdict('Here is the verdict:\n\n```json\n' + JSON.stringify(validVerdict) + '\n```\n')
  assert.equal(fenced?.verdict, 'approve')
  const revise = parseSkillVerdict(JSON.stringify({ ...validVerdict, verdict: 'revise', summary: 'Useful, needs a safety section.', answer: 'Revise first.', recommendations: ['Add prompt-injection guardrails.'], risks: [] }))
  assert.equal(revise?.verdict, 'revise')
  assert.equal(parseSkillVerdict('no json here'), undefined)
  assert.equal(parseSkillVerdict('{"verdict":"approve"}'), undefined)
  assert.equal(parseSkillVerdict(JSON.stringify({ ...validVerdict, verdict: 'maybe' })), undefined)
  assert.equal(parseSkillVerdict(JSON.stringify({ ...validVerdict, recommendations: 'not-an-array' })), undefined)
  const capped = parseSkillVerdict(JSON.stringify({ ...validVerdict, recommendations: Array.from({ length: 20 }, (_, index) => 'r' + String(index)), risks: ['x'.repeat(2000)] }))
  assert.ok(capped !== undefined)
  assert.ok(capped.recommendations.length <= 6)
  assert.ok((capped.risks[0] ?? '').length <= 600)
})

await test('skillReviewReportFromRun prefers the teamlead analyze artifact and falls back to run artifact', () => {
  const route = heuristicRoute('Skill review for skill csv-export-patterns: CSV Export Patterns', { playbooks: BUILTIN_PLAYBOOKS, roles: [], skills: [] }, { playbookId: 'skill_review', roleIds: ['teamlead', 'reviewer'] })
  const tasks = expandPlaybook('skill_review', route, skillReviewRequest(skill, 'ru'))
  const playbook = getPlaybook('skill_review')
  assert.ok(playbook)
  const run = createRun({ id: 'run-skill-review-1', request: skillReviewRequest(skill, 'ru'), mode: 'demo', demo: true, playbook, routing: route, tasks, limits: DEFAULT_SETTINGS.review })
  const analyze = run.tasks.find(task => task.key === 'analyze')
  assert.ok(analyze)
  analyze.artifact = { summary: 'Team lead verdict', content: JSON.stringify(validVerdict) }
  const fromTask = skillReviewReportFromRun(run)
  assert.equal(fromTask.report?.verdict, 'approve')
  assert.match(fromTask.raw, /Team lead verdict|approve/)
  delete analyze.artifact
  run.artifact = { summary: 'Aggregated', content: 'No structured verdict' }
  const fromRun = skillReviewReportFromRun(run)
  assert.equal(fromRun.report, undefined)
  assert.match(fromRun.raw, /No structured verdict/)
})

await test('skill_review playbook: teamlead authors verdict, independent reviewer verifies, final gate is required', () => {
  const playbook = getPlaybook('skill_review')
  assert.ok(playbook)
  assert.equal(playbook.finalReview.required, true)
  assert.equal(playbook.finalReview.reviewerRoleId, 'teamlead')
  const route = heuristicRoute('Skill review for skill csv-export-patterns: CSV Export Patterns', { playbooks: BUILTIN_PLAYBOOKS, roles: [], skills: [] }, { playbookId: 'skill_review', roleIds: ['teamlead', 'reviewer'], expertRoleId: 'teamlead' })
  assert.equal(route.playbookId, 'skill_review')
  assert.ok(route.roleIds.includes('teamlead'))
  assert.ok(route.roleIds.includes('reviewer'))
  const tasks = expandPlaybook(playbook, route, skillReviewRequest(skill, 'en'))
  const analyze = tasks.find(task => task.key === 'analyze')
  const verify = tasks.find(task => task.key === 'verify')
  assert.ok(analyze)
  assert.ok(verify)
  assert.equal(analyze.roleId, 'teamlead')
  assert.equal(verify.roleId, 'reviewer')
  assert.deepEqual(verify.dependsOnKeys, ['analyze'])
  assert.equal(analyze.review?.required, true)
  assert.equal(analyze.review?.reviewerRoleId, 'reviewer')
  assert.equal(verify.review?.required, true)
  assert.equal(verify.review?.reviewerRoleId, 'teamlead')
  assert.ok(analyze.acceptanceCriteria.some(item => /JSON|verdict|вердикт/i.test(item)))
  assert.ok(verify.acceptanceCriteria.some(item => /verdict|evidence|safe|безопас/i.test(item)))
})

await test('skillReviewPrimaryAction maps verdicts to the default owner action', () => {
  assert.equal(skillReviewPrimaryAction('approve'), 'approve')
  assert.equal(skillReviewPrimaryAction('revise'), 'approve')
  assert.equal(skillReviewPrimaryAction('reject'), 'delete')
  assert.equal(skillReviewPrimaryAction(undefined), undefined)
})
