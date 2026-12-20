/** Presentational inspector header: key, role, stage, status, round and attempts. */
import type { ReactElement } from 'react'
import type { Task } from '../core/types.ts'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'
import type { TaskDetailView } from './task-detail-model.ts'
import { RoleLabel, StatusPill, VerdictPill } from './ui.tsx'

export interface TaskDetailHeaderProps {
  task: Task
  view: TaskDetailView
  t: Translate
  onClose: () => void
}

export function TaskDetailHeader({ task, view, t, onClose }: TaskDetailHeaderProps): ReactElement {
  return (
    <div className="orch-insp-head">
      <div className="orch-insp-top">
        <span className="orch-card-key" title={task.key}>{task.key}</span>
        <RoleLabel role={view.role} />
        <span className="orch-chip">{view.stageText}</span>
        <button
          type="button"
          className="orch-insp-close"
          onClick={onClose}
          aria-label={t('detail.close')}
          title={t('detail.close')}
          data-autofocus
        >
          <Icon name="x" size={15} />
        </button>
      </div>
      <h2 className="orch-insp-title">{task.title}</h2>
      <div className="orch-insp-sub">
        <StatusPill status={task.status} t={t} small />
        {view.review !== undefined ? <VerdictPill review={view.review} t={t} small /> : null}
        {view.rounds.inReview ? (
          <span className="orch-pill orch-pill-xs" data-tone="accent" data-pulse="true">
            <span className="orch-pill-dot" aria-hidden="true" />
            {t('card.reviewInProgress', { n: view.rounds.currentRound })}
          </span>
        ) : null}
        <span className="orch-chip">
          <Icon name="rotate" size={10} />
          {t('card.attempts', { n: task.attempts })}
        </span>
      </div>
    </div>
  )
}
