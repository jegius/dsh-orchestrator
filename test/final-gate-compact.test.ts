/** Compact final-gate plaque: <=500-char plain brief, full details in a scrollable modal, whole-board scroll, plain-language prompt. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Review, Run, Task } from '../src/core/types.ts'
import { BoardView } from '../src/client/Board.tsx'
import { BoardFinalGate } from '../src/client/BoardFinalGate.tsx'
import { BoardFinalGateModal } from '../src/client/FinalGateModal.tsx'
import { finalGateView } from '../src/client/board-model.ts'
import { FINAL_GATE_BRIEF_MAX, finalGateBrief } from '../src/client/final-gate-brief.ts'
import { buildFinalReviewPrompt } from '../src/core/prompts.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import { BOARD_CSS } from '../src/client/styles/board.ts'
import { FINAL_GATE_CSS } from '../src/client/styles/final-gate.ts'
import { createTranslator } from '../src/client/strings.ts'
import type { FinalGateActions } from '../src/client/useFinalGateActions.ts'
import { buildInitialState } from '../preview/mock-data.ts'
import { codingRun } from './pr-test-helpers.ts'

const STAMP = '2026-12-20T00:00:00.000Z'
const t = createTranslator('ru')
const state = buildInitialState(1797790000000)
const actions: FinalGateActions = { pending: null, error: null, acceptFinal: () => Promise.resolve({ ok: true }), retryFinalGate: () => Promise.resolve({ ok: true }), approveMerge: () => Promise.resolve({ ok: true }), detectApproval: () => Promise.resolve({ ok: true }) }
function charLength(value: string): number {
  return Array.from(value, char => char).length
}

const LONG_SUMMARY = 'PASS. ' + Array.from({ length: 120 }, (_, index) => 'Подробное техническое объяснение шага ' + String(index) + ' с путями server/leetcode/solution.js и критериями AC-' + String(index) + '.').join(' ')

function doneTask(): Task {
  return {
    id: 't1', runId: 'run-final', key: 'impl-backend', title: 'Implement backend', description: '', roleId: 'backend-dev', stage: 'implementation', status: 'done', dependsOn: [],
    skillIds: [], acceptanceCriteria: ['c1'], writeScopes: [], review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: [] },
    attempts: 1, reviewRound: 1, reviews: [{ id: 'rv-1', taskId: 't1', round: 1, reviewerRoleId: 'reviewer', verdict: 'pass', summary: 'ok', findings: [], checks: [], criteria: [], source: 'dsh', createdAt: STAMP }],
    artifact: { summary: 'done', content: '# done' }, createdAt: STAMP, updatedAt: STAMP,
  }
}

function finalReview(overrides: Partial<Review> = {}): Review {
  return {
    id: 'final-1', taskId: 'run-final', round: 1, reviewerRoleId: 'teamlead', verdict: 'pass', summary: LONG_SUMMARY,
    findings: [], checks: [], criteria: [], source: 'dsh', createdAt: STAMP, ...overrides,
  }
}

function run(overrides: Partial<Run> = {}): Run {
  return {
    id: 'run-final', request: 'Ship it', mode: 'live', demo: false, status: 'completed', playbookId: 'fullstack',
    routing: { source: 'user', playbookId: 'fullstack', roleIds: ['teamlead', 'backend-dev', 'reviewer'], skillIds: [], reviewDepth: 'strict' },
    tasks: [doneTask()], finalReview: { required: true, reviewerRoleId: 'teamlead', skillIds: ['review-core'], maxRevisions: 1 },
    finalReviewRecord: finalReview(), finalReviewDecision: { outcome: 'pass', reasons: ['all criteria traced'], blockingFindingIds: [] },
    counters: { revisions: 0, tasksTotal: 1, tasksDone: 1 },
    limits: { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 },
    createdAt: STAMP, updatedAt: STAMP, revision: 1, eventSeq: 0, events: [], ...overrides,
  }
}

function briefOf(target: Run): string {
  return finalGateBrief(target, finalGateView(target), t)
}

function renderPlaque(target: Run): string {
  return renderToStaticMarkup(createElement(BoardFinalGate, { state, run: target, t, lang: 'ru', actions, onCancelRun: () => Promise.resolve(true) }))
}

function renderModal(target: Run): string {
  const gate = finalGateView(target)
  return renderToStaticMarkup(createElement(BoardFinalGateModal, { state, run: target, gate, t, lang: 'ru', actions, onCancelRun: () => Promise.resolve(true), onClose: () => undefined }))
}

await test('brief: verbose final summary is sanitized and cut to <= 500 characters at a word boundary, plain text only', () => {
  const target = run()
  const brief = briefOf(target)
  assert.ok(charLength(brief) <= FINAL_GATE_BRIEF_MAX, 'brief length ' + String(charLength(brief)))
  assert.ok(brief.endsWith('…'))
  assert.ok(!brief.includes('**') && !brief.includes('`'))
  const short = briefOf(run({ finalReviewRecord: finalReview({ summary: 'Готово: всё проверено, замечаний нет.' }) }))
  assert.equal(short, 'Готово: всё проверено, замечаний нет.')
})

await test('brief: accessible problem-first summaries for revise, human gate, merge failure, interruption and timeout', () => {
  const longFinding = 'AC-6/N2 остаётся частично выполненным: не описан измеримый способ проверки памяти; ' + 'детали '.repeat(80)
  const revise = run({
    status: 'needs_human',
    finalReviewRecord: finalReview({ verdict: 'revise', summary: 'Нужно исправить критерий.', findings: [{ id: 'f1', severity: 'major', category: 'requirements', title: longFinding, evidence: 'x', requiredFix: 'y' }] }),
    finalReviewDecision: { outcome: 'escalate', reasons: ['final reviewer requested changes'], blockingFindingIds: ['f1'] },
  })
  const reviseBrief = briefOf(revise)
  assert.match(reviseBrief, /^Нужно исправить: /)
  assert.ok(charLength(reviseBrief) <= FINAL_GATE_BRIEF_MAX)
  assert.ok(reviseBrief.endsWith('…'), 'long problem is clipped with an ellipsis')
  const pr = { id: 'PR-01', runId: 'run-final', taskId: 't1', taskKey: 'impl', roleId: 'backend-dev', stage: 'implementation', part: 1, parts: 1, title: 'Change', branch: 'b', baseBranch: 'main', baseCommit: 'a'.repeat(40), commit: 'b'.repeat(40), files: [], changedLines: 1, diff: '', summary: '', status: 'ready_for_merge' as const, createdAt: STAMP }
  const human = run({ status: 'needs_human', finalReviewRecord: finalReview({ verdict: 'pass', summary: 'ok' }), delivery: { humanGate: true, humanGateStatus: 'pending', prs: [pr], baseline: { eligible: true, root: '/repo', baseBranch: 'main', baseCommit: 'a'.repeat(40), dirty: [] } } })
  assert.match(briefOf(human), /Готово к вашей проверке: 1 небольших PR в ветку main/)
  const failed = run({ status: 'needs_human', delivery: { humanGate: true, humanGateStatus: 'merge_failed', mergeError: 'CONFLICT in src/orders.ts', prs: [] } })
  assert.match(briefOf(failed), /Не удалось смержить PR: CONFLICT in src\/orders\.ts/)
  const interrupted = run({ status: 'needs_human', statusReason: 'Run was interrupted by a host restart or unload; unresolved work is blocked for human review.' })
  delete interrupted.finalReviewRecord
  delete interrupted.finalReviewDecision
  assert.match(briefOf(interrupted), /Проверка была прервана перезапуском/)
  const timeout = run({ status: 'needs_human', statusReason: 'Final reviewer failed to produce a valid verdict: final reviewer failed: timeout after 360000ms during final review' })
  delete timeout.finalReviewRecord
  delete timeout.finalReviewDecision
  assert.match(briefOf(timeout), /Финальная проверка не завершилась вовремя/)
})

await test('plaque is compact (<=500 chars) while the modal contains the full verbose verdict, findings, criteria and close control', () => {
  const target = run()
  const plaque = renderPlaque(target)
  assert.match(plaque, /class="orch-final orch-final-compact"/)
  assert.match(plaque, /data-open-final-gate="true"/)
  assert.match(plaque, /aria-haspopup="dialog"/)
  assert.match(plaque, /Подробнее/)
  assert.doesNotMatch(plaque, /<details|<textarea/)
  const briefMatch = /class="orch-final-brief">([\s\S]*?)<\/(?:p|span)>/.exec(plaque)
  assert.ok(briefMatch !== null, 'plaque brief rendered')
  const brief = briefMatch[1] ?? ''
  assert.ok(charLength(brief) <= FINAL_GATE_BRIEF_MAX)
  assert.ok(!plaque.includes('Подробное техническое объяснение шага 119'), 'full verbose text is not in the plaque')
  const modal = renderModal(target)
  assert.match(modal, /role="dialog"/)
  assert.match(modal, /aria-modal="true"/)
  assert.match(modal, /Подробности финального гейта/)
  assert.match(modal, /aria-label="Закрыть"/)
  assert.match(modal, /data-final-plain="true"/)
  const modalPlain = /<p class="orch-final-plain" data-final-plain="true">([\s\S]*?)<\/p>/.exec(modal)
  assert.ok(modalPlain !== null, 'plain-language summary is rendered at the top of the modal')
  assert.ok(charLength(modalPlain[1] ?? '') <= FINAL_GATE_BRIEF_MAX)
  assert.ok(modal.includes('Подробное техническое объяснение шага 119'), 'full summary is available in the modal')
  assert.match(modal, /Критерии ревью|Проверки|Замечания/)
})

await test('board scroll: banner, final plaque and columns share one scrollable page; inspector stays outside the scroller', () => {
  const previewRun = state.runs.find(candidate => candidate.id === 'run-tz-bugfix-2c91')
  if (previewRun === undefined) throw new Error('missing preview run with final gate')
  const html = renderToStaticMarkup(createElement(BoardView, {
    state, run: previewRun, t, lang: 'ru', nowMs: 1797790000000, selectedTaskId: null, onSelectTask: () => undefined,
    onCancelRun: () => Promise.resolve(true), finalGate: actions, onOpenArtifacts: () => undefined,
    detailOpen: false, onCloseDetail: () => undefined, inspector: createElement('div', { 'data-testid': 'inspector' }, 'inspector'),
  }))
  assert.match(html, /class="orch-board-view"[\s\S]*class="orch-board-scroll"[\s\S]*class="orch-banner"[\s\S]*class="orch-final orch-final-compact"[\s\S]*class="orch-board"/)
  assert.match(html, /class="orch-board-scroll"[\s\S]*data-testid="inspector"/, 'inspector is rendered after the scroll page')
  assert.match(BOARD_CSS, /\.orch-board-scroll \{[^}]*overflow-y: auto;/)
  assert.match(BOARD_CSS, /\.orch-board-view\[data-detail="true"\] \.orch-board-scroll/)
  assert.match(FINAL_GATE_CSS, /\.orch-final-modal-body \{[^}]*overflow-y: auto;/)
  assert.match(FINAL_GATE_CSS, /\.orch-final-brief \{[^}]*overflow-wrap: anywhere;/)
})

await test('final-gate prompt requires a plain-language summary of at most 500 characters (details in findings/criteria/checks)', () => {
  const target = codingRun('/tmp', true)
  const teamlead = BUILTIN_ROLES.find(role => role.id === 'teamlead')
  if (teamlead === undefined) throw new Error('missing teamlead')
  const prompt = buildFinalReviewPrompt({ run: target, role: teamlead, skills: [] })
  assert.match(prompt, /Plain-language summary/)
  assert.match(prompt, /non-technical words/)
  assert.match(prompt, /at most 500 characters/)
  assert.match(prompt, /Keep file paths, IDs, criteria, checks and detailed evidence out of the summary/)
})
