/** WIP snapshots: preserve tracked/untracked feature work and PR branches without touching the shared working tree/index. */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { recoverBlockedTask } from '../src/host/blocked-recovery.ts'
import { backupBranch, snapshotWorkingTree } from '../src/host/wip-snapshot.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

const exec = promisify(execFile)
const NOW = '2026-12-25T07:45:00.000Z'

async function git(cwd: string, args: readonly string[]): Promise<string> {
  const { stdout } = await exec('git', ['-C', cwd, ...args])
  return stdout.trim()
}

async function repo(): Promise<string> {
  const cwd = await mkdtemp(path.join(tmpdir(), 'wip-test-'))
  await git(cwd, ['init', '-q']); await git(cwd, ['config', 'user.email', 'test@example.com']); await git(cwd, ['config', 'user.name', 'Test'])
  await writeFile(path.join(cwd, 'tracked.ts'), 'export const value = 1\n')
  await writeFile(path.join(cwd, '.gitignore'), 'ignored.txt\n')
  await git(cwd, ['add', '-A']); await git(cwd, ['commit', '-q', '-m', 'base'])
  return cwd
}

await test('snapshotWorkingTree captures modified, deleted and untracked files without touching the working tree or real index', async () => {
  const cwd = await repo()
  try {
    await writeFile(path.join(cwd, 'tracked.ts'), 'export const value = 2\n')
    await writeFile(path.join(cwd, 'untracked-plan.md'), '# plan\n')
    await writeFile(path.join(cwd, 'ignored.txt'), 'secret\n')
    const before = await git(cwd, ['status', '--porcelain'])
    const snap = await snapshotWorkingTree(cwd, { runId: 'run-1', label: 'before-recovery', now: NOW })
    assert.ok(snap !== undefined)
    assert.match(snap.ref, /^refs\/orchestrator\/wip\/run-1\/20261225T074500Z-before-recovery-/)
    assert.equal(await git(cwd, ['rev-parse', snap.ref]), snap.commit)
    assert.match(await git(cwd, ['show', snap.commit + ':tracked.ts']), /value = 2/)
    assert.match(await git(cwd, ['show', snap.commit + ':untracked-plan.md']), /# plan/)
    await assert.rejects(git(cwd, ['show', snap.commit + ':ignored.txt']), 'ignored files are not snapshotted')
    assert.equal(await git(cwd, ['status', '--porcelain']), before, 'working tree/index untouched')
    assert.equal(await readFile(path.join(cwd, 'untracked-plan.md'), 'utf8'), '# plan\n')
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

await test('backupBranch keeps a PR branch reachable under refs/orchestrator/backup even after the branch is deleted', async () => {
  const cwd = await repo()
  try {
    await git(cwd, ['checkout', '-q', '-b', 'orchestrator/run-x/feature-p1'])
    await writeFile(path.join(cwd, 'feature.ts'), 'export const feature = true\n')
    await git(cwd, ['add', '-A']); await git(cwd, ['commit', '-q', '-m', 'feature'])
    const commit = await git(cwd, ['rev-parse', 'HEAD'])
    await git(cwd, ['checkout', '-q', '-']); const headBefore = await git(cwd, ['rev-parse', 'HEAD'])
    const backup = await backupBranch(cwd, 'orchestrator/run-x/feature-p1', { runId: 'run-x', label: 'pr-supersede-PR-1', now: NOW })
    await git(cwd, ['branch', '-D', 'orchestrator/run-x/feature-p1'])
    assert.ok(backup !== undefined)
    assert.match(backup.ref, /^refs\/orchestrator\/backup\/run-x\/20261225T074500Z-pr-supersede-PR-1\//)
    assert.equal(await git(cwd, ['rev-parse', backup.ref]), commit)
    assert.equal(await git(cwd, ['show', backup.commit + ':feature.ts']), 'export const feature = true')
    assert.equal(await git(cwd, ['rev-parse', 'HEAD']), headBefore, 'backup does not switch branches')
  } finally { await rm(cwd, { recursive: true, force: true }) }
})

await test('snapshots are best effort: no git repo or missing branch returns undefined instead of throwing', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'wip-nogit-'))
  try {
    assert.equal(await snapshotWorkingTree(dir, { runId: 'r', label: 'x', now: NOW }), undefined)
    assert.equal(await backupBranch(dir, 'main', { runId: 'r', label: 'x', now: NOW }), undefined)
    assert.equal(await snapshotWorkingTree(undefined, { runId: 'r', label: 'x', now: NOW }), undefined)
    const cwd = await repo()
    try { assert.equal(await backupBranch(cwd, 'does-not-exist', { runId: 'r', label: 'x', now: NOW }), undefined) } finally { await rm(cwd, { recursive: true, force: true }) }
  } finally { await rm(dir, { recursive: true, force: true }) }
})
await test('recoverBlockedTask snapshots the WIP before requeueing/cancelling triage, and the snapshot holds untracked plans', async () => {
  const cwd = await repo()
  try {
    await writeFile(path.join(cwd, 'wip-refactor.ts'), 'export const refactor = true\n')
    const run = codingRun(cwd)
    const task = taskOf(run, 'impl-backend') as ReturnType<typeof taskOf> & { autoRetries?: number; triageRounds?: number }
    Object.assign(task, { status: 'blocked', error: 'Small PR limit: src/core/review.ts: 515 changed lines exceeds 300 per file', blockedReason: 'Small PR limit: src/core/review.ts: 515 changed lines exceeds 300 per file', autoRetries: 3, triageRounds: 2 })
    const events: { type: string; message: string; data?: Record<string, unknown> }[] = []
    assert.equal(await recoverBlockedTask({ run, now: NOW, emit: (type, message, _id, data) => { events.push({ type, message, ...(data !== undefined ? { data } : {}) }) }, persist: () => Promise.resolve() }), true)
    assert.equal(task.status, 'ready')
    const snapshotEvent = events.find(event => event.type === 'git.wip_snapshot')
    assert.ok(snapshotEvent !== undefined, 'recovery emits a WIP snapshot event')
    assert.match(snapshotEvent.message, /WIP snapshot before recovery/)
    const ref = snapshotEvent.data?.['ref']
    assert.equal(typeof ref, 'string')
    assert.equal(await git(cwd, ['show', String(ref) + ':wip-refactor.ts']), 'export const refactor = true')
    assert.equal(await git(cwd, ['status', '--porcelain']), '?? wip-refactor.ts', 'working tree still holds the WIP')
  } finally { await rm(cwd, { recursive: true, force: true }) }
})
