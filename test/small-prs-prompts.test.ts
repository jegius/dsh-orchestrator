/** Small PR core limits, prompt blocks, artifact PR docs and humanGate input mapping. */
import assert from 'node:assert/strict'
import { rm } from 'node:fs/promises'
import { test } from 'node:test'
import { humanGatePending, prDocPath, prSummaryLines, renderPrMarkdown, SMALL_PR_LIMITS, splitPrFileChunks, validatePrFiles, type PullRequest, type PullRequestFile } from '../src/core/delivery.ts'
import { buildExpertPrompt, buildFinalReviewPrompt, buildReviewerPrompt } from '../src/core/prompts.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import type { RoleConfig } from '../src/core/types.ts'
import { ensureArtifactBundle } from '../src/host/artifact-bundle.ts'
import { initRunDelivery, prepareTaskPullRequests } from '../src/host/pr-delivery.ts'
import { buildOrchestratorRunInput } from '../src/host/tools.ts'
import { codingRun, initRepo, put, recorder, setArtifact, taskOf, type Recorder } from './pr-test-helpers.ts'

// English human-gate/PR-doc expectations are explicit; RU behavior is covered by human-gate-language.test.ts.
process.env['ORCHESTRATOR_LANGUAGE'] = 'en'
const NOW = '2026-12-21T15:00:00.000Z'

function roleOf(id: string): RoleConfig {
  const found = BUILTIN_ROLES.find(role => role.id === id)
  if (found === undefined) throw new Error('missing role ' + id)
  return found
}

function fileOf(path: string, changedLines: number, binary = false): PullRequestFile {
  return { path, status: 'modified', additions: changedLines, deletions: 0, changedLines, totalLines: changedLines + 10, ...(binary ? { binary: true } : {}) }
}

function fakePr(files: PullRequestFile[]): PullRequest {
  return {
    id: 'PR-01', runId: 'run-x', taskId: 't4', taskKey: 'impl-backend', roleId: 'backend-dev', stage: 'implementation', part: 1, parts: 1,
    title: 'Implement backend', branch: 'orchestrator/x/impl-backend-p1', baseBranch: 'main', baseCommit: 'abc123', commit: 'def456',
    files, changedLines: files.reduce((total, file) => total + file.changedLines, 0), diff: '+export const x = 1\n', summary: 'small PR',
    status: 'ready_for_merge', createdAt: NOW,
  }
}

