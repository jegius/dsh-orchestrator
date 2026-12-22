/** SSR checks for the live final-gate plaque, progress modal, reasoning trace and pipeline active state. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Run, Task } from '../src/core/types.ts'
import { BoardFinalGate } from '../src/client/BoardFinalGate.tsx'
import { BoardFinalGateModal } from '../src/client/FinalGateModal.tsx'
import { BoardPipelineStrip } from '../src/client/BoardPipelineStrip.tsx'
import { finalGateView, pipelineStageModels } from '../src/client/board-model.ts'
import { finalGateLiveView, finalGatePhase } from '../src/client/final-gate-live.ts'
import type { FinalGateActions } from '../src/client/useFinalGateActions.ts'
import { createTranslator } from '../src/client/strings.ts'
import { buildInitialState } from '../preview/mock-data.ts'

const STAMP = '2026-12-22T18:00:00.000Z'
const t = createTranslator('ru')
const state = buildInitialState(1797790000000)
const actions: FinalGateActions = {
  pending: null, error: null,
  acceptFinal: () => Promise.resolve({ ok: true }), retryFinalGate: () => Promise.resolve({ ok: true }),
  approveMerge: () => Promise.resolve({ ok: true }), detectApproval: () => Promise.resolve({ ok: true }),
}

function doneTask(): Task {
  return {
    id: 't1', runId: 'run-live', key: 'impl-backend', title: 'Backend', description: '', roleId: 'backend-dev', stage: 'implementation', status: 'done', dependsOn: [],
    skillIds: [], acceptanceCriteria: ['c1'], writeScopes: [], review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: [] },
    attempts: 1, reviewRound: 1, reviews: [{ id: 'rv-1', taskId: 't1', round: 1, reviewerRoleId: 'reviewer', verdict: 'pass', summary: 'ok', findings: [], checks: [], criteria: [], source: 'dsh', createdAt: STAMP }],
    artifact: { summary: 'done', content: '# done' }, createdAt: STAMP, updatedAt: STAMP,
  }
}

function baseRun(overrides: Partial<Run> = {}): Run {
  return {
    id: 'run-live', request: 'Ship the feature', mode: 'live', demo: false, status: 'running', playbookId: 'fullstack',
    routing: { source: 'user', playbookId: 'fullstack', roleIds: ['teamlead', 'backend-dev', 'reviewer'], skillIds: [], reviewDepth: 'strict' },
    tasks: [doneTask()], finalReview: { required: true, reviewerRoleId: 'teamlead', skillIds: ['review-core'], maxRevisions: 1 },
    counters: { revisions: 0, tasksTotal: 1, tasksDone: 1 },
    limits: { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 },
    createdAt: STAMP, updatedAt: STAMP, revision: 1, eventSeq: 0, events: [], ...overrides,
  }
}

const RUNNING_TRACE = {
  entries: [
    { id: 'review:teamlead:r1:1', kind: 'reasoning' as const, at: '2026-12-22T18:00:01.000Z', stage: 'review' as const, roleId: 'teamlead', model: 'deepseek/teamlead', step: 2, text: 'Проверяю критерии и доказательства QA.' },
    { id: 'review:teamlead:r1:2', kind: 'tool_call' as const, at: '2026-12-22T18:00:02.000Z', stage: 'review' as const, roleId: 'teamlead', model: 'deepseek/teamlead', step: 3, toolName: 'bash', arguments: '{"command":"ls docs"}' },
    { id: 'review:teamlead:r1:3', kind: 'tool_result' as const, at: '2026-12-22T18:00:03.000Z', stage: 'review' as const, roleId: 'teamlead', model: 'deepseek/teamlead', step: 3, toolName: 'bash', text: 'docs', ok: true },
  ],
}

function runningRun(): Run {
  return baseRun({
    events: [{ seq: 1, runId: 'run-live', at: '2026-12-22T18:00:00.000Z', type: 'run.final_review_started', message: 'Final delivery gate by teamlead' }],
    eventSeq: 1,
    finalReviewTrace: RUNNING_TRACE,
  })
}

function renderPlaque(target: Run, nowMs: number): string {
  return renderToStaticMarkup(createElement(BoardFinalGate, { state, run: target, t, lang: 'ru', actions, onCancelRun: () => Promise.resolve(true), nowMs }))
}

function renderDetails(target: Run, nowMs: number): string {
  return renderToStaticMarkup(createElement(BoardFinalGateModal, { state, run: target, gate: finalGateView(target), t, lang: 'ru', actions, onCancelRun: () => Promise.resolve(true), onClose: () => undefined, nowMs }))
}

function assertRunningPlaque(plaque: string): void {
  assert.match(plaque, /data-state="active"/)
  assert.match(plaque, /data-running="true"/)
  assert.match(plaque, /aria-busy="true"/)
  assert.match(plaque, /Финальный гейт: идёт проверка/)
  assert.match(plaque, /шаг 3 · инструмент bash · записей 3/)
  assert.match(plaque, /data-open-final-gate="true"/)
  assert.match(plaque, /Ход гейта/)
  assert.match(plaque, /orch-spin/)
}

function assertRunningModal(modal: string): void {
  assert.match(modal, /Финальный гейт — идёт проверка/)
  assert.match(modal, /data-final-live="true"/)
  assert.match(modal, /data-phase="running"/)
  assert.match(modal, /проверяет результат целиком/)
  assert.match(modal, /deepseek\/teamlead · шаг 3 · инструмент bash · прошло/)
  assert.match(modal, /Рассуждения финального гейта/)
  assert.match(modal, /Проверяю критерии и доказательства QA\./)
  assert.match(modal, /Вызов инструмента: bash/)
  assert.match(modal, /data-open-final-trace="true"/)
  assert.match(modal, /Обновляется автоматически/)
  assert.match(modal, /Отменить запуск/)
  assert.doesNotMatch(modal, /Подтвердить и смержить PR|Принять результат вручную/)
}

await test('running final gate: live view data and active plaque with spinner and progress brief', () => {
  const target = runningRun()
  const nowMs = Date.parse('2026-12-22T18:00:08.000Z')
  assert.equal(finalGatePhase(target), 'running')
  const live = finalGateLiveView(target, nowMs)
  assert.equal(live.roleId, 'teamlead')
  assert.equal(live.model, 'deepseek/teamlead')
  assert.equal(live.step, 3)
  assert.equal(live.tool, 'bash')
  assert.equal(live.entries, 3)
  assert.equal(live.elapsedMs, 8_000)
  assertRunningPlaque(renderPlaque(target, nowMs))
})

await test('running final gate: clicking the plaque opens a live modal with status, elapsed, reasoning and tool trace', () => {
  const target = runningRun()
  const nowMs = Date.parse('2026-12-22T18:00:08.000Z')
  assertRunningModal(renderDetails(target, nowMs))
})

await test('preparing final gate: visible active plaque/panel with waiting state before first trace record', () => {
  const target = baseRun()
  const nowMs = Date.parse('2026-12-22T18:00:10.000Z')
  assert.equal(finalGatePhase(target), 'preparing')
  const plaque = renderPlaque(target, nowMs)
  assert.match(plaque, /data-state="active"/)
  assert.match(plaque, /Финальный гейт: запускается/)
  assert.match(plaque, /Модель финального гейта запускается/)
  const modal = renderDetails(target, nowMs)
  assert.match(modal, /Финальный гейт: запускается/)
  assert.match(modal, /data-phase="preparing"/)
  assert.match(modal, /Ожидаем первые записи рассуждений модели/)
})

await test('final gate finished with trace: verdict + reasoning section remain available in the modal', () => {
  const target = baseRun({
    status: 'needs_human',
    statusReason: 'Final reviewer failed to produce a valid verdict: final reviewer failed: timeout after 360000ms during final review',
    finalReviewTrace: RUNNING_TRACE,
    events: [
      { seq: 1, runId: 'run-live', at: '2026-12-22T18:00:00.000Z', type: 'run.final_review_started', message: 'Final gate' },
      { seq: 2, runId: 'run-live', at: '2026-12-22T18:06:00.000Z', type: 'run.needs_human', message: 'Final reviewer failed to produce a valid verdict: timeout' },
    ],
    eventSeq: 2,
  })
  assert.equal(finalGatePhase(target), 'idle')
  const nowMs = Date.parse('2026-12-22T18:06:05.000Z')
  const plaque = renderPlaque(target, nowMs)
  assert.doesNotMatch(plaque, /data-running="true"/)
  assert.match(plaque, /Финальная проверка не завершилась вовремя/)
  const modal = renderDetails(target, nowMs)
  assert.doesNotMatch(modal, /data-final-live="true"/)
  assert.match(modal, /Подробности финального гейта/)
  assert.match(modal, /Рассуждения финального гейта/)
  assert.match(modal, /Проверяю критерии и доказательства QA\./)
  assert.match(modal, /data-open-final-trace="true"/)
})

await test('pipeline: final stage is active and spinning while the final gate runs, and pending otherwise', () => {
  const stages = pipelineStageModels(state, runningRun(), t)
  const final = stages.find(stage => stage.kind === 'final')
  assert.ok(final !== undefined)
  assert.equal(final.state, 'active')
  assert.equal(final.icon, 'rotate')
  assert.equal(final.count, 'Финальный гейт: идёт проверка')
  const html = renderToStaticMarkup(createElement(BoardPipelineStrip, { stages, t }))
  assert.match(html, /orch-spin/)
  assert.match(html, /Финальный гейт: идёт проверка/)
  const idle = baseRun({ status: 'needs_human', events: [], eventSeq: 0 })
  const idleFinal = pipelineStageModels(state, idle, t).find(stage => stage.kind === 'final')
  assert.ok(idleFinal !== undefined)
  assert.notEqual(idleFinal.state, 'active')
})

await test('long live trace: modal renders the latest 16 records inline with a note; full count stays in the header', () => {
  const entries = Array.from({ length: 22 }, (_, index) => ({ id: 'review:teamlead:r1:' + String(index + 1), kind: 'reasoning' as const, at: '2026-12-22T18:00:' + String(index).padStart(2, '0') + '.000Z', stage: 'review' as const, roleId: 'teamlead', model: 'deepseek/teamlead', step: index + 1, text: 'Запись рассуждения ' + String(index + 1) }))
  const target = baseRun({
    events: [{ seq: 1, runId: 'run-live', at: '2026-12-22T18:00:00.000Z', type: 'run.final_review_started', message: 'Final gate' }],
    eventSeq: 1, finalReviewTrace: { entries },
  })
  const modal = renderDetails(target, Date.parse('2026-12-22T18:01:00.000Z'))
  assert.equal((modal.match(/class="orch-trace-entry"/g) ?? []).length, 16, 'inline list is capped at 16 entries')
  assert.match(modal, /Показаны последние 16 из 22 записей/)
  assert.match(modal, /записей: 22/)
  assert.match(modal, /Запись рассуждения 22/)
  assert.doesNotMatch(modal, /Запись рассуждения 1</, 'oldest entries are omitted from the inline list')
})

await test('silent final gate: stale trace shows a silence warning in plaque and modal; fresh trace does not', () => {
  const target = runningRun()
  const staleNow = Date.parse('2026-12-22T18:01:00.000Z')
  assert.equal(finalGateLiveView(target, staleNow).silenceMs, 57_000)
  const stalePlaque = renderPlaque(target, staleNow)
  assert.match(stalePlaque, /data-silent="true"/)
  assert.match(stalePlaque, /молчит 57 с \(последний шаг 3 · инструмент bash\)/)
  const staleModal = renderDetails(target, staleNow)
  assert.match(staleModal, /data-final-silent="true"/)
  assert.match(staleModal, /Нет новых событий 57 с \(последний шаг 3 · инструмент bash\)/)
  assert.match(staleModal, /таймаутом ревьюера/)
  const freshNow = Date.parse('2026-12-22T18:00:08.000Z')
  const freshPlaque = renderPlaque(target, freshNow)
  assert.doesNotMatch(freshPlaque, /data-silent="true"/)
  assert.match(freshPlaque, /Модель финального гейта проверяет результат/)
  assert.doesNotMatch(renderDetails(target, freshNow), /data-final-silent="true"/)
})
