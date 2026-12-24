/** Lead-chat deliverables: completed-task PRs and code artifacts, with in-app review targets. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { artifactHasCode, runDeliverables } from '../src/core/deliverables.ts'
import { taskArtifactFilePath } from '../src/core/artifact-paths.ts'
import type { PullRequest } from '../src/core/delivery.ts'
import type { Run } from '../src/core/types.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

function prOf(run: Run, overrides: Partial<PullRequest> = {}): PullRequest {
  return {
    id: 'PR-01', runId: run.id, taskId: taskOf(run, 'tests').id, taskKey: 'tests', roleId: 'tester', stage: 'testing', part: 1, parts: 1,
    title: 'QA tests', branch: 'orchestrator/x/tests-p1', baseBranch: 'main', baseCommit: 'abc', commit: 'def',
    files: [{ path: 'test/app.test.ts', status: 'added', additions: 20, deletions: 0, changedLines: 20, totalLines: 20 }], changedLines: 20,
    diff: 'diff --git a/test/app.test.ts b/test/app.test.ts\n+test()', summary: 'QA', status: 'merged', createdAt: '2026-12-24T08:00:00.000Z', ...overrides,
  }
}

await test('artifactHasCode detects fenced code with code languages or code-like bodies; plain docs are not code', () => {
  assert.equal(artifactHasCode('Text\n```ts\nconst x = 1\n```'), true)
  assert.equal(artifactHasCode('```\nfunction run() { return 1 }\n```'), true)
  assert.equal(artifactHasCode('```\nplain result text\n```'), false)
  assert.equal(artifactHasCode('No code block, just prose and `inline`.'), false)
  assert.equal(artifactHasCode(undefined), false)
})

await test('runDeliverables: PRs only for completed tasks; merged PRs stay; stale PRs of backlog/stuck tasks are hidden', () => {
  const run = codingRun('/tmp/deliverables')
  const tests = taskOf(run, 'tests'); tests.status = 'done'
  const backend = taskOf(run, 'impl-backend'); backend.status = 'backlog'
  run.delivery = { humanGate: false, prs: [
    prOf(run, { id: 'PR-02', taskId: backend.id, taskKey: 'impl-backend', status: 'open' }),
    prOf(run, { id: 'PR-01', reviewUrl: 'https://github.com/o/r/pull/7' }),
  ] }
  const { pullRequests, code } = runDeliverables(run)
  assert.deepEqual(pullRequests.map(item => item.id), ['PR-01'], 'backlog task PR hidden, done task PR shown, sorted')
  assert.equal(pullRequests[0]?.file, 'pull-requests/PR-01-tests.diff')
  assert.equal(pullRequests[0]?.reviewUrl, 'https://github.com/o/r/pull/7')
  assert.deepEqual(pullRequests[0]?.files, ['test/app.test.ts'])
  assert.deepEqual(code, [])
})

await test('runDeliverables: code in a done task artifact → task bundle link; code in final artifact → artifact link; PR task code is not duplicated', () => {
  const run = codingRun('/tmp/deliverables-code')
  const tests = taskOf(run, 'tests'); tests.status = 'done'
  tests.artifact = { summary: 'Implemented helper', content: 'Result:\n```ts\nexport const answer = 42\n```', files: ['test/app.test.ts'] }
  run.artifact = { summary: 'Done', content: '# Result\nNo code here.' }
  const first = runDeliverables(run)
  assert.deepEqual(first.pullRequests, [])
  assert.equal(first.code.length, 1)
  assert.equal(first.code[0]?.file, taskArtifactFilePath(run.tasks.indexOf(tests), 'tests'))
  assert.match(first.code[0]?.file ?? '', /^tasks\/\d\d-tests\.md$/)
  assert.equal(taskArtifactFilePath(0, 'plan'), 'tasks/01-plan.md')
  run.artifact = { summary: 'Code answer', content: 'Answer:\n```js\nconst x = 1\n```' }
  tests.artifact = { summary: 'Just notes' }
  const fallback = runDeliverables(run)
  assert.equal(fallback.code.length, 1)
  assert.equal(fallback.code[0]?.key, 'artifact')
  assert.equal(fallback.code[0]?.file, undefined)
  tests.artifact = { summary: 'With PR', content: '```ts\nconst x = 1\n```' }
  run.artifact = { summary: 'Done', content: '# No code' }
  run.delivery = { humanGate: false, prs: [prOf(run)] }
  assert.equal(runDeliverables(run).code.length, 0, 'code covered by a PR is not listed twice')
})
