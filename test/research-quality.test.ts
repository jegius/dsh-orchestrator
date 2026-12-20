import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  BUILTIN_PLAYBOOKS,
  BUILTIN_ROLES,
  expandPlaybook,
  getPlaybook,
  heuristicRoute,
  type Playbook,
  type RoleConfig,
  type RouterCatalog,
  type TaskSeed,
} from '../src/core/index.ts'

const CATALOG: RouterCatalog = { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills: [] }
const RESEARCH_REQUEST = 'Research and compare vector databases with sources'

const RESEARCH_REQUESTS: readonly string[] = [
  'Объясни простыми словами, как работают замыкания в JavaScript',
  'Замыкания в JavaScript — простыми словами — требуется исследование',
  'Explain in simple terms how closures work in JavaScript',
  'Write a detailed article about JavaScript closures',
  'Deep dive into how JavaScript closures work',
  'Напиши подробнейшую разжёвывающую статью про замыкания в JavaScript',
  'Напиши подробную статью о замыканиях в JavaScript',
  'Объясни подробно, как работают замыкания в JavaScript',
  'Расскажи простым языком про замыкания в JavaScript',
  'Research and compare the top three vector databases with sources',
  'Исследуй рынок CI/CD инструментов и сравни три решения',
]

const QUICK_REQUESTS: readonly string[] = [
  'What is a closure?',
  'Что такое замыкание?',
  'Explain closures in JavaScript',
  'Объясни, как работают замыкания в JavaScript',
  'Как работает event loop в Node.js?',
  'Explain why our build is slow and how to speed it up',
]

function builtinRole(id: string): RoleConfig {
  const role = BUILTIN_ROLES.find(candidate => candidate.id === id)
  if (role === undefined) throw new Error('missing builtin role: ' + id)
  return role
}

function researchPlaybook(): Playbook {
  const playbook = getPlaybook('research')
  if (playbook === undefined) throw new Error('research playbook is missing')
  return playbook
}

function researchSeeds(): TaskSeed[] {
  return expandPlaybook(researchPlaybook(), heuristicRoute(RESEARCH_REQUEST, CATALOG, { playbookId: 'research' }), RESEARCH_REQUEST)
}

function seedByKey(key: string): TaskSeed {
  const seed = researchSeeds().find(candidate => candidate.key === key)
  if (seed === undefined) throw new Error('missing research seed: ' + key)
  return seed
}

await test('researcher-reviewer is an independent reviewer archetype for explanatory research', () => {
  const reviewer = builtinRole('researcher-reviewer')
  const author = builtinRole('researcher')
  assert.equal(reviewer.kind, 'reviewer')
  assert.equal(reviewer.canReview, true)
  assert.equal(reviewer.enabled, true)
  assert.notEqual(reviewer.id, author.id)
  assert.equal(reviewer.id, 'researcher-reviewer')
  assert.equal(author.canReview, false)
  const reviewerProvider = reviewer.model.kind === 'dsh' ? reviewer.model.provider : undefined
  const authorProvider = author.model.kind === 'dsh' ? author.model.provider : undefined
  assert.equal(reviewer.model.kind, 'dsh')
  assert.equal(reviewerProvider, 'deepseek-account')
  assert.notEqual(reviewerProvider, authorProvider, 'reviewer must be independent from the QWEN researcher by model family')
  assert.equal(reviewer.fallbackModel?.kind === 'dsh' ? reviewer.fallbackModel.provider : undefined, 'qwen-tailscale')
  const reviewSkills = ['review-core', 'review-research', 'source-verification', 'review-final']
  for (const skillId of reviewSkills) {
    assert.ok(reviewer.skillIds.includes(skillId), 'skillIds must include ' + skillId)
    assert.ok(reviewer.reviewSkillIds?.includes(skillId), 'reviewSkillIds must include ' + skillId)
  }
  assert.match(reviewer.description, /term/i)
  assert.match(reviewer.description, /jargon/i)
  assert.match(reviewer.description, /sourc/i)
  assert.match(reviewer.description, /example|code/i)
  assert.match(reviewer.description, /current/i)
  assert.match(reviewer.description, /structure|complete/i)
  assert.match(reviewer.systemPrompt, /independent reviewer/i)
})

await test('research playbook is a strict two-stage article pipeline gated by researcher-reviewer', () => {
  const playbook = researchPlaybook()
  assert.equal(playbook.id, 'research')
  assert.deepEqual(playbook.stages, ['research', 'synthesis'])
  assert.equal(playbook.reviewDepth, 'strict')
  assert.equal(playbook.finalReview.required, true)
  assert.equal(playbook.finalReview.reviewerRoleId, 'researcher-reviewer')
  assert.notEqual(playbook.finalReview.reviewerRoleId, 'researcher')
  const finalSkills = ['review-core', 'review-research', 'source-verification', 'review-final']
  for (const skillId of finalSkills) {
    assert.ok(playbook.finalReview.skillIds.includes(skillId), 'final gate must include ' + skillId)
  }
  assert.match(playbook.description, /plain-language/i)
  assert.match(playbook.description, /explanatory/i)
  assert.match(playbook.description, /article/i)
  assert.match(playbook.whenToUse, /article|deep dive/i)
})

