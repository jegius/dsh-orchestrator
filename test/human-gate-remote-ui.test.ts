/** SSR checks for human-gate remote PR review links, approval detection button/hints and compact plaque links. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { PullRequest, RunDelivery } from '../src/core/delivery.ts'
import type { Run, Task } from '../src/core/types.ts'
import { BoardFinalGate } from '../src/client/BoardFinalGate.tsx'
import { BoardFinalGateModal } from '../src/client/FinalGateModal.tsx'
import { finalGateView } from '../src/client/board-model.ts'
import { pendingApprovalRun } from '../src/client/model/pr-approval.ts'
import type { FinalGateActions } from '../src/client/useFinalGateActions.ts'
import { createTranslator } from '../src/client/strings.ts'
import { buildInitialState } from '../preview/mock-data.ts'

const STAMP = '2026-12-20T00:00:00.000Z'
const t = createTranslator('ru')
const state = buildInitialState(1797790000000)
const actions: FinalGateActions = {
  pending: null, error: null,
  acceptFinal: () => Promise.resolve({ ok: true }), retryFinalGate: () => Promise.resolve({ ok: true }),
  approveMerge: () => Promise.resolve({ ok: true }), detectApproval: () => Promise.resolve({ ok: true }),
}

function doneTask(): Task {
  return {
    id: 't1', runId: 'run-final', key: 'impl-t1', title: 'Task t1', description: '', roleId: 'backend-dev', stage: 'implementation', status: 'done', dependsOn: [],
    skillIds: [], acceptanceCriteria: ['c1'], writeScopes: [], review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: [] },
    attempts: 1, reviewRound: 1, reviews: [{ id: 'rv-1', taskId: 't1', round: 1, reviewerRoleId: 'reviewer', verdict: 'pass', summary: 'ok', findings: [], checks: [], criteria: [], source: 'dsh', createdAt: STAMP }],
    artifact: { summary: 'done', content: '# done' }, createdAt: STAMP, updatedAt: STAMP,
  }
}

function pr(overrides: Partial<PullRequest> = {}): PullRequest {
  return {
    id: 'PR-01', runId: 'run-final', taskId: 't1', taskKey: 'impl-t1', roleId: 'backend-dev', stage: 'implementation', part: 1, parts: 1,
    title: 'Add orders export endpoint', branch: 'orchestrator/final/impl-t1-p1', baseBranch: 'main', baseCommit: 'a'.repeat(40), commit: 'b'.repeat(40),
    files: [{ path: 'src/orders.ts', status: 'modified', additions: 30, deletions: 5, changedLines: 35, totalLines: 120 }],
    changedLines: 35, diff: 'diff --git a/src/orders.ts b/src/orders.ts', summary: 'Adds export', status: 'ready_for_merge', createdAt: STAMP, ...overrides,
  }
}

function delivery(overrides: Partial<RunDelivery> = {}): RunDelivery {
  return {
    humanGate: true,
    baseline: { eligible: true, root: '/repo', baseBranch: 'main', baseCommit: 'a'.repeat(40), dirty: [] },
    prs: [pr()],
    humanGateStatus: 'pending',
    ...overrides,
  }
}

function passedRun(overrides: Partial<Run> = {}): Run {
  return {
    id: 'run-final', request: 'Ship it', mode: 'live', demo: false, status: 'needs_human', playbookId: 'fullstack',
    routing: { source: 'user', playbookId: 'fullstack', roleIds: ['teamlead', 'backend-dev', 'reviewer'], skillIds: [], reviewDepth: 'strict' },
    tasks: [doneTask()], finalReview: { required: true, reviewerRoleId: 'teamlead', skillIds: ['review-core'], maxRevisions: 1 },
    finalReviewRecord: { id: 'final-1', taskId: 'run-final', round: 1, reviewerRoleId: 'teamlead', verdict: 'pass', summary: 'Финальный гейт пройден', findings: [], checks: [], criteria: [], source: 'dsh', createdAt: STAMP },
    finalReviewDecision: { outcome: 'pass', reasons: ['final gate passed'], blockingFindingIds: [] },
    counters: { revisions: 0, tasksTotal: 1, tasksDone: 1 },
    limits: { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 },
    createdAt: STAMP, updatedAt: STAMP, revision: 1, eventSeq: 0, events: [],
    delivery: delivery(),
    ...overrides,
  }
}

function renderPlaque(target: Run): string {
  return renderToStaticMarkup(createElement(BoardFinalGate, { state, run: target, t, lang: 'ru', actions, onCancelRun: () => Promise.resolve(true) }))
}

function renderDetails(target: Run): string {
  return renderToStaticMarkup(createElement(BoardFinalGateModal, { state, run: target, gate: finalGateView(target), t, lang: 'ru', actions, onCancelRun: () => Promise.resolve(true), onClose: () => undefined }))
}

await test('human gate remote review: open-PR button/link, awaiting/approved/changes hints and Check approval button', () => {
  const pendingGateRun = passedRun({ delivery: delivery({ prs: [pr({ reviewUrl: 'https://github.com/acme/app/pull/12', remoteNumber: 12, remoteProvider: 'github', reviewState: 'pending' })] }) })
  const html = renderDetails(pendingGateRun)
  assert.match(html, /Открыть PR для ревью/)
  assert.match(html, /href="https:\/\/github\.com\/acme\/app\/pull\/12"/)
  assert.match(html, /target="_blank"/)
  assert.match(html, /rel="noopener noreferrer"/)
  assert.match(html, /data-pr-link="PR-01"/)
  assert.match(html, /PR #12/)
  assert.match(html, /Ожидает одобрения на GitHub/)
  assert.match(html, /data-pr-approval="pending"/)
  assert.match(html, /data-detect-approval="true"/)
  assert.match(html, /Проверить апрув/)
  assert.match(html, /Одобрите PR на GitHub/)
  assert.match(html, /Подтвердить и смержить PR/)
  const plaque = renderPlaque(pendingGateRun)
  assert.match(plaque, /data-open-pr="true"/)
  assert.match(plaque, /href="https:\/\/github\.com\/acme\/app\/pull\/12"/)
  assert.match(plaque, /Открыть PR для ревью/)

  const approvedRun = passedRun({ delivery: delivery({ prs: [pr({ reviewUrl: 'https://github.com/acme/app/pull/12', remoteNumber: 12, remoteProvider: 'github', reviewState: 'approved', approvedBy: ['alice', 'bob'] })] }) })
  const approvedHtml = renderDetails(approvedRun)
  assert.match(approvedHtml, /Одобрено на GitHub: @alice, @bob/)
  assert.match(approvedHtml, /data-pr-approval="approved"/)
  assert.match(approvedHtml, /data-detect-approval="true"/, 'approval check remains available while the gate waits for all PRs')

  const changesRun = passedRun({ delivery: delivery({ prs: [pr({ reviewUrl: 'https://github.com/acme/app/pull/12', remoteNumber: 12, remoteProvider: 'github', reviewState: 'changes_requested' })] }) })
  assert.match(renderDetails(changesRun), /На GitHub запрошены изменения/)
})

await test('human gate remote review: compare fallback, unavailable hint, and no remote controls without detection data', () => {
  const fallbackRun = passedRun({ delivery: delivery({ prs: [pr({ reviewUrl: 'https://github.com/acme/app/compare/main...orchestrator/final/impl-t1-p1?expand=1', remoteProvider: 'github', remoteError: 'no GitHub token (set GITHUB_TOKEN/GH_TOKEN or login with gh)' })] }) })
  const fallbackHtml = renderDetails(fallbackRun)
  assert.match(fallbackHtml, /Открыть страницу PR на GitHub/)
  assert.match(fallbackHtml, /Детект апрува недоступен: no GitHub token/)
  assert.match(fallbackHtml, /data-pr-approval="none"/)
  assert.doesNotMatch(fallbackHtml, /data-detect-approval="true"/, 'no remote PR number -> no approval detection button')
  assert.match(fallbackHtml, /Подтвердить и смержить PR/)

  const localRun = passedRun({ delivery: delivery() })
  const localHtml = renderDetails(localRun)
  assert.doesNotMatch(localHtml, /data-pr-link=/)
  assert.doesNotMatch(localHtml, /data-detect-approval="true"/)
  assert.doesNotMatch(localHtml, /data-detect-hint=/)
  assert.doesNotMatch(localHtml, /data-pr-approval=/)
  assert.match(localHtml, /Подтвердить и смержить PR/)
})

await test('watcher selector: auto-detect only pending human gates with a remote PR (not fallback-only or completed runs)', () => {
  const remotePending = passedRun({ delivery: delivery({ prs: [pr({ reviewUrl: 'https://github.com/acme/app/pull/12', remoteNumber: 12, reviewState: 'pending' })] }) })
  assert.equal(pendingApprovalRun({ ...state, runs: [remotePending] })?.id, 'run-final')
  const fallbackOnly = passedRun({ delivery: delivery({ prs: [pr({ reviewUrl: 'https://github.com/acme/app/compare/main...x?expand=1', remoteError: 'no token' })] }) })
  assert.equal(pendingApprovalRun({ ...state, runs: [fallbackOnly] }), undefined)
  const unavailable = passedRun({ delivery: delivery({ prs: [pr({ reviewUrl: 'https://github.com/acme/app/pull/12', remoteNumber: 12, reviewState: 'unavailable' })] }) })
  assert.equal(pendingApprovalRun({ ...state, runs: [unavailable] }), undefined)
  const completed = passedRun({ status: 'completed', delivery: delivery({ humanGateStatus: 'approved', prs: [pr({ remoteNumber: 12, reviewState: 'approved' })] }) })
  assert.equal(pendingApprovalRun({ ...state, runs: [completed] }), undefined)
})
