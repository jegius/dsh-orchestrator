/** Microfrontends (Module Federation), Feature-Sliced Design and Backend-Driven UI skills: catalog, role wiring, prompts, seeds and review gates. */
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
const NEW_IDS = ['microfrontends-module-federation', 'feature-sliced-design', 'backend-driven-ui']
const CONTENT: [string, RegExp][] = [
  ['microfrontends-module-federation', /ModuleFederationPlugin|@module-federation\/vite|exposes|remotes/i],
  ['microfrontends-module-federation', /singleton|shared dependenc/i],
  ['microfrontends-module-federation', /ErrorBoundary|fallback|isolation/i],
  ['microfrontends-module-federation', /CSP|allowlist|remote origin/i],
  ['microfrontends-module-federation', /Playwright|contract test|independent deploy/i],
  ['feature-sliced-design', /app.*pages.*widgets.*features.*entities.*shared/is],
  ['feature-sliced-design', /public API|public-api/i],
  ['feature-sliced-design', /same-layer|cross-import|downward/i],
  ['feature-sliced-design', /steiger|eslint|dependency-cruiser|boundary/i],
  ['feature-sliced-design', /backend|BFF|vertical slice/i],
  ['backend-driven-ui', /schema/i],
  ['backend-driven-ui', /component registry|registry/i],
  ['backend-driven-ui', /allowlist/i],
  ['backend-driven-ui', /capability/i],
  ['backend-driven-ui', /authz|authorization|idempotency|rate limit/i],
  ['backend-driven-ui', /WCAG 2\.2 AA|accessib/i],
  ['backend-driven-ui', /version|fallback|contract/i],
]

function contentOf(id: string): string {
  return byId.get(id)?.content ?? ''
}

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
  const run = createRun({ id: 'run-mf-fsd-bdui', request, mode: 'live', demo: false, playbook, routing: route, tasks: expandPlaybook(playbook, route, request), limits: LIMITS })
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

function seedOf(tasks: readonly TaskSeed[], key: string): TaskSeed {
  const found = tasks.find(task => task.key === key)
  if (found === undefined) throw new Error('missing seed ' + key)
  return found
}

function acceptanceOf(tasks: readonly TaskSeed[], key: string): string {
  return seedOf(tasks, key).acceptanceCriteria.join(' | ')
}