await test('research seeds keep the two-task DAG, are authored by researcher and reviewed by researcher-reviewer', () => {
  const seeds = researchSeeds()
  assert.equal(seeds.length, 2)
  assert.deepEqual(seeds.map(seed => seed.key), ['research', 'synthesis'])
  for (const seed of seeds) {
    assert.equal(seed.roleId, 'researcher')
    assert.equal(seed.review.required, true)
    assert.equal(seed.review.reviewerRoleId, 'researcher-reviewer')
    assert.notEqual(seed.roleId, seed.review.reviewerRoleId, 'author and reviewer must be independent')
    assert.equal(seed.verification?.requireSources, true)
    assert.ok(seed.review.skillIds.includes('review-research'), seed.key + ' must be reviewed for research quality')
    assert.ok(seed.review.skillIds.includes('source-verification'), seed.key + ' must verify sources')
  }
  const evidence = seedByKey('research')
  assert.equal(evidence.stage, 'research')
  assert.deepEqual(evidence.dependsOnKeys, [])
  const synthesis = seedByKey('synthesis')
  assert.equal(synthesis.stage, 'synthesis')
  assert.deepEqual(synthesis.dependsOnKeys, ['research'])
})

await test('evidence seed requires sourced claims with quotes and dates, a glossary/term list and flagged contradictions', () => {
  const evidence = seedByKey('research')
  assert.match(evidence.description, /source URL/i)
  assert.match(evidence.description, /quote/i)
  assert.match(evidence.description, /date/i)
  assert.match(evidence.description, /glossary\/term list/i)
  assert.match(evidence.description, /contradiction/i)
  assert.match(evidence.description, /misconception/i)
  assert.match(evidence.description, /at most ~8 tool calls/i)
  assert.match(evidence.description, /do NOT call web_fetch/i)
  assert.match(evidence.description, /do NOT execute them now/i)
  const criteria = evidence.acceptanceCriteria.join(' ')
  const requirements = [/source URL/i, /quote/i, /date/i, /glossary\/term list/i, /contradiction/i, /2–4 short runnable examples/i]
  assert.match(criteria, /synthesis task, which executes and verifies them with tools/i)
  for (const requirement of requirements) assert.match(criteria, requirement, 'evidence criteria missing ' + String(requirement))
})

await test('synthesis seed briefs a deep plain-language article with definitions, verified examples, misconceptions and sources', () => {
  const article = seedByKey('synthesis')
  const brief = article.description
  const briefRequirements = [
    /language of the request/i,
    /plain-language intuition/i,
    /define\s+every\s+technical\s+term/i,
    /at first use/i,
    /why it exists/i,
    /tiny (?:concrete )?example/i,
    /step by step/i,
    /analog/i,
    /runnable/i,
    /expected outputs/i,
    /verify them with tools/i,
    /at most ~5 tool calls/i,
    /20k–45k characters/i,
    /misconceptions/i,
    /edge cases/i,
    /recap/i,
    /glossary/i,
    /sources section/i,
    /unexplained jargon/i,
    /hand-waving/i,
    /no mere summary/i,
    /подробнейшая разжёвывающая статья/i,
    /length and depth/i,
    /proportional/i,
  ]
  for (const requirement of briefRequirements) assert.match(brief, requirement, 'synthesis brief missing ' + String(requirement))
  const criteria = article.acceptanceCriteria.join(' ')
  const criteriaRequirements = [
    /language of the request/i,
    /every technical term/i,
    /unexplained jargon/i,
    /runnable/i,
    /executed with tools/i,
    /sources section/i,
    /misconception/i,
    /edge case/i,
    /recap/i,
    /glossary/i,
    /long-form/i,
    /proportional/i,
  ]
  for (const requirement of criteriaRequirements) assert.match(criteria, requirement, 'synthesis criteria missing ' + String(requirement))
})

await test('router sends deep explanatory research requests in RU and EN to the research playbook', () => {
  for (const request of RESEARCH_REQUESTS) {
    const route = heuristicRoute(request, CATALOG)
    assert.equal(route.playbookId, 'research', 'expected research for: ' + request)
  }
  const plainRu = heuristicRoute('Объясни простыми словами, как работают замыкания в JavaScript', CATALOG)
  assert.equal(plainRu.playbookId, 'research')
  assert.equal(plainRu.source, 'heuristic')
  const explicitRu = heuristicRoute('Замыкания в JavaScript — простыми словами — требуется исследование', CATALOG)
  assert.equal(explicitRu.playbookId, 'research')
})

await test('router keeps simple factual questions as quick_answer unless deep research or explanation is requested', () => {
  for (const request of QUICK_REQUESTS) {
    const route = heuristicRoute(request, CATALOG)
    assert.equal(route.playbookId, 'quick_answer', 'expected quick_answer for: ' + request)
  }
})
