/** PR review comments: revision context maps pull-requests/PR-XX.md comments to PR files/diff; bundle carries PR docs. */
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { prReviewLines } from '../src/host/pr-review-context.ts'
import { revisionTaskDescription } from '../src/host/revision-plan.ts'
import { ensureArtifactBundle } from '../src/host/artifact-bundle.ts'
import { taskArtifactFilePath } from '../src/core/artifact-paths.ts'
import type { ArtifactComment } from '../src/core/types.ts'
import type { PullRequest } from '../src/core/delivery.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

const PR: PullRequest = {
  id: 'PR-03', runId: 'run-x', taskId: 't5', taskKey: 'tests', roleId: 'tester', stage: 'testing', part: 1, parts: 1,
  title: 'QA: add tests', branch: 'orchestrator/x/tests-p1', baseBranch: 'main', baseCommit: 'abc', commit: 'def',
  files: [{ path: 'test/app.test.ts', status: 'added', additions: 20, deletions: 0, changedLines: 20, totalLines: 20 }], changedLines: 20,
  diff: 'diff --git a/test/app.test.ts b/test/app.test.ts\n+test("works", () => { expect(1).toBe(1) })', summary: 'QA', status: 'merged', createdAt: '2026-12-24T08:00:00.000Z',
}
const COMMENT: ArtifactComment = { id: 'c-1', text: 'This test should assert a real failure path, not 1 === 1', file: 'pull-requests/PR-03-tests.diff', line: 14, quote: '+test("works", () => { expect(1).toBe(1) })', createdAt: '2026-12-24T09:00:00.000Z' }

function source(pr: Partial<PullRequest> = {}): { run: ReturnType<typeof codingRun> } {
  const run = codingRun('/tmp/pr-review')
  taskOf(run, 'tests').status = 'done'
  run.artifact = { summary: 'Done', content: '# Result\nAll tasks completed.' }
  run.delivery = { humanGate: false, prs: [{ ...PR, ...pr }] }
  return { run }
}

await test('prReviewLines: PR-doc comments resolve to PR id/branch/files/diff; other comments yield no PR context', () => {
  const { run } = source()
  const lines = prReviewLines(run, [COMMENT]).join('\n')
  assert.match(lines, /Pull request review context/)
  assert.match(lines, /PR-03 "QA: add tests"/)
  assert.match(lines, /branch orchestrator\/x\/tests-p1 → main/)
  assert.match(lines, /test\/app\.test\.ts/)
  assert.match(lines, /expect\(1\)\.toBe\(1\)/)
  assert.match(lines, /already merged into main/)
  assert.deepEqual(prReviewLines(run, [{ ...COMMENT, file: 'README.md' }]), [])
})

await test('revisionTaskDescription: includes PR review context and post-merge instructions for merged PRs; open PR guidance otherwise', () => {
  const { run } = source()
  const plan = { roleId: 'tester', skillIds: ['testing'], title: 'Fix QA tests', acceptanceCriteria: ['Comment addressed'], rationale: 'tests', source: 'heuristic' as const }
  const merged = revisionTaskDescription(run, [COMMENT], 'Please fix the weak assertion', plan)
  assert.match(merged, /Pull request review context/)
  assert.match(merged, /PR-03/)
  assert.match(merged, /already merged into main; apply the comments to the current working tree/)
  assert.match(merged, /Owner comments to address/)
  assert.match(merged, /1\. \[pull-requests\/PR-03-tests\.diff: line 14\]/)
  assert.match(merged, /Please fix the weak assertion/)
  const { run: open } = source({ status: 'ready_for_merge' })
  const openText = revisionTaskDescription(open, [COMMENT], undefined, plan)
  assert.match(openText, /Apply the comments to the working-tree files covered by these PRs/)
  assert.match(openText, /host delivers new PR\(s\)\/commits for the rework/)
  assert.doesNotMatch(openText, /already merged into main/)
})

await test('artifact bundle writes PR review docs and task docs at the lead-chat link paths', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-pr-review-bundle-'))
  try {
    const { run } = source()
    run.id = 'run-bundle-pr'
    const firstTask = run.tasks[0]; if (firstTask === undefined) throw new Error('missing task')
    firstTask.artifact = { summary: 'Plan', content: '# Plan\nSteps.' }
    await ensureArtifactBundle(dir, run)
    const prDoc = await readFile(path.join(dir, 'artifacts', run.id, 'pull-requests', 'PR-03-tests.md'), 'utf8')
    assert.match(prDoc, /PR-03/)
    const prDiff = await readFile(path.join(dir, 'artifacts', run.id, 'pull-requests', 'PR-03-tests.diff'), 'utf8')
    assert.match(prDiff, /expect\(1\)\.toBe\(1\)/)
    const taskDoc = await readFile(path.join(dir, 'artifacts', run.id, taskArtifactFilePath(0, firstTask.key)), 'utf8')
    assert.match(taskDoc, /# Plan/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
