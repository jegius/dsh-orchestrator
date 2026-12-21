/** Tester/developer app-run capability: execution allowed at QA/dev stages, runtime artifacts ignored, prompts require running the app. */
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { ROLE_COMPETENCIES, stageRule } from '../src/core/competencies.ts'
import { executionViolation } from '../src/core/execution-guard.ts'
import { buildExpertPrompt, buildFinalReviewPrompt, buildReviewerPrompt } from '../src/core/prompts.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import { BUILTIN_PLAYBOOKS } from '../src/core/playbooks-catalog.ts'
import { expandPlaybook, getPlaybook, heuristicRoute } from '../src/core/index.ts'
import { createRoleGuard } from '../src/host/role-guard.ts'
import type { AgentTraceEvent } from '../src/core/agent-trace.ts'
import type { RoleConfig, TaskSeed } from '../src/core/types.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

function bashEvent(command: string): AgentTraceEvent {
  return { kind: 'tool_call', toolName: 'bash', arguments: JSON.stringify({ command }) }
}

function runCodeEvent(): AgentTraceEvent {
  return { kind: 'tool_call', toolName: 'run_code', arguments: '{"code":"// start server"}' }
}

function roleOf(id: string): RoleConfig {
  const found = BUILTIN_ROLES.find(role => role.id === id)
  if (found === undefined) throw new Error('missing role ' + id)
  return found
}

function seedOf(id: string, key: string): TaskSeed {
  const playbook = getPlaybook(id)
  if (playbook === undefined) throw new Error('missing playbook ' + id)
  const request = id === 'bugfix' ? 'Fix the bug: login returns 500' : 'Implement a rate limiter for the public API'
  const route = heuristicRoute(request, { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills: [] as never[] }, { playbookId: playbook.id })
  const found = expandPlaybook(playbook, route, request).find(seed => seed.key === key)
  if (found === undefined) throw new Error('missing seed ' + id + '/' + key)
  return found
}

await test('execution guard: QA and developer stages may run the app, tests and headless browser; design stages still cannot', () => {
  const commands = ['node server/server.js', 'npm test', 'npm start', 'npx playwright test', 'curl -s http://127.0.0.1:3000/api/books', 'node -e "require(\"./server/app.js\")"']
  for (const stage of ['testing', 'regression', 'reproduce', 'implementation', 'fix']) {
    for (const command of commands) assert.equal(executionViolation(bashEvent(command), stage), undefined, stage + ': ' + command)
    assert.equal(executionViolation(runCodeEvent(), stage), undefined, stage + ': run_code')
  }
  assert.ok(executionViolation(bashEvent('node server/server.js'), 'architecture') !== undefined, 'architect still cannot run the app/code')
  assert.ok(executionViolation(runCodeEvent(), 'architecture') !== undefined)
  assert.ok(executionViolation(bashEvent('npx playwright test'), 'architecture') !== undefined)
})

