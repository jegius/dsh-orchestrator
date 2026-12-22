/** Clean-code, TDD, layer-testing and Playwright automation skills: catalog, wiring, review/final coverage, seeds, competencies. */
import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import { ROLE_COMPETENCIES, wholeAppFinalBlock, wholeAppReviewBlock } from '../src/core/competencies.ts'
import { BUILTIN_PLAYBOOKS, BUILTIN_ROLES, MAX_SKILL_CHARS, buildFinalReviewPrompt, buildReviewerPrompt, createRun, expandPlaybook, getPlaybook, heuristicRoute, renderSkillBlock } from '../src/core/index.ts'
import { buildExpertPrompt } from '../src/core/prompts.ts'
import type { RoleConfig, Run, SkillRecord, Task, TaskSeed } from '../src/core/types.ts'
import { loadBuiltinSkills } from '../src/host/skills.ts'

const root = path.resolve(import.meta.dirname, '..')
const skills: SkillRecord[] = await loadBuiltinSkills(path.resolve(root, 'skills'))
const byId = new Map(skills.map(skill => [skill.id, skill]))
const catalog = { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills }
const LIMITS = { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 }
const NEW_IDS = ['clean-code', 'tdd', 'frontend-testing', 'backend-testing', 'playwright-e2e']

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
  const run = createRun({ id: 'run-dev-quality', request, mode: 'live', demo: false, playbook, routing: route, tasks: expandPlaybook(playbook, route, request), limits: LIMITS })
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

function competencyText(roleId: string, key: 'owns' | 'forbidden'): string {
  const entry = ROLE_COMPETENCIES[roleId]
  return (entry?.[key] ?? []).join(' ')
}

function seedOf(tasks: readonly TaskSeed[], key: string): TaskSeed {
  const found = tasks.find(task => task.key === key)
  if (found === undefined) throw new Error('missing seed ' + key)
  return found
}

function seedAcceptance(task: TaskSeed): string {
  return task.acceptanceCriteria.join(' | ')
}

function expand(id: string, request: string, overrides: Record<string, unknown>): TaskSeed[] {
  const playbook = getPlaybook(id)
  if (playbook === undefined) throw new Error('missing playbook ' + id)
  return expandPlaybook(playbook, heuristicRoute(request, catalog, { playbookId: id, ...overrides }), request)
}

const CHECKS: readonly (readonly [string, RegExp])[] = [
  ['clean-code', /naming|intention-revealing/i],
  ['clean-code', /complexity|code smells/i],
  ['clean-code', /eslint.disable|suppress|suppressions/i],
  ['tdd', /Red → Green → Refactor|RED.*GREEN.*REFACTOR/i],
  ['tdd', /would fail|able to fail|must be able to fail/i],
  ['tdd', /Deterministic|deterministic/],
  ['frontend-testing', /accessible roles|accessible queries|role\/label/i],
  ['frontend-testing', /MSW|network boundary|transport boundary/i],
  ['backend-testing', /temp DB|transaction|Testcontainers/i],
  ['backend-testing', /idempotency|concurrency/i],
  ['playwright-e2e', /getByRole|getByLabel/],
  ['playwright-e2e', /web-first assertions|toBeVisible|toHaveText/i],
  ['playwright-e2e', /storageState|storage state/i],
  ['playwright-e2e', /trace|screenshots/i],
  ['playwright-e2e', /waitForTimeout|sleeps/i],
]

await test('dev-quality pack: five curated built-ins with metadata, guidelines and references (25 total)', () => {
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
  assert.equal(MAX_SKILL_CHARS, 108_000)
})

await test('frontend prompt: project rules + clean-code + TDD + design pack fit the budget', () => {
  const run = fullRun()
  const feRole = roleOf('frontend-dev')
  assert.deepEqual(feRole.skillIds.slice(0, 6), ['frontend', 'clean-code', 'clean-readability', 'dry-kiss-solid-yagni', 'tdd', 'ui-ux-design'])
  assert.ok(feRole.skillIds.includes('frontend-testing'))
  const prompt = buildExpertPrompt({ run, task: taskOf(run, 'impl-frontend'), role: feRole, skills: expertSkills(run, 'impl-frontend') })
  for (const id of ['frontend', 'clean-code', 'tdd', 'ui-ux-design', 'design-system', 'accessibility']) assert.match(prompt, new RegExp('### Skill: ' + id), 'missing ' + id)
  assert.match(prompt, /300-line decomposition|<= 300 lines|<=300/)
  assert.match(prompt, /TDD/)
  assert.match(prompt, /Red → Green → Refactor|RED.*GREEN.*REFACTOR/i)
  assert.match(prompt, /intention-revealing|naming/i)
  assert.match(prompt, /WCAG 2\.2 AA/)
  const block = renderSkillBlock(expertSkills(run, 'impl-frontend'))
  assert.ok(block.length <= MAX_SKILL_CHARS + 400, 'skill block bounded: ' + String(block.length))
})

