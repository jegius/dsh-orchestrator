/** Presentational acceptance-criteria trace with per-criterion review status. */
import type { ReactElement } from 'react'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'
import type { CriterionRowModel } from './task-detail-model.ts'

export interface TaskCriteriaSectionProps {
  rows: readonly CriterionRowModel[]
  hasReview: boolean
  t: Translate
}

export function TaskCriteriaSection({ rows, hasReview, t }: TaskCriteriaSectionProps): ReactElement {
  return (
    <section className="orch-section" aria-label={t('detail.criteria')}>
      <div className="orch-section-title">
        <Icon name="target" size={11} />
        {t('detail.criteria')}
        <span className="orch-section-note">{t('detail.criteriaHint')}</span>
      </div>
      {hasReview ? null : <div className="orch-hint">{t('detail.criteriaNoReview')}</div>}
      <ul className="orch-criteria">
        {rows.map(row => (
          <li className="orch-criterion" key={row.key} data-status={row.status}>
            <span className="orch-criterion-icon">
              <Icon name={row.icon} size={13} />
            </span>
            <div className="orch-criterion-body">
              <div className="orch-criterion-text">{row.criterion}</div>
              <div className="orch-criterion-meta">
                <span className="orch-pill orch-pill-xs" data-tone={row.tone}>{row.statusLabel}</span>
              </div>
              {row.evidence !== undefined ? (
                <div className="orch-criterion-evidence">{t('detail.criteriaEvidence')}: {row.evidence}</div>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
