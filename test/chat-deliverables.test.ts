/** Lead chat deliverables: PR cards with external link + in-app PR comments, and code artifact comment links. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ChatThread } from '../src/client/chat/ChatThread.tsx'
import { createTranslator } from '../src/client/strings.ts'
import { buildInitialState } from '../preview/mock-data.ts'
import type { OrchestratorState, Run } from '../src/core/types.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

const NOW = 1797790000000
const t = createTranslator('ru')

function runWith(patch: (run: Run) => void): { state: OrchestratorState; run: Run } {
  const run = codingRun('/tmp/chat-deliverables')
  run.id = 'run-deliv'
  patch(run)
  const state = { ...buildInitialState(NOW), runs: [run] }
  return { state, run }
}

function render(state: OrchestratorState, run: Run): string {
  return renderToStaticMarkup(createElement(ChatThread, {
    state, run, request: undefined, comments: [], requests: [], draft: false, leadTitle: 'Тимлид', existingRun: undefined,
    t, lang: 'ru', onSuggestion: () => undefined, onOpenRun: () => undefined, onOpenArtifact: () => undefined,
  }))
}

function attachPr(run: Run, overrides: Record<string, unknown> = {}): void {
  taskOf(run, 'tests').status = 'done'
  run.delivery = {
    humanGate: false,
    prs: [{
      id: 'PR-01', runId: run.id, taskId: taskOf(run, 'tests').id, taskKey: 'tests', roleId: 'tester', stage: 'testing', part: 1, parts: 1,
      title: 'QA: verification tests', branch: 'orchestrator/deliv/tests-p1', baseBranch: 'main', baseCommit: 'abc', commit: 'def',
      files: [{ path: 'test/app.test.ts', status: 'added' as const, additions: 20, deletions: 0, changedLines: 20, totalLines: 20 }], changedLines: 20,
      diff: 'diff --git a/test/app.test.ts b/test/app.test.ts\n+test()', summary: 'QA', status: 'merged' as const, createdAt: '2026-12-24T08:00:00.000Z',
      ...overrides,
    }],
  }
}

await test('completed run with PR: lead chat shows PR card, external PR link and in-app comment button opening the PR review doc', () => {
  const { state, run } = runWith(current => {
    current.status = 'completed'; current.artifact = { summary: 'All done', content: '# Result\nDone.' }
    attachPr(current, { reviewUrl: 'https://github.com/o/r/pull/7' })
  })
  const html = render(state, run)
  assert.match(html, /Результаты задач: PR и код/)
  assert.match(html, /PR-01/)
  assert.match(html, /QA: verification tests/)
  assert.match(html, /href="https:\/\/github\.com\/o\/r\/pull\/7"/)
  assert.match(html, /Открыть PR/)
  assert.match(html, /Комментировать PR/)
  assert.match(html, /test\/app\.test\.ts/)
  assert.match(html, /смержен/)
})

await test('active run with PR: PR is linked as soon as the task completes, but comments wait for the final artifact; external link still works', () => {
  const { state, run } = runWith(current => {
    current.status = 'running'; delete current.artifact
    attachPr(current, { status: 'open', reviewUrl: 'https://github.com/o/r/pull/9' })
  })
  const html = render(state, run)
  assert.match(html, /PR-01/)
  assert.match(html, /href="https:\/\/github\.com\/o\/r\/pull\/9"/)
  assert.match(html, /Комментарии к доработке — после завершения run/)
  assert.doesNotMatch(html, /Комментировать PR/)
})

await test('code in the final artifact without PR: lead chat links to the artifact code viewer for line comments/revision', () => {
  const { state, run } = runWith(current => {
    current.status = 'completed'
    current.artifact = { summary: 'Code answer', content: 'Answer:\n```ts\nexport function add(a: number, b: number) { return a + b }\n```' }
  })
  const html = render(state, run)
  assert.match(html, /Код в итоговом артефакте/)
  assert.match(html, /Открыть код и комментарии/)
  assert.match(html, /лид запустит доработку/)
  assert.doesNotMatch(html, /PR-01/)
})

await test('code in a completed task artifact without PR: lead chat links to the task code bundle file; task artifact path matches bundle naming', () => {
  const { state, run } = runWith(current => {
    current.status = 'completed'
    current.artifact = { summary: 'Done', content: '# Summary\nNo code in final text.' }
    const tests = taskOf(current, 'tests')
    tests.status = 'done'
    tests.artifact = { summary: 'Implemented parser', content: 'Parser:\n```ts\nexport const parse = (s: string) => s.trim()\n```' }
  })
  const html = render(state, run)
  assert.match(html, /QA: write and run verification tests/)
  assert.match(html, /Открыть код и комментарии/)
  assert.doesNotMatch(html, /Код в итоговом артефакте/)
})
