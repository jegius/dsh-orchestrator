/** Scope list normalization: comma-separated write scopes (e.g. "test/, test-results/") must not cause false role-boundary violations. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Task } from '../src/core/types.ts'
import { effectiveAllowedScopes, isWriteAllowed, splitScopeInput } from '../src/core/write-guard.ts'
import { bashViolation } from '../src/core/execution-guard.ts'
import { appendFollowUpTasks } from '../src/core/task-additions.ts'
import { repairRunArtifact } from '../src/core/run-artifact.ts'
import { planReviewerFollowUps } from '../src/core/reviewer-followups.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import { createRoleGuard } from '../src/host/role-guard.ts'
import { codingRun } from './pr-test-helpers.ts'

function guardFor(roleId: string, stage: string, taskScopes: readonly string[]): ReturnType<typeof createRoleGuard> {
  return createRoleGuard({ roleId, stage, taskScopes, hasQa: true, cwd: process.cwd(), enabled: true })
}

function bash(command: string): { kind: 'tool_call'; toolName: string; arguments: string } {
  return { kind: 'tool_call', toolName: 'bash', arguments: JSON.stringify({ command }) }
}

await test('splitScopeInput/effectiveAllowedScopes: comma- or space-separated scopes split into valid individual scopes', () => {
  assert.deepEqual(splitScopeInput(['test/, test-results/']), ['test/', 'test-results/'])
  assert.deepEqual(splitScopeInput(['docs/design/, docs/adr/']), ['docs/design/', 'docs/adr/'])
  assert.deepEqual(splitScopeInput(['server/', 'server/', '']), ['server/'])
  const tester = effectiveAllowedScopes({ roleId: 'tester', stage: 'testing', taskScopes: ['test/, test-results/'], hasQa: true })
  assert.deepEqual(tester, ['test/', 'test-results/'])
  assert.equal(isWriteAllowed('test/leetcode-2060/auxiliary-memory-probe.js', tester ?? []), true)
  assert.equal(isWriteAllowed('test-results/leetcode-2060/bench.json', tester ?? []), true)
  const architect = effectiveAllowedScopes({ roleId: 'solution-architect', stage: 'architecture', taskScopes: ['docs/design/, docs/adr/'], hasQa: true })
  assert.deepEqual(architect, ['docs/design/', 'docs/adr/'])
})

await test('role guard: exact failing architect probe command and tester test write are allowed once scopes are split', () => {
  const arch = guardFor('solution-architect', 'architecture', ['docs/design/, docs/adr/'])
  arch.onTrace(bash('ls -l docs/design/leetcode-2060-design.md docs/adr/0001-digit-surplus-dp.md docs/adr/0001-delta-scan-dp.md 2>/dev/null; touch docs/adr/.probe docs/design/.probe 2>&1; rm -f docs/adr/.probe docs/design/.probe; echo probe-done'))
  assert.equal(arch.signal.aborted, false, 'touch/rm of probe files inside docs/design and docs/adr must be allowed')
  const tester = guardFor('tester', 'testing', ['test/, test-results/'])
  tester.onTrace({ kind: 'tool_call', toolName: 'write', arguments: JSON.stringify({ file_path: pathJoin('test/leetcode-2060/auxiliary-memory-probe.js') }) })
  assert.equal(tester.signal.aborted, false, 'QA writing a probe under test/ must be allowed')
  tester.onTrace({ kind: 'tool_call', toolName: 'write', arguments: JSON.stringify({ file_path: pathJoin('src/app.js') }) })
  assert.equal(tester.signal.aborted, true, 'writes outside the split scopes are still blocked')
})

function pathJoin(rel: string): string {
  return process.cwd().replace(/\/+$/, '') + '/' + rel
}

await test('planReviewerFollowUps: comma-separated scope hints become separate writeScopes on the new task', () => {
  const run = codingRun('/tmp', true)
  const source = run.tasks.find(task => task.key === 'impl-backend')
  assert.ok(source)
  const architecture = planReviewerFollowUps({ run, roles: BUILTIN_ROLES, requestedBy: 'reviewer', reviewerRoleId: 'reviewer', sourceTask: source, requests: [{ kind: 'architecture', title: 'Align design and ADR with top-down revision', description: 'Record the decision and update design/ADR.', scope: 'docs/design/, docs/adr/' }] })
  assert.deepEqual(architecture.errors, [])
  const archScopes = architecture.items[0]?.item.writeScopes ?? []
  assert.deepEqual(archScopes, ['docs/design/', 'docs/adr/', 'docs/architecture/'], 'comma scope split; dependency architecture scope also allowed')
  assert.ok(archScopes.every(scope => !scope.includes(',')), 'no comma-joined scope survives')
  const existingTests = run.tasks.find(task => task.key === 'tests')
  assert.ok(existingTests)
  existingTests.status = 'done'
  const testing = planReviewerFollowUps({ run, roles: BUILTIN_ROLES, requestedBy: 'reviewer', reviewerRoleId: 'reviewer', sourceTask: source, requests: [{ kind: 'testing', title: 'Re-verify auxiliary memory on canonical file', description: 'Add a probe and re-run QA.', scope: 'test/, test-results/' }] })
  assert.deepEqual(testing.errors, [])
  assert.deepEqual(testing.items[0]?.item.writeScopes, ['test/', 'test-results/'])
})

await test('appendFollowUpTasks: lead follow-up writeScopes with comma-separated values are normalized before validation', () => {
  const run = codingRun('/tmp', true)
  const block = '```json\n' + JSON.stringify({ followUpTasks: [{ key: 'qa-probe', title: 'Add memory probe', description: 'QA probe for memory.', roleId: 'tester', stage: 'testing', dependsOn: ['tests'], writeScopes: ['test/, test-results/'], acceptanceCriteria: ['Probe evidence recorded'] }] }) + '\n```'
  const outcome = appendFollowUpTasks(run, BUILTIN_ROLES, block, '2026-12-22T00:00:00.000Z')
  assert.deepEqual(outcome.errors, [])
  assert.deepEqual(outcome.added[0]?.writeScopes, ['test/', 'test-results/'])
})

await test('repairRunArtifact: legacy runs with comma-separated task scopes are normalized on load (non-completed runs too)', () => {
  const run = codingRun('/tmp', true)
  run.status = 'needs_human'
  run.artifact = { summary: 'blocked', content: 'blocked' }
  const first = run.tasks[0]
  assert.ok(first)
  const task: Task = { ...first, writeScopes: ['test/, test-results/'] }
  run.tasks = [task]
  assert.equal(repairRunArtifact(run), true, 'scope normalization counts as a repair')
  assert.deepEqual(run.tasks[0]?.writeScopes, ['test/', 'test-results/'])
  assert.equal(repairRunArtifact(run), false, 'second pass is a no-op')
})

await test('bashViolation: the architect command is allowed with split scopes and still rejects a real out-of-scope write', () => {
  const scopes = ['docs/design/', 'docs/adr/']
  const command = 'ls -l docs/design/leetcode-2060-design.md docs/adr/0001-digit-surplus-dp.md 2>/dev/null; touch docs/adr/.probe docs/design/.probe; rm -f docs/adr/.probe docs/design/.probe'
  assert.equal(bashViolation(command, scopes), undefined)
  assert.match(bashViolation('touch docs/adr/.probe src/app.js', scopes) ?? '', /outside the allowed write scopes/)
  const legacy = effectiveAllowedScopes({ roleId: 'solution-architect', stage: 'architecture', taskScopes: ['docs/design/, docs/adr/'], hasQa: true })
  assert.equal(bashViolation(command, legacy), undefined, 'effective scopes from a legacy comma value allow the same command')
})