await test('write guard: tester may write tests and runtime artifacts (data/tmp/logs/test-results/db/pid); production edits are blocked', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-tester-run-'))
  try {
    await mkdir(path.join(root, 'server'), { recursive: true })
    await mkdir(path.join(root, 'src'), { recursive: true })
    await mkdir(path.join(root, 'test'), { recursive: true })
    await writeFile(path.join(root, 'server', 'app.js'), '// app\n')
    await writeFile(path.join(root, 'src', 'app.js'), '// source\n')
    const guard = createRoleGuard({ roleId: 'tester', stage: 'testing', taskScopes: ['test/', 'tests/', 'e2e/', 'test-results/'], hasQa: true, cwd: root, enabled: true })
    const before = guard.snapshot()
    await Promise.all(['data', 'tmp', 'logs', 'uploads', 'storage', 'test-results', 'coverage', 'playwright-report'].map(async dir => { await mkdir(path.join(root, dir), { recursive: true }) }))
    await Promise.all([
      writeFile(path.join(root, 'data', 'books.json'), '{}'),
      writeFile(path.join(root, 'tmp', 'server.log'), 'log'),
      writeFile(path.join(root, 'logs', 'app.log'), 'log'),
      writeFile(path.join(root, 'uploads', 'file.bin'), 'bin'),
      writeFile(path.join(root, 'storage', 'state.json'), '{}'),
      writeFile(path.join(root, 'test-results', 'e2e.txt'), 'ok'),
      writeFile(path.join(root, 'coverage', 'lcov.info'), 'ok'),
      writeFile(path.join(root, 'playwright-report', 'index.html'), 'ok'),
      writeFile(path.join(root, 'app.db'), 'db'),
      writeFile(path.join(root, 'server.pid'), '123'),
      writeFile(path.join(root, 'test', 'app.test.js'), '// new test\n'),
    ])
    guard.assertClean(before)
    const before2 = guard.snapshot()
    await writeFile(path.join(root, 'src', 'app.js'), '// tester edited production\n')
    assert.throws(() => { guard.assertClean(before2) }, /role boundary violation: tester at stage testing modified "src\/app\.js"/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('prompts: tester is told to start/run the app and exercise real flows; reviewer/final gate require app-run evidence', () => {
  const run = codingRun('/tmp', true)
  const testerPrompt = buildExpertPrompt({ run, task: taskOf(run, 'tests'), role: roleOf('tester'), skills: [] })
  assert.match(testerPrompt, /Start and run the application where it is runnable/)
  assert.match(testerPrompt, /headless browser\/Playwright/)
  assert.match(testerPrompt, /real user\/API\/E2E flows/)
  assert.match(testerPrompt, /unit\/static tests alone are not enough/)
  assert.match(testerPrompt, /test-results\/, tmp\/ or data\//)
  const reviewPrompt = buildReviewerPrompt({ run, task: taskOf(run, 'impl-backend'), artifact: { summary: 'impl', content: 'impl' }, role: roleOf('reviewer'), skills: [], round: 1 })
  assert.match(reviewPrompt, /started\/ran the application where it is runnable/)
  assert.match(reviewPrompt, /Missing app-run evidence for a runnable app is a BLOCKING finding/)
  const finalPrompt = buildFinalReviewPrompt({ run, role: roleOf('teamlead'), skills: [] })
  assert.match(finalPrompt, /started\/ran the application and exercised key user\/API\/E2E flows/)
  assert.match(finalPrompt, /Unit\/static tests alone are not app-run evidence/)
})

await test('stage rules, competencies and playbook seeds require running the app and exercising real flows (coding + bugfix)', () => {
  assert.match(stageRule('testing'), /Start\/run the application/)
  assert.match(stageRule('testing'), /real user\/API\/E2E flows/)
  assert.match(stageRule('regression'), /real app flow/)
  assert.match(stageRule('reproduce'), /start\/run the application/)
  const owns = (ROLE_COMPETENCIES['tester']?.owns ?? []).join(' | ')
  assert.match(owns, /starting and running the application/)
  const forbidden = (ROLE_COMPETENCIES['tester']?.forbidden ?? []).join(' | ')
  assert.match(forbidden, /without actually starting\/running the application/)
  const testsSeed = seedOf('coding', 'tests')
  assert.match(testsSeed.description, /Start and run the application where it is runnable/)
  assert.match(testsSeed.description, /real user\/API\/E2E flows/)
  assert.match(testsSeed.acceptanceCriteria.join(' | '), /application was actually started\/run/)
  const reproduce = seedOf('bugfix', 'reproduce')
  assert.match(reproduce.description, /start\/run the application where it is runnable/)
  assert.match(reproduce.acceptanceCriteria.join(' | '), /application was actually run where runnable/)
  const regression = seedOf('bugfix', 'regression')
  assert.match(regression.description, /real app flow/)
  assert.match(regression.acceptanceCriteria.join(' | '), /application was actually run where runnable/)
})
