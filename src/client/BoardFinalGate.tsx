/** Final-gate card: gate decision/review, small-PR human gate, and human actions (approve & merge, manual accept, retry, cancel). */
import { useState, type ReactElement } from 'react'
import type { OrchestratorState, Run } from '../core/types.ts'
import { SMALL_PR_LIMITS, type PullRequest, type PullRequestStatus } from '../core/delivery.ts'
import { FINAL_ICON, finalGateReasonState, finalGateView, type FinalGateModel } from './board-model.ts'
import { Icon } from './icons.tsx'
import { formatDateTime } from './model.ts'
import type { Lang, StringKey, Translate } from './strings.ts'
import { CancelRunButton, ReviewBody } from './ui.tsx'
import type { FinalGateActions } from './useFinalGateActions.ts'

export interface BoardFinalGateProps {
  state: OrchestratorState
  run: Run
  t: Translate
  lang: Lang
  actions: FinalGateActions
  onCancelRun: () => Promise<boolean>
}

type PillTone = 'neutral' | 'info' | 'success' | 'warn' | 'danger'

const PR_STATUS_KEY: Record<PullRequestStatus, StringKey> = {
  open: 'run.prStatus.open',
  reviewed: 'run.prStatus.reviewed',
  tested: 'run.prStatus.tested',
  ready_for_merge: 'run.prStatus.ready_for_merge',
  merged: 'run.prStatus.merged',
  blocked: 'run.prStatus.blocked',
  merge_failed: 'run.prStatus.merge_failed',
}

const PR_STATUS_TONE: Record<PullRequestStatus, PillTone> = {
  open: 'info',
  reviewed: 'info',
  tested: 'info',
  ready_for_merge: 'success',
  merged: 'success',
  blocked: 'danger',
  merge_failed: 'danger',
}

function ManualNote({ reason, t }: { reason: string; t: Translate }): ReactElement {
  return (
    <div className="orch-final-manual" role="status">
      <Icon name="edit" size={13} />
      <div>
        <strong>{t('run.finalGateManual')}.</strong> {t('run.finalGateManualNote', { reason })}
      </div>
    </div>
  )
}

function HumanApprovalNote({ note, at, t, lang }: { note: string; at: string | undefined; t: Translate; lang: Lang }): ReactElement {
  return (
    <div className="orch-final-manual" role="status">
      <Icon name="check" size={13} />
      <div>
        <strong>{t('run.humanGateApproved')}.</strong> {t('run.humanGateApprovalNote', { reason: note })}
        {at !== undefined ? <span> · {formatDateTime(at, lang)}</span> : null}
      </div>
    </div>
  )
}

function MergeFailureNote({ gate, t }: { gate: FinalGateModel; t: Translate }): ReactElement | null {
  if (gate.humanGateStatus !== 'merge_failed') return null
  const error = gate.mergeError !== undefined && gate.mergeError !== '' ? gate.mergeError + ' ' : ''
  return (
    <div className="orch-note" data-tone="danger" role="alert">
      <Icon name="alert" size={13} />
      <span>
        <strong>{t('run.humanGateMergeFailedTitle')}.</strong> {error}{t('run.humanGateMergeFailedHint')}
      </span>
    </div>
  )
}

function PrItem({ pr, t }: { pr: PullRequest; t: Translate }): ReactElement {
  return (
    <div className="orch-note">
      <Icon name="gitBranch" size={13} />
      <div>
        <div>
          <span className="orch-pill orch-pill-xs" data-tone="neutral">{pr.id}</span>{' '}
          <span className="orch-pill orch-pill-xs" data-tone={PR_STATUS_TONE[pr.status]}>{t(PR_STATUS_KEY[pr.status])}</span>{' '}
          <strong>{pr.title}</strong>
        </div>
        <div className="orch-hint">
          {pr.branch} → {pr.baseBranch} · {t('run.humanGatePrMeta', { files: pr.files.length, maxFiles: SMALL_PR_LIMITS.maxFilesPerPr, lines: pr.changedLines })}
        </div>
        <div className="orch-scope-list">
          {pr.files.map(file => (
            <span className="orch-chip" key={file.path} title={file.path}>
              <Icon name="file" size={10} />
              {t('run.humanGatePrFile', { path: file.path, changed: file.changedLines })}
            </span>
          ))}
        </div>
        {pr.blockedReason !== undefined && pr.blockedReason !== '' ? (
          <div className="orch-error-text" role="status">
            <Icon name="alert" size={11} />
            <span>{t('run.humanGateBlockedPr', { reason: pr.blockedReason })}</span>
          </div>
        ) : null}
      </div>
    </div>
  )
}

