/** Pre-submit artifact guard: reject monologue/progress-note artifacts, retry without burning revision budget, loop-protect. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { artifactCompletenessProblem, buildArtifactRejectContext, referencedScopedFiles } from '../src/core/artifact-guard.ts'
import { submitArtifact } from '../src/core/run.ts'
import { taskContextBlock } from '../src/core/task-context.ts'
import { eventTone } from '../src/client/model/reviews.ts'
import { rejectIncompleteArtifact, MAX_ARTIFACT_REJECTS, type ArtifactGuardDeps } from '../src/host/artifact-guard.ts'
import type { Artifact, Run, Task } from '../src/core/types.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

const LONG = 'x'.repeat(30_000)
const PLAN_TEXT = 'Plan body '.repeat(80)

function guardDeps(overrides: Partial<ArtifactGuardDeps> = {}): { deps: ArtifactGuardDeps; run: Run; task: Task; events: { type: string; message: string; data?: Record<string, unknown> }[]; persisted: () => number } {
  const run = overrides.run ?? codingRun('/tmp/artifact-guard')
  const task = overrides.task ?? taskOf(run, 'plan')
  task.status = 'in_progress'
  const events: { type: string; message: string; data?: Record<string, unknown> }[] = []
  let persisted = 0
  const deps: ArtifactGuardDeps = {
    run, task, now: '2026-12-23T07:05:00.000Z',
    artifact: { summary: 'Начинаю с проверки', content: 'Начинаю с проверки текущего состояния плана и workspace, затем внесу точечные правки.' },
    emit: (type, message, _id, data) => { events.push({ type, message, ...(data !== undefined ? { data } : {}) }) },
    persist: () => { persisted += 1; return Promise.resolve() },
    ...overrides,
  }
  return { deps, run, task, events, persisted: () => persisted }
}

await test('artifactCompletenessProblem: rejects monologue/short design artifact and drastic shrink; accepts substantive content', () => {
  assert.match(artifactCompletenessProblem({ stage: 'planning', previous: { content: LONG }, next: { content: 'Начинаю с проверки...' } }) ?? '', /progress note/)
  assert.match(artifactCompletenessProblem({ stage: 'analysis', previous: undefined, next: { content: 'short' } }) ?? '', /progress note/)
  assert.equal(artifactCompletenessProblem({ stage: 'planning', previous: undefined, next: { content: PLAN_TEXT } }), undefined)
  assert.match(artifactCompletenessProblem({ stage: 'planning', previous: { content: LONG }, next: { content: PLAN_TEXT } }) ?? '', /shrank from 30000 to 799 chars/)
  assert.equal(artifactCompletenessProblem({ stage: 'planning', previous: { content: LONG }, next: { content: LONG } }), undefined)
  assert.equal(artifactCompletenessProblem({ stage: 'implementation', previous: undefined, next: { content: 'Implemented and tested the fix; evidence is recorded in test-results/, the commit message and command output covering the changed files and regression checks.' } }), undefined)
  assert.equal(artifactCompletenessProblem({ stage: 'planning', previous: { content: LONG }, next: { content: '' } }), 'artifact content is empty')
  assert.match(artifactCompletenessProblem({ stage: 'testing', previous: undefined, next: { content: 'Начинаю работу. ' + 'x'.repeat(200) } }) ?? '', /progress note/)
  assert.match(artifactCompletenessProblem({ stage: 'testing', previous: undefined, next: { content: 'Начинаю работу. Сначала изучу контекст.' } }) ?? '', /progress note/)
  assert.match(buildArtifactRejectContext({ stage: 'planning', problem: 'p', previousChars: 30000, nextChars: 126, rejects: 1, maxRejects: 2 }), /\[artifact-rejected\]/)
})

await test('rejectIncompleteArtifact: attempt-35 monologue is rejected, previous artifact preserved, task retried with feedback (no artifact submitted)', async () => {
  const { deps, run, task, events, persisted } = guardDeps()
  task.artifact = { summary: 'Full plan', content: LONG }
  const previousArtifact = task.artifact
  assert.equal(await rejectIncompleteArtifact(deps), true)
  assert.equal(task.status, 'ready')
  assert.equal(task.artifact, previousArtifact, 'previous accepted artifact is kept intact')
  assert.equal(task.artifactRejects, 1)
  assert.match(task.retryContext ?? '', /\[artifact-rejected\]/)
  assert.match(task.retryContext ?? '', /Previous accepted artifact content: 30000 chars/)
  assert.match(task.retryContext ?? '', /does not consume the review\/revision budget/)
  assert.equal(events.some(event => event.type === 'task.artifact_incomplete' && event.data?.['rejects'] === 1), true)
  assert.equal(events.some(event => event.type === 'task.artifact'), false)
  assert.equal(persisted(), 1)
  assert.equal(run.status, 'running')
  const prompt = taskContextBlock(run, task).join('\n')
  assert.match(prompt, /# Incomplete artifact from previous attempt/)
  assert.match(prompt, /continue working and submit the FULL deliverable/)
  assert.equal(eventTone('task.artifact_incomplete'), 'warn')
})

await test('rejectIncompleteArtifact: loop protection blocks after max rejects with an explicit reason; valid artifact passes through', async () => {
  const { deps, task, events } = guardDeps()
  task.artifact = { summary: 'Full plan', content: LONG }
  assert.equal(await rejectIncompleteArtifact(deps), true)
  assert.equal(await rejectIncompleteArtifact(deps), true)
  assert.equal(task.artifactRejects, MAX_ARTIFACT_REJECTS)
  assert.equal(await rejectIncompleteArtifact(deps), true)
  assert.equal(task.status, 'blocked')
  assert.match(task.blockedReason ?? '', /Incomplete artifact after 2 retries/)
  assert.equal(events.some(event => event.type === 'task.blocked' && event.data?.['artifactIncomplete'] === true), true)
  const ok = guardDeps()
  ok.task.artifact = { summary: 'Full plan', content: LONG }
  ok.deps.artifact = { summary: 'Updated full plan', content: PLAN_TEXT + LONG.slice(0, 20000) }
  assert.equal(await rejectIncompleteArtifact(ok.deps), false)
  assert.equal(ok.task.status, 'in_progress')
  assert.equal(ok.events.length, 0)
})

await test('submitArtifact resets artifactRejects and clears artifact-rejected retry context; manual retry reset is wired in run-actions', async () => {
  const { deps, run, task } = guardDeps()
  task.artifact = { summary: 'Full plan', content: LONG }
  assert.equal(await rejectIncompleteArtifact(deps), true)
  assert.equal(task.artifactRejects, 1)
  task.status = 'in_progress'
  const artifact: Artifact = { summary: 'Full plan final', content: PLAN_TEXT }
  submitArtifact(run, task.id, artifact, '2026-12-23T07:10:00.000Z')
  assert.equal(task.status, 'in_review')
  assert.equal(task.artifactRejects, 0)
  assert.equal(task.retryContext, undefined)
  assert.equal(task.artifact?.content, PLAN_TEXT)
})

await test('referencedScopedFiles extracts canonical doc paths inside write scopes only', () => {
  const text = 'Updated [docs/analysis/ANALYSIS-publish-readiness.md](docs/analysis/ANALYSIS-publish-readiness.md); see also README.md and notes/x.md and src/app.ts'
  assert.deepEqual(referencedScopedFiles(text, ['docs/analysis/', 'notes/']).sort(), ['docs/analysis/ANALYSIS-publish-readiness.md', 'notes/x.md'])
  assert.deepEqual(referencedScopedFiles(text, ['README.md']), ['README.md'])
  assert.deepEqual(referencedScopedFiles('no paths here', ['docs/analysis/']), [])
})

await test('concise analysis artifact referencing a substantive canonical scoped doc is accepted (attempt 11/13 case); short progress note still rejected', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-artifact-canon-'))
  try {
    await mkdir(path.join(dir, 'docs/analysis'), { recursive: true })
    await writeFile(path.join(dir, 'docs/analysis/ANALYSIS-publish-readiness.md'), 'A'.repeat(6000))
    const run = codingRun(dir)
    const analysis = taskOf(run, 'analysis')
    analysis.status = 'in_progress'
    analysis.artifact = { summary: 'Full analysis', content: 'x'.repeat(43_611) }
    const summary = 'Updated full analysis: [docs/analysis/ANALYSIS-publish-readiness.md](docs/analysis/ANALYSIS-publish-readiness.md). ' + 'Summary '.repeat(60)
    const ok = guardDeps({ run, task: analysis, cwd: dir, artifact: { summary: 'Concise', content: summary } })
    assert.equal(await rejectIncompleteArtifact(ok.deps), false, 'canonical file backs the concise artifact')
    assert.equal(ok.task.status, 'in_progress')
    assert.equal(ok.events.length, 0)
    assert.equal(ok.task.artifactRejects, undefined)
    const short = guardDeps({ run, task: analysis, cwd: dir, artifact: { summary: 'Progress', content: 'Начинаю с проверки docs/analysis/ANALYSIS-publish-readiness.md' } })
    assert.equal(await rejectIncompleteArtifact(short.deps), true)
    assert.equal(short.events[0]?.type, 'task.artifact_incomplete')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

await test('planning keeps strict inline-artifact semantics: summary-only artifact is rejected even when canonical plan file is substantive', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-artifact-plan-'))
  try {
    await mkdir(path.join(dir, 'docs/plans'), { recursive: true })
    await writeFile(path.join(dir, 'docs/plans/PLAN-x.md'), 'P'.repeat(6000))
    const run = codingRun(dir)
    const task = taskOf(run, 'plan')
    task.status = 'in_progress'
    task.artifact = { summary: 'Plan', content: 'P'.repeat(43_611) }
    const plan = guardDeps({ run, task, cwd: dir, artifact: { summary: 'Plan summary', content: 'Plan updated: docs/plans/PLAN-x.md ' + 'P'.repeat(400) } })
    assert.equal(await rejectIncompleteArtifact(plan.deps), true, 'planning still rejects a summary-only artifact')
    assert.match(plan.task.retryContext ?? '', /\[artifact-rejected\]/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

await test('guard is deterministic: repeated identical rejections are stable and independent (no shared state, no timing dependence)', async () => {
  const first = guardDeps()
  first.task.artifact = { summary: 'Full plan', content: LONG }
  const second = guardDeps()
  second.task.artifact = { summary: 'Full plan', content: LONG }
  assert.equal(await rejectIncompleteArtifact(first.deps), true)
  assert.equal(await rejectIncompleteArtifact(second.deps), true)
  assert.equal(first.task.artifactRejects, 1)
  assert.equal(second.task.artifactRejects, 1, 'second task is unaffected by the first rejection')
  assert.equal(first.task.artifact?.content, LONG)
  assert.equal(second.task.artifact?.content, LONG)
  assert.deepEqual(first.events.map(event => event.type), ['task.artifact_incomplete'])
  assert.deepEqual(second.events.map(event => event.type), ['task.artifact_incomplete'])
})
