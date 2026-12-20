/** Parallel pipeline: artifact-ready dependencies unlock QA/integration while implementation is in review. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { depsSatisfied, findRunnableTasks, promoteReadyTasks, type Run, type Task } from '../src/core/index.ts'

function task(key: string, stage: string, status: Task['status'], deps: string[]): Task {
  return {
    id: 't-' + key,
    runId: 'run-p',
    key,
    title: key,
    description: '',
    roleId: 'backend-dev',
    stage,
    status,
    dependsOn: deps.map(dep => 't-' + dep),
    skillIds: [],
    acceptanceCriteria: [],
    writeScopes: [],
    review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: [] },
    attempts: 1,
    reviewRound: 1,
    reviews: [],
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
  }
}

function withArtifact(key: string, stage: string, status: Task['status'], deps: string[]): Task {
  const item = task(key, stage, status, deps)
  item.artifact = { summary: key + ' artifact', content: key + ' content' }
  return item
}

function byKey(run: Run, key: string): Task {
  const found = run.tasks.find(task => task.key === key)
  assert.ok(found)
  return found
}

function run(tasks: Task[]): Run {
  return {
    id: 'run-p',
    request: 'parallel',
    mode: 'live',
    demo: false,
    status: 'running',
    playbookId: 'coding',
    routing: { source: 'user', playbookId: 'coding', roleIds: ['backend-dev', 'reviewer'], skillIds: [], reviewDepth: 'strict' },
    tasks,
    finalReview: { required: true, reviewerRoleId: 'reviewer', skillIds: [], maxRevisions: 2 },
    counters: { revisions: 0, tasksTotal: tasks.length, tasksDone: 0 },
    limits: { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 },
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    revision: 1,
    eventSeq: 0,
    events: [],
  }
}

await test('pipeline deps: planning/implementation wait for reviews, QA/integration/regression start on submitted artifacts', () => {
  const base = run([
    withArtifact('plan', 'planning', 'in_review', []),
    task('architecture', 'architecture', 'backlog', ['plan']),
    withArtifact('impl-backend', 'implementation', 'in_review', ['plan']),
  ])
  assert.equal(depsSatisfied(base, byKey(base, 'architecture')), false, 'architecture must wait for the plan review to pass')
  assert.equal(depsSatisfied(base, byKey(base, 'impl-backend')), false, 'implementation must wait for reviewed plan')
  const qa = run([withArtifact('plan', 'planning', 'in_review', []), task('tests', 'testing', 'backlog', ['plan'])])
  assert.equal(depsSatisfied(qa, byKey(qa, 'tests')), true, 'testing starts while its dependency is in review with an artifact')
  const noArtifact = run([task('fix', 'fix', 'in_review', []), task('regression', 'regression', 'backlog', ['fix'])])
  assert.equal(depsSatisfied(noArtifact, byKey(noArtifact, 'regression')), false, 'artifact-less in_review dependency does not unlock regression')
  const inProgress = run([withArtifact('fix', 'fix', 'in_progress', []), task('regression', 'regression', 'backlog', ['fix'])])
  assert.equal(depsSatisfied(inProgress, byKey(inProgress, 'regression')), false, 'in_progress dependency does not unlock regression')
})

await test('promoteReadyTasks/findRunnableTasks: backend+frontend run together; integration+QA start as soon as both impl artifacts exist', () => {
  const r = run([
    task('plan', 'planning', 'done', []),
    task('impl-backend', 'implementation', 'ready', ['plan']),
    task('impl-frontend', 'implementation', 'ready', ['plan']),
    task('integration', 'integration', 'backlog', ['impl-backend', 'impl-frontend']),
    task('tests', 'testing', 'backlog', ['impl-backend', 'impl-frontend']),
  ])
  assert.deepEqual(findRunnableTasks(r).map(item => item.key), ['impl-backend', 'impl-frontend'], 'backend and frontend are runnable in parallel')
  for (const key of ['impl-backend', 'impl-frontend']) {
    const item = byKey(r, key)
    item.status = 'in_review'
    item.artifact = { summary: key, content: key + ' full artifact' }
  }
  promoteReadyTasks(r)
  const runnable = findRunnableTasks(r).map(item => item.key)
  assert.deepEqual(runnable, ['integration', 'tests'], 'integration and QA start in parallel while implementation reviews are still running')
  assert.equal(byKey(r, 'integration').status, 'ready')
  assert.equal(byKey(r, 'tests').status, 'ready')
})

await test('only one impl artifact is not enough: integration/QA wait until every implementation artifact exists', () => {
  const r = run([
    withArtifact('impl-backend', 'implementation', 'in_review', []),
    task('impl-frontend', 'implementation', 'ready', []),
    task('integration', 'integration', 'backlog', ['impl-backend', 'impl-frontend']),
    task('tests', 'testing', 'backlog', ['impl-backend', 'impl-frontend']),
  ])
  promoteReadyTasks(r)
  assert.deepEqual(findRunnableTasks(r).map(item => item.key), ['impl-frontend'], 'only the frontend implementation is runnable')
  assert.equal(byKey(r, 'integration').status, 'backlog')
  assert.equal(byKey(r, 'tests').status, 'backlog')
})
