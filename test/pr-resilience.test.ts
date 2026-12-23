/** PR resilience: force-push run-owned PR branches on retry; exempt lockfiles/deleted files from the per-file cap. */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { initRunDelivery, prepareTaskPullRequests } from '../src/host/pr-delivery.ts'
import { mergePrBranches } from '../src/host/pr-git.ts'
import { deliverTaskChanges } from '../src/host/git-delivery.ts'
import { codingRun, git, initRepo, put, recorder, taskOf } from './pr-test-helpers.ts'

process.env['ORCHESTRATOR_LANGUAGE'] = 'en'
const NOW = '2026-12-23T09:57:00.000Z'

async function addBareRemote(root: string): Promise<string> {
  const bare = await mkdtemp(path.join(tmpdir(), 'dsh-remote-'))
  await git(bare, ['init', '--bare'])
  await git(root, ['remote', 'add', 'origin', bare])
  return bare
}

async function startRun(repo: string): Promise<{ run: ReturnType<typeof codingRun>; rec: ReturnType<typeof recorder> }> {
  const run = codingRun(repo)
  const rec = recorder()
  await initRunDelivery({ run, now: NOW, emit: rec.emit, persist: rec.persist })
  return { run, rec }
}

await test('PR retry force-pushes the run-owned branch even when the remote branch tip diverged (non-fast-forward)', async () => {
  const repo = await initRepo()
  const remote = await addBareRemote(repo)
  try {
    const { run, rec } = await startRun(repo)
    const task = taskOf(run, 'impl-backend')
    await put(repo, 'server/app.js', 'export const version = 1\n')
    assert.equal(await prepareTaskPullRequests({ run, task, now: NOW, emit: rec.emit, persist: rec.persist }), undefined)
    const branch = run.delivery?.prs?.[0]?.branch ?? ''
    assert.match(branch, /^orchestrator\//)
    const first = await git(remote, ['show', 'main:' + 'server/app.js']).catch(() => '')
    assert.equal(first, '', 'base branch has no app yet')
    await put(repo, 'server/app.js', 'export const version = 2\n')
    assert.equal(await prepareTaskPullRequests({ run, task, now: NOW, emit: rec.emit, persist: rec.persist }), undefined)
    assert.equal(rec.events.some(event => event.type === 'git.push_failed'), false, 'force-push replaces the stale remote branch')
    const latest = run.delivery?.prs?.[run.delivery.prs.length - 1]
    assert.ok(latest?.pushedAt !== undefined, 'retried PR is pushed')
    assert.equal(latest.branch, branch)
    assert.match(await git(remote, ['show', branch + ':server/app.js']), /version = 2/)
  } finally {
    await rm(repo, { recursive: true, force: true })
    await rm(remote, { recursive: true, force: true })
  }
})

await test('small PR limits: lockfile + deleted tracked files under a newly ignored dir stage and merge; added source >300 still blocks', async () => {
  const repo = await initRepo()
  try {
    const bigDeleted = Array.from({ length: 326 }, (_, index) => 'export const dead' + String(index) + ' = ' + String(index)).join('\n') + '\n'
    await put(repo, 'spikes/hello-plugin/scripts/verify.mjs', bigDeleted)
    await put(repo, 'spikes/hello-plugin/pnpm-lock.yaml', Array.from({ length: 534 }, (_, index) => 'lock-' + String(index) + ': ' + String(index)).join('\n') + '\n')
    await git(repo, ['add', '-A'])
    await git(repo, ['commit', '-m', 'legacy spike'])
    const { run, rec } = await startRun(repo)
    const task = taskOf(run, 'impl-backend')
    task.writeScopes = ['spikes/', 'server/', '.gitignore']
    await git(repo, ['rm', '--', 'spikes/hello-plugin/scripts/verify.mjs', 'spikes/hello-plugin/pnpm-lock.yaml'])
    await put(repo, '.gitignore', 'node_modules/\nspikes/\n')
    assert.equal(await prepareTaskPullRequests({ run, task, now: NOW, emit: rec.emit, persist: rec.persist }), undefined, 'ignored-path staging must not fail with git add error')
    assert.equal(rec.events.some(event => event.type === 'pr.blocked'), false)
    const prs = run.delivery?.prs ?? []
    const files = prs.flatMap(pr => pr.files.map(file => file.path))
    assert.deepEqual(files.sort(), ['.gitignore', 'spikes/hello-plugin/pnpm-lock.yaml', 'spikes/hello-plugin/scripts/verify.mjs'])
    const merged = await mergePrBranches({ cwd: repo, baseBranch: 'main', baseCommit: run.delivery?.baseline?.baseCommit ?? '', prs })
    assert.equal(merged.failed, undefined, JSON.stringify(merged.failed))
    assert.match(await git(repo, ['show', 'main:.gitignore']), /spikes\//)
    const lockThere = await git(repo, ['cat-file', '-e', 'main:spikes/hello-plugin/pnpm-lock.yaml']).then(() => true, () => false)
    const verifyThere = await git(repo, ['cat-file', '-e', 'main:spikes/hello-plugin/scripts/verify.mjs']).then(() => true, () => false)
    assert.equal(lockThere, false, 'deleted lockfile stays deleted after merge')
    assert.equal(verifyThere, false, 'deleted verify.mjs stays deleted after merge')
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})

await test('small PR limits: added source >300 still blocks even though lockfiles/deletions are exempt', async () => {
  const repo = await initRepo()
  try {
    const { run, rec } = await startRun(repo)
    const task = taskOf(run, 'impl-backend')
    task.writeScopes = ['server/']
    await put(repo, 'server/big.js', Array.from({ length: 301 }, (_, index) => 'export const v' + String(index) + ' = ' + String(index)).join('\n') + '\n')
    const blocked = await prepareTaskPullRequests({ run, task, now: NOW, emit: rec.emit, persist: rec.persist })
    assert.match(blocked ?? '', /server\/big\.js: 301 changed lines exceeds 300/)
    assert.equal(rec.events.some(event => event.type === 'pr.blocked'), true)
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})

await test('direct/base delivery stages a tracked deletion under a newly ignored directory (git add -f explicit paths)', async () => {
  const repo = await initRepo()
  const remote = await addBareRemote(repo)
  try {
    const bigDead = Array.from({ length: 320 }, (_, index) => 'dead ' + String(index)).join('\n') + '\n'
    await put(repo, 'spikes/old.txt', bigDead)
    await git(repo, ['add', '-A'])
    await git(repo, ['commit', '-m', 'legacy scratch'])
    const run = codingRun(repo)
    const rec = recorder()
    await initRunDelivery({ run, now: NOW, emit: rec.emit, persist: rec.persist })
    const task = taskOf(run, 'architecture')
    task.writeScopes = ['spikes/', '.gitignore']
    task.status = 'done'
    task.artifact = { summary: 'Cleanup', content: 'Removed legacy scratch and ignored spikes/' }
    await git(repo, ['rm', '--', 'spikes/old.txt'])
    await put(repo, '.gitignore', 'spikes/\n')
    assert.equal(await deliverTaskChanges({ run, task, cwd: repo, now: NOW, emit: rec.emit }), undefined)
    assert.match(await git(remote, ['show', 'main:.gitignore']), /spikes\//)
    assert.equal(await git(remote, ['cat-file', '-e', 'spikes/old.txt']).then(() => true, () => false), false)
  } finally {
    await rm(repo, { recursive: true, force: true })
    await rm(remote, { recursive: true, force: true })
  }
})
