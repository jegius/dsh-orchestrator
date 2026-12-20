/** SSR checks for the final-gate card human actions (accept override, retry, cancel, hints). */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Review, Run, Task } from '../src/core/types.ts'
import { BoardFinalGate } from '../src/client/BoardFinalGate.tsx'
import type { FinalGateActions } from '../src/client/useFinalGateActions.ts'
import { createTranslator } from '../src/client/strings.ts'
import { buildInitialState } from '../preview/mock-data.ts'

const STAMP = '2026-12-20T00:00:00.000Z'
const t = createTranslator('ru')
const state = buildInitialState(1797790000000)

const actions: FinalGateActions = { pending: null, error: null, acceptFinal: () => Promise.resolve({ ok: true }), retryFinalGate: () => Promise.resolve({ ok: true }) }

function doneTask(id: string): Task {
  return {
    id, runId: 'run-final', key: 'impl-' + id, title: 'Task ' + id, description: '', roleId: 'backend-dev', stage: 'implementation', status: 'done', dependsOn: [],
    skillIds: [], acceptanceCriteria: ['c1'], writeScopes: [], review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: [] },
    attempts: 1, reviewRound: 1, reviews: [{ id: 'rv-' + id, taskId: id, round: 1, reviewerRoleId: 'reviewer', verdict: 'pass', summary: 'ok', findings: [], checks: [], criteria: [], source: 'dsh', createdAt: STAMP }],
    artifact: { summary: 'done', content: '# done' }, createdAt: STAMP, updatedAt: STAMP,
  }
}

function finalReview(): Review {
  return { id: 'final-1', taskId: 'run-final', round: 1, reviewerRoleId: 'teamlead', verdict: 'revise', summary: 'Нужна доработка вывода', findings: [], checks: [], criteria: [], source: 'dsh', createdAt: STAMP }
}

function run(overrides: Partial<Run> = {}): Run {
  return {
    id: 'run-final', request: 'Ship it', mode: 'live', demo: false, status: 'needs_human', playbookId: 'fullstack',
    routing: { source: 'user', playbookId: 'fullstack', roleIds: ['teamlead', 'backend-dev', 'reviewer'], skillIds: [], reviewDepth: 'strict' },
    tasks: [doneTask('t1')], finalReview: { required: true, reviewerRoleId: 'teamlead', skillIds: ['review-core'], maxRevisions: 1 },
    finalReviewRecord: finalReview(), finalReviewDecision: { outcome: 'escalate', reasons: ['final reviewer requested changes'], blockingFindingIds: [] },
    counters: { revisions: 0, tasksTotal: 1, tasksDone: 1 },
    limits: { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 },
    createdAt: STAMP, updatedAt: STAMP, revision: 1, eventSeq: 0, events: [], ...overrides,
  }
}

function render(target: Run): string {
  return renderToStaticMarkup(createElement(BoardFinalGate, { state, run: target, t, lang: 'ru', actions, onCancelRun: () => Promise.resolve(true) }))
}

await test('final gate card: escalated run offers manual accept, retry and cancel, open by default', () => {
  const html = render(run())
  assert.match(html, /data-state="attention"/)
  assert.match(html, /<details[^>]*open/)
  assert.match(html, /Решение человека/)
  assert.match(html, /Принять результат вручную/)
  assert.match(html, /Повторить финальный гейт/)
  assert.match(html, /Отменить запуск/)
  assert.match(html, /<textarea/)
  assert.match(html, /Финальный гейт эскалирован человеку/)
})

await test('final gate card: completed manual override shows the recorded reason and no decision form', () => {
  const reason = 'Владелец принимает ограничение; задача в TICKET-42.'
  const manualRun = run({
    status: 'completed',
    events: [{ seq: 1, runId: 'run-final', at: STAMP, type: 'run.manual_accept', message: 'accepted', data: { reason } }, { seq: 2, runId: 'run-final', at: STAMP, type: 'run.completed', message: 'done' }],
    artifact: { summary: 'Accepted manually', content: '# Final' },
  })
  const html = render(manualRun)
  assert.match(html, /Результат принят вручную/)
  assert.match(html, /Переопределение владельца/)
  assert.ok(html.includes(reason), 'recorded reason is displayed')
  assert.doesNotMatch(html, /Принять результат вручную/)
  assert.doesNotMatch(html, /<textarea/)
  assert.doesNotMatch(html, /Решение человека/)
})

await test('final gate card: blocked tasks hide accept/retry and show the resolve-tasks hint', () => {
  const blocked = { ...doneTask('t1'), status: 'blocked' as const }
  const html = render(run({ tasks: [blocked] }))
  assert.match(html, /Сначала разберитесь с незавершёнными или заблокированными задачами/)
  assert.doesNotMatch(html, /Принять результат вручную/)
  assert.doesNotMatch(html, /Повторить финальный гейт/)
})

await test('final gate card: no-final-gate run offers manual accept without retry; completed and passed run hides the card', () => {
  const quick = run({ playbookId: 'quick_answer', finalReview: { required: false, reviewerRoleId: 'reviewer', skillIds: [], maxRevisions: 1 } })
  delete quick.finalReviewRecord
  delete quick.finalReviewDecision
  const html = render(quick)
  assert.match(html, /Результат требует решения человека/)
  assert.match(html, /Принять результат вручную/)
  assert.doesNotMatch(html, /Повторить финальный гейт/)
  const passed = run({ status: 'completed', finalReviewDecision: { outcome: 'pass', reasons: ['ok'], blockingFindingIds: [] } })
  passed.finalReviewRecord = { ...finalReview(), verdict: 'pass' }
  const passedHtml = render(passed)
  assert.match(passedHtml, /Финальный гейт пройден/)
  assert.doesNotMatch(passedHtml, /Решение человека/)
  assert.doesNotMatch(passedHtml, /<textarea/)
})
