/** Pre-submit artifact guard: reject monologue/progress-note artifacts, retry without burning revision budget, loop-protect. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { artifactCompletenessProblem, buildArtifactRejectContext } from '../src/core/artifact-guard.ts'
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
  assert.match(artifactCompletenessProblem({ stage: 'planning', previous: { content: LONG }, next: { content: 'Начинаю с проверки...' } }) ?? '', /only 21 chars \(minimum 300 for stage planning\)/)
  assert.match(artifactCompletenessProblem({ stage: 'analysis', previous: undefined, next: { content: 'short' } }) ?? '', /progress note/)
  assert.equal(artifactCompletenessProblem({ stage: 'planning', previous: undefined, next: { content: PLAN_TEXT } }), undefined)
  assert.match(artifactCompletenessProblem({ stage: 'planning', previous: { content: LONG }, next: { content: PLAN_TEXT } }) ?? '', /shrank from 30000 to 799 chars/)
  assert.equal(artifactCompletenessProblem({ stage: 'planning', previous: { content: LONG }, next: { content: LONG } }), undefined)
  assert.equal(artifactCompletenessProblem({ stage: 'implementation', previous: undefined, next: { content: 'Implemented and tested the fix; evidence is recorded in test-results/ and the commit message.' } }), undefined)
  assert.equal(artifactCompletenessProblem({ stage: 'planning', previous: { content: LONG }, next: { content: '' } }), 'artifact content is empty')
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
