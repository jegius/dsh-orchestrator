/** Algorithmic-efficiency (time/memory) and design-pattern selection skills: catalog, role wiring, prompts, seeds and review gates. */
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
const NEW_IDS = ['algorithmic-complexity', 'frontend-algorithms', 'backend-algorithms', 'design-patterns']
const CONTENT: [string, RegExp][] = [
  ['algorithmic-complexity', /time O\(\.\.\.\)|space O\(\.\.\.\)|auxiliary space|Big-O/i],
  ['algorithmic-complexity', /Map\/Set|hash map|heap|binary search|prefix sums/i],
  ['algorithmic-complexity', /bounded|unbounded cache|recursion|leak/i],
  ['frontend-algorithms', /render|re-render|reconciliation|virtualiz/i],
  ['frontend-algorithms', /layout|reflow|DOM/i],
  ['frontend-algorithms', /leak|cleanup|WeakMap|listeners|timers/i],
  ['backend-algorithms', /index|EXPLAIN|query plan/i],
  ['backend-algorithms', /N\+1|stream|backpressure|bounded/i],
  ['backend-algorithms', /cache|queue|concurrency|memory/i],
  ['design-patterns', /Strategy|Adapter|Factory|Repository/i],
  ['design-patterns', /simpler alternative|when NOT|no pattern/i],
  ['design-patterns', /forces|variation|GoF|over-engineering/i],
]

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
  const run = createRun({ id: 'run-algo-pattern', request, mode: 'live', demo: false, playbook, routing: route, tasks: expandPlaybook(playbook, route, request), limits: LIMITS })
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

function seedOf(tasks: readonly TaskSeed[], key: string): TaskSeed {
  const found = tasks.find(task => task.key === key)
  if (found === undefined) throw new Error('missing seed ' + key)
  return found
}

