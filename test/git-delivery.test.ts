/** Git delivery obligation: host commits+pushes task-scope changes (all archetypes), PR branches/base push, prompts and criteria. */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { prListLines, prPushStatus, renderPrMarkdown } from '../src/core/delivery.ts'
import { GIT_DELIVERY_CRITERION } from '../src/core/git-obligation.ts'
import { buildExpertPrompt, buildFinalReviewPrompt, buildReviewerPrompt } from '../src/core/prompts.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import { wholeAppFinalBlock, wholeAppReviewBlock } from '../src/core/competencies.ts'
import type { RoleConfig, Task } from '../src/core/types.ts'
import { deliverTaskChanges } from '../src/host/git-delivery.ts'
import { currentBranch, deliverScopedChanges, gitRepoInfo, pushBranchToOrigin } from '../src/host/git-push.ts'
import { initRunDelivery, prepareTaskPullRequests } from '../src/host/pr-delivery.ts'
import { completeDeliveryAfterGate } from '../src/host/pr-merge.ts'
import { codingRun, git, initRepo, markAllDone, put, recorder, setArtifact, taskOf } from './pr-test-helpers.ts'

// English human-gate/PR-doc expectations are explicit; RU behavior is covered by human-gate-language.test.ts.
process.env['ORCHESTRATOR_LANGUAGE'] = 'en'
const NOW = '2026-12-21T16:00:00.000Z'

function roleOf(id: string): RoleConfig {
  const found = BUILTIN_ROLES.find(role => role.id === id)
  if (found === undefined) throw new Error('missing role ' + id)
  return found
}

async function addBareRemote(root: string): Promise<string> {
  const bare = await mkdtemp(path.join(tmpdir(), 'dsh-remote-'))
  await git(bare, ['init', '--bare'])
  await git(root, ['remote', 'add', 'origin', bare])
  return bare
}

async function remoteBranch(remote: string, branch: string): Promise<string> {
  const out = await git(remote, ['for-each-ref', '--format=%(refname)', 'refs/heads/' + branch])
  return out.trim()
}

async function remoteFile(remote: string, branch: string, rel: string): Promise<string> {
  return await git(remote, ['show', branch + ':' + rel])
}

function taskWithArtifact(run: ReturnType<typeof codingRun>, key: string): Task {
  const task = taskOf(run, key)
  task.artifact = { summary: 'artifact', content: 'done' }
  task.status = 'done'
  return task
}

await test('git delivery (direct flow, docs): commits only task-scope files and pushes the branch to origin', async () => {
  const repo = await initRepo()
  const remote = await addBareRemote(repo)
  try {
    const run = codingRun(repo)
    const task = taskWithArtifact(run, 'architecture')
    await put(repo, 'docs/design/limiter.md', '# Limiter design\n')
    await put(repo, 'server/unrelated.js', 'export const unrelated = true\n')
    const rec = recorder()
    const error = await deliverTaskChanges({ run, task, cwd: repo, now: NOW, emit: rec.emit })
    assert.equal(error, undefined)
    assert.ok(rec.events.some(event => event.type === 'git.committed'))
    assert.ok(rec.events.some(event => event.type === 'git.pushed'))
    assert.equal(await remoteFile(remote, 'main', 'docs/design/limiter.md'), '# Limiter design\n')
    const status = await git(repo, ['status', '--porcelain'])
    assert.match(status, /server\/unrelated\.js/, 'out-of-scope dirty file is not committed')
    assert.doesNotMatch(status, /docs\/design\/limiter\.md/, 'task-scope file was committed')
    const evidence = task.artifact?.evidence ?? []
    assert.ok(evidence.some(item => item.label === 'git delivery' && item.passed === true && item.value.includes('pushed to origin')))
  } finally {
    await rm(repo, { recursive: true, force: true })
    await rm(remote, { recursive: true, force: true })
  }
})

await test('git delivery: no origin remote → commits locally and records git.push_skipped without failing; non-git is a no-op', async () => {
  const repo = await initRepo()
  const nonGit = await mkdtemp(path.join(tmpdir(), 'dsh-nogit-'))
  try {
    const run = codingRun(repo)
    const task = taskWithArtifact(run, 'analysis')
    await put(repo, 'docs/analysis/notes.md', '# Notes\n')
    const rec = recorder()
    assert.equal(await deliverTaskChanges({ run, task, cwd: repo, now: NOW, emit: rec.emit }), undefined)
    assert.ok(rec.events.some(event => event.type === 'git.committed'))
    assert.ok(rec.events.some(event => event.type === 'git.push_skipped'))
    assert.equal(rec.events.some(event => event.type === 'git.pushed'), false)
    assert.match(await git(repo, ['log', '-1', '--format=%s']), /task: .* \[analysis\]/)
    const evidence = task.artifact?.evidence ?? []
    assert.ok(evidence.some(item => item.label === 'git delivery' && item.passed === false && item.value.includes('NOT pushed')))
    await put(nonGit, 'docs/analysis/notes.md', '# Notes\n')
    const noGitRun = codingRun(nonGit)
    const noGitTask = taskWithArtifact(noGitRun, 'analysis')
    const noGitRec = recorder()
    assert.equal(await deliverTaskChanges({ run: noGitRun, task: noGitTask, cwd: nonGit, now: NOW, emit: noGitRec.emit }), undefined)
    assert.equal(noGitRec.events.length, 0)
  } finally {
    await rm(repo, { recursive: true, force: true })
    await rm(nonGit, { recursive: true, force: true })
  }
})

