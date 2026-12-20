/** Presentational final-gate card: summary, decision and final review body. */
import type { ReactElement } from 'react'
import type { OrchestratorState, Run } from '../core/types.ts'
import { FINAL_ICON, finalGateView } from './board-model.ts'
import { Icon } from './icons.tsx'
import type { Lang, Translate } from './strings.ts'
import { ReviewBody } from './ui.tsx'

export interface BoardFinalGateProps {
  state: OrchestratorState
  run: Run
  t: Translate
  lang: Lang
}

export function BoardFinalGate({ state, run, t, lang }: BoardFinalGateProps): ReactElement | null {
  const gate = finalGateView(run)
  if (gate.review === undefined && gate.decision === undefined) return null
  return (
    <details className="orch-final" data-state={gate.state}>
      <summary className="orch-final-summary">
        <span className="orch-final-icon"><Icon name={FINAL_ICON[gate.state]} size={13} /></span>
        <span className="orch-final-text">
          <span>{t(gate.summaryKey)}</span>
          <small title={gate.summary}>{gate.summary !== '' ? gate.summary : t('run.finalGatePendingHint')}</small>
        </span>
        <span className="orch-final-chevron"><Icon name="chevronRight" size={14} /></span>
      </summary>
      <div className="orch-final-body">
        {gate.decision !== undefined ? (
          <div className="orch-final-blockers">
            <div>
              <strong>{t('run.finalGateDecision')}:</strong>{' '}
              {gate.decision.reasons.length > 0 ? gate.decision.reasons.join(' ') : t(gate.summaryKey)}
            </div>
            {gate.decision.blockingFindingIds.length > 0 ? (
              <div>{t('run.finalGateBlocking', { n: gate.decision.blockingFindingIds.length })}</div>
            ) : null}
          </div>
        ) : null}
        {gate.review !== undefined ? <ReviewBody review={gate.review} state={state} t={t} lang={lang} showCriteria /> : null}
      </div>
    </details>
  )
}