function ResolveTasksHint({ run, gate, t }: { run: Run; gate: FinalGateModel; t: Translate }): ReactElement | null {
  if (run.status !== 'needs_human' || gate.canAccept || gate.humanGate) return null
  return (
    <div className="orch-final-hint"><Icon name="info" size={13} /><span>{t('run.finalGateResolveTasks')}</span></div>
  )
}

function DecisionBlockers({ gate, t }: { gate: FinalGateModel; t: Translate }): ReactElement | null {
  if (gate.decision === undefined) return null
  return (
    <div className="orch-final-blockers">
      <div>
        <strong>{t('run.finalGateDecision')}:</strong>{' '}
        {gate.decision.reasons.length > 0 ? gate.decision.reasons.join(' ') : t(gate.summaryKey)}
      </div>
      {gate.decision.blockingFindingIds.length > 0 ? <div>{t('run.finalGateBlocking', { n: gate.decision.blockingFindingIds.length })}</div> : null}
    </div>
  )
}

function DecisionButtons({ run, t, actions, canSubmit, onAccept, onCancelRun }: {
  run: Run
  t: Translate
  actions: FinalGateActions
  canSubmit: boolean
  onAccept: () => void
  onCancelRun: () => Promise<boolean>
}): ReactElement {
  const pending = actions.pending
  return (
    <div className="orch-final-action-row">
      <button type="button" className="orch-btn orch-btn-primary orch-btn-sm" onClick={onAccept} disabled={pending !== null || !canSubmit}>
        <Icon name={pending === 'accept' ? 'rotate' : 'check'} size={12} className={pending === 'accept' ? 'orch-spin' : undefined} />
        {pending === 'accept' ? t('run.finalGateAccepting') : t('run.finalGateAcceptConfirm')}
      </button>
      {run.finalReview.required ? (
        <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={() => { void actions.retryFinalGate() }} disabled={pending !== null}>
          <Icon name="rotate" size={12} className={pending === 'retry' ? 'orch-spin' : undefined} />
          {pending === 'retry' ? t('run.finalGateRetrying') : t('run.finalGateRetry')}
        </button>
      ) : null}
      <span className="orch-action-row-spacer" />
      <CancelRunButton run={run} t={t} onCancel={onCancelRun} variant="sm" />
    </div>
  )
}

/** Editable human decision: reason + accept/retry/cancel. */
function FinalGateDecision({ run, t, actions, onCancelRun }: { run: Run; t: Translate; actions: FinalGateActions; onCancelRun: () => Promise<boolean> }): ReactElement {
  const [reason, setReason] = useState('')
  const state = finalGateReasonState(reason)
  return (
    <div className="orch-final-actions">
      <div className="orch-final-actions-head"><Icon name="edit" size={12} />{t('run.finalGateHumanActions')}</div>
      <p className="orch-hint">{t('run.finalGateAcceptHint')}</p>
      {actions.error !== null ? (
        <div className="orch-note" data-tone="danger" role="alert"><Icon name="alert" size={13} /><span>{actions.error}</span></div>
      ) : null}
      <textarea
        className="orch-textarea orch-final-reason"
        value={reason}
        onChange={event => { setReason(event.target.value) }}
        placeholder={t('run.finalGateAcceptPlaceholder')}
        aria-label={t('run.finalGateAcceptPlaceholder')}
        aria-invalid={state.tooShort ? 'true' : undefined}
        rows={3}
        disabled={actions.pending !== null}
      />
      {state.tooShort ? <div className="orch-error-text" role="alert">{t('run.finalGateAcceptRequired')}</div> : null}
      <DecisionButtons run={run} t={t} actions={actions} canSubmit={state.canSubmit} onAccept={() => { void actions.acceptFinal(reason.trim()) }} onCancelRun={onCancelRun} />
    </div>
  )
}

