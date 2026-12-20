/** Final-gate card: gate decision/review plus human actions (manual accept, retry, cancel). */
import { useState, type ReactElement } from 'react'
import type { OrchestratorState, Run } from '../core/types.ts'
import { FINAL_ICON, finalGateReasonState, finalGateView, type FinalGateModel } from './board-model.ts'
import { Icon } from './icons.tsx'
import type { Lang, Translate } from './strings.ts'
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
      <DecisionBlockers gate={gate} t={t} />
      {gate.canAccept ? <FinalGateDecision run={run} t={t} actions={actions} onCancelRun={onCancelRun} /> : null}
      {run.status === 'needs_human' && !gate.canAccept ? (
        <div className="orch-final-hint"><Icon name="info" size={13} /><span>{t('run.finalGateResolveTasks')}</span></div>
      ) : null}
      {gate.review !== undefined ? <ReviewBody review={gate.review} state={state} t={t} lang={lang} showCriteria /> : null}
    </div>
  )
}

export function BoardFinalGate({ state, run, t, lang, actions, onCancelRun }: BoardFinalGateProps): ReactElement | null {
  const gate = finalGateView(run)
  const hidden = gate.review === undefined && gate.decision === undefined && gate.manualReason === undefined && !gate.canAccept
  if (hidden) return null
  const expanded = gate.canAccept || gate.manualReason !== undefined
  return (
    <details className="orch-final" data-state={gate.state} open={expanded ? true : undefined}>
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
