/** Clean-readability (single-letter ban, indentation/formatting) and DRY/KISS/SOLID/YAGNI skills: catalog, wiring, review/final, seeds. */
import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import { ROLE_COMPETENCIES, wholeAppFinalBlock, wholeAppReviewBlock } from '../src/core/competencies.ts'
import { BUILTIN_PLAYBOOKS, BUILTIN_ROLES, MAX_SKILL_CHARS, buildFinalReviewPrompt, buildReviewerPrompt, createRun, expandPlaybook, getPlaybook, heuristicRoute } from '../src/core/index.ts'
import { buildExpertPrompt } from '../src/core/prompts.ts'
import type { RoleConfig, Run, SkillRecord, Task, TaskSeed } from '../src/core/types.ts'
import { loadBuiltinSkills } from '../src/host/skills.ts'

const root = path.resolve(import.meta.dirname, '..')
const skills: SkillRecord[] = await loadBuiltinSkills(path.resolve(root, 'skills'))
const byId = new Map(skills.map(skill => [skill.id, skill]))
const catalog = { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills }
const LIMITS = { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 }
const NEW_IDS = ['clean-readability', 'dry-kiss-solid-yagni']

function roleOf(id: string): RoleConfig {
  const found = BUILTIN_ROLES.find(role => role.id === id)
  if (found === undefined) throw new Error('missing role ' + id)
  return found
}

