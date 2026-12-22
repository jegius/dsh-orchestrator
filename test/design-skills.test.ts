/** UI/UX design skill pack: curated builtins, role/task wiring, review/final coverage, project-rule preservation. */
import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import { ROLE_COMPETENCIES, wholeAppFinalBlock, wholeAppReviewBlock } from '../src/core/competencies.ts'
import { BUILTIN_PLAYBOOKS, BUILTIN_ROLES, MAX_SKILLS_PER_TASK, MAX_SKILL_CHARS, buildFinalReviewPrompt, buildReviewerPrompt, createRun, expandPlaybook, getPlaybook, heuristicRoute, renderSkillBlock, selectSkillsForTask } from '../src/core/index.ts'
import { buildExpertPrompt } from '../src/core/prompts.ts'
import type { RoleConfig, Run, SkillRecord, Task, TaskSeed } from '../src/core/types.ts'
import { loadBuiltinSkills } from '../src/host/skills.ts'

const root = path.resolve(import.meta.dirname, '..')
const skills: SkillRecord[] = await loadBuiltinSkills(path.resolve(root, 'skills'))
const byId = new Map(skills.map(skill => [skill.id, skill]))
const catalog = { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills }
const LIMITS = { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 }
const DESIGN_IDS = ['ui-ux-design', 'ux-flows', 'design-system', 'accessibility', 'web-design-review']

function roleOf(id: string): RoleConfig {
  const found = BUILTIN_ROLES.find(role => role.id === id)
  if (found === undefined) throw new Error('missing role ' + id)
  return found
}

function uiRun(): Run {
  const playbook = getPlaybook('fullstack')
  if (playbook === undefined) throw new Error('missing fullstack playbook')
  const request = 'Redesign the report page with a distinctive UI, typography, responsive cards and a CSV export button'
  const route = heuristicRoute(request, catalog, { playbookId: 'fullstack' })
  const run = createRun({ id: 'run-design-pack', request, mode: 'live', demo: false, playbook, routing: route, tasks: expandPlaybook(playbook, route, request), limits: LIMITS })
  run.cwd = '/tmp'
  return run
}

function taskOf(run: Run, key: string): Task {
  const found = run.tasks.find(task => task.key === key)
  if (found === undefined) throw new Error('missing task ' + key)
  return found
}

function skillList(ids: readonly string[]): SkillRecord[] {
  const out: SkillRecord[] = []
  const seen = new Set<string>()
  for (const id of ids) {
    if (seen.has(id)) continue
    seen.add(id)
    const skill = byId.get(id)
    if (skill !== undefined) out.push(skill)
  }
  return out
}

function expertSkills(run: Run, key: string): SkillRecord[] {
  const role = roleOf(taskOf(run, key).roleId)
  const task = taskOf(run, key)
  return skillList([...role.skillIds, ...task.skillIds])
}

function reviewSkills(run: Run, key: string): SkillRecord[] {
  const reviewer = roleOf('reviewer')
  return skillList([...taskOf(run, key).review.skillIds, ...(reviewer.reviewSkillIds ?? reviewer.skillIds)])
}

function acceptanceOf(run: Run, key: string): string {
  return taskOf(run, key).acceptanceCriteria.join(' | ')
}

function expand(id: string, request: string, overrides: Record<string, unknown>): TaskSeed[] {
  const playbook = getPlaybook(id)
  if (playbook === undefined) throw new Error('missing playbook ' + id)
  return expandPlaybook(playbook, heuristicRoute(request, catalog, { playbookId: id, ...overrides }), request)
}

const CONTENT_CHECKS: readonly (readonly [string, RegExp])[] = [
  ['ui-ux-design', /generic template/i],
  ['ui-ux-design', /typography/i],
  ['ui-ux-design', /Anthropic/i],
  ['ux-flows', /information architecture/i],
  ['ux-flows', /usability heuristics/i],
  ['design-system', /semantic tokens/i],
  ['design-system', /dark mode/i],
  ['accessibility', /WCAG 2\.2 AA/],
  ['accessibility', /44/],
  ['web-design-review', /Vercel Web Interface Guidelines/],
  ['web-design-review', /screenshots\/measurements|screenshot path/i],
]

