/** Small PR git flow: baseline, changed files, auto-split, limits, statuses, human gate and merge. */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { humanGatePending } from '../src/core/delivery.ts'
import { captureGitBaseline, collectTaskChanges } from '../src/host/pr-git.ts'
import { initRunDelivery, onTaskPassed, prepareTaskPullRequests } from '../src/host/pr-delivery.ts'
import { approveMergeAction, completeDeliveryAfterGate } from '../src/host/pr-merge.ts'
import { codingRun, git, initRepo, markAllDone, put, recorder, setArtifact, show, taskOf, type Recorder } from './pr-test-helpers.ts'

// English human-gate/PR-doc expectations are explicit; RU behavior is covered by human-gate-language.test.ts.
process.env['ORCHESTRATOR_LANGUAGE'] = 'en'
const NOW = '2026-12-21T15:00:00.000Z'

async function readyRun(repo: string, humanGate = true): Promise<{ run: ReturnType<typeof codingRun>; rec: Recorder }> {
  const run = codingRun(repo, humanGate)
  const rec = recorder()
  await initRunDelivery({ run, now: NOW, emit: rec.emit, persist: rec.persist })
  return { run, rec }
}

function emitOf(rec: Recorder): (type: string, message: string, data?: Record<string, unknown>) => void {
  return rec.emit
}

async function twoPrRun(repo: string, humanGate = true): Promise<{ run: ReturnType<typeof codingRun>; rec: Recorder; emit: (type: string, message: string, data?: Record<string, unknown>) => void }> {
  const { run, rec } = await readyRun(repo, humanGate)
  const emit = rec.emit
  await put(repo, 'server/app.js', 'export function app() { return 42 }\n')
  await put(repo, 'test/rate-limit.test.js', '// QA test PR\n')
  await prepareTaskPullRequests({ run, task: taskOf(run, 'impl-backend'), now: NOW, emit, persist: rec.persist })
  await prepareTaskPullRequests({ run, task: taskOf(run, 'tests'), now: NOW, emit, persist: rec.persist })
  return { run, rec, emit }
}

async function heldRun(repo: string): Promise<{ run: ReturnType<typeof codingRun>; rec: Recorder; emit: (type: string, message: string, data?: Record<string, unknown>) => void }> {
  const setup = await twoPrRun(repo, true)
  markAllDone(setup.run)
  setArtifact(setup.run, 'All tasks passed', '# Result\n')
  await completeDeliveryAfterGate({ run: setup.run, now: NOW, emit: setup.emit, persist: setup.rec.persist })
  return setup
}

