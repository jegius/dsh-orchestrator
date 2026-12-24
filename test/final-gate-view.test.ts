/** SSR checks for the final-gate card human actions (accept override, retry, cancel, human gate) and the new-run human gate toggle. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { PullRequest, RunDelivery } from '../src/core/delivery.ts'
import type { Review, Run, Task } from '../src/core/types.ts'
import { BoardFinalGate } from '../src/client/BoardFinalGate.tsx'
import { BoardFinalGateModal } from '../src/client/FinalGateModal.tsx'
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

const actions: FinalGateActions = { pending: null, error: null, acceptFinal: () => Promise.resolve({ ok: true }), retryFinalGate: () => Promise.resolve({ ok: true }), approveMerge: () => Promise.resolve({ ok: true }), detectApproval: () => Promise.resolve({ ok: true }) }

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

function renderDetails(target: Run, actionOverride: FinalGateActions = actions): string {
  const gate = finalGateView(target)
  return renderToStaticMarkup(createElement(BoardFinalGateModal, { state, run: target, gate, t, lang: 'ru', actions: actionOverride, onCancelRun: () => Promise.resolve(true), onClose: () => undefined }))
}

await test('final gate card: compact plaque opens a modal with manual accept, retry and cancel', () => {
  const target = run()
  const html = render(target)
  assert.match(html, /data-state="attention"/)
  assert.match(html, /Финальный гейт эскалирован человеку/)
  assert.match(html, /Нужна доработка вывода/)
  assert.match(html, /Подробнее/)
  assert.match(html, /data-open-final-gate="true"/)
  assert.doesNotMatch(html, /<details|<textarea|Решение человека|Принять результат вручную/)
  const details = renderDetails(target)
  assert.match(details, /role="dialog"/)
  assert.match(details, /aria-modal="true"/)
  assert.match(details, /Подробности финального гейта/)
  assert.match(details, /Решение человека/)
  assert.match(details, /Принять результат вручную/)
  assert.match(details, /Повторить финальный гейт/)
  assert.match(details, /Отменить запуск/)
  assert.match(details, /<textarea/)
})

await test('final gate card: completed manual override shows the recorded reason and no decision form', () => {
  const reason = 'Владелец принимает ограничение; задача в TICKET-42.'
  const manualRun = run({
    status: 'completed',
    events: [{ seq: 1, runId: 'run-final', at: STAMP, type: 'run.manual_accept', message: 'accepted', data: { reason } }, { seq: 2, runId: 'run-final', at: STAMP, type: 'run.completed', message: 'done' }],
    artifact: { summary: 'Accepted manually', content: '# Final' },
  })
  const plaque = render(manualRun)
  assert.match(plaque, /Результат принят вручную/)
  assert.ok(plaque.includes(reason), 'recorded reason is shown in the compact plaque')
  assert.doesNotMatch(plaque, /<textarea|Принять результат вручную|Решение человека/)
  const html = renderDetails(manualRun)
  assert.match(html, /Переопределение владельца/)
  assert.ok(html.includes(reason), 'recorded reason is displayed in the modal')
  assert.doesNotMatch(html, /Принять результат вручную/)
  assert.doesNotMatch(html, /<textarea/)
  assert.doesNotMatch(html, /Решение человека/)
})

await test('final gate card: blocked tasks hide accept/retry and show the resolve-tasks hint', () => {
  const blocked = { ...doneTask('t1'), status: 'blocked' as const }
  const html = renderDetails(run({ tasks: [blocked] }))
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
  const autoFailedHtml = renderDetails(autoFailed)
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
  const target = passedRun({ delivery: delivery() })
  const plaque = render(target)
  assert.match(plaque, /data-state="attention"/)
  assert.match(plaque, /Human gate: проверьте и подтвердите PR/)
  assert.match(plaque, /Готово к вашей проверке: 1 небольших PR в ветку main/)
  assert.match(plaque, /Подробнее/)
  assert.doesNotMatch(plaque, /<textarea|PR-01|Подтвердить и смержить PR/)
  const html = renderDetails(target)
  assert.match(html, /role="dialog"/)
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
  const html = renderDetails(failed)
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
  const html = renderDetails(approved)
  assert.match(html, /PR подтверждены человеком и смержены/)
  assert.match(html, /Подтверждено человеком: Проверил diff и QA-отчёт\./)
  assert.doesNotMatch(html, /<textarea/)
  assert.doesNotMatch(html, /Подтвердить и смержить PR/)
  assert.doesNotMatch(html, /Принять результат вручную/)
})

await test('human gate card: pending approval and action errors are visible', () => {
  const humanRun = passedRun({ delivery: delivery() })
  const pendingHtml = renderDetails(humanRun, { ...actions, pending: 'approve' })
  assert.match(pendingHtml, /Подтверждение и мерж…/)
  assert.match(pendingHtml, /<button[^>]*disabled=""[^>]*>[\s\S]*?Подтверждение и мерж…/)
  const errorHtml = renderDetails(humanRun, { ...actions, error: 'merge failed: conflict' })
  assert.match(errorHtml, /role="alert"[^>]*>[\s\S]*?merge failed: conflict/)
})

await test('new run dialog: human gate checkbox is off by default (PRs auto-merge); turning it on explains the review hold', () => {
  const html = renderToStaticMarkup(createElement(NewRunModal, {
    t, playbooks: state.playbooks, client: new MockOrchestratorClient({ empty: true, delayMs: 0 }),
    defaultMode: 'live', liveUnavailable: false, onClose: () => undefined, onSubmit: () => Promise.resolve({ ok: true }),
  }))
  assert.match(html, /Human gate — проверять и подтверждать маленькие PR перед мержем/)
  assert.doesNotMatch(html, /<input[^>]*type="checkbox"[^>]*checked=""/)
  assert.match(html, /Выкл — PR смержатся автоматически \(full access\)/)
  assert.match(html, /Отключение в стиле full access/)
  assert.doesNotMatch(html, /Вкл — PR ждут вашей проверки и подтверждения/)
})

await test('final gate card: no-final-gate run offers manual accept without retry; completed and passed run hides the card', () => {
  const quick = run({ playbookId: 'quick_answer', finalReview: { required: false, reviewerRoleId: 'reviewer', skillIds: [], maxRevisions: 1 } })
  delete quick.finalReviewRecord
  delete quick.finalReviewDecision
  const plaque = render(quick)
  assert.match(plaque, /Результат требует решения человека/)
  assert.match(plaque, /Подробнее/)
  assert.doesNotMatch(plaque, /<textarea|Принять результат вручную/)
  const html = renderDetails(quick)
  assert.match(html, /Принять результат вручную/)
  assert.doesNotMatch(html, /Повторить финальный гейт/)
  const passed = run({ status: 'completed', finalReviewDecision: { outcome: 'pass', reasons: ['ok'], blockingFindingIds: [] } })
  passed.finalReviewRecord = { ...finalReview(), verdict: 'pass' }
  const passedHtml = render(passed)
  assert.match(passedHtml, /Финальный гейт пройден/)
  assert.match(passedHtml, /Подробнее/)
  const passedDetails = renderDetails(passed)
  assert.doesNotMatch(passedDetails, /Решение человека/)
  assert.doesNotMatch(passedDetails, /<textarea/)
})
