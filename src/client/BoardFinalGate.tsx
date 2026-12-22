/** Compact final-gate plaque: clickable verdict/progress summary; full description, live reasoning and actions open in a modal. */
import { useState, type ReactElement } from 'react'
import type { OrchestratorState, Run } from '../core/types.ts'
import { FINAL_ICON, finalGateView, type FinalGateModel } from './board-model.ts'
import { finalGateLiveView, finalGatePhase } from './final-gate-live.ts'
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
  nowMs?: number
}

/** Whether the final-gate card has anything to show for this run state (verdict/actions, human gate or live review). */
function gateVisible(run: Run, gate: FinalGateModel): boolean {
  return finalGatePhase(run) !== 'idle' || gate.review !== undefined || gate.decision !== undefined || gate.manualReason !== undefined || gate.humanReviewNote !== undefined || gate.canAccept || gate.humanGate
}

function reviewLinkOf(gate: FinalGateModel): string | undefined {
  if (!gate.humanGate) return undefined
  return gate.prs.map(pr => pr.reviewUrl).find(url => url !== undefined && /^https?:\/\//.test(url))
}

function plaqueTitle(phase: ReturnType<typeof finalGatePhase>, gate: FinalGateModel, t: Translate): string {
  if (phase === 'idle') return t(gate.summaryKey)
  return t(phase === 'running' ? 'run.finalGateRunning' : 'run.finalGatePreparing')
}

function PlaqueTrigger({ active, state, title, brief, onOpen }: { active: boolean; state: FinalGateModel['state']; title: string; brief: string; onOpen: () => void }): ReactElement {
  return (
    <button type="button" className="orch-final-plaque-trigger" data-open-final-gate="true" aria-haspopup="dialog" onClick={onOpen}>
      <span className="orch-final-icon"><Icon name={active ? 'rotate' : FINAL_ICON[state]} size={13} className={active ? 'orch-spin' : undefined} /></span>
      <span className="orch-final-plaque-text">
        <span className="orch-final-plaque-title">{title}</span>
        <span className="orch-final-brief">{brief}</span>
      </span>
    </button>
  )
}

function PlaqueOpenButton({ active, t, onOpen }: { active: boolean; t: Translate; onOpen: () => void }): ReactElement {
  return (
    <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm orch-final-open" data-open-final-gate="true" aria-haspopup="dialog" onClick={onOpen}>
      <Icon name={active ? 'activity' : 'file'} size={12} />{active ? t('run.finalGateOpenRunning') : t('run.finalGateOpen')}
    </button>
  )
}

export function BoardFinalGate({ state, run, t, lang, actions, onCancelRun, nowMs }: BoardFinalGateProps): ReactElement | null {
  const gate = finalGateView(run)
  const [open, setOpen] = useState(false)
  if (!gateVisible(run, gate)) return null
  const phase = finalGatePhase(run)
  const active = phase !== 'idle'
  const title = plaqueTitle(phase, gate, t)
  const live = finalGateLiveView(run, nowMs)
  const brief = finalGateBrief(run, gate, t, nowMs)
  const silent = phase === 'running' && live.silenceMs !== undefined && live.silenceMs >= 20_000
  const prLink = reviewLinkOf(gate)
  return (
    <>
      <section className="orch-final orch-final-compact" data-state={gate.state} data-running={active ? 'true' : undefined} data-silent={silent ? 'true' : undefined} aria-label={t('run.finalGate')} aria-busy={active ? 'true' : undefined}>
        <PlaqueTrigger active={active} state={gate.state} title={title} brief={brief} onOpen={() => { setOpen(true) }} />
        {prLink !== undefined ? (
          <a className="orch-btn orch-btn-secondary orch-btn-sm" href={prLink} target="_blank" rel="noopener noreferrer" data-open-pr="true">
            <Icon name="external" size={12} />{t('run.humanGateOpenPr')}
          </a>
        ) : null}
        <PlaqueOpenButton active={active} t={t} onOpen={() => { setOpen(true) }} />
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
          {...(nowMs !== undefined ? { nowMs } : {})}
        />
      ) : null}
    </>
  )
}