await test('microfrontend/FSD/BDUI pack: three curated built-ins with metadata, content and precedence', () => {
  assert.equal(skills.length, 34)
  assert.equal(MAX_SKILL_CHARS, 108_000)
  for (const id of NEW_IDS) {
    const skill = byId.get(id)
    assert.ok(skill !== undefined, 'missing skill ' + id)
    assert.equal(skill.source, 'builtin')
    assert.equal(skill.trust, 'curated')
    assert.equal(skill.version, '1.0.0')
    assert.ok(skill.roles.length >= 3, id + ' roles')
    assert.ok(skill.tags.length >= 8, id + ' tags')
    assert.match(skill.content, /Project rules and the host prompt take precedence/i, id + ' precedence')
    assert.match(skill.content, /## References/, id + ' references')
  }
  for (const [id, pattern] of CONTENT) assert.match(byId.get(id)?.content ?? '', pattern, id + ': ' + String(pattern))
})

await test('microfrontend/FSD/BDUI pack: architect, frontend and backend roles bind the requested skills', () => {
  const arch = roleOf('solution-architect')
  for (const id of NEW_IDS) assert.ok(arch.skillIds.includes(id), 'architect missing ' + id)
  const fe = roleOf('frontend-dev')
  for (const id of ['microfrontends-module-federation', 'feature-sliced-design']) assert.ok(fe.skillIds.includes(id), 'frontend missing ' + id)
  assert.deepEqual(fe.skillIds.slice(0, 6), ['frontend', 'clean-code', 'clean-readability', 'dry-kiss-solid-yagni', 'tdd', 'ui-ux-design'])
  const be = roleOf('backend-dev')
  for (const id of ['feature-sliced-design', 'backend-driven-ui']) assert.ok(be.skillIds.includes(id), 'backend missing ' + id)
  assert.equal(be.skillIds.includes('microfrontends-module-federation'), false, 'backend does not load the microfrontend skill by default')
})

await test('author prompts: frontend gets Module Federation/FSD, backend gets FSD/BDUI, architect gets all three within the 108k budget', () => {
  const run = fullRun()
  const fe = buildExpertPrompt({ run, task: taskOf(run, 'impl-frontend'), role: roleOf('frontend-dev'), skills: expertSkills(run, 'impl-frontend') })
  for (const id of ['frontend', 'accessibility', 'algorithmic-complexity', 'design-patterns', 'microfrontends-module-federation', 'feature-sliced-design']) assert.match(fe, new RegExp('### Skill: ' + id), 'frontend prompt missing ' + id)
  const be = buildExpertPrompt({ run, task: taskOf(run, 'impl-backend'), role: roleOf('backend-dev'), skills: expertSkills(run, 'impl-backend') })
  for (const id of ['backend', 'tdd', 'algorithmic-complexity', 'backend-algorithms', 'feature-sliced-design', 'backend-driven-ui']) assert.match(be, new RegExp('### Skill: ' + id), 'backend prompt missing ' + id)
  const arch = buildExpertPrompt({ run, task: taskOf(run, 'architecture'), role: roleOf('solution-architect'), skills: expertSkills(run, 'architecture') })
  for (const id of ['architecture', 'algorithmic-complexity', 'design-patterns', ...NEW_IDS]) assert.match(arch, new RegExp('### Skill: ' + id), 'architecture prompt missing ' + id)
  assert.match(arch, /ModuleFederationPlugin|exposes|remotes/i)
  assert.match(arch, /public API/i)
  assert.match(arch, /schema|registry/i)
  assert.ok(renderSkillBlock(expertSkills(run, 'impl-frontend')).length <= MAX_SKILL_CHARS + 400, 'skill block bounded')
  assert.ok(renderSkillBlock(expertSkills(run, 'impl-backend')).length <= MAX_SKILL_CHARS + 400, 'skill block bounded')
})

await test('seeds: coding architecture/frontend/backend/tests/lead require microfrontend/FSD/BDUI boundaries when applicable', () => {
  const run = fullRun()
  assert.match(taskOf(run, 'architecture').acceptanceCriteria.join(' | '), /microfrontends.*Module Federation|FSD.*BDUI/i)
  assert.match(taskOf(run, 'impl-frontend').acceptanceCriteria.join(' | '), /Module Federation host\/remote|Feature-Sliced Design|BDUI/i)
  assert.match(taskOf(run, 'impl-backend').acceptanceCriteria.join(' | '), /Feature-Sliced Design|Backend-Driven UI|BDUI/i)
  assert.match(taskOf(run, 'tests').acceptanceCriteria.join(' | '), /microfrontends\/Module Federation|BDUI|FSD boundary/i)
  assert.match(taskOf(run, 'lead-review').acceptanceCriteria.join(' | '), /microfrontends\/Module Federation|FSD|BDUI/i)
  const design = expandPlaybook('design', heuristicRoute('Design the reading dashboard UI', catalog, { playbookId: 'design' }), 'Design the reading dashboard UI')
  assert.match(acceptanceOf(design, 'architecture'), /microfrontends\/Module Federation|FSD|BDUI/i)
  const bugfix = expandPlaybook('bugfix', heuristicRoute('Fix a slow list rendering bug in the frontend', catalog, { playbookId: 'bugfix' }), 'Fix a slow list rendering bug in the frontend')
  assert.match(acceptanceOf(bugfix, 'fix'), /Module Federation, FSD or BDUI/i)
  assert.match(acceptanceOf(bugfix, 'regression'), /microfrontends\/FSD\/BDUI|BDUI fallback|FSD boundary/i)
  assert.match(acceptanceOf(bugfix, 'lead-review'), /microfrontend\/FSD\/BDUI|BDUI/i)
  assert.match(wholeAppReviewBlock().join('\n'), /microfrontends\/Module Federation, Feature-Sliced Design or Backend-Driven UI/i)
  assert.match(wholeAppFinalBlock().join('\n'), /microfrontends\/Module Federation\/FSD\/BDUI/i)
})

await test('review skills and role prompts: arch/code/test reviews and role prompts carry the new architecture checks', () => {
  assert.match(contentOf('review-architecture'), /Microfrontends, Feature-Sliced Design and BDUI/i)
  assert.match(contentOf('review-architecture'), /Module Federation|BDUI\/BFF/i)
  assert.match(contentOf('review-code'), /Module Federation, FSD and BDUI checks/i)
  assert.match(contentOf('review-tests'), /microfrontends, FSD, BDUI|Contract and boundary tests/i)
  assert.match(roleOf('solution-architect').systemPrompt, /microfrontends with Module Federation|Feature-Sliced Design|Backend-Driven UI/i)
  assert.match(roleOf('frontend-dev').systemPrompt, /Module Federation contract|Feature-Sliced Design|BDUI/i)
  assert.match(roleOf('backend-dev').systemPrompt, /Feature-Sliced Design|Backend-Driven UI/i)
  assert.match(ROLE_COMPETENCIES['solution-architect']?.owns.join(' ') ?? '', /microfrontends|Feature-Sliced Design|Backend-Driven UI/i)
  assert.match(ROLE_COMPETENCIES['frontend-dev']?.owns.join(' ') ?? '', /Module Federation|Feature-Sliced Design/i)
  assert.match(ROLE_COMPETENCIES['backend-dev']?.owns.join(' ') ?? '', /Feature-Sliced Design|Backend-Driven UI/i)
})

await test('review and final prompts: reviewer/final gates load existing review skills and bounded blocks alongside the new checks', () => {
  const run = fullRun()
  const reviewer = roleOf('reviewer')
  const review = buildReviewerPrompt({ run, task: taskOf(run, 'impl-frontend'), artifact: { summary: 'x', content: 'x' }, role: reviewer, round: 1, skills: skillList([...taskOf(run, 'impl-frontend').review.skillIds, ...(reviewer.reviewSkillIds ?? reviewer.skillIds)]) })
  assert.match(review, /### Skill: review-architecture/)
  assert.match(review, /Microfrontends, Feature-Sliced Design and BDUI/i)
  const teamlead = roleOf('teamlead')
  const finalPrompt = buildFinalReviewPrompt({ run, role: teamlead, skills: skillList([...run.finalReview.skillIds, ...(teamlead.reviewSkillIds ?? teamlead.skillIds)]) })
  assert.match(finalPrompt, /### Skill: review-code/)
  assert.match(finalPrompt, /Module Federation, FSD and BDUI checks/i)
})
