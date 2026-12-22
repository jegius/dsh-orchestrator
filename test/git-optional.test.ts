/** Git-optional behavior: ignore git work when the workspace has no repo and the request does not ask to create one. */
import assert from 'node:assert/strict'
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { wholeAppFinalBlock, wholeAppReviewBlock } from '../src/core/competencies.ts'
import { prAuthorBlock } from '../src/core/delivery.ts'
import { GIT_DELIVERY_CRITERION } from '../src/core/git-obligation.ts'
import { GIT_CREATE_NOTE, GIT_IGNORED_EXPERT_LINE, GIT_IGNORED_REVIEW_LINE, applyGitPolicyToTasks, gitObligationApplies, requestRequiresGitRepo, resolveGitContext } from '../src/core/git-policy.ts'
import { BUILTIN_PLAYBOOKS } from '../src/core/playbooks-catalog.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import { buildExpertPrompt, buildFinalReviewPrompt, buildReviewerPrompt } from '../src/core/prompts.ts'
import { expandPlaybook, heuristicRoute } from '../src/core/index.ts'
import type { RoleConfig, Run } from '../src/core/types.ts'
import { resolveRunGitContext } from '../src/host/git-context.ts'
import { deliverTaskChanges } from '../src/host/git-delivery.ts'
import { gitRepoInfo } from '../src/host/git-push.ts'
import { initRunDelivery } from '../src/host/pr-delivery.ts'
import { codingRun, git, initRepo, recorder, setArtifact, taskOf } from './pr-test-helpers.ts'

const catalog = { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills: [] as never[] }
const NONE = { mode: 'none', required: false } as const
const REPO = { mode: 'repo', required: true } as const
const CREATE = { mode: 'create', required: true, initialized: true } as const

async function tempDir(): Promise<string> {
  return await mkdtemp(path.join(tmpdir(), 'dsh-git-optional-'))
}

async function exists(file: string): Promise<boolean> {
  try { await access(file); return true } catch { return false }
}

function roleOf(id: string): RoleConfig {
  const found = BUILTIN_ROLES.find(role => role.id === id)
  if (found === undefined) throw new Error('missing role ' + id)
  return found
}

function withGit(run: Run, gitContext: Run['delivery'] extends infer D ? D extends { git?: infer G } ? G : never : never): Run {
  run.delivery = { humanGate: true, prs: [], git: gitContext }
  return run
}

function promptsFor(run: Run): { expert: string; reviewer: string; final: string } {
  const task = taskOf(run, 'impl-backend')
  const artifact = { summary: 'Work done', content: 'git diff --stat\nserver/rate.js | 10 +' }
  return {
    expert: buildExpertPrompt({ run, task, role: roleOf('backend-dev'), skills: [] }),
    reviewer: buildReviewerPrompt({ run, task, artifact, role: roleOf('reviewer'), skills: [], round: 1 }),
    final: buildFinalReviewPrompt({ run, role: roleOf('teamlead'), skills: [] }),
  }
}

await test('requestRequiresGitRepo: only explicit create/init-repository requests (RU/EN) count, not a mere git mention or analytics docs', () => {
  for (const request of ['создай git репозиторий и md отчёт', 'Создать Git-репозиторий с README', 'инициализируй git и закоммить', 'git init && echo ok', 'create a git repository for the project', 'initialize git and commit the report', 'нужен git repo для аналитики', 'создай репозиторий и инициализируй git', 'create a repository and initialize git']) {
    assert.equal(requestRequiresGitRepo(request), true, request)
  }
  for (const request of ['сделай аналитику и итоговый md файл', 'проанализируй продажи и запиши отчёт в md', 'fix the bug in the analytics report', 'create a repository layer in the backend', 'git flow bug in the existing repo', 'напиши отчёт в docs/report.md без git']) {
    assert.equal(requestRequiresGitRepo(request), false, request)
  }
})

await test('resolveGitContext: existing repo -> repo; no repo + analytics -> none; no repo + explicit create -> create; create beats nothing', () => {
  assert.deepEqual(resolveGitContext({ request: 'сделай аналитику и md', repoPresent: true }), REPO)
  assert.deepEqual(resolveGitContext({ request: 'сделай аналитику и md', repoPresent: false }), NONE)
  assert.deepEqual(resolveGitContext({ request: 'создай git репозиторий и md', repoPresent: false }), { mode: 'create', required: true })
  assert.deepEqual(resolveGitContext({ request: 'создай git репозиторий и md', repoPresent: false, initialized: true }), CREATE)
  assert.deepEqual(resolveGitContext({ request: 'создай git репозиторий и md', repoPresent: true }), REPO)
  assert.equal(gitObligationApplies(undefined), true, 'legacy undefined keeps repo behavior')
  assert.equal(gitObligationApplies(NONE), false)
  assert.equal(gitObligationApplies(REPO), true)
  assert.equal(gitObligationApplies(CREATE), true)
})

