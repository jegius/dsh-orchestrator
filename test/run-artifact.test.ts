/** Final run artifact must keep full task content (regression for two-heading quick_answer artifacts). */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildRunArtifact, repairRunArtifact, type Artifact, type Run, type Task } from '../src/core/index.ts'

function task(key: string, artifact: Artifact | undefined, title = key): Task {
  return {
    id: 'task-' + key,
    runId: 'run-a',
    key,
    title,
    description: '',
    roleId: 'system-analyst',
    stage: 'answer',
    status: 'done',
    dependsOn: [],
    skillIds: [],
    acceptanceCriteria: [],
    writeScopes: [],
    review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: [] },
    attempts: 1,
    reviewRound: 1,
    reviews: [],
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    ...(artifact !== undefined ? { artifact } : {}),
  } as never
}

function run(tasks: Task[], demo = false): Run {
  return {
    id: 'run-a',
    request: 'Объясни замыкания в JavaScript',
    mode: demo ? 'demo' : 'live',
    demo,
    status: 'completed',
    playbookId: 'quick_answer',
    routing: { source: 'user', playbookId: 'quick_answer', roleIds: ['system-analyst', 'reviewer'], skillIds: [], reviewDepth: 'strict' },
    tasks,
    finalReview: { required: false, reviewerRoleId: 'reviewer', skillIds: [], maxRevisions: 2 },
    counters: { revisions: 0, tasksTotal: tasks.length, tasksDone: tasks.length },
    limits: { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 },
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    revision: 1,
    eventSeq: 0,
    events: [],
  }
}

// English human-gate/PR-doc expectations are explicit; RU behavior is covered by human-gate-language.test.ts.
process.env['ORCHESTRATOR_LANGUAGE'] = 'en'
const ARTICLE = '# Замыкания в JavaScript — простым языком\n\n## Суть\n\nЗамыкание — это функция вместе с окружением.\n\n' + 'Текст статьи. '.repeat(300)
const REVIEW_SUMMARY = 'All tasks passed review. Playbook quick_answer does not require a separate final gate.'

await test('buildRunArtifact: a single quick_answer task keeps the full article as run.artifact.content (not only its heading)', () => {
  const answer = task('answer', { summary: '# Замыкания в JavaScript — простым языком', content: ARTICLE, files: ['README.md'], links: ['https://example.com'], evidence: [{ kind: 'note', label: 'subagent', value: 'Produced by system-analyst' }] })
  const artifact = buildRunArtifact(run([answer]), REVIEW_SUMMARY)
  assert.equal(artifact.content, ARTICLE, 'full authored content must be preserved')
  assert.ok((artifact.content ?? '').length > 1000)
  assert.notEqual(artifact.content, '# ' + answer.title + '\n' + (answer.artifact?.summary ?? ''), 'must not be reduced to headings/summary')
  assert.equal(artifact.summary, '# Замыкания в JavaScript — простым языком', 'summary stays concise for chat/result snippets')
  assert.deepEqual(artifact.files, ['README.md'])
  assert.deepEqual(artifact.links, ['https://example.com'])
  assert.equal(artifact.evidence?.length, 1)
})

await test('buildRunArtifact: multi-task runs concatenate full task contents under headings and aggregate files/links', () => {
  const first = task('analysis', { summary: 'Analysis heading', content: '# Analysis heading\n\nFull analysis body.' }, 'Requirements analysis')
  const second = task('impl', { summary: 'Impl heading', content: '# Impl heading\n\nFull implementation body.', files: ['src/a.ts'], links: ['https://example.com'] }, 'Implementation')
  const artifact = buildRunArtifact(run([first, second]), 'Final gate passed')
  assert.match(artifact.content ?? '', /# Requirements analysis\n\n# Analysis heading\n\nFull analysis body\./)
  assert.match(artifact.content ?? '', /# Implementation\n\n# Impl heading\n\nFull implementation body\./)
  assert.equal(artifact.summary, 'Final gate passed (2/2 tasks done)')
  assert.deepEqual(artifact.files, ['src/a.ts'])
  assert.deepEqual(artifact.links, ['https://example.com'])
})

await test('buildRunArtifact: runs without artifacts, demo flag and content-less tasks degrade gracefully', () => {
  assert.deepEqual(buildRunArtifact(run([task('empty', undefined)]), 'No final gate'), { summary: 'No final gate (1/1 tasks done)', content: '' })
  const demo = buildRunArtifact(run([task('answer', { summary: 'Only a summary' })], true), 'Demo done')
  assert.equal(demo.content, 'Only a summary', 'missing content falls back to the summary instead of vanishing')
  assert.equal(demo.demo, true)
})

await test('repairRunArtifact: heading-only legacy final artifact is rebuilt from full task content; healthy/other runs untouched', () => {
  const answer = task('answer', { summary: '# Замыкания в JavaScript — простым языком', content: ARTICLE })
  const legacy = run([answer])
  legacy.artifact = { summary: 'All tasks passed review. Playbook quick_answer does not require a separate final gate. (1/1 tasks done)', content: '# Answer the request\n# Замыкания в JavaScript — простым языком' }
  assert.equal(repairRunArtifact(legacy), true)
  assert.equal(legacy.artifact.content, ARTICLE, 'stored run artifact recovers the full article')
  assert.equal(legacy.artifact.summary, '# Замыкания в JavaScript — простым языком')
  assert.equal(repairRunArtifact(legacy), false, 'second repair is a no-op')
  const healthy = buildRunArtifact(run([answer]), REVIEW_SUMMARY)
  const healthyRun = run([answer])
  healthyRun.artifact = healthy
  assert.equal(repairRunArtifact(healthyRun), false)
  const running = run([answer])
  running.status = 'running'
  running.artifact = { summary: 'partial', content: 'x' }
  assert.equal(repairRunArtifact(running), false, 'non-completed runs are never rewritten')
})

await test('buildRunArtifact: research run delivers the synthesis article as final content while research evidence stays in task artifacts', () => {
  const research = task('research', { summary: 'Evidence collected', content: '# Evidence\n\nResearch notes and sources.', links: ['https://developer.mozilla.org/en-US/docs/Web/JavaScript/Closures'] }, 'Gather evidence')
  research.stage = 'research'
  const synthesis = task('synthesis', { summary: 'Подробная статья о замыканиях', content: ARTICLE, links: ['https://javascript.info/closure'] }, 'Write the deep article')
  synthesis.stage = 'synthesis'
  const researchRun = run([research, synthesis])
  researchRun.playbookId = 'research'
  const artifact = buildRunArtifact(researchRun, 'Final gate passed')
  assert.equal(artifact.content, ARTICLE, 'README/final content is the full article, not evidence + article')
  assert.equal(artifact.summary, 'Подробная статья о замыканиях')
  assert.deepEqual(artifact.links, ['https://developer.mozilla.org/en-US/docs/Web/JavaScript/Closures', 'https://javascript.info/closure'])
  assert.doesNotMatch(artifact.content ?? '', /Research notes and sources/)
})