await test('git baseline: clean main is eligible; dirty worktree rejected; untracked docs allowed', async () => {
  const repo = await initRepo()
  try {
    const clean = await captureGitBaseline(repo)
    assert.equal(clean.eligible, true, JSON.stringify(clean))
    assert.equal(clean.baseBranch, 'main')
    assert.ok(clean.baseCommit.length > 0)
    await put(repo, 'server/app.js', 'export function app() { return 2 }\n')
    const dirty = await captureGitBaseline(repo)
    assert.equal(dirty.eligible, false)
    assert.match(dirty.reason ?? '', /uncommitted changes/)
    await git(repo, ['checkout', '--', 'server/app.js'])
    await put(repo, 'docs/plan.md', '# plan\n')
    const docsOnly = await captureGitBaseline(repo)
    assert.equal(docsOnly.eligible, true, 'untracked docs do not block small PRs')
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})

await test('git baseline: non-git, subdir and feature-branch worktrees are rejected', async () => {
  const repo = await initRepo()
  const nonGit = await mkdtemp(path.join(tmpdir(), 'dsh-nogit-'))
  try {
    const noRepo = await captureGitBaseline(nonGit)
    assert.equal(noRepo.eligible, false)
    const subdir = await captureGitBaseline(path.join(repo, 'server'))
    assert.equal(subdir.eligible, false, 'subdir is not the repo root')
    await git(repo, ['checkout', '-b', 'feature/x'])
    const feature = await captureGitBaseline(repo)
    assert.equal(feature.eligible, false)
    assert.match(feature.reason ?? '', /base branch main/)
  } finally {
    await rm(nonGit, { recursive: true, force: true })
    await rm(repo, { recursive: true, force: true })
  }
})

await test('collectTaskChanges: only task scopes vs base, tracked/untracked counts, outside scope excluded', async () => {
  const repo = await initRepo()
  try {
    const { run, rec } = await readyRun(repo)
    const baseline = run.delivery?.baseline
    assert.ok(baseline?.eligible)
    await put(repo, 'server/app.js', 'export function app() { return 2 }\n')
    await put(repo, 'server/new.js', 'export const x = 1\nexport const y = 2\n')
    await put(repo, 'test/rate-limit.test.js', '// outside coder scope\n')
    const changes = await collectTaskChanges({ cwd: repo, baseline, scopes: taskOf(run, 'impl-backend').writeScopes })
    assert.deepEqual(changes.files.map(file => file.path), ['server/app.js', 'server/new.js'])
    assert.equal(changes.files[0]?.status, 'modified')
    assert.equal(changes.files[1]?.status, 'added')
    assert.equal(changes.files[1]?.totalLines, 2)
    const enabled = rec.events.find(event => event.type === 'delivery.enabled')
    assert.match(enabled?.message ?? '', /base main.*human gate ON/)
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})

await test('coder and QA subagents each get a small PR branch; base stays untouched before merge', async () => {
  const repo = await initRepo()
  try {
    const { run, rec } = await twoPrRun(repo)
    const prs = run.delivery?.prs ?? []
    assert.deepEqual(prs.map(pr => pr.id + ':' + pr.roleId), ['PR-01:backend-dev', 'PR-02:tester'])
    const [first, second] = prs
    assert.ok(first !== undefined && second !== undefined)
    assert.equal(first.branch, 'orchestrator/prtest/impl-backend-p1')
    assert.equal(first.baseBranch, 'main')
    const firstFile = first.files[0]
    assert.equal(firstFile?.path, 'server/app.js')
    const branchFile = await show(repo, 'orchestrator/prtest/impl-backend-p1', 'server/app.js')
    assert.match(branchFile, /return 42/)
    assert.equal(second.files[0]?.path, 'test/rate-limit.test.js')
    const baseBefore = await show(repo, 'main', 'server/app.js')
    assert.equal(baseBefore.includes('return 42'), false, 'base is untouched before merge')
    assert.ok(rec.events.some(event => event.type === 'pr.created'))
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})

await test('PR statuses: coder pass -> reviewed, QA pass -> tested, lead review -> ready_for_merge', async () => {
  const repo = await initRepo()
  try {
    const { run, rec } = await twoPrRun(repo)
    const prs = run.delivery?.prs ?? []
    const base = { run, now: NOW, emit: rec.emit, persist: rec.persist }
    taskOf(run, 'impl-backend').status = 'done'
    onTaskPassed({ ...base, task: taskOf(run, 'impl-backend') })
    assert.equal(prs[0]?.status, 'reviewed')
    assert.equal(rec.events.filter(event => event.type === 'pr.reviewed').length, 1)
    taskOf(run, 'tests').status = 'done'
    onTaskPassed({ ...base, task: taskOf(run, 'tests') })
    assert.ok(prs.every(pr => pr.status === 'tested' && pr.reviewedAt !== undefined), 'QA PR is reviewed before tested')
    assert.equal(rec.events.filter(event => event.type === 'pr.tested').length, 2)
    taskOf(run, 'lead-review').status = 'done'
    onTaskPassed({ ...base, task: taskOf(run, 'lead-review') })
    assert.ok(prs.every(pr => pr.status === 'ready_for_merge' && pr.readyAt !== undefined))
    assert.equal(rec.events.filter(event => event.type === 'pr.ready').length, 2)
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})

await test('human gate ON holds the merge in needs_human and puts PRs ready_for_merge', async () => {
  const repo = await initRepo()
  try {
    const { run, rec } = await heldRun(repo)
    assert.equal(run.status, 'needs_human')
    assert.equal(run.delivery?.humanGateStatus, 'pending')
    assert.equal(humanGatePending(run), true)
    assert.match(run.statusReason ?? '', /Human gate: 2 small PR\(s\) ready/)
    assert.match(run.artifact?.content ?? '', /## Small pull requests \(human gate: ON\)/)
    const before = await show(repo, 'main', 'server/app.js')
    assert.equal(before.includes('return 42'), false, 'human gate holds the merge')
    assert.ok((run.delivery?.prs ?? []).every(pr => pr.status === 'ready_for_merge'))
    assert.ok(rec.events.some(event => event.type === 'run.human_gate'))
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})

await test('human approval merges all PRs, completes the run and records the human review note', async () => {
  const repo = await initRepo()
  try {
    const { run, rec } = await heldRun(repo)
    const base = { run, emit: rec.emit, persist: rec.persist, releaseRunner: () => undefined, notifyWaiters: () => undefined }
    await assert.rejects(() => approveMergeAction({ ...base, reason: 'ok' }), /at least 3/)
    await approveMergeAction({ ...base, reason: 'Small PRs reviewed: code + QA tests look good' })
    assert.equal(run.status, 'completed')
    assert.equal(run.delivery?.humanGateStatus, 'approved')
    assert.equal(humanGatePending(run), false)
    assert.equal(run.delivery?.humanReviewNote, 'Small PRs reviewed: code + QA tests look good')
    const mergedApp = await show(repo, 'main', 'server/app.js')
    assert.match(mergedApp, /return 42/)
    const mergedTest = await show(repo, 'main', 'test/rate-limit.test.js')
    assert.match(mergedTest, /QA test PR/)
    assert.ok((run.delivery?.prs ?? []).every(pr => pr.status === 'merged' && pr.mergedAt !== undefined && pr.mergeCommit !== undefined))
    assert.equal(rec.events.filter(event => event.type === 'pr.merged').length, 2)
    assert.ok(rec.events.some(event => event.type === 'run.human_gate_approved'))
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})

await test('auto-split: 7 changed files become two small PRs (5 + 2); >300 changed lines blocks the task', async () => {
  const repo = await initRepo()
  try {
    const { run, rec } = await readyRun(repo)
    const emit = emitOf(rec)
    await Promise.all(Array.from({ length: 7 }, async (_, index) => { await put(repo, 'server/part' + String(index) + '.js', 'export const part' + String(index) + ' = ' + String(index) + '\n') }))
    const backend = taskOf(run, 'impl-backend')
    assert.equal(await prepareTaskPullRequests({ run, task: backend, now: NOW, emit, persist: rec.persist }), undefined)
    const split = run.delivery?.prs ?? []
    assert.equal(split.length, 2, '7 files split into 5 + 2')
    assert.deepEqual(split.map(pr => pr.files.length), [5, 2])
    assert.deepEqual(split.map(pr => String(pr.part) + '/' + String(pr.parts)), ['1/2', '2/2'])
    const big = Array.from({ length: 301 }, (_, index) => 'export const v' + String(index) + ' = ' + String(index)).join('\n') + '\n'
    await put(repo, 'server/big.js', big)
    const blocked = await prepareTaskPullRequests({ run, task: backend, now: NOW, emit, persist: rec.persist })
    assert.match(blocked ?? '', /server\/big\.js: 301 changed lines exceeds 300/)
    assert.deepEqual(run.delivery?.prs?.map(pr => pr.id), ['PR-01', 'PR-02'], 'blocked attempt leaves PRs intact')
    assert.ok(rec.events.some(event => event.type === 'pr.blocked'))
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})

await test('retry replaces prior PRs and branches: one file -> one PR, old split branch removed', async () => {
  const repo = await initRepo()
  try {
    const { run, rec } = await readyRun(repo)
    const emit = emitOf(rec)
    await Promise.all(Array.from({ length: 7 }, async (_, index) => { await put(repo, 'server/part' + String(index) + '.js', 'export const part' + String(index) + ' = ' + String(index) + '\n') }))
    const backend = taskOf(run, 'impl-backend')
    await prepareTaskPullRequests({ run, task: backend, now: NOW, emit, persist: rec.persist })
    await Promise.all([1, 2, 3, 4, 5, 6].map(async index => { await rm(path.join(repo, 'server/part' + String(index) + '.js')) }))
    await put(repo, 'server/part0.js', 'export const part0 = 100\n')
    assert.equal(await prepareTaskPullRequests({ run, task: backend, now: NOW, emit, persist: rec.persist }), undefined)
    assert.equal(run.delivery?.prs?.length, 1, 'retry replaces prior PRs for the task')
    assert.equal(run.delivery?.prs?.[0]?.id, 'PR-01')
    assert.equal(run.delivery?.prs?.[0]?.files.length, 1)
    const branches = await git(repo, ['branch', '--list', 'orchestrator/prtest/*'])
    assert.equal(branches.includes('p2'), false, 'old split branch removed on retry')
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})

await test('humanGate disabled (full access): final gate pass auto-merges PRs into main and completes the run', async () => {
  const repo = await initRepo()
  try {
    const { run, rec } = await readyRun(repo, false)
    const emit = emitOf(rec)
    const enabled = rec.events.find(event => event.type === 'delivery.enabled')
    assert.match(enabled?.message ?? '', /human gate OFF \(auto-merge\)/)
    await put(repo, 'server/app.js', 'export function app() { return 7 }\n')
    await prepareTaskPullRequests({ run, task: taskOf(run, 'impl-backend'), now: NOW, emit, persist: rec.persist })
    markAllDone(run)
    setArtifact(run, 'Done', '# Result')
    const outcome = await completeDeliveryAfterGate({ run, now: NOW, emit, persist: rec.persist })
    assert.equal(outcome, 'completed')
    assert.equal(run.status, 'completed')
    assert.equal(run.delivery?.humanGateStatus, 'auto_approved')
    assert.equal(humanGatePending(run), false)
    assert.match(run.statusReason ?? '', /auto-merged into main \(human gate disabled\)/)
    assert.match(await show(repo, 'main', 'server/app.js'), /return 7/)
    assert.ok((run.delivery?.prs ?? []).every(pr => pr.status === 'merged'))
    assert.ok(rec.events.some(event => event.type === 'run.human_gate_bypassed'))
    assert.match(run.artifact?.content ?? '', /human gate: OFF — auto-merge/)
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})