await test('applyGitPolicyToTasks: drops the git acceptance criterion only for git-ignored runs; keeps it in repo/create runs', () => {
  const playbook = catalog.playbooks.find(item => item.id === 'design')
  assert.ok(playbook !== undefined)
  const request = 'Сделай аналитику продаж и итоговый md отчёт'
  const route = heuristicRoute(request, catalog, { playbookId: 'design' })
  const seeds = expandPlaybook(playbook, route, request)
  assert.ok(seeds.every(seed => seed.acceptanceCriteria.includes(GIT_DELIVERY_CRITERION)), 'default seeds include git criterion')
  const ignored = applyGitPolicyToTasks(seeds, NONE)
  assert.ok(ignored.every(seed => !seed.acceptanceCriteria.includes(GIT_DELIVERY_CRITERION)), 'none strips git criterion')
  assert.equal(ignored.length, seeds.length)
  for (const mode of [REPO, CREATE] as const) assert.ok(applyGitPolicyToTasks(seeds, mode).every(seed => seed.acceptanceCriteria.includes(GIT_DELIVERY_CRITERION)))
  assert.ok(applyGitPolicyToTasks(seeds, undefined).every(seed => seed.acceptanceCriteria.includes(GIT_DELIVERY_CRITERION)))
})

await test('prompts/blocks: git-ignored runs omit git obligations and tell author/reviewer/final gate not to require git evidence', () => {
  const run = withGit(codingRun('/tmp/no-git-workspace'), NONE)
  const { expert, reviewer, final } = promptsFor(run)
  assert.match(expert, /Git delivery: not applicable/)
  assert.ok(expert.includes(GIT_IGNORED_EXPERT_LINE))
  assert.doesNotMatch(expert, /Git delivery obligation: if the project uses git/)
  assert.match(reviewer, /Git delivery verification: not applicable/)
  assert.ok(reviewer.includes(GIT_IGNORED_REVIEW_LINE))
  assert.doesNotMatch(reviewer, /Git delivery verification: if the project uses git/)
  assert.match(final, /Git delivery verification: not applicable/)
  assert.ok(final.includes(GIT_IGNORED_REVIEW_LINE))
  assert.doesNotMatch(final, /Require git delivery evidence/)
  assert.match(wholeAppReviewBlock(NONE).join('\n'), /not applicable/)
  assert.doesNotMatch(wholeAppReviewBlock(NONE).join('\n'), /Verify git delivery/)
  assert.match(wholeAppFinalBlock(NONE).join('\n'), /not applicable/)
  assert.doesNotMatch(wholeAppFinalBlock(NONE).join('\n'), /Require git delivery evidence/)
  const prBlock = prAuthorBlock(run, taskOf(run, 'impl-backend'))
  assert.deepEqual(prBlock, [], 'no small-PR block when git is ignored')
})

await test('prompts/blocks: repo/create runs keep git obligations; create mode notes the explicit repository request', () => {
  for (const mode of [REPO, CREATE] as const) {
    const run = withGit(codingRun('/tmp/repo-workspace'), mode)
    const { expert, reviewer, final } = promptsFor(run)
    assert.match(expert, /Git delivery obligation:/, 'expert git obligation')
    assert.match(reviewer, /Git delivery verification: if the project uses git/, 'reviewer git verification')
    assert.match(final, /Require git delivery evidence/, 'final git evidence')
    assert.match(wholeAppReviewBlock(mode).join('\n'), /Verify git delivery/)
    assert.match(wholeAppFinalBlock(mode).join('\n'), /Require git delivery evidence/)
    if (mode === CREATE) assert.ok(expert.includes(GIT_CREATE_NOTE))
  }
  assert.match(wholeAppReviewBlock().join('\n'), /Verify git delivery/, 'legacy default keeps repo obligations')
  assert.match(wholeAppFinalBlock().join('\n'), /Require git delivery evidence/)
})