/** Small-PR human gate: PR list, review note and approve & merge action. */
function HumanGatePanel({ run, gate, t, actions, onCancelRun }: {
  run: Run
  gate: FinalGateModel
  t: Translate
  actions: FinalGateActions
  onCancelRun: () => Promise<boolean>
}): ReactElement {
  const [reason, setReason] = useState('')
  const state = finalGateReasonState(reason)
  const pending = actions.pending
  return (
    <div className="orch-final-actions">
      <div className="orch-final-actions-head"><Icon name="shield" size={12} />{t('run.humanGateTitle')}</div>
      <p className="orch-hint">{t('run.humanGateHint')}</p>
      <span className="orch-hint">{t('run.humanGateLimits', { files: SMALL_PR_LIMITS.maxFilesPerPr, lines: SMALL_PR_LIMITS.maxChangedLinesPerFile })}</span>
      <MergeFailureNote gate={gate} t={t} />
      {actions.error !== null ? (
        <div className="orch-note" data-tone="danger" role="alert"><Icon name="alert" size={13} /><span>{actions.error}</span></div>
      ) : null}
      <div className="orch-final-blockers">
        {gate.prs.map(pr => <PrItem key={pr.id} pr={pr} t={t} />)}
      </div>
      <textarea
        className="orch-textarea orch-final-reason"
        value={reason}
        onChange={event => { setReason(event.target.value) }}
        placeholder={t('run.humanGateReasonPlaceholder')}
        aria-label={t('run.humanGateReasonPlaceholder')}
        aria-invalid={state.tooShort ? 'true' : undefined}
        rows={3}
        disabled={pending !== null}
      />
      {state.tooShort ? <div className="orch-error-text" role="alert">{t('run.humanGateReasonRequired')}</div> : null}
      <div className="orch-final-action-row">
        <button
          type="button"
          className="orch-btn orch-btn-primary orch-btn-sm"
          onClick={() => { void actions.approveMerge(reason.trim()) }}
          disabled={pending !== null || !state.canSubmit}
        >
          <Icon name={pending === 'approve' ? 'rotate' : 'check'} size={12} className={pending === 'approve' ? 'orch-spin' : undefined} />
          {pending === 'approve' ? t('run.humanGateApproving') : t('run.humanGateApprove')}
        </button>
        <span className="orch-action-row-spacer" />
        <CancelRunButton run={run} t={t} onCancel={onCancelRun} variant="sm" />
      </div>
    </div>
  )
}

function FinalGateBody({ state, run, gate, t, lang, actions, onCancelRun }: {
  state: OrchestratorState
  run: Run
  gate: FinalGateModel
  t: Translate
  lang: Lang
  actions: FinalGateActions
  onCancelRun: () => Promise<boolean>
}): ReactElement {
  return (
    <div className="orch-final-body">
      {gate.manualReason !== undefined ? <ManualNote reason={gate.manualReason} t={t} /> : null}
      {gate.humanReviewNote !== undefined ? <HumanApprovalNote note={gate.humanReviewNote} at={gate.humanReviewedAt} t={t} lang={lang} /> : null}
      {gate.humanGate ? <HumanGatePanel key={run.id} run={run} gate={gate} t={t} actions={actions} onCancelRun={onCancelRun} /> : null}
      <DecisionBlockers gate={gate} t={t} />
      {gate.canAccept ? <FinalGateDecision run={run} t={t} actions={actions} onCancelRun={onCancelRun} /> : null}
      <ResolveTasksHint run={run} gate={gate} t={t} />
      {gate.review !== undefined ? <ReviewBody review={gate.review} state={state} t={t} lang={lang} showCriteria /> : null}
    </div>
  )
}

/** Whether the final-gate card has anything to show for this run state. */
function gateVisible(gate: FinalGateModel): boolean {
  return gate.review !== undefined || gate.decision !== undefined || gate.manualReason !== undefined || gate.humanReviewNote !== undefined || gate.canAccept || gate.humanGate
}

/** Expand the card by default when a human action or override note is present. */
function gateExpanded(gate: FinalGateModel): boolean {
  return gate.canAccept || gate.manualReason !== undefined || gate.humanGate || gate.humanReviewNote !== undefined
}

export function BoardFinalGate({ state, run, t, lang, actions, onCancelRun }: BoardFinalGateProps): ReactElement | null {
  const gate = finalGateView(run)
  if (!gateVisible(gate)) return null
  return (
    <details className="orch-final" data-state={gate.state} open={gateExpanded(gate) ? true : undefined}>
      <summary className="orch-final-summary">
        <span className="orch-final-icon"><Icon name={FINAL_ICON[gate.state]} size={13} /></span>
        <span className="orch-final-text">
          <span>{t(gate.summaryKey)}</span>
          <small title={gate.summary}>{gate.summary !== '' ? gate.summary : t('run.finalGatePendingHint')}</small>
        </span>
        <span className="orch-final-chevron"><Icon name="chevronRight" size={14} /></span>
      </summary>
      <FinalGateBody state={state} run={run} gate={gate} t={t} lang={lang} actions={actions} onCancelRun={onCancelRun} />
    </details>
  )
}