await test('small PR limits and markdown: 5 files / 300 changed lines per file, auto-split, human-readable PR doc', () => {
  assert.deepEqual(SMALL_PR_LIMITS, { maxFilesPerPr: 5, maxChangedLinesPerFile: 300 })
  const chunks = splitPrFileChunks(Array.from({ length: 12 }, (_, index) => 'f' + String(index)))
  assert.deepEqual(chunks.map(chunk => chunk.length), [5, 5, 2])
  assert.equal(validatePrFiles([fileOf('a.js', 300)]).length, 0, '300 changed lines is allowed')
  assert.match(validatePrFiles([fileOf('a.js', 301)])[0] ?? '', /301 changed lines exceeds the limit of 300/)
  assert.match(validatePrFiles([fileOf('a.bin', 1, true)])[0] ?? '', /binary files/)
  const pr = fakePr([fileOf('server/app.js', 12)])
  const doc = renderPrMarkdown(pr, { id: 'run-x', delivery: { humanGate: true, prs: [pr] } } as never)
  assert.match(doc, /# PR-01: Implement backend/)
  assert.match(doc, /1\/5 files/)
  assert.match(doc, /## Human gate checklist/)
  assert.match(doc, /Small PR limits: max 5 files per PR, max 300 changed lines per file/)
  assert.equal(prDocPath(pr), 'pull-requests/PR-01-impl-backend.md')
  const run = codingRun('/tmp', true)
  run.delivery = { humanGate: true, prs: [pr], humanGateStatus: 'pending' }
  assert.equal(humanGatePending(run), true)
  assert.match(prSummaryLines(run).join('\n'), /human gate: ON/)
  run.delivery = { humanGate: false, prs: [pr], humanGateStatus: 'auto_approved' }
  assert.equal(humanGatePending(run), false)
})

async function setup(repo: string, humanGate = true): Promise<{ run: ReturnType<typeof codingRun>; rec: Recorder; emit: (type: string, message: string, data?: Record<string, unknown>) => void }> {
  const run = codingRun(repo, humanGate)
  const rec = recorder()
  await initRunDelivery({ run, now: NOW, emit: rec.emit, persist: rec.persist })
  await put(repo, 'server/app.js', 'export function app() { return 42 }\n')
  await put(repo, 'test/rate-limit.test.js', '// QA test PR\n')
  await prepareTaskPullRequests({ run, task: taskOf(run, 'impl-backend'), now: NOW, emit: rec.emit, persist: rec.persist })
  await prepareTaskPullRequests({ run, task: taskOf(run, 'tests'), now: NOW, emit: rec.emit, persist: rec.persist })
  setArtifact(run, 'All tasks passed', '# Result\n')
  return { run, rec, emit: rec.emit }
}

await test('prompts: coder/QA/lead/reviewer/final see PR contract, PR list, limits, diff inspection and human gate mode', async () => {
  const repo = await initRepo()
  try {
    const { run } = await setup(repo)
    const backend = taskOf(run, 'impl-backend')
    const coderPrompt = buildExpertPrompt({ run, task: backend, role: roleOf('backend-dev'), skills: [] })
    assert.match(coderPrompt, /# Small PR delivery \(git\)/)
    assert.match(coderPrompt, /max 5 files per PR, max 300 changed lines per file/)
    const testerPrompt = buildExpertPrompt({ run, task: taskOf(run, 'tests'), role: roleOf('tester'), skills: [] })
    assert.match(testerPrompt, /# Small PR delivery and QA \(git\)/)
    assert.match(testerPrompt, /PR-01 \[open\]/)
    const leadPrompt = buildExpertPrompt({ run, task: taskOf(run, 'lead-review'), role: roleOf('teamlead'), skills: [] })
    assert.match(leadPrompt, /# Small PR delivery review/)
    const reviewPrompt = buildReviewerPrompt({ run, task: backend, artifact: { summary: 'impl', content: 'impl' }, role: roleOf('reviewer'), skills: [], round: 1 })
    assert.match(reviewPrompt, /# Small pull requests under review \(git\)/)
    assert.match(reviewPrompt, /PR-01 \[open\]/)
    assert.match(reviewPrompt, /git diff <baseCommit>\.\.<branch>/)
    const finalPrompt = buildFinalReviewPrompt({ run, role: roleOf('teamlead'), skills: [] })
    assert.match(finalPrompt, /# Small PR delivery and human gate \(blocking\)/)
    assert.match(finalPrompt, /Human gate: ON/)
    assert.match(finalPrompt, /PR-01 \[open\]/)
    if (run.delivery) run.delivery.humanGate = false
    const bypassPrompt = buildFinalReviewPrompt({ run, role: roleOf('teamlead'), skills: [] })
    assert.match(bypassPrompt, /OFF \(full access\)/)
    assert.match(bypassPrompt, /auto-merged into main/)
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})

await test('artifact bundle includes pull-requests/PR-*.md with diff, limits and human checklist', async () => {
  const repo = await initRepo()
  try {
    const { run } = await setup(repo)
    await ensureArtifactBundle(repo, run)
    const bundleDir = repo + '/artifacts/' + run.id
    const bundle = await ensureArtifactBundle(repo, run)
    assert.ok(bundle.files.includes('pull-requests/PR-01-impl-backend.md'))
    assert.ok(bundle.files.includes('pull-requests/PR-02-tests.md'))
    const { readFile } = await import('node:fs/promises')
    const doc = await readFile(bundleDir + '/pull-requests/PR-01-impl-backend.md', 'utf8')
    assert.match(doc, /# PR-01: Implement backend layer/)
    assert.match(doc, /return 42/)
    assert.match(doc, /Human gate checklist/)
    assert.match(doc, /1\/5 files.*per-file limit 300/)
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
})

await test('orchestrator_run input maps humanGate (false = auto-merge opt-out; omitted = service default, now auto-merge)', () => {
  const plain = buildOrchestratorRunInput({ request: 'Do the thing' })
  assert.equal('humanGate' in plain, false)
  const off = buildOrchestratorRunInput({ request: 'Do the thing', humanGate: false })
  assert.equal(off.humanGate, false)
  const on = buildOrchestratorRunInput({ request: 'Do the thing', humanGate: true })
  assert.equal(on.humanGate, true)
})
