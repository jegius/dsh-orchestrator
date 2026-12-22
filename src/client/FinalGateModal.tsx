/** Final-gate details modal: full verdict, findings/checks/criteria, PR human gate and human actions (accept/retry/approve/cancel). */
import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { OrchestratorState, Run } from '../core/types.ts'
import { AgentTraceModal } from './AgentTraceModal.tsx'
import { FINAL_ICON, finalGateReasonState, type FinalGateModel } from './board-model.ts'
import { finalGateBrief } from './final-gate-brief.ts'
import { finalGateLiveView, finalGatePhase, finalGateRoleLabel, finalGateTraceCopy } from './final-gate-live.ts'
import { FinalGateLivePanel, FinalGateTraceSection } from './FinalGateTrace.tsx'
import { useDialogFocus } from './dialog.ts'
import { Icon } from './icons.tsx'
import { formatDateTime } from './model.ts'
import type { Lang, Translate } from './strings.ts'
import { HumanGatePanel } from './HumanGatePanel.tsx'
import { CancelRunButton, ReviewBody } from './ui.tsx'
import type { FinalGateActions } from './useFinalGateActions.ts'

export interface BoardFinalGateModalProps {
  state: OrchestratorState
  run: Run
  gate: FinalGateModel
  t: Translate
  lang: Lang
  actions: FinalGateActions
  onCancelRun: () => Promise<boolean>
  onClose: () => void
  nowMs?: number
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

function FinalGateBody({ state, run, gate, t, lang, actions, onCancelRun, nowMs, onOpenTrace }: {
  state: OrchestratorState
  run: Run
  gate: FinalGateModel
  t: Translate
  lang: Lang
  actions: FinalGateActions
  onCancelRun: () => Promise<boolean>
  nowMs?: number
  onOpenTrace: () => void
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
      <FinalGateTraceSection state={state} run={run} t={t} lang={lang} {...(nowMs !== undefined ? { nowMs } : {})} onOpenTrace={onOpenTrace} />
    </div>
  )
}

function ModalHeader({ active, phase, gate, t, onClose }: { active: boolean; phase: ReturnType<typeof finalGatePhase>; gate: FinalGateModel; t: Translate; onClose: () => void }): ReactElement {
  const title = active ? t(phase === 'running' ? 'run.finalGateRunningTitle' : 'run.finalGatePreparing') : t('run.finalGateModalTitle')
  const sub = active ? t(phase === 'running' ? 'run.finalGateRunningSub' : 'run.finalGateLivePreparing') : t(gate.summaryKey)
  return (
    <div className="orch-modal-head">
      <span className="orch-settings-icon"><Icon name={active ? 'rotate' : FINAL_ICON[gate.state]} size={15} className={active ? 'orch-spin' : undefined} /></span>
      <div className="orch-modal-head-text">
        <h2 className="orch-modal-title" id="orch-final-modal-title">{title}</h2>
        <p className="orch-modal-sub">{sub}</p>
      </div>
      <button type="button" className="orch-icon-btn" onClick={onClose} aria-label={t('run.finalGateClose')} title={t('run.finalGateClose')} data-autofocus>
        <Icon name="x" size={14} />
      </button>
    </div>
  )
}

function ModalContent({ active, state, run, gate, t, lang, actions, onCancelRun, now, onOpenTrace }: {
  active: boolean
  state: OrchestratorState
  run: Run
  gate: FinalGateModel
  t: Translate
  lang: Lang
  actions: FinalGateActions
  onCancelRun: () => Promise<boolean>
  now: number | undefined
  onOpenTrace: () => void
}): ReactElement {
  return (
    <>
      <p className="orch-final-plain" data-final-plain="true">{finalGateBrief(run, gate, t, now)}</p>
      {active ? (
        <FinalGateLivePanel state={state} run={run} t={t} lang={lang} {...(now !== undefined ? { nowMs: now } : {})} onCancelRun={onCancelRun} onOpenTrace={onOpenTrace} />
      ) : (
        <FinalGateBody state={state} run={run} gate={gate} t={t} lang={lang} actions={actions} onCancelRun={onCancelRun} {...(now !== undefined ? { nowMs: now } : {})} onOpenTrace={onOpenTrace} />
      )}
    </>
  )
}

/** Full final-gate description, live reasoning, human actions and trace browser in an accessible modal. */
export function BoardFinalGateModal({ state, run, gate, t, lang, actions, onCancelRun, onClose, nowMs }: BoardFinalGateModalProps): ReactElement {
  const modalRef = useRef<HTMLDivElement | null>(null)
  const [traceOpen, setTraceOpen] = useState(false)
  const phase = finalGatePhase(run)
  const active = phase !== 'idle'
  const live = finalGateLiveView(run, nowMs)
  const role = finalGateRoleLabel(state, live.roleId)
  const traceCopy = finalGateTraceCopy(lang, t, role)
  const traceTask = { key: 'final-gate', title: t('run.finalGateTraceModalSubtitle', { role }) }
  useDialogFocus(modalRef)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => { window.removeEventListener('keydown', onKeyDown, true) }
  }, [onClose])
  const openTrace = (): void => { setTraceOpen(true) }
  return (
    <>
      <div className="orch-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
        <div className="orch-modal orch-final-modal" role="dialog" aria-modal="true" aria-labelledby="orch-final-modal-title" data-final-running={active ? 'true' : undefined} ref={modalRef}>
          <ModalHeader active={active} phase={phase} gate={gate} t={t} onClose={onClose} />
          <div className="orch-final-modal-body">
            <ModalContent active={active} state={state} run={run} gate={gate} t={t} lang={lang} actions={actions} onCancelRun={onCancelRun} now={nowMs} onOpenTrace={openTrace} />
          </div>
        </div>
      </div>
      {traceOpen ? <AgentTraceModal task={traceTask} trace={run.finalReviewTrace} copy={traceCopy} onClose={() => { setTraceOpen(false) }} /> : null}
    </>
  )
}
