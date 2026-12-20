/** Presentational review sections: latest review with verdict/criteria plus earlier-round history. */
import type { ReactElement } from 'react'
import type { OrchestratorState, Task } from '../core/types.ts'
import { Icon } from './icons.tsx'
import type { Lang, Translate } from './strings.ts'
import type { TaskDetailView } from './task-detail-model.ts'
import { ReviewBody, VerdictPill } from './ui.tsx'

export interface TaskLatestReviewSectionProps {
  view: TaskDetailView
  state: OrchestratorState
  t: Translate
  lang: Lang
}

export function TaskLatestReviewSection({ view, state, t, lang }: TaskLatestReviewSectionProps): ReactElement {
  return (
    <section className="orch-section" aria-label={t('detail.latestReview')}>
      <div className="orch-section-title">
        <Icon name="shield" size={11} />
        {t('detail.latestReview')}
        {view.review !== undefined ? <span className="orch-count-pill">{t('detail.reviewRound', { n: view.review.round })}</span> : null}
      </div>
      {view.rounds.inReview ? (
        <div className="orch-review-inprogress" role="status">
          <Icon name="eye" size={13} />
          <span>{t('detail.reviewInProgress', { n: view.rounds.currentRound })}</span>
        </div>
      ) : null}
      {view.review !== undefined ? (
        <ReviewBody review={view.review} state={state} t={t} lang={lang} showCriteria={false} />
      ) : (
        <div className="orch-review-empty">
          <strong>{t('detail.noReviewTitle')}</strong>
          <span>{t('detail.noReviewBody')}</span>
        </div>
      )}
    </section>
  )
}

export interface TaskReviewHistorySectionProps {
  task: Task
  view: TaskDetailView
  state: OrchestratorState
  t: Translate
  lang: Lang
  historyOpen: boolean
  onToggleHistory: () => void
}

export function TaskReviewHistorySection(props: TaskReviewHistorySectionProps): ReactElement {
  const { task, view, state, t, lang, historyOpen, onToggleHistory } = props
  return (
    <section className="orch-section" aria-label={t('detail.reviewHistory')}>
      <div className="orch-section-title">
        <Icon name="activity" size={11} />
        {t('detail.reviewHistory')}
        <span className="orch-count-pill">{task.reviews.length}</span>
      </div>
      {view.earlier.length === 0 ? (
        <div className="orch-detail-empty">
          {view.review !== undefined ? t('detail.reviewHistoryFirst') : t('detail.reviewHistoryEmpty')}
        </div>
      ) : (
        <>
          <button
            type="button"
            className="orch-toggle-link orch-history-show"
            onClick={onToggleHistory}
            aria-expanded={historyOpen}
          >
            <Icon name={historyOpen ? 'chevronDown' : 'chevronRight'} size={11} />
            {historyOpen ? t('detail.reviewHistoryHide') : t('detail.reviewHistoryShow', { n: view.earlier.length })}
          </button>
          {historyOpen ? (
            <div className="orch-history">
              {view.earlier.map(entry => (
                <details className="orch-history-item" key={entry.id}>
                  <summary>
                    <span className="orch-pill orch-pill-xs" data-tone="neutral">R{entry.round}</span>
                    <VerdictPill review={entry} t={t} small />
                    <span className="orch-history-summary-text">{entry.summary}</span>
                    <Icon name="chevronRight" size={11} />
                  </summary>
                  <div className="orch-history-body">
                    <ReviewBody review={entry} state={state} t={t} lang={lang} showCriteria />
                  </div>
                </details>
              ))}
            </div>
          ) : null}
        </>
      )}
    </section>
  )
}