await test('backend prompt: backend + clean-code + TDD + backend-testing + testing fit the budget', () => {
  const run = fullRun()
  const beRole = roleOf('backend-dev')
  assert.deepEqual(beRole.skillIds, ['backend', 'clean-code', 'clean-readability', 'dry-kiss-solid-yagni', 'tdd', 'backend-testing', 'testing', 'algorithmic-complexity', 'backend-algorithms', 'design-patterns', 'feature-sliced-design', 'backend-driven-ui'])
  const prompt = buildExpertPrompt({ run, task: taskOf(run, 'impl-backend'), role: beRole, skills: expertSkills(run, 'impl-backend') })
  for (const id of ['backend', 'clean-code', 'tdd', 'backend-testing', 'testing']) assert.match(prompt, new RegExp('### Skill: ' + id), 'missing ' + id)
  assert.match(prompt, /test-first|Red → Green → Refactor/i)
  assert.match(prompt, /temp DB|transaction/i)
  assert.match(prompt, /idempotency|concurrency/i)
  assert.match(prompt, /300-line decomposition|<=300|<=\s*300/)
})

await test('QA prompt: testing + Playwright + frontend-testing + TDD + design/a11y review skills fit the budget', () => {
  const run = fullRun()
  const tester = roleOf('tester')
  for (const id of ['testing', 'playwright-e2e', 'web-design-review', 'accessibility', 'frontend-testing', 'tdd']) assert.ok(tester.skillIds.includes(id), 'tester missing ' + id)
  const prompt = buildExpertPrompt({ run, task: taskOf(run, 'tests'), role: tester, skills: expertSkills(run, 'tests') })
  for (const id of ['testing', 'playwright-e2e', 'web-design-review', 'accessibility', 'frontend-testing', 'tdd']) assert.match(prompt, new RegExp('### Skill: ' + id), 'missing ' + id)
  assert.match(prompt, /getByRole|getByLabel/)
  assert.match(prompt, /web-first assertions|toBeVisible|toHaveText/i)
  assert.match(prompt, /storageState|storage state/i)
  assert.match(prompt, /trace|screenshots/i)
  assert.match(prompt, /deterministic|able to fail/i)
})