await test('resolveRunGitContext: analytics in a non-git workspace ignores git without creating .git; explicit create initializes a repo', async () => {
  const analytics = await tempDir()
  const shouldCreate = await tempDir()
  try {
    const none = await resolveRunGitContext('Проанализируй продажи и подготовь итоговый md-отчёт', analytics)
    assert.deepEqual(none, NONE)
    assert.equal(await exists(path.join(analytics, '.git')), false, 'must not initialize git for an analytics task')
    const created = await resolveRunGitContext('Создай git репозиторий и добавь итоговый md-отчёт', shouldCreate)
    assert.equal(created.mode, 'create')
    assert.equal(created.initialized, true)
    assert.equal(await exists(path.join(shouldCreate, '.git')), true, 'explicit request initializes the repository')
    const createdInfo = await gitRepoInfo(shouldCreate)
    assert.ok(createdInfo.root !== undefined)
    const existing = await initRepo()
    try {
      const repo = await resolveRunGitContext('Проанализируй продажи и подготовь md-отчёт', existing)
      assert.deepEqual(repo, REPO)
    } finally { await rm(existing, { recursive: true, force: true }) }
  } finally {
    await rm(analytics, { recursive: true, force: true })
    await rm(shouldCreate, { recursive: true, force: true })
  }
})

await test('git-ignored run: deliverTaskChanges and initRunDelivery make no git calls, commits, baselines or delivery events', async () => {
  const repo = await initRepo()
  try {
    const ignoredRun = withGit(codingRun(repo), NONE)
    const task = taskOf(ignoredRun, 'impl-backend')
    await mkdir(path.join(repo, 'server'), { recursive: true })
    await writeFile(path.join(repo, 'server', 'rate.js'), 'export const rate = 1\n')
    task.status = 'done'
    setArtifact(ignoredRun, 'done', 'server/rate.js')
    const rec = recorder()
    assert.equal(await deliverTaskChanges({ run: ignoredRun, task, cwd: repo, now: '2026-12-22T20:00:00.000Z', emit: rec.emit }), undefined)
    assert.deepEqual(rec.events.filter(event => event.type.startsWith('git.')), [], 'no git events for ignored run')
    assert.match(await git(repo, ['status', '--short']), /server\/rate\.js/, 'file stays uncommitted when git is ignored')
    const initRun = withGit(codingRun(repo), NONE)
    await initRunDelivery({ run: initRun, now: '2026-12-22T20:00:00.000Z', emit: rec.emit, persist: rec.persist })
    assert.equal(initRun.delivery?.baseline, undefined, 'no baseline captured for ignored run')
    assert.deepEqual(rec.events.filter(event => event.type.startsWith('delivery.') || event.type.startsWith('git.')), [])
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})

await test('explicit-create run: host initializes the repo and commits task scopes (no remote -> explicit no-remote skip)', async () => {
  const fresh = await tempDir()
  try {
    await writeFile(path.join(fresh, 'README.md'), '# analytics\n')
    const created = await resolveRunGitContext('Создай git репозиторий и md отчёт', fresh)
    assert.equal(created.initialized, true)
    await git(fresh, ['config', 'user.email', 'test@example.com'])
    await git(fresh, ['config', 'user.name', 'Test'])
    const createdRun = codingRun(fresh)
    createdRun.delivery = { humanGate: true, prs: [], git: created }
    const createdTask = taskOf(createdRun, 'impl-backend')
    await mkdir(path.join(fresh, 'server'), { recursive: true })
    await writeFile(path.join(fresh, 'server', 'rate.js'), 'export const rate = 2\n')
    createdTask.status = 'done'
    setArtifact(createdRun, 'done', 'server/rate.js')
    const createdRec = recorder()
    assert.equal(await deliverTaskChanges({ run: createdRun, task: createdTask, cwd: fresh, now: '2026-12-22T20:00:00.000Z', emit: createdRec.emit }), undefined)
    assert.ok(createdRec.events.some(event => event.type === 'git.committed'), 'task scope committed in initialized repo')
    assert.ok(createdRec.events.some(event => event.type === 'git.push_skipped'), 'no remote -> explicit no-remote skip')
    assert.match(await git(fresh, ['log', '--oneline']), /task: /, 'commit exists in the initialized repo')
    assert.match(await git(fresh, ['show', 'HEAD:server/rate.js']), /rate = 2/)
  } finally {
    await rm(fresh, { recursive: true, force: true })
  }
})
