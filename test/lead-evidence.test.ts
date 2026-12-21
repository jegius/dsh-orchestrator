/** Teamlead lead-review/final gate must rely on inspected code, tester report and original requirements. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ROLE_COMPETENCIES } from '../src/core/competencies.ts'
import { buildExpertPrompt, buildFinalReviewPrompt } from '../src/core/prompts.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import { BUILTIN_PLAYBOOKS } from '../src/core/playbooks-catalog.ts'
import { expandPlaybook, getPlaybook, heuristicRoute } from '../src/core/index.ts'
import type { RoleConfig, Run, TaskSeed } from '../src/core/types.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

function roleOf(id: string): RoleConfig {
  const found = BUILTIN_ROLES.find(role => role.id === id)
  if (found === undefined) throw new Error('missing role ' + id)
  return found
}

function leadSeed(id: string): TaskSeed {
  const playbook = getPlaybook(id)
  if (playbook === undefined) throw new Error('missing playbook ' + id)
  const request = id === 'bugfix' ? 'Fix the bug: login returns 500' : id === 'design' ? 'Design a notification service' : 'Implement a rate limiter for the public API'
  const route = heuristicRoute(request, { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills: [] as never[] }, { playbookId: playbook.id })
  const found = expandPlaybook(playbook, route, request).find(seed => seed.key === 'lead-review')
  if (found === undefined) throw new Error('missing lead-review seed ' + id)
  return found
}

function evidenceRun(): Run {
  const run = codingRun('/tmp', true)
  const backend = taskOf(run, 'impl-backend')
  backend.status = 'done'
  backend.artifact = {
    summary: 'Rate limiter implemented', content: 'Implemented token bucket in server/app.js', files: ['server/app.js', 'server/rate-limit.js'],
    evidence: [{ kind: 'command', label: 'unit checks', value: '8 passed', passed: true }],
  }
  const tests = taskOf(run, 'tests')
  tests.status = 'done'
  tests.artifact = {
    summary: 'QA report: 12 tests passed, app started and API exercised',
    content: '# QA report\nStarted server with node server/server.js; curl /api/limits returned 429 + Retry-After; 12 tests passed.',
    files: ['TEST-REPORT.md', 'test/rate-limit.test.js', 'test-results/qa.txt'],
    evidence: [{ kind: 'command', label: 'qa tests', value: '12 passed; app-run curl 429', passed: true }],
  }
  return run
}

await test('lead review prompt: requires original request mapping, actual code inspection and tester report cross-check', () => {
  const run = evidenceRun()
  const prompt = buildExpertPrompt({ run, task: taskOf(run, 'lead-review'), role: roleOf('teamlead'), skills: [] })
  assert.match(prompt, /# Lead review evidence base \(use ALL THREE sources; summaries alone are not enough\)/)
  assert.match(prompt, /Source 1 — original user request/)
  assert.match(prompt, /requirement → code → QA evidence map/)
  assert.match(prompt, /Source 2 — actual code\/diff/)
  assert.match(prompt, /do not rely on task summaries or artifacts alone/)
  assert.match(prompt, /server\/app\.js/)
  assert.match(prompt, /Source 3 — tester report\/evidence/)
  assert.match(prompt, /TEST-REPORT\.md/)
  assert.match(prompt, /12 tests passed/)
  assert.match(prompt, /app-run curl 429/)
  assert.match(prompt, /Cross-check code vs tester report vs original requirements/)
  assert.match(prompt, /missing app-run evidence or missing code files are follow-ups or blocking handoff/)
})

await test('final gate prompt: requires original-requirements, code-inspection and qa-report checks with concrete evidence', () => {
  const run = evidenceRun()
  const prompt = buildFinalReviewPrompt({ run, role: roleOf('teamlead'), skills: [] })
  assert.match(prompt, /# Final-gate evidence base \(inspect the sources; do not trust summaries\)/)
  assert.match(prompt, /passed check named "original-requirements"/)
  assert.match(prompt, /EVERY requirement of the original user request/)
  assert.match(prompt, /passed check named "code-inspection"/)
  assert.match(prompt, /concrete file:line\/diff evidence/)
  assert.match(prompt, /passed check named "qa-report"/)
  assert.match(prompt, /code-vs-report mismatch or missing app-run evidence blocks a pass/)
  assert.match(prompt, /server\/app\.js/)
  assert.match(prompt, /TEST-REPORT\.md/)
  assert.match(prompt, /12 passed; app-run curl 429/)
  assert.match(prompt, /Implement a rate limiter for the public API/)
})

await test('design/no-code final gate: original-request traceability without code/QA check names', () => {
  const empty = codingRun('/tmp', true)
  empty.tasks = []
  const designPrompt = buildFinalReviewPrompt({ run: empty, role: roleOf('teamlead'), skills: [] })
  assert.match(designPrompt, /passed check named "original-requirements"/)
  assert.doesNotMatch(designPrompt, /passed check named "code-inspection"/)
  assert.doesNotMatch(designPrompt, /passed check named "qa-report"/)
})

await test('teamlead role, competencies and prompt encode code + tester report + original requirements', () => {
  const owns = (ROLE_COMPETENCIES['teamlead']?.owns ?? []).join(' | ')
  assert.match(owns, /actual code\/diff inspected/)
  assert.match(owns, /tester report\/evidence/)
  assert.match(owns, /original user requirements/)
  const forbidden = (ROLE_COMPETENCIES['teamlead']?.forbidden ?? []).join(' | ')
  assert.match(forbidden, /without inspecting the code and the tester report against the original request/)
  const prompt = roleOf('teamlead').systemPrompt
  assert.match(prompt, /three sources: the actual code\/diff you inspect/)
  assert.match(prompt, /tester report\/evidence you read and cross-check/)
  assert.match(prompt, /ORIGINAL user request/)
  assert.match(prompt, /code-vs-report mismatches/)
})

await test('lead-review seeds (coding/fullstack/bugfix/design) require inspected artifacts, tester/QA report and original-request traceability', () => {
  for (const id of ['coding', 'fullstack']) {
    const seed = leadSeed(id)
    assert.match(seed.description, /Rely on three sources: inspect the actual code\/diffs/)
    assert.match(seed.description, /tester report\/evidence/)
    assert.match(seed.description, /ORIGINAL user request/)
    assert.match(seed.acceptanceCriteria.join(' | '), /actual implementation\/test code and diffs were inspected/)
    assert.match(seed.acceptanceCriteria.join(' | '), /Every original user request requirement is traced/)
  }
  const bugfix = leadSeed('bugfix')
  assert.match(bugfix.description, /actual fix\/test code and diffs/)
  assert.match(bugfix.description, /ORIGINAL user report/)
  assert.match(bugfix.acceptanceCriteria.join(' | '), /Every original user report requirement is traced/)
  const design = leadSeed('design')
  assert.match(design.description, /actual analysis\/architecture docs/)
  assert.match(design.description, /ORIGINAL user request/)
  assert.match(design.acceptanceCriteria.join(' | '), /Every original user request requirement is traced to the actual analysis\/architecture docs/)
})
