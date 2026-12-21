/** Workspace source collection for the artifact bundle: mentions, explicit/PR files, and recent scoped source fallback. */
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import type { Run, Task } from '../src/core/types.ts'
import { collectWorkspaceFiles } from '../src/host/artifact-sources.ts'
import { ensureArtifactBundle, readBundleFile } from '../src/host/artifact-bundle.ts'

const NOW = '2026-12-21T20:00:00.000Z'

function task(key: string, overrides: Partial<Task> = {}): Task {
  return {
    id: 't-' + key, runId: 'run-src', key, title: key, description: '', roleId: 'backend-dev', stage: 'implementation', status: 'done', dependsOn: [],
    skillIds: [], acceptanceCriteria: ['c1'], writeScopes: ['server/'], review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: [] },
    attempts: 1, reviewRound: 1, reviews: [], createdAt: NOW, updatedAt: NOW, ...overrides,
  }
}

function run(cwd: string, tasks: Task[], artifactFiles?: string[]): Run {
  return {
    id: 'run-src', request: 'Solve a task', mode: 'live', demo: false, status: 'completed', playbookId: 'coding', cwd,
    routing: { source: 'user', playbookId: 'coding', roleIds: ['teamlead', 'backend-dev', 'reviewer'], skillIds: [], reviewDepth: 'strict' },
    tasks, finalReview: { required: true, reviewerRoleId: 'teamlead', skillIds: [], maxRevisions: 1 },
    counters: { revisions: 0, tasksTotal: tasks.length, tasksDone: tasks.length },
    limits: { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 },
    artifact: { summary: 'Done', content: '# Result', ...(artifactFiles !== undefined ? { files: artifactFiles } : {}) },
    createdAt: '2026-12-21T19:59:00.000Z', startedAt: '2026-12-21T19:59:00.000Z', finishedAt: NOW, updatedAt: NOW, revision: 1, eventSeq: 0, events: [],
  }
}

async function workspace(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-artifact-src-'))
  await mkdir(path.join(root, 'server', 'task'), { recursive: true })
  await mkdir(path.join(root, 'test'), { recursive: true })
  await mkdir(path.join(root, 'docs', 'analysis'), { recursive: true })
  await writeFile(path.join(root, 'server', 'task', 'solution.js'), 'function solve() { return 42 }\nmodule.exports = { solve }\n')
  await writeFile(path.join(root, 'server', 'task', 'HANDOFF.md'), '# Handoff\n')
  await writeFile(path.join(root, 'test', 'solution.test.js'), '// test\n')
  await writeFile(path.join(root, 'docs', 'analysis', 'notes.md'), '# notes\n')
  return root
}

await test('collectWorkspaceFiles: artifact content mentions pull the solution and handoff into the bundle; docs/ are not duplicated', async () => {
  const root = await workspace()
  try {
    const impl = task('impl-backend', { artifact: { summary: 'Implemented server/task/solution.js; tests in test/solution.test.js', content: 'See server/task/HANDOFF.md and docs/analysis/notes.md' } })
    const files = await collectWorkspaceFiles(run(root, [impl]))
    assert.ok(files.includes('server/task/solution.js'), 'solution source is collected: ' + files.join(', '))
    assert.ok(files.includes('server/task/HANDOFF.md'), 'handoff doc is collected')
    assert.ok(files.includes('test/solution.test.js'), 'referenced test is collected')
    assert.ok(!files.includes('docs/analysis/notes.md'), 'docs/analysis markdown stays in task docs, not files/')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('collectWorkspaceFiles: when nothing is listed, recent source under code write scopes is collected (mtime-aware)', async () => {
  const root = await workspace()
  try {
    // old file outside the run window must not be collected; fresh solution inside the scope must be.
    await writeFile(path.join(root, 'server', 'task', 'old.js'), '// old\n')
    const old = new Date('2026-12-20T00:00:00.000Z')
    const { utimes } = await import('node:fs/promises')
    await utimes(path.join(root, 'server', 'task', 'old.js'), old, old)
    const impl = task('impl-backend', { artifact: { summary: 'Implemented the solution.', content: 'Fresh code was written in server/task/solution.js.' } })
    const files = await collectWorkspaceFiles(run(root, [impl]))
    assert.ok(files.includes('server/task/solution.js'))
    assert.ok(!files.includes('server/task/old.js'), 'stale files outside the run window are not pulled in')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

await test('ensureArtifactBundle: a simple coding run gets files/ with the solution; readBundleFile reads it as code', async () => {
  const root = await workspace()
  const stateDir = await mkdtemp(path.join(tmpdir(), 'dsh-artifact-state-'))
  try {
    const impl = task('impl-backend', { artifact: { summary: 'Implemented server/task/solution.js', content: 'Solution is at server/task/solution.js' } })
    const target = run(root, [impl])
    const bundle = await ensureArtifactBundle(stateDir, target)
    assert.ok(bundle.files.includes('files/server/task/solution.js'), 'bundle files: ' + bundle.files.join(', '))
    const read = await readBundleFile(bundle, 'files/server/task/solution.js')
    assert.equal(read.ok, true)
    assert.match(read.ok ? read.file.content : '', /function solve\(\) \{ return 42 \}/)
  } finally {
    await rm(root, { recursive: true, force: true })
    await rm(stateDir, { recursive: true, force: true })
  }
})