await test('design pack: five curated built-in skills with metadata, guidelines and references', () => {
  assert.equal(skills.length, 34)
  for (const id of DESIGN_IDS) {
    const skill = byId.get(id)
    assert.ok(skill !== undefined, 'missing skill ' + id)
    assert.equal(skill.source, 'builtin')
    assert.equal(skill.trust, 'curated')
    assert.equal(skill.version, '1.0.0')
    assert.ok(skill.roles.length > 0, id + ' roles')
    assert.ok(skill.tags.length >= 5, id + ' tags')
  }
  for (const [id, pattern] of CONTENT_CHECKS) assert.match(byId.get(id)?.content ?? '', pattern, id)
  assert.equal(MAX_SKILL_CHARS, 108_000)
  assert.equal(MAX_SKILLS_PER_TASK, 4)
})

await test('frontend prompt: project rules + design direction, design-system and accessibility skills fit the budget', () => {
  const run = uiRun()
  const prompt = buildExpertPrompt({ run, task: taskOf(run, 'impl-frontend'), role: roleOf('frontend-dev'), skills: expertSkills(run, 'impl-frontend') })
  for (const id of ['frontend', 'ui-ux-design', 'design-system', 'accessibility']) assert.match(prompt, new RegExp('### Skill: ' + id), 'missing ' + id)
  assert.match(prompt, /300-line decomposition|<= 300 lines|<=300/)
  assert.match(prompt, /TDD/)
  assert.match(prompt, /design direction|visual thesis/i)
  assert.match(prompt, /generic template/i)
  assert.match(prompt, /WCAG 2\.2 AA/)
  assert.match(prompt, /design tokens|tokens/i)
  assert.match(prompt, /not a generic template|avoid generic/i)
  const block = renderSkillBlock(expertSkills(run, 'impl-frontend'))
  assert.ok(block.length <= MAX_SKILL_CHARS + 400, 'skill block bounded: ' + String(block.length))
  assert.equal(selectSkillsForTask({ skillIds: DESIGN_IDS, roleId: 'frontend-dev' }, skills, roleOf('frontend-dev')).length, 4)
  assert.deepEqual(roleOf('frontend-dev').skillIds.slice(0, 6), ['frontend', 'clean-code', 'clean-readability', 'dry-kiss-solid-yagni', 'tdd', 'ui-ux-design'])
  assert.ok(roleOf('solution-architect').skillIds.includes('ui-ux-design') && roleOf('solution-architect').skillIds.includes('design-system'))
  assert.ok(roleOf('system-analyst').skillIds.includes('ux-flows'))
  assert.ok(roleOf('tester').skillIds.includes('web-design-review') && roleOf('tester').skillIds.includes('accessibility'))
})