function fullRun(): Run {
  const playbook = getPlaybook('fullstack')
  if (playbook === undefined) throw new Error('missing fullstack playbook')
  const request = 'Add CSV export to the report page with backend API and UI button'
  const route = heuristicRoute(request, catalog, { playbookId: 'fullstack' })
  const run = createRun({ id: 'run-readability', request, mode: 'live', demo: false, playbook, routing: route, tasks: expandPlaybook(playbook, route, request), limits: LIMITS })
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
  return skillList([...role.skillIds, ...taskOf(run, key).skillIds])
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

function seedOf(tasks: readonly TaskSeed[], key: string): TaskSeed {
  const found = tasks.find(task => task.key === key)
  if (found === undefined) throw new Error('missing seed ' + key)
  return found
}

function seedAcceptance(task: TaskSeed): string {
  return task.acceptanceCriteria.join(' | ')
}

function competencyText(roleId: string, key: 'owns' | 'forbidden'): string {
  const entry = ROLE_COMPETENCIES[roleId]
  return (entry?.[key] ?? []).join(' ')
}

const CHECKS: readonly (readonly [string, RegExp])[] = [
  ['clean-readability', /No single-letter|no single-letter|Do not use single-letter/i],
  ['clean-readability', /i.*j.*k|loop counters|for \(const itemIndex/i],
  ['clean-readability', /2 spaces|tabs|indentation/i],
  ['clean-readability', /id-length/],
  ['clean-readability', /imports|import order|imports grouped/i],
  ['dry-kiss-solid-yagni', /KISS|simplest/i],
  ['dry-kiss-solid-yagni', /YAGNI|speculative/i],
  ['dry-kiss-solid-yagni', /coincidental|rule of three|Rule of Three/i],
  ['dry-kiss-solid-yagni', /SRP|LSP|ISP|DIP|SOLID/],
]

await test('readability/principles pack: two curated built-ins with metadata, rules and references (31 total)', () => {
  assert.equal(skills.length, 34)
  for (const id of NEW_IDS) {
    const skill = byId.get(id)
    assert.ok(skill !== undefined, 'missing skill ' + id)
    assert.equal(skill.source, 'builtin')
    assert.equal(skill.trust, 'curated')
    assert.equal(skill.version, '1.0.0')
    assert.ok(skill.roles.length > 0, id + ' roles')
    assert.ok(skill.tags.length >= 4, id + ' tags')
    assert.match(skill.content, /Project rules and the host prompt take precedence/i, id + ' precedence')
  }
  for (const [id, pattern] of CHECKS) assert.match(byId.get(id)?.content ?? '', pattern, id + ': ' + String(pattern))
  assert.match(byId.get('clean-readability')?.content ?? '', /catch \(error\)|event.*not.*ev|index,.*item/i)
  assert.match(byId.get('dry-kiss-solid-yagni')?.content ?? '', /no speculative|no speculative features|speculative abstraction/i)
  assert.equal(MAX_SKILL_CHARS, 108_000)
})

await test('frontend prompt: readability + principles + clean-code + TDD + design/a11y fit the 56k budget', () => {
  const run = fullRun()
  const feRole = roleOf('frontend-dev')
  assert.deepEqual(feRole.skillIds.slice(0, 6), ['frontend', 'clean-code', 'clean-readability', 'dry-kiss-solid-yagni', 'tdd', 'ui-ux-design'])
  const prompt = buildExpertPrompt({ run, task: taskOf(run, 'impl-frontend'), role: feRole, skills: expertSkills(run, 'impl-frontend') })
  for (const id of ['frontend', 'clean-code', 'clean-readability', 'dry-kiss-solid-yagni', 'tdd', 'ui-ux-design', 'design-system', 'accessibility']) assert.match(prompt, new RegExp('### Skill: ' + id), 'missing ' + id)
  assert.match(prompt, /single-letter/i)
  assert.match(prompt, /2 spaces|indentation/i)
  assert.match(prompt, /KISS/)
  assert.match(prompt, /YAGNI/)
  assert.match(prompt, /DRY/)
  assert.match(prompt, /SOLID/)
  assert.match(prompt, /300-line decomposition|<= 300 lines|<=300/)
})

await test('backend prompt: readability + principles + clean-code + TDD + backend-testing fit the 56k budget', () => {
  const run = fullRun()
  const beRole = roleOf('backend-dev')
  assert.deepEqual(beRole.skillIds, ['backend', 'clean-code', 'clean-readability', 'dry-kiss-solid-yagni', 'tdd', 'backend-testing', 'testing', 'algorithmic-complexity', 'backend-algorithms', 'design-patterns', 'feature-sliced-design', 'backend-driven-ui'])
  const prompt = buildExpertPrompt({ run, task: taskOf(run, 'impl-backend'), role: beRole, skills: expertSkills(run, 'impl-backend') })
  for (const id of ['backend', 'clean-code', 'clean-readability', 'dry-kiss-solid-yagni', 'tdd', 'backend-testing', 'testing']) assert.match(prompt, new RegExp('### Skill: ' + id), 'missing ' + id)
  assert.match(prompt, /single-letter/i)
  assert.match(prompt, /indentation|2 spaces/i)
  assert.match(prompt, /DRY/)
  assert.match(prompt, /KISS/)
  assert.match(prompt, /SOLID/)
  assert.match(prompt, /YAGNI/)
})

await test('review, lead review and final gate include clean-readability and dry-kiss-solid-yagni; backend review stays design-free', () => {
  const run = fullRun()
  const reviewer = roleOf('reviewer')
  const frontendReview = buildReviewerPrompt({ run, task: taskOf(run, 'impl-frontend'), artifact: { summary: 'impl', content: 'impl' }, role: reviewer, round: 1, skills: reviewSkills(run, 'impl-frontend') })
  for (const id of ['clean-readability', 'dry-kiss-solid-yagni', 'clean-code', 'tdd', 'web-design-review']) assert.match(frontendReview, new RegExp('### Skill: ' + id), 'frontend review missing ' + id)
  assert.match(frontendReview, /Review readability and design principles/)
  const backendReview = buildReviewerPrompt({ run, task: taskOf(run, 'impl-backend'), artifact: { summary: 'impl', content: 'impl' }, role: reviewer, round: 1, skills: reviewSkills(run, 'impl-backend') })
  for (const id of ['clean-readability', 'dry-kiss-solid-yagni', 'clean-code', 'tdd']) assert.match(backendReview, new RegExp('### Skill: ' + id), 'backend review missing ' + id)
  assert.doesNotMatch(backendReview, /### Skill: web-design-review/)
  assert.ok(taskOf(run, 'lead-review').review.skillIds.includes('clean-readability') && taskOf(run, 'lead-review').review.skillIds.includes('dry-kiss-solid-yagni'))
  const teamlead = roleOf('teamlead')
  const finalPrompt = buildFinalReviewPrompt({ run, role: teamlead, skills: skillList([...run.finalReview.skillIds, ...(teamlead.reviewSkillIds ?? teamlead.skillIds)]) })
  for (const id of ['clean-readability', 'dry-kiss-solid-yagni', 'clean-code', 'review-final', 'web-design-review']) assert.match(finalPrompt, new RegExp('### Skill: ' + id), 'final missing ' + id)
  assert.match(finalPrompt, /Require readability\/principles evidence/)
})

await test('coding seeds require single-letter-free naming, formatting and DRY/KISS/SOLID/YAGNI', () => {
  const run = fullRun()
  assert.match(taskOf(run, 'impl-backend').description, /no single-letter\/cryptic variable names/)
  assert.match(acceptanceOf(run, 'impl-backend'), /Readability & principles: no single-letter\/cryptic variable\/parameter names/)
  assert.match(acceptanceOf(run, 'impl-backend'), /DRY for repeated knowledge .*KISS.*SOLID.*YAGNI/)
  assert.match(acceptanceOf(run, 'impl-frontend'), /Readability & principles: no single-letter\/cryptic variable\/parameter names/)
  assert.match(acceptanceOf(run, 'impl-frontend'), /YAGNI \(no speculative props\/options\/abstractions\/dead code\)/)
  assert.match(acceptanceOf(run, 'architecture'), /Boundaries apply SOLID pragmatically/)
  assert.match(acceptanceOf(run, 'architecture'), /YAGNI \(no speculative abstractions\/options\)/)
  assert.match(acceptanceOf(run, 'tests'), /Test code follows readability\/formatting rules/)
  assert.match(acceptanceOf(run, 'lead-review'), /Readability & principles: no single-letter\/cryptic names/)
})

await test('bugfix/design seeds: readability and principles review, test-code style and pragmatic SOLID/YAGNI', () => {
  const tasks = expand('bugfix', 'Fix the broken login form validation in the UI', { roleIds: ['frontend-dev'] })
  const fix = seedOf(tasks, 'fix')
  const regression = seedOf(tasks, 'regression')
  const lead = seedOf(tasks, 'lead-review')
  assert.match(fix.description, /readability \(no single-letter\/cryptic names, repo indentation\/formatting\), DRY\/KISS\/SOLID\/YAGNI/)
  assert.match(seedAcceptance(fix), /Readability & principles: no single-letter\/cryptic variable names/)
  assert.ok(fix.review.skillIds.includes('clean-readability') && fix.review.skillIds.includes('dry-kiss-solid-yagni'))
  assert.match(seedAcceptance(regression), /Test code follows readability\/formatting rules/)
  assert.ok(lead.review.skillIds.includes('clean-readability') && lead.review.skillIds.includes('dry-kiss-solid-yagni'))
  assert.match(seedAcceptance(lead), /Readability & principles: no single-letter\/cryptic names/)
  const designTasks = expand('design', 'Design the reading dashboard UI', {})
  assert.match(seedAcceptance(seedOf(designTasks, 'architecture')), /Boundaries apply SOLID pragmatically.*YAGNI/)
})

await test('competencies and whole-app blocks require single-letter ban, formatting and DRY/KISS/SOLID/YAGNI review', () => {
  assert.match(competencyText('frontend-dev', 'owns'), /no single-letter variable\/parameter names/)
  assert.match(competencyText('frontend-dev', 'owns'), /DRY\/KISS\/SOLID\/YAGNI/)
  assert.match(competencyText('backend-dev', 'forbidden'), /single-letter\/cryptic variables/)
  assert.match(competencyText('reviewer', 'owns'), /readability & principles audit/)
  assert.match(competencyText('reviewer', 'forbidden'), /speculative abstractions\/dead code/)
  assert.match(wholeAppReviewBlock().join(' '), /Review readability and design principles/)
  assert.match(wholeAppReviewBlock().join(' '), /no single-letter\/cryptic variable or test-fixture names/)
  assert.match(wholeAppFinalBlock().join(' '), /Require readability\/principles evidence/)
})
