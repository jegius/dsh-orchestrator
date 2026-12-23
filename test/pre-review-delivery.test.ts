/** Pre-review host delivery for docs/design tasks: push before review so git delivery is verifiable; code/PR tasks stay post-pass. */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { deliversBeforeReview } from '../src/host/git-delivery.ts'
import { deliverDocsBeforeReview } from '../src/host/pre-review.ts'
import { codingRun, git, initRepo, put, recorder, taskOf } from './pr-test-helpers.ts'

const NOW = '2026-12-23T07:38:00.000Z'

async function addBareRemote(root: string): Promise<string> {
  const bare = await mkdtemp(path.join(tmpdir(), 'dsh-remote-'))
  await git(bare, ['init', '--bare'])
  await git(root, ['remote', 'add', 'origin', bare])
  return bare
}

async function remoteFile(remote: string, branch: string, rel: string): Promise<string> {
  return await git(remote, ['show', branch + ':' + rel])
}

await test('deliversBeforeReview: docs/design stages are pre-reviewed, implementation/testing PR tasks stay post-pass', () => {
  const run = codingRun('/tmp/pre-review')
  for (const key of ['plan', 'analysis', 'architecture', 'lead-review']) {
    assert.equal(deliversBeforeReview(taskOf(run, key)), true, key + ' is host-delivered before review')
  }
  assert.equal(deliversBeforeReview(taskOf(run, 'impl-backend')), false)
  assert.equal(deliversBeforeReview(taskOf(run, 'tests')), false)
  assert.equal(deliversBeforeReview({ ...taskOf(run, 'analysis'), writeScopes: [] }), false, 'no scopes = nothing to deliver')
})

await test('deliverDocsBeforeReview: analysis in_review is committed+pushed before review; git delivery evidence is appended and reviewer sees it', async () => {
  const repo = await initRepo()
  const remote = await addBareRemote(repo)
  try {
    const run = codingRun(repo)
    const task = taskOf(run, 'analysis')
    task.status = 'in_review'
    task.artifact = { summary: 'Analysis', content: 'A'.repeat(400) }
    await put(repo, 'docs/analysis/ANALYSIS-publish-readiness.md', '# Analysis\n')
    const rec = recorder()
    const blocked = await deliverDocsBeforeReview({ run, task, cwd: repo, now: NOW, emit: rec.emit, persist: rec.persist })
    assert.equal(blocked, false, 'successful pre-review delivery lets the review proceed')
    assert.equal(task.status, 'in_review')
    assert.ok(rec.events.some(event => event.type === 'git.committed'))
    assert.ok(rec.events.some(event => event.type === 'git.pushed'))
    const evidence = task.artifact?.evidence ?? []
    assert.ok(evidence.some(item => item.label === 'git delivery' && item.passed === true && item.value.includes('pushed to origin')), 'reviewer artifact carries git delivery evidence')
    assert.equal(await remoteFile(remote, 'main', 'docs/analysis/ANALYSIS-publish-readiness.md'), '# Analysis\n')
    const porcelain = await git(repo, ['status', '--porcelain'])
    assert.equal(porcelain.trim(), '', 'task scope committed, working tree clean')
    assert.ok(rec.persisted() > 0)
  } finally {
    await rm(repo, { recursive: true, force: true })
    await rm(remote, { recursive: true, force: true })
  }
})

await test('deliverDocsBeforeReview: no-op for PR-managed implementation tasks (small-PR flow owns delivery)', async () => {
  const repo = await initRepo()
  const remote = await addBareRemote(repo)
  try {
    const run = codingRun(repo)
    const task = taskOf(run, 'impl-backend')
    task.status = 'in_review'
    task.artifact = { summary: 'Implementation', content: 'B'.repeat(400) }
    await put(repo, 'src/host/new-file.ts', 'export const value = 1\n')
    const rec = recorder()
    assert.equal(await deliverDocsBeforeReview({ run, task, cwd: repo, now: NOW, emit: rec.emit, persist: rec.persist }), false)
    assert.equal(rec.events.some(event => event.type === 'git.pushed'), false)
    assert.equal(await git(repo, ['log', '-1', '--format=%s']), 'initial commit\n')
  } finally {
    await rm(repo, { recursive: true, force: true })
    await rm(remote, { recursive: true, force: true })
  }
})