await test('git delivery: push failure with a configured remote blocks with an actionable error and records git.push_failed', async () => {
  const repo = await initRepo()
  const missing = path.join(tmpdir(), 'dsh-missing-remote-' + String(process.pid))
  try {
    await git(repo, ['remote', 'add', 'origin', missing])
    const run = codingRun(repo)
    const task = taskWithArtifact(run, 'analysis')
    await put(repo, 'docs/analysis/notes.md', '# Notes\n')
    const rec = recorder()
    const error = await deliverTaskChanges({ run, task, cwd: repo, now: NOW, emit: rec.emit })
    assert.match(error ?? '', /Git push failed:/)
    assert.match(error ?? '', /Retry/)
    assert.ok(rec.events.some(event => event.type === 'git.push_failed'))
    assert.ok((task.artifact?.evidence ?? []).some(item => item.label === 'git delivery' && item.passed === false && item.value.includes('push FAILED')))
    assert.equal(await git(repo, ['log', '-1', '--format=%s']).then(text => text.includes('analysis')), true, 'changes are committed locally even when push fails')
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})

await test('git delivery: PR-managed code/test tasks are left to the small-PR flow (helper is a no-op for them)', async () => {
  const repo = await initRepo()
  try {
    const run = codingRun(repo)
    const rec = recorder()
    await initRunDelivery({ run, now: NOW, emit: rec.emit, persist: rec.persist })
    const task = taskWithArtifact(run, 'impl-backend')
    await put(repo, 'server/app.js', 'export function app() { return 2 }\n')
    const eventsBefore = rec.events.length
    assert.equal(await deliverTaskChanges({ run, task, cwd: repo, now: NOW, emit: rec.emit }), undefined)
    assert.equal(rec.events.length, eventsBefore, 'no direct-flow git events for PR-managed tasks')
    assert.equal(await git(repo, ['log', '-1', '--format=%s']), 'initial commit\n')
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})

await test('small-PR flow: PR branches are pushed to origin and push evidence is recorded', async () => {
  const repo = await initRepo()
  const remote = await addBareRemote(repo)
  try {
    const run = codingRun(repo, false)
    const rec = recorder()
    await initRunDelivery({ run, now: NOW, emit: rec.emit, persist: rec.persist })
    await put(repo, 'server/app.js', 'export function app() { return 42 }\n')
    const error = await prepareTaskPullRequests({ run, task: taskOf(run, 'impl-backend'), now: NOW, emit: rec.emit, persist: rec.persist })
    assert.equal(error, undefined)
    const pr = run.delivery?.prs[0]
    assert.ok(pr !== undefined)
    assert.equal(pr.pushedAt, NOW)
    assert.equal(pr.remote, 'origin')
    assert.equal(await remoteBranch(remote, pr.branch), 'refs/heads/' + pr.branch)
    assert.match(await remoteFile(remote, pr.branch, 'server/app.js'), /return 42/)
    assert.ok(rec.events.some(event => event.type === 'git.pushed' && String(event.data?.['branch']) === pr.branch))
    assert.equal(prPushStatus(pr), 'pushed to origin at ' + NOW)
    assert.match(prListLines([pr]).join('\n'), /push: pushed to origin at/)
    assert.match(renderPrMarkdown(pr, run), /push: pushed to origin at/)
  } finally {
    await rm(repo, { recursive: true, force: true })
    await rm(remote, { recursive: true, force: true })
  }
})

await test('small-PR flow: auto-merge pushes the base branch to origin and records basePushedAt', async () => {
  const repo = await initRepo()
  const remote = await addBareRemote(repo)
  try {
    const run = codingRun(repo, false)
    const rec = recorder()
    await initRunDelivery({ run, now: NOW, emit: rec.emit, persist: rec.persist })
    await put(repo, 'server/app.js', 'export function app() { return 42 }\n')
    assert.equal(await prepareTaskPullRequests({ run, task: taskOf(run, 'impl-backend'), now: NOW, emit: rec.emit, persist: rec.persist }), undefined)
    markAllDone(run)
    setArtifact(run, 'done', '# Result\n')
    const outcome = await completeDeliveryAfterGate({ run, now: NOW, emit: rec.emit, persist: rec.persist })
    assert.equal(outcome, 'completed')
    assert.equal(run.status, 'completed')
    assert.equal(run.delivery?.basePushedAt, NOW)
    assert.match(await remoteFile(remote, 'main', 'server/app.js'), /return 42/, 'merged base is pushed to origin')
    assert.ok(rec.events.some(event => event.type === 'git.pushed' && event.data?.['branch'] === 'main'))
  } finally {
    await rm(repo, { recursive: true, force: true })
    await rm(remote, { recursive: true, force: true })
  }
})

await test('small-PR flow: a push failure blocks PR creation with an actionable reason and records pushError', async () => {
  const repo = await initRepo()
  const missing = path.join(tmpdir(), 'dsh-missing-remote-pr-' + String(process.pid))
  try {
    await git(repo, ['remote', 'add', 'origin', missing])
    const run = codingRun(repo, false)
    const rec = recorder()
    await initRunDelivery({ run, now: NOW, emit: rec.emit, persist: rec.persist })
    await put(repo, 'server/app.js', 'export function app() { return 7 }\n')
    const error = await prepareTaskPullRequests({ run, task: taskOf(run, 'impl-backend'), now: NOW, emit: rec.emit, persist: rec.persist })
    assert.match(error ?? '', /Git push failed for orchestrator\//)
    const pr = run.delivery?.prs[0]
    assert.ok(pr !== undefined)
    assert.match(pr.pushError ?? '', /failed|does not appear|No such/)
    assert.equal(pr.pushedAt, undefined)
    assert.equal(prPushStatus(pr).startsWith('push FAILED:'), true)
    assert.ok(rec.events.some(event => event.type === 'git.push_failed'))
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})

await test('git helpers: repo info, current branch and pushBranchToOrigin behave for git and non-git workspaces', async () => {
  const repo = await initRepo()
  const bare = await addBareRemote(repo)
  try {
    const repoInfo = await gitRepoInfo(repo)
    assert.equal(repoInfo.root?.endsWith(path.basename(repo)), true)
    const missingInfo = await gitRepoInfo(undefined)
    assert.equal(missingInfo.root, undefined)
    const subdir = await gitRepoInfo(path.join(repo, 'server'))
    assert.equal(subdir.root?.endsWith(path.basename(repo)), true, 'subdirectory resolves to the repo root')
    assert.equal(await currentBranch(repo), 'main')
    await put(repo, 'README.md', '# app updated\n')
    const main = await deliverScopedChanges(repo, ['README.md'], 'readme update')
    assert.equal(main.pushed, true)
    assert.match(await remoteFile(bare, 'main', 'README.md'), /# app updated/)
    const pushMain = await pushBranchToOrigin(repo, 'main')
    assert.equal(pushMain.pushed, true)
  } finally {
    await rm(repo, { recursive: true, force: true })
    await rm(bare, { recursive: true, force: true })
  }
})

await test('obligation coverage: all archetype prompts, reviewer/final gates, PR blocks and acceptance criteria require push evidence', () => {
  const run = codingRun('/tmp')
  for (const key of ['plan', 'analysis', 'architecture', 'impl-backend', 'tests', 'lead-review']) {
    const task = taskOf(run, key)
    assert.ok(task.acceptanceCriteria.includes(GIT_DELIVERY_CRITERION), key + ' carries the git delivery criterion')
    const roleId = key === 'plan' || key === 'lead-review' ? 'teamlead' : task.roleId
    const prompt = buildExpertPrompt({ run, task, role: roleOf(roleId), skills: [] })
    assert.match(prompt, /Git delivery obligation: if the project uses git/, key + ' prompt')
    assert.match(prompt, /git\.pushed/, key + ' push evidence')
  }
  const reviewerPrompt = buildReviewerPrompt({ run, task: taskOf(run, 'impl-backend'), artifact: { summary: 'impl', content: 'impl' }, role: roleOf('reviewer'), round: 1, skills: [] })
  assert.match(reviewerPrompt, /Git delivery verification: if the project uses git, require push evidence/)
  assert.match(reviewerPrompt, /Verify git delivery/)
  const finalPrompt = buildFinalReviewPrompt({ run, role: roleOf('teamlead'), skills: [] })
  assert.match(finalPrompt, /Require git delivery evidence: every task that changed files is pushed/)
  assert.match(wholeAppReviewBlock().join(' '), /Verify git delivery/)
  assert.match(wholeAppFinalBlock().join(' '), /Require git delivery evidence/)
})

await test('PR prompt blocks: coders/tester are told the host pushes PR branches; reviewers/lead/final verify push status', () => {
  const run = codingRun('/tmp')
  const task = taskOf(run, 'impl-backend')
  run.delivery = { humanGate: true, prs: [], baseline: { eligible: true, root: '/tmp', baseBranch: 'main', baseCommit: 'abc' } }
  const coderPrompt = buildExpertPrompt({ run, task, role: roleOf('backend-dev'), skills: [] })
  assert.match(coderPrompt, /PUSHES each branch to origin/)
  assert.match(coderPrompt, /Git push is mandatory when origin exists; push failure blocks the task/)
  assert.match(coderPrompt, /Git delivery obligation: if the project uses git/)
})