await test('algorithm/pattern pack: four curated built-ins with metadata, complexity/pattern content and precedence', () => {
  assert.equal(skills.length, 34)
  assert.equal(MAX_SKILL_CHARS, 108_000)
  for (const id of NEW_IDS) {
    const skill = byId.get(id)
    assert.ok(skill !== undefined, 'missing skill ' + id)
    assert.equal(skill.source, 'builtin')
    assert.equal(skill.trust, 'curated')
    assert.equal(skill.version, '1.0.0')
    assert.ok(skill.roles.length >= 4, id + ' roles')
    assert.ok(skill.tags.length >= 8, id + ' tags')
    assert.match(skill.content, /Project rules and the host prompt take precedence/i, id + ' precedence')
    assert.match(skill.content, /## References/, id + ' references')
  }
  for (const [id, pattern] of CONTENT) assert.match(byId.get(id)?.content ?? '', pattern, id + ': ' + String(pattern))
})

await test('algorithm/pattern pack: frontend, backend, architect, analyst, tester, reviewer and teamlead roles bind the new skills', () => {
  const fe = roleOf('frontend-dev')
  for (const id of ['algorithmic-complexity', 'frontend-algorithms', 'design-patterns']) assert.ok(fe.skillIds.includes(id), 'frontend missing ' + id)
  assert.deepEqual(fe.skillIds.slice(0, 6), ['frontend', 'clean-code', 'clean-readability', 'dry-kiss-solid-yagni', 'tdd', 'ui-ux-design'])
  const be = roleOf('backend-dev')
  for (const id of ['algorithmic-complexity', 'backend-algorithms', 'design-patterns']) assert.ok(be.skillIds.includes(id), 'backend missing ' + id)
  for (const id of ['algorithmic-complexity', 'design-patterns']) {
    assert.ok(roleOf('solution-architect').skillIds.includes(id), 'architect missing ' + id)
    assert.ok(roleOf('reviewer').reviewSkillIds?.includes(id), 'reviewer missing ' + id)
    assert.ok(roleOf('teamlead').reviewSkillIds?.includes(id), 'teamlead missing ' + id)
  }
  assert.ok(roleOf('system-analyst').skillIds.includes('algorithmic-complexity'))
  for (const id of ['algorithmic-complexity', 'frontend-algorithms', 'backend-algorithms']) assert.ok(roleOf('tester').skillIds.includes(id), 'tester missing ' + id)
})

await test('author prompts: frontend/backend/architect/tester receive the algorithm and pattern skills within the 96k budget', () => {
  const run = fullRun()
  const fe = buildExpertPrompt({ run, task: taskOf(run, 'impl-frontend'), role: roleOf('frontend-dev'), skills: expertSkills(run, 'impl-frontend') })
  for (const id of ['frontend', 'ui-ux-design', 'accessibility', 'algorithmic-complexity', 'frontend-algorithms', 'design-patterns']) assert.match(fe, new RegExp('### Skill: ' + id), 'frontend prompt missing ' + id)
  assert.match(fe, /time O\(\.\.\.\)|space O\(\.\.\.\)/)
  const be = buildExpertPrompt({ run, task: taskOf(run, 'impl-backend'), role: roleOf('backend-dev'), skills: expertSkills(run, 'impl-backend') })
  for (const id of ['backend', 'tdd', 'algorithmic-complexity', 'backend-algorithms', 'design-patterns']) assert.match(be, new RegExp('### Skill: ' + id), 'backend prompt missing ' + id)
  assert.match(be, /N\+1|index|EXPLAIN/i)
  const arch = buildExpertPrompt({ run, task: taskOf(run, 'architecture'), role: roleOf('solution-architect'), skills: expertSkills(run, 'architecture') })
  for (const id of ['architecture', 'algorithmic-complexity', 'design-patterns']) assert.match(arch, new RegExp('### Skill: ' + id), 'architecture prompt missing ' + id)
  assert.match(arch, /Strategy|Adapter|Repository/)
  const tests = buildExpertPrompt({ run, task: taskOf(run, 'tests'), role: roleOf('tester'), skills: expertSkills(run, 'tests') })
  for (const id of ['testing', 'algorithmic-complexity', 'frontend-algorithms', 'backend-algorithms']) assert.match(tests, new RegExp('### Skill: ' + id), 'tester prompt missing ' + id)
  const block = renderSkillBlock(expertSkills(run, 'impl-frontend'))
  assert.ok(block.length <= MAX_SKILL_CHARS + 400, 'skill block bounded: ' + String(block.length))
})

await test('review and final prompts: complexity/memory and pattern-fit skills are loaded for code, frontend, test, lead and final gates', () => {
  const run = fullRun()
  const reviewer = roleOf('reviewer')
  const build = (key: string): string => buildReviewerPrompt({ run, task: taskOf(run, key), artifact: { summary: 'x', content: 'x' }, role: reviewer, round: 1, skills: reviewSkills(run, key) })
  const frontend = build('impl-frontend')
  for (const id of ['review-core', 'web-design-review', 'review-code', 'algorithmic-complexity', 'frontend-algorithms', 'design-patterns']) assert.match(frontend, new RegExp('### Skill: ' + id), 'frontend review missing ' + id)
  const backend = build('impl-backend')
  for (const id of ['review-code', 'algorithmic-complexity', 'design-patterns']) assert.match(backend, new RegExp('### Skill: ' + id), 'backend review missing ' + id)
  const tests = build('tests')
  for (const id of ['review-tests', 'algorithmic-complexity', 'frontend-algorithms', 'backend-algorithms']) assert.match(tests, new RegExp('### Skill: ' + id), 'tests review missing ' + id)
  const lead = build('lead-review')
  for (const id of ['review-core', 'review-final', 'algorithmic-complexity', 'design-patterns']) assert.match(lead, new RegExp('### Skill: ' + id), 'lead review missing ' + id)
  const teamlead = roleOf('teamlead')
  const finalPrompt = buildFinalReviewPrompt({ run, role: teamlead, skills: skillList([...run.finalReview.skillIds, ...(teamlead.reviewSkillIds ?? teamlead.skillIds)]) })
  for (const id of ['review-core', 'review-final', 'algorithmic-complexity', 'design-patterns']) assert.match(finalPrompt, new RegExp('### Skill: ' + id), 'final prompt missing ' + id)
})

await test('seeds and whole-app blocks: coding/bugfix tasks must state complexity, bound memory and justify algorithm/pattern choices', () => {
  const run = fullRun()
  for (const key of ['analysis', 'architecture', 'impl-backend', 'impl-frontend', 'tests', 'lead-review']) {
    const acceptance = taskOf(run, key).acceptanceCriteria.join(' | ')
    assert.match(acceptance, /algorithm|complexit|time O|space O|memory|pattern/i, key + ' acceptance lacks complexity/pattern requirement')
  }
  assert.match(taskOf(run, 'impl-backend').acceptanceCriteria.join(' | '), /no N\+1|time O|space O/i)
  assert.match(taskOf(run, 'impl-frontend').acceptanceCriteria.join(' | '), /virtualization|Profiler|time O|space O/i)
  assert.match(taskOf(run, 'architecture').acceptanceCriteria.join(' | '), /design-pattern choices justified|data structures\/algorithms/i)
  assert.match(taskOf(run, 'lead-review').acceptanceCriteria.join(' | '), /Algorithmic efficiency, memory and design-pattern fit/i)
  const bugfix = expandPlaybook('bugfix', heuristicRoute('Fix a slow list rendering bug in the frontend', catalog, { playbookId: 'bugfix' }), 'Fix a slow list rendering bug in the frontend')
  const fix = seedOf(bugfix, 'fix')
  const regression = seedOf(bugfix, 'regression')
  const bugLead = seedOf(bugfix, 'lead-review')
  assert.match(fix.acceptanceCriteria.join(' | '), /Algorithmic efficiency & memory|time\/space complexity/i)
  assert.match(regression.acceptanceCriteria.join(' | '), /Complexity\/memory impact|unverified/i)
  assert.match(bugLead.acceptanceCriteria.join(' | '), /Algorithmic efficiency, memory and pattern fit/i)
  assert.match(wholeAppReviewBlock().join('\n'), /Audit algorithmic time\/memory complexity and design-pattern fit/i)
  assert.match(wholeAppFinalBlock().join('\n'), /Audit algorithmic efficiency, memory and design-pattern fit/i)
  assert.match(ROLE_COMPETENCIES['reviewer']?.owns?.join(' ') ?? '', /algorithm|complex|pattern/i)
})

await test('review skills and role prompts: code/architecture/test reviews carry explicit complexity, memory and pattern checks', () => {
  for (const id of ['review-code', 'review-architecture', 'review-tests']) {
    const content = byId.get(id)?.content ?? ''
    assert.match(content, /complexit/i, id + ' complexity check')
    assert.match(content, /memory/i, id + ' memory check')
  }
  assert.match(byId.get('review-code')?.content ?? '', /pattern fit|Pattern fit/i)
  assert.match(byId.get('review-architecture')?.content ?? '', /Patterns from forces|pattern/i)
  assert.match(roleOf('frontend-dev').systemPrompt, /algorithmic time and memory complexity/i)
  assert.match(roleOf('backend-dev').systemPrompt, /algorithmic time and memory complexity/i)
  assert.match(roleOf('solution-architect').systemPrompt, /time\/memory budgets|design pattern/i)
  assert.match(roleOf('reviewer').systemPrompt, /Audit algorithmic efficiency and memory/i)
  assert.match(roleOf('teamlead').systemPrompt, /algorithmic time\/memory complexity|pattern fit/i)
})
