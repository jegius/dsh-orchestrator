/** Compact final-gate plaque: verdict + <=500-char plain problem summary; full description and actions open in a modal. */
import { useState, type ReactElement } from 'react'
import type { OrchestratorState, Run } from '../core/types.ts'
import { FINAL_ICON, finalGateView, type FinalGateModel } from './board-model.ts'
import { finalGateBrief } from './final-gate-brief.ts'
import { BoardFinalGateModal } from './FinalGateModal.tsx'
import { Icon } from './icons.tsx'
import type { Lang, Translate } from './strings.ts'
import type { FinalGateActions } from './useFinalGateActions.ts'

export interface BoardFinalGateProps {
  state: OrchestratorState
  run: Run
  t: Translate
  lang: Lang
  actions: FinalGateActions
  onCancelRun: () => Promise<boolean>
}

/** Whether the final-gate card has anything to show for this run state. */
function gateVisible(gate: FinalGateModel): boolean {
  return gate.review !== undefined || gate.decision !== undefined || gate.manualReason !== undefined || gate.humanReviewNote !== undefined || gate.canAccept || gate.humanGate
}

export function BoardFinalGate({ state, run, t, lang, actions, onCancelRun }: BoardFinalGateProps): ReactElement | null {
  const gate = finalGateView(run)
  const [open, setOpen] = useState(false)
  if (!gateVisible(gate)) return null
  const brief = finalGateBrief(run, gate, t)
  const prLink = gate.humanGate ? gate.prs.map(pr => pr.reviewUrl).find(url => url !== undefined && /^https?:\/\//.test(url)) : undefined
  return (
    <>
      <section className="orch-final orch-final-compact" data-state={gate.state} aria-label={t('run.finalGate')}>
        <span className="orch-final-icon"><Icon name={FINAL_ICON[gate.state]} size={13} /></span>
        <div className="orch-final-plaque-text">
          <div className="orch-final-plaque-title">{t(gate.summaryKey)}</div>
          <p className="orch-final-brief">{brief}</p>
        </div>
        {prLink !== undefined ? (
          <a className="orch-btn orch-btn-secondary orch-btn-sm" href={prLink} target="_blank" rel="noopener noreferrer" data-open-pr="true">
            <Icon name="external" size={12} />{t('run.humanGateOpenPr')}
          </a>
        ) : null}
        <button
          type="button"
          className="orch-btn orch-btn-secondary orch-btn-sm orch-final-open"
          data-open-final-gate="true"
          aria-haspopup="dialog"
          onClick={() => { setOpen(true) }}
        >
          <Icon name="file" size={12} />{t('run.finalGateOpen')}
        </button>
      </section>
      {open ? (
        <BoardFinalGateModal
          state={state}
          run={run}
          gate={gate}
          t={t}
          lang={lang}
          actions={actions}
          onCancelRun={onCancelRun}
          onClose={() => { setOpen(false) }}
        />
      ) : null}
    </>
  )
}