await test('architecture, analysis and QA prompts receive their design/UX skills', () => {
  const run = uiRun()
  const archPrompt = buildExpertPrompt({ run, task: taskOf(run, 'architecture'), role: roleOf('solution-architect'), skills: expertSkills(run, 'architecture') })
  assert.match(archPrompt, /### Skill: architecture/)
  assert.match(archPrompt, /### Skill: ui-ux-design/)
  assert.match(archPrompt, /### Skill: design-system/)
  assert.match(archPrompt, /design direction and UI\/UX contract/)
  assert.match(archPrompt, /WCAG 2\.2 AA/)
  const analysisPrompt = buildExpertPrompt({ run, task: taskOf(run, 'analysis'), role: roleOf('system-analyst'), skills: expertSkills(run, 'analysis') })
  assert.match(analysisPrompt, /### Skill: ux-flows/)
  assert.match(analysisPrompt, /### Skill: requirements/)
  assert.match(analysisPrompt, /UX flows/)
  const qaPrompt = buildExpertPrompt({ run, task: taskOf(run, 'tests'), role: roleOf('tester'), skills: expertSkills(run, 'tests') })
  assert.match(qaPrompt, /### Skill: testing/)
  assert.match(qaPrompt, /### Skill: web-design-review/)
  assert.match(qaPrompt, /### Skill: accessibility/)
  assert.match(qaPrompt, /rendered interface against the design brief/)
})

await test('review and final policies: web-design-review covers frontend tasks, tests and lead review; backend review stays code-focused', () => {
  const run = uiRun()
  const frontendReview = buildReviewerPrompt({ run, task: taskOf(run, 'impl-frontend'), artifact: { summary: 'impl', content: 'impl' }, role: roleOf('reviewer'), round: 1, skills: reviewSkills(run, 'impl-frontend') })
  assert.match(frontendReview, /### Skill: review-core/)
  assert.match(frontendReview, /### Skill: web-design-review/)
  assert.match(frontendReview, /### Skill: review-code/)
  assert.match(frontendReview, /For UI changes, audit the rendered result/)
  assert.match(frontendReview, /generic\/template|generic template|generic look/i)
  const backendReview = buildReviewerPrompt({ run, task: taskOf(run, 'impl-backend'), artifact: { summary: 'impl', content: 'impl' }, role: roleOf('reviewer'), round: 1, skills: reviewSkills(run, 'impl-backend') })
  assert.match(backendReview, /### Skill: review-core/)
  assert.doesNotMatch(backendReview, /### Skill: web-design-review/)
  assert.ok(taskOf(run, 'impl-frontend').review.skillIds.includes('web-design-review'))
  assert.ok(taskOf(run, 'tests').review.skillIds.includes('web-design-review'))
  assert.ok(taskOf(run, 'lead-review').review.skillIds.includes('web-design-review'))
  const teamlead = roleOf('teamlead')
  const finalPrompt = buildFinalReviewPrompt({ run, role: teamlead, skills: skillList([...run.finalReview.skillIds, ...(teamlead.reviewSkillIds ?? teamlead.skillIds)]) })
  assert.match(finalPrompt, /### Skill: review-core/)
  assert.match(finalPrompt, /### Skill: review-final/)
  assert.match(finalPrompt, /### Skill: web-design-review/)
  assert.match(finalPrompt, /For UI changes, require evidence of rendered UI review/)
  assert.match(finalPrompt, /generic template look|generic\/template/i)
})

await test('coding/fullstack seeds: frontend, architecture, QA and lead review require distinctive UI and guideline evidence', () => {
  const run = uiRun()
  assert.match(taskOf(run, 'impl-frontend').description, /distinctive, intentional, high-craft UI/)
  assert.match(taskOf(run, 'impl-frontend').description, /avoid generic template\/AI aesthetics/)
  assert.match(acceptanceOf(run, 'impl-frontend'), /deliberate, distinctive visual direction/)
  assert.match(acceptanceOf(run, 'impl-frontend'), /WCAG 2\.2 AA/)
  assert.match(taskOf(run, 'architecture').description, /design direction and UI\/UX contract/)
  assert.match(acceptanceOf(run, 'architecture'), /distinctive and consistent with the app, not a generic template/)
  assert.match(taskOf(run, 'tests').description, /verify the rendered interface against the design brief/)
  assert.match(acceptanceOf(run, 'tests'), /rendered screens\/states were reviewed/)
  assert.match(acceptanceOf(run, 'lead-review'), /reviewed against the design brief\/design system\/web design guidelines/)
})

await test('bugfix and design seeds wire web-design-review and UI design criteria', () => {
  const fixTasks = expand('bugfix', 'Fix the broken layout on the settings page', { roleIds: ['frontend-dev'] })
  const fix = fixTasks.find(task => task.key === 'fix')
  assert.ok(fix?.review.skillIds.includes('web-design-review'))
  assert.match(fix?.acceptanceCriteria.join(' | ') ?? '', /For UI fixes/)
  const designTasks = expand('design', 'Design the reading dashboard UI', {})
  const designArch = designTasks.find(task => task.key === 'architecture')
  const designLead = designTasks.find(task => task.key === 'lead-review')
  assert.ok(designArch?.acceptanceCriteria.join(' | ').includes('design direction/visual craft'))
  assert.ok(designLead?.review.skillIds.includes('web-design-review'))
})

await test('competencies and whole-app blocks require distinctive UI, web-guideline and rendered evidence', () => {
  assert.ok((ROLE_COMPETENCIES['frontend-dev']?.owns ?? []).join(' ').includes('distinctive, intentional UI/UX design'))
  assert.ok((ROLE_COMPETENCIES['tester']?.owns ?? []).join(' ').includes('UI/UX verification of the rendered app'))
  assert.ok((ROLE_COMPETENCIES['reviewer']?.owns ?? []).join(' ').includes('UI/UX audit of rendered changes'))
  assert.match((ROLE_COMPETENCIES['frontend-dev']?.forbidden ?? []).join(' '), /generic\/template UI/)
  assert.match(wholeAppReviewBlock().join(' '), /audit the rendered result with the web-design-review skill/)
  assert.match(wholeAppFinalBlock().join(' '), /require evidence of rendered UI review/)
  assert.match(wholeAppFinalBlock().join(' '), /unit tests alone do not verify the interface/)
})
