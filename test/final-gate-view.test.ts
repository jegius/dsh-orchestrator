/** SSR checks for the final-gate card human actions (accept override, retry, cancel, human gate) and the new-run human gate toggle. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { PullRequest, RunDelivery } from '../src/core/delivery.ts'
import type { Review, Run, Task } from '../src/core/types.ts'
import { BoardFinalGate } from '../src/client/BoardFinalGate.tsx'
import { finalGateView } from '../src/client/board-model.ts'
import { finalGateSummaryKey } from '../src/client/model/pipeline.ts'
import { NewRunModal } from '../src/client/NewRunModal.tsx'
import type { FinalGateActions } from '../src/client/useFinalGateActions.ts'
import { createTranslator } from '../src/client/strings.ts'
import { buildInitialState } from '../preview/mock-data.ts'
import { MockOrchestratorClient } from '../preview/mock-client.ts'

const STAMP = '2026-12-20T00:00:00.000Z'
const t = createTranslator('ru')
const state = buildInitialState(1797790000000)

const actions: FinalGateActions = { pending: null, error: null, acceptFinal: () => Promise.resolve({ ok: true }), retryFinalGate: () => Promise.resolve({ ok: true }), approveMerge: () => Promise.resolve({ ok: true }) }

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

const PR_COMMIT = 'a'.repeat(40)
const PR_HEAD = 'b'.repeat(40)

function pr(overrides: Partial<PullRequest> = {}): PullRequest {
  return {
    id: 'PR-01', runId: 'run-final', taskId: 't1', taskKey: 'impl-t1', roleId: 'backend-dev', stage: 'implementation', part: 1, parts: 1,
    title: 'Add orders export endpoint', branch: 'orchestrator/final/impl-t1-p1', baseBranch: 'main', baseCommit: PR_COMMIT, commit: PR_HEAD,
    files: [{ path: 'src/orders.ts', status: 'modified', additions: 30, deletions: 5, changedLines: 35, totalLines: 120 }],
    changedLines: 35, diff: 'diff --git a/src/orders.ts b/src/orders.ts', summary: 'Adds export', status: 'ready_for_merge', createdAt: STAMP, ...overrides,
  }
}

function delivery(overrides: Partial<RunDelivery> = {}): RunDelivery {
  return {
    humanGate: true,
    baseline: { eligible: true, root: '/repo', baseBranch: 'main', baseCommit: PR_COMMIT, dirty: [] },
    prs: [pr()],
    humanGateStatus: 'pending',
    ...overrides,
  }
}

function passedRun(overrides: Partial<Run> = {}): Run {
  return run({
    status: 'needs_human',
    finalReviewRecord: { ...finalReview(), verdict: 'pass', summary: 'Финальный гейт пройден' },
    finalReviewDecision: { outcome: 'pass', reasons: ['final gate passed'], blockingFindingIds: [] },
    ...overrides,
  })
}

await test('human gate view: pending PR run hides manual accept/retry and exposes PR delivery data', () => {
  const humanRun = passedRun({ delivery: delivery() })
  const view = finalGateView(humanRun)
  assert.equal(view.humanGate, true)
  assert.equal(view.humanGateStatus, 'pending')
  assert.equal(view.canAccept, false)
  assert.equal(view.canRetry, false)
  assert.equal(view.summaryKey, 'run.humanGatePending')
  assert.equal(view.summary, '1 PR · main')
  assert.equal(view.prs.length, 1)
  assert.equal(view.baseBranch, 'main')
  assert.equal(view.mergeError, undefined)
  assert.equal(finalGateSummaryKey(humanRun), 'run.humanGatePending')
})

await test('human gate view: merge failure keeps the gate pending and surfaces the merge error', () => {
  const error = 'CONFLICT (content): Merge conflict in src/orders.ts'
  const failed = passedRun({
    delivery: delivery({ humanGateStatus: 'merge_failed', mergeError: error, prs: [pr({ status: 'merged' }), pr({ id: 'PR-02', status: 'merge_failed', blockedReason: 'merge conflict' })] }),
  })
  const view = finalGateView(failed)
  assert.equal(view.humanGate, true)
  assert.equal(view.canAccept, false)
  assert.equal(view.summaryKey, 'run.humanGateMergeFailed')
  assert.equal(view.summary, error)
  assert.equal(view.mergeError, error)
  assert.equal(finalGateSummaryKey(failed), 'run.humanGateMergeFailed')
  // Auto-merge failure (human gate off) also needs the owner to approve/merge the remaining PRs; accept/retry are rejected by the host.
  const autoFailed = passedRun({
    delivery: delivery({ humanGate: false, humanGateStatus: 'merge_failed', mergeError: error, prs: [pr({ status: 'merge_failed', blockedReason: 'merge conflict' })] }),
  })
  const autoFailedView = finalGateView(autoFailed)
  assert.equal(autoFailedView.humanGate, true)
  assert.equal(autoFailedView.canAccept, false)
  assert.equal(autoFailedView.canRetry, false)
  assert.equal(finalGateSummaryKey(autoFailed), 'run.humanGateMergeFailed')
  const autoFailedHtml = render(autoFailed)
  assert.match(autoFailedHtml, /Ошибка мержа PR — проверьте и подтвердите снова/)
  assert.match(autoFailedHtml, /Подтвердить и смержить PR/)
  assert.doesNotMatch(autoFailedHtml, /Принять результат вручную/)
})

await test('human gate view: approved and auto-approved deliveries resolve the gate and keep the audit note', () => {
  const approved = passedRun({
    status: 'completed',
    delivery: delivery({ humanGateStatus: 'approved', humanReviewNote: 'Проверил diff и QA-отчёт.', humanReviewedAt: STAMP, prs: [pr({ status: 'merged', mergedAt: STAMP })] }),
  })
  const view = finalGateView(approved)
  assert.equal(view.humanGate, false)
  assert.equal(view.canAccept, false)
  assert.equal(view.summaryKey, 'run.humanGateApproved')
  assert.equal(view.humanReviewNote, 'Проверил diff и QA-отчёт.')
  assert.equal(view.humanReviewedAt, STAMP)
  assert.equal(finalGateSummaryKey(approved), 'run.humanGateApproved')
  const auto = passedRun({
    status: 'completed',
    delivery: delivery({ humanGate: false, humanGateStatus: 'auto_approved', prs: [pr({ status: 'merged', mergedAt: STAMP })] }),
  })
  assert.equal(finalGateSummaryKey(auto), 'run.humanGateAutoApproved')
  assert.equal(finalGateView(auto).humanGate, false)
  assert.equal(finalGateView(auto).canAccept, false)
})

await test('human gate card: pending PRs show PR list, limits, review note and approve & merge, hiding manual accept/retry', () => {
  const html = render(passedRun({ delivery: delivery() }))
  assert.match(html, /data-state="attention"/)
  assert.match(html, /<details[^>]*open/)
  assert.match(html, /Human gate: проверьте и подтвердите PR/)
  assert.match(html, /PR-01/)
  assert.match(html, /Готов к мержу/)
  assert.match(html, /Add orders export endpoint/)
  assert.match(html, /orchestrator\/final\/impl-t1-p1 → main/)
  assert.match(html, /1\/5 файлов · 35 изменённых строк/)
  assert.match(html, /src\/orders\.ts · изменено 35/)
  assert.match(html, /не более 5 файлов в PR, не более 300 изменённых строк на файл/)
  assert.match(html, /<textarea/)
  assert.match(html, /Комментарий к ревью/)
  assert.match(html, /Подтвердить и смержить PR/)
  assert.match(html, /Отменить запуск/)
  assert.doesNotMatch(html, /Принять результат вручную/)
  assert.doesNotMatch(html, /Повторить финальный гейт/)
  assert.doesNotMatch(html, /Сначала разберитесь/)
})

await test('human gate card: merge failure shows the merge failure note and per-PR blocked reason', () => {
  const failed = passedRun({
    delivery: delivery({
      humanGateStatus: 'merge_failed',
      mergeError: 'CONFLICT (content): Merge conflict in src/orders.ts',
      prs: [pr({ id: 'PR-01', status: 'merged' }), pr({ id: 'PR-02', title: 'Export tests', status: 'merge_failed', blockedReason: 'merge conflict' })],
    }),
  })
  const html = render(failed)
  assert.match(html, /Ошибка мержа PR — проверьте и подтвердите снова/)
  assert.match(html, /CONFLICT \(content\): Merge conflict in src\/orders\.ts/)
  assert.match(html, /Устраните причину в рабочей папке/)
  assert.match(html, /Заблокирован: merge conflict/)
  assert.match(html, /Подтвердить и смержить PR/)
})

await test('human gate card: completed approval shows the recorded human note and hides the form', () => {
  const approved = passedRun({
    status: 'completed',
    delivery: delivery({ humanGateStatus: 'approved', humanReviewNote: 'Проверил diff и QA-отчёт.', humanReviewedAt: STAMP, prs: [pr({ status: 'merged', mergedAt: STAMP })] }),
  })
  const html = render(approved)
  assert.match(html, /PR подтверждены человеком и смержены/)
  assert.match(html, /Подтверждено человеком: Проверил diff и QA-отчёт\./)
  assert.doesNotMatch(html, /<textarea/)
  assert.doesNotMatch(html, /Подтвердить и смержить PR/)
  assert.doesNotMatch(html, /Принять результат вручную/)
})

await test('human gate card: pending approval and action errors are visible', () => {
  const humanRun = passedRun({ delivery: delivery() })
  const pendingHtml = renderToStaticMarkup(createElement(BoardFinalGate, {
    state, run: humanRun, t, lang: 'ru', actions: { ...actions, pending: 'approve' }, onCancelRun: () => Promise.resolve(true),
  }))
  assert.match(pendingHtml, /Подтверждение и мерж…/)
  assert.match(pendingHtml, /<button[^>]*disabled=""[^>]*>[\s\S]*?Подтверждение и мерж…/)
  const errorHtml = renderToStaticMarkup(createElement(BoardFinalGate, {
    state, run: humanRun, t, lang: 'ru', actions: { ...actions, error: 'merge failed: conflict' }, onCancelRun: () => Promise.resolve(true),
  }))
  assert.match(errorHtml, /role="alert"[^>]*>[\s\S]*?merge failed: conflict/)
})

await test('new run dialog: human gate checkbox is on by default with scope and limit hints', () => {
  const html = renderToStaticMarkup(createElement(NewRunModal, {
    t, playbooks: state.playbooks, client: new MockOrchestratorClient({ empty: true, delayMs: 0 }),
    defaultMode: 'live', liveUnavailable: false, onClose: () => undefined, onSubmit: () => Promise.resolve({ ok: true }),
  }))
  assert.match(html, /Human gate — проверять и подтверждать маленькие PR перед мержем/)
  assert.match(html, /<input[^>]*type="checkbox"[^>]*checked=""/)
  assert.match(html, /Вкл — PR ждут вашей проверки и подтверждения/)
  assert.match(html, /до 5 файлов, до 300 изменённых строк на файл/)
  assert.doesNotMatch(html, /Отключение в стиле full access/)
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