await test('code review, lead review and final gate cover clean-code, TDD and Playwright; backend review stays design/Clean/TDD focused', () => {
  const run = fullRun()
  const reviewer = roleOf('reviewer')
  const frontendReview = buildReviewerPrompt({ run, task: taskOf(run, 'impl-frontend'), artifact: { summary: 'impl', content: 'impl' }, role: reviewer, round: 1, skills: reviewSkills(run, 'impl-frontend') })
  for (const id of ['review-core', 'web-design-review', 'review-code', 'clean-code', 'tdd']) assert.match(frontendReview, new RegExp('### Skill: ' + id), 'frontend review missing ' + id)
  assert.match(frontendReview, /Review code quality and test quality/)
  assert.match(frontendReview, /clean-code and test quality|clean-code smells|code-quality and test-quality audit/i)
  const backendReview = buildReviewerPrompt({ run, task: taskOf(run, 'impl-backend'), artifact: { summary: 'impl', content: 'impl' }, role: reviewer, round: 1, skills: reviewSkills(run, 'impl-backend') })
  for (const id of ['review-core', 'review-code', 'clean-code', 'tdd']) assert.match(backendReview, new RegExp('### Skill: ' + id), 'backend review missing ' + id)
  assert.doesNotMatch(backendReview, /### Skill: web-design-review/)
  assert.ok(taskOf(run, 'lead-review').review.skillIds.includes('clean-code') && taskOf(run, 'lead-review').review.skillIds.includes('tdd'))
  const teamlead = roleOf('teamlead')
  const finalPrompt = buildFinalReviewPrompt({ run, role: teamlead, skills: skillList([...run.finalReview.skillIds, ...(teamlead.reviewSkillIds ?? teamlead.skillIds)]) })
  for (const id of ['review-core', 'review-final', 'web-design-review', 'clean-code', 'tdd']) assert.match(finalPrompt, new RegExp('### Skill: ' + id), 'final missing ' + id)
  assert.match(finalPrompt, /Require code-quality, TDD and test-automation evidence/)
})

await test('coding seeds: backend/frontend require clean-code and TDD; architecture requires a test strategy', () => {
  const run = fullRun()
  assert.match(taskOf(run, 'impl-backend').description, /Apply clean-code and TDD/)
  assert.match(acceptanceOf(run, 'impl-backend'), /Code follows clean-code/)
  assert.match(acceptanceOf(run, 'impl-backend'), /TDD\/backend-testing evidence/)
  assert.match(taskOf(run, 'impl-frontend').description, /Apply clean-code and TDD/)
  assert.match(acceptanceOf(run, 'impl-frontend'), /Code follows clean-code/)
  assert.match(acceptanceOf(run, 'impl-frontend'), /TDD\/frontend-testing evidence/)
  assert.match(acceptanceOf(run, 'architecture'), /Test strategy and testability are specified/)
})

await test('coding QA/lead seeds: Playwright automation, test design and clean-code/TDD audit', () => {
  const run = fullRun()
  assert.match(taskOf(run, 'tests').description, /Playwright where available for UI\/E2E automation/)
  assert.match(acceptanceOf(run, 'tests'), /Test design follows requirements\/risks/)
  assert.match(acceptanceOf(run, 'tests'), /UI\/E2E automation uses Playwright where available/)
  assert.match(taskOf(run, 'lead-review').description, /Review code quality, readability, principles, TDD and test automation/)
  assert.match(taskOf(run, 'lead-review').review.skillIds.join(','), /clean-code/)
  assert.match(acceptanceOf(run, 'lead-review'), /Clean-code, TDD and test-automation evidence is reviewed/)
})

await test('bugfix seeds: Playwright/TDD reproduction, clean-code fix, automation regression and lead audit', () => {
  const tasks = expand('bugfix', 'Fix the broken login form validation in the UI', { roleIds: ['frontend-dev'] })
  const reproduce = seedOf(tasks, 'reproduce')
  const fix = seedOf(tasks, 'fix')
  const regression = seedOf(tasks, 'regression')
  const lead = seedOf(tasks, 'lead-review')
  assert.match(reproduce.description, /automate UI reproduction with Playwright where available/)
  assert.match(seedAcceptance(reproduce), /TDD\/test-design/)
  assert.match(fix.description, /Apply clean-code/)
  assert.match(seedAcceptance(fix), /TDD\/regression evidence/)
  assert.ok(fix.review.skillIds.includes('clean-code') && fix.review.skillIds.includes('tdd'))
  assert.match(seedAcceptance(regression), /TDD\/test-automation evidence/)
  assert.match(seedAcceptance(regression), /Playwright where available/)
  assert.ok(lead.review.skillIds.includes('clean-code') && lead.review.skillIds.includes('tdd'))
  assert.match(seedAcceptance(lead), /Clean-code\/TDD\/Playwright evidence is reviewed/)
})

await test('design seed: architecture specifies implementation/test strategy and testability', () => {
  const tasks = expand('design', 'Design the reading dashboard UI', {})
  const designArch = seedOf(tasks, 'architecture')
  assert.match(seedAcceptance(designArch), /Implementation\/test strategy is specified/)
  assert.match(designArch.acceptanceCriteria.join(' | '), /TDD-friendly/)
})

await test('competencies: frontend/backend clean-code+TDD, QA Playwright, reviewer quality audit', () => {
  assert.match(competencyText('frontend-dev', 'owns'), /clean code and TDD for frontend/)
  assert.match(competencyText('backend-dev', 'owns'), /clean code and TDD for backend/)
  assert.match(competencyText('tester', 'owns'), /Playwright UI\/E2E automation/)
  assert.match(competencyText('reviewer', 'owns'), /code-quality and test-quality audit/)
  assert.match(competencyText('reviewer', 'forbidden'), /test smells/)
})

await test('whole-app review/final blocks require clean code, TDD/test-automation and Playwright evidence', () => {
  assert.match(wholeAppReviewBlock().join(' '), /Review code quality and test quality/)
  assert.match(wholeAppReviewBlock().join(' '), /Playwright quality/)
  assert.match(wholeAppFinalBlock().join(' '), /Require code-quality, TDD and test-automation evidence/)
})
