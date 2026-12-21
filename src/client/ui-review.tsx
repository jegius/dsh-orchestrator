/** Review-body primitives: findings, checks, criteria trace and the full review block. */
import type { ReactElement } from 'react'
import type { Finding, Review, ReviewCheck, ReviewCriterion } from '../core/types.ts'
import { Icon } from './icons.tsx'
import {
  checkStatusKey,
  confidencePercent,
  countFindings,
  criterionStatusKey,
  formatDateTime,
  reviewSourceKey,
  roleView,
  sortFindings,
  type RoleView,
} from './model.ts'
import type { Lang, Translate } from './strings.ts'
import { checkIcon as listCheckIcon, criterionIcon as traceCriterionIcon } from './ui-review-icons.ts'
import { RoleLabel, SeverityPill, VerdictPill } from './ui-pills.tsx'
import type { OrchestratorState } from '../core/types.ts'

/** Findings list: severity, category, title, evidence, requiredFix. */
export function FindingList({ findings, t, emptyText }: { findings: readonly Finding[]; t: Translate; emptyText?: string }): ReactElement {
  if (findings.length === 0) {
    return (
      <div className="orch-no-findings">
        <Icon name="check" size={13} />
        <span>{emptyText ?? t('detail.noFindings')}</span>
      </div>
    )
  }
  return (
    <div className="orch-findings">
      {sortFindings(findings).map(finding => (
        <div className="orch-finding" key={finding.id} data-severity={finding.severity}>
          <div className="orch-finding-head">
            <SeverityPill severity={finding.severity} t={t} />
            <span className="orch-tag">{finding.category}</span>
            {finding.location !== undefined && finding.location !== '' ? <span className="orch-finding-loc">{finding.location}</span> : null}
          </div>
          <div className="orch-finding-title">{finding.title}</div>
          {finding.evidence !== '' ? <div className="orch-finding-evidence" title={t('detail.findingEvidence')}>{finding.evidence}</div> : null}
          {finding.requiredFix !== undefined && finding.requiredFix !== '' ? (
            <div className="orch-finding-fix">
              <strong>{t('detail.findingFix')}:</strong> {finding.requiredFix}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  )
}

function checkTone(status: ReviewCheck['status']): 'success' | 'danger' | 'warn' | 'neutral' {
  if (status === 'passed') return 'success'
  if (status === 'failed') return 'danger'
  return status === 'unverified' ? 'warn' : 'neutral'
}

function criterionTone(status: ReviewCriterion['status']): 'success' | 'danger' | 'warn' | 'neutral' {
  if (status === 'met') return 'success'
  if (status === 'not_met') return 'danger'
  return status === 'unverified' ? 'warn' : 'neutral'
}

/** Checks list: status icon + text, required flag, command and evidence. */
export function CheckList({ checks, t }: { checks: readonly ReviewCheck[]; t: Translate }): ReactElement {
  if (checks.length === 0) return <div className="orch-detail-empty">{t('detail.noChecks')}</div>
  return (
    <div className="orch-checks">
      {checks.map(check => (
        <div className="orch-check" key={check.name + '|' + (check.command ?? '') + '|' + (check.evidence ?? '')} data-status={check.status}>
          <span className="orch-check-icon"><Icon name={listCheckIcon(check.status)} size={13} /></span>
          <div className="orch-check-body">
            <div className="orch-check-line">
              <span className="orch-check-name">{check.name}</span>
              <span className="orch-pill orch-pill-xs" data-tone={checkTone(check.status)}>{t(checkStatusKey(check.status))}</span>
              <span className="orch-tag">{check.required ? t('detail.checkRequired') : t('detail.checkOptional')}</span>
            </div>
            {check.command !== undefined && check.command !== '' ? <div className="orch-check-detail">$ {check.command}</div> : null}
            {check.evidence !== undefined && check.evidence !== '' ? <div className="orch-check-detail">{check.evidence}</div> : null}
          </div>
        </div>
      ))}
    </div>
  )
}

/** Criteria trace (latest review or final review): status icon + text + evidence. */
export function CriteriaTraceList({ criteria, t, emptyText }: { criteria: readonly ReviewCriterion[]; t: Translate; emptyText?: string }): ReactElement {
  if (criteria.length === 0) return <div className="orch-detail-empty">{emptyText ?? t('detail.criteriaNoReview')}</div>
  return (
    <ul className="orch-criteria">
      {criteria.map(item => (
        <li className="orch-criterion" key={item.criterion + '|' + (item.evidence ?? '')} data-status={item.status}>
          <span className="orch-criterion-icon"><Icon name={traceCriterionIcon(item.status)} size={13} /></span>
          <div className="orch-criterion-body">
            <div className="orch-criterion-text">{item.criterion}</div>
            <div className="orch-criterion-meta">
              <span className="orch-pill orch-pill-xs" data-tone={criterionTone(item.status)}>{t(criterionStatusKey(item.status))}</span>
            </div>
            {item.evidence !== undefined && item.evidence !== '' ? <div className="orch-criterion-evidence">{t('detail.criteriaEvidence')}: {item.evidence}</div> : null}
          </div>
        </li>
      ))}
    </ul>
  )
}

export interface ReviewBodyProps {
  review: Review
  state: OrchestratorState
  t: Translate
  lang: Lang
  /** Show the review's own criteria trace (history / final review). */
  showCriteria?: boolean
  /** Hide the reviewer line when the caller renders its own header. */
  hideReviewer?: boolean
}

function ReviewHead({ review, t }: { review: Review; t: Translate }): ReactElement {
  const counts = countFindings(review)
  const manual = review.source === 'manual'
  return (
    <div className="orch-review-head">
      <VerdictPill review={review} t={t} />
      <span className="orch-pill orch-pill-xs" data-tone="neutral">
        <Icon name="clock" size={10} />
        {t('detail.reviewRound', { n: review.round })}
      </span>
      <span className="orch-pill orch-pill-xs" data-tone={manual ? 'accent' : 'neutral'}>{t(reviewSourceKey(review.source))}</span>
      {review.confidence !== undefined ? <span className="orch-pill orch-pill-xs" data-tone="neutral">{t('detail.confidence', { n: confidencePercent(review.confidence) })}</span> : null}
      {counts.blocking > 0 ? (
        <span className="orch-pill orch-pill-xs" data-tone="danger">
          <Icon name="flag" size={10} />
          {t('detail.blockingCount', { n: counts.blocking })}
        </span>
      ) : null}
    </div>
  )
}

function ReviewMeta({ review, t, lang, reviewer }: { review: Review; t: Translate; lang: Lang; reviewer: RoleView }): ReactElement {
  const manual = review.source === 'manual'
  return (
    <div className="orch-review-meta">
      {manual ? (
        <span className="orch-card-role">
          <Icon name="edit" size={11} />
          {t('detail.manualReviewNote')}
        </span>
      ) : (
        <RoleLabel role={reviewer} />
      )}
      {review.reviewerModel !== undefined && review.reviewerModel !== '' ? (
        <span className="orch-chip">
          <Icon name="cpu" size={10} />
          {review.reviewerModel}
        </span>
      ) : null}
      <span>{formatDateTime(review.createdAt, lang)}</span>
    </div>
  )
}

/** Full review body: header, reviewer/meta, summary, findings, checks, criteria. */
export function ReviewBody({ review, state, t, lang, showCriteria = true, hideReviewer = false }: ReviewBodyProps): ReactElement {
  const reviewer = roleView(state, review.reviewerRoleId)
  return (
    <div className="orch-review">
      <ReviewHead review={review} t={t} />
      {hideReviewer ? null : <ReviewMeta review={review} t={t} lang={lang} reviewer={reviewer} />}
      {review.summary !== '' ? <div className="orch-review-summary">{review.summary}</div> : null}
      {review.followUpTasks !== undefined && review.followUpTasks.length > 0 ? (
        <div className="orch-review-followups">
          <div className="orch-subhead"><Icon name="plus" size={11} />{t('detail.reviewFollowUps')}<span className="orch-count-pill">{review.followUpTasks.length}</span></div>
          <ul className="orch-review-followup-list">
            {review.followUpTasks.map((item, index) => (
              <li key={item.kind + ':' + String(index)}>
                <span className="orch-pill orch-pill-xs" data-tone="warn">{item.kind}</span> <strong>{item.title}</strong>
                {item.reason !== undefined && item.reason !== '' ? <span> — {item.reason}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="orch-subhead">
        <Icon name="flag" size={11} />
        {t('detail.findings')}
        <span className="orch-count-pill">{review.findings.length}</span>
      </div>
      <FindingList findings={review.findings} t={t} />
      <div className="orch-subhead">
        <Icon name="listChecks" size={11} />
        {t('detail.checks')}
        <span className="orch-count-pill">{review.checks.length}</span>
      </div>
      <CheckList checks={review.checks} t={t} />
      {showCriteria ? (
        <>
          <div className="orch-subhead">
            <Icon name="target" size={11} />
            {t('detail.reviewCriteria')}
            <span className="orch-count-pill">{review.criteria.length}</span>
          </div>
          <CriteriaTraceList criteria={review.criteria} t={t} />
        </>
      ) : null}
    </div>
  )
}
