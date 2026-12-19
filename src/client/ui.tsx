/**
 * Shared presentational primitives: status/verdict/severity pills, review
 * bodies (findings, checks, criteria), and the cancel-run control.
 * Pure React; all copy goes through the typed translator.
 */
import { useState, type CSSProperties } from 'react'
import type { Finding, Review, ReviewCheck, ReviewCriterion, Run, TaskStatus } from '../core/types.ts'
import { Icon, type IconName } from './icons.tsx'
import {
  canCancelRun,
  checkStatusKey,
  confidencePercent,
  countFindings,
  criterionStatusKey,
  formatDateTime,
  reviewSourceKey,
  roleView,
  runStatusKey,
  severityKey,
  sortFindings,
  taskStatusKey,
  taskStatusTone,
  verdictLabelKey,
  verdictTone,
  type RoleView,
} from './model.ts'
import type { Lang, Translate } from './strings.ts'
import type { OrchestratorState } from '../core/types.ts'

export function roleAccentStyle(accent: string): CSSProperties {
  return { '--orch-role-accent': accent } as CSSProperties
}

export function RoleLabel({ role }: { role: RoleView }) {
  return (
    <span className="orch-card-role" style={roleAccentStyle(role.accent)}>
      <span className="orch-role-dot" aria-hidden="true" />
      {role.title}
    </span>
  )
}

const STATUS_ICON: Record<TaskStatus, IconName> = {
  backlog: 'circle',
  ready: 'target',
  in_progress: 'play',
  in_review: 'eye',
  changes_requested: 'rotate',
  blocked: 'block',
  failed: 'x',
  done: 'check',
  cancelled: 'block',
}

/** Task status pill: icon (or pulsing dot while active) + text, never color alone. */
export function StatusPill({ status, t, small = false }: { status: TaskStatus; t: Translate; small?: boolean }) {
  const active = status === 'in_progress' || status === 'in_review'
  return (
    <span
      className={small ? 'orch-pill orch-pill-xs' : 'orch-pill'}
      data-tone={taskStatusTone(status)}
      data-pulse={active ? 'true' : undefined}
    >
      {active ? <span className="orch-pill-dot" aria-hidden="true" /> : <Icon name={STATUS_ICON[status]} size={small ? 10 : 11} />}
      {t(taskStatusKey(status))}
    </span>
  )
}

const RUN_STATUS_TONE: Record<Run['status'], 'neutral' | 'info' | 'accent' | 'warn' | 'danger' | 'success'> = {
  planning: 'info',
  running: 'accent',
  needs_human: 'warn',
  completed: 'success',
  failed: 'danger',
  cancelled: 'neutral',
}

const RUN_STATUS_ICON: Record<Run['status'], IconName> = {
  planning: 'clock',
  running: 'play',
  needs_human: 'alert',
  completed: 'check',
  failed: 'x',
  cancelled: 'block',
}

export function RunStatusPill({ run, t }: { run: Run; t: Translate }) {
  const active = run.status === 'planning' || run.status === 'running'
  return (
    <span className="orch-pill" data-tone={RUN_STATUS_TONE[run.status]} data-pulse={active ? 'true' : undefined}>
      {active ? <span className="orch-pill-dot" aria-hidden="true" /> : <Icon name={RUN_STATUS_ICON[run.status]} size={11} />}
      {t(runStatusKey(run.status))}
    </span>
  )
}

const VERDICT_ICON: Record<Review['verdict'], IconName> = { pass: 'check', revise: 'rotate', reject: 'x' }

export function VerdictPill({ review, t, small = false }: { review: Review; t: Translate; small?: boolean }) {
  const manual = review.source === 'manual'
  return (
    <span className={small ? 'orch-pill orch-pill-xs' : 'orch-pill'} data-tone={manual ? 'accent' : verdictTone(review.verdict)}>
      <Icon name={manual ? 'edit' : VERDICT_ICON[review.verdict]} size={small ? 10 : 11} />
      {t(verdictLabelKey(review))}
    </span>
  )
}

const SEVERITY_TONE: Record<Finding['severity'], 'danger' | 'warn' | 'info' | 'neutral'> = {
  blocker: 'danger',
  major: 'warn',
  minor: 'info',
  nit: 'neutral',
}

export function SeverityPill({ severity, t, small = true }: { severity: Finding['severity']; t: Translate; small?: boolean }) {
  return (
    <span className={small ? 'orch-pill orch-pill-xs' : 'orch-pill'} data-tone={SEVERITY_TONE[severity]}>
      <span className="orch-pill-dot" aria-hidden="true" />
      {t(severityKey(severity))}
    </span>
  )
}

const CRITERION_ICON: Record<ReviewCriterion['status'], IconName> = {
  met: 'check',
  not_met: 'x',
  unverified: 'alert',
  'n/a': 'block',
}

export function criterionIcon(status: ReviewCriterion['status']): IconName {
  return CRITERION_ICON[status]
}

const CHECK_ICON: Record<ReviewCheck['status'], IconName> = {
  passed: 'check',
  failed: 'x',
  skipped: 'block',
  unverified: 'alert',
}

export function checkIcon(status: ReviewCheck['status']): IconName {
  return CHECK_ICON[status]
}

/** Findings list: severity, category, title, evidence, requiredFix. */
export function FindingList({ findings, t, emptyText }: { findings: readonly Finding[]; t: Translate; emptyText?: string }) {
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
            {finding.location !== undefined && finding.location !== '' ? (
              <span className="orch-finding-loc">{finding.location}</span>
            ) : null}
          </div>
          <div className="orch-finding-title">{finding.title}</div>
          {finding.evidence !== '' ? (
            <div className="orch-finding-evidence" title={t('detail.findingEvidence')}>{finding.evidence}</div>
          ) : null}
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

/** Checks list: status icon + text, required flag, command and evidence. */
export function CheckList({ checks, t }: { checks: readonly ReviewCheck[]; t: Translate }) {
  if (checks.length === 0) return <div className="orch-detail-empty">{t('detail.noChecks')}</div>
  return (
    <div className="orch-checks">
      {checks.map((check, index) => (
        <div className="orch-check" key={`${check.name}-${index}`} data-status={check.status}>
          <span className="orch-check-icon"><Icon name={CHECK_ICON[check.status]} size={13} /></span>
          <div className="orch-check-body">
            <div className="orch-check-line">
              <span className="orch-check-name">{check.name}</span>
              <span className="orch-pill orch-pill-xs" data-tone={check.status === 'passed' ? 'success' : check.status === 'failed' ? 'danger' : check.status === 'unverified' ? 'warn' : 'neutral'}>
                {t(checkStatusKey(check.status))}
              </span>
              <span className="orch-tag">{check.required ? t('detail.checkRequired') : t('detail.checkOptional')}</span>
            </div>
            {check.command !== undefined && check.command !== '' ? (
              <div className="orch-check-detail">$ {check.command}</div>
            ) : null}
            {check.evidence !== undefined && check.evidence !== '' ? (
              <div className="orch-check-detail">{check.evidence}</div>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  )
}

/** Criteria trace (latest review or final review): status icon + text + evidence. */
export function CriteriaTraceList({
  criteria,
  t,
  emptyText,
}: {
  criteria: readonly ReviewCriterion[]
  t: Translate
  emptyText?: string
}) {
  if (criteria.length === 0) return <div className="orch-detail-empty">{emptyText ?? t('detail.criteriaNoReview')}</div>
  return (
    <ul className="orch-criteria">
      {criteria.map((item, index) => (
        <li className="orch-criterion" key={`${item.criterion}-${index}`} data-status={item.status}>
          <span className="orch-criterion-icon"><Icon name={CRITERION_ICON[item.status]} size={13} /></span>
          <div className="orch-criterion-body">
            <div className="orch-criterion-text">{item.criterion}</div>
            <div className="orch-criterion-meta">
              <span className="orch-pill orch-pill-xs" data-tone={item.status === 'met' ? 'success' : item.status === 'not_met' ? 'danger' : item.status === 'unverified' ? 'warn' : 'neutral'}>
                {t(criterionStatusKey(item.status))}
              </span>
            </div>
            {item.evidence !== undefined && item.evidence !== '' ? (
              <div className="orch-criterion-evidence">{t('detail.criteriaEvidence')}: {item.evidence}</div>
            ) : null}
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

/** Full review body: header, reviewer/meta, summary, findings, checks, criteria. */
export function ReviewBody({ review, state, t, lang, showCriteria = true, hideReviewer = false }: ReviewBodyProps) {
  const reviewer = roleView(state, review.reviewerRoleId)
  const counts = countFindings(review)
  const manual = review.source === 'manual'
  return (
    <div className="orch-review">
      <div className="orch-review-head">
        <VerdictPill review={review} t={t} />
        <span className="orch-pill orch-pill-xs" data-tone="neutral">
          <Icon name="clock" size={10} />
          {t('detail.reviewRound', { n: review.round })}
        </span>
        <span className="orch-pill orch-pill-xs" data-tone={manual ? 'accent' : 'neutral'}>
          {t(reviewSourceKey(review.source))}
        </span>
        {review.confidence !== undefined ? (
          <span className="orch-pill orch-pill-xs" data-tone="neutral">
            {t('detail.confidence', { n: confidencePercent(review.confidence) })}
          </span>
        ) : null}
        {counts.blocking > 0 ? (
          <span className="orch-pill orch-pill-xs" data-tone="danger">
            <Icon name="flag" size={10} />
            {t('detail.blockingCount', { n: counts.blocking })}
          </span>
        ) : null}
      </div>
      {hideReviewer ? null : (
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
      )}
      {review.summary !== '' ? <div className="orch-review-summary">{review.summary}</div> : null}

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

/**
 * Cancel-run control with an inline confirmation step (no blocking browser
 * confirm dialog). Used in the run banner and the task inspector.
 */
export function CancelRunButton({
  run,
  t,
  onCancel,
  variant = 'sm',
}: {
  run: Run
  t: Translate
  onCancel: () => Promise<boolean>
  variant?: 'sm' | 'default'
}) {
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  if (!canCancelRun(run)) return null
  if (pending) {
    return (
      <button type="button" className="orch-btn orch-btn-danger orch-btn-sm" disabled>
        <Icon name="rotate" size={12} className="orch-spin" />
        {t('run.cancelling')}
      </button>
    )
  }
  if (confirming) {
    return (
      <span className="orch-cancel-confirm" role="group" aria-label={t('run.cancel')}>
        <span>{t('run.cancelConfirmShort')}</span>
        <button
          type="button"
          className="orch-btn orch-btn-danger orch-btn-sm"
          onClick={() => {
            setPending(true)
            void onCancel().finally(() => { setPending(false); })
          }}
        >
          {t('run.cancelYes')}
        </button>
        <button type="button" className="orch-btn orch-btn-ghost orch-btn-sm" onClick={() => { setConfirming(false); }}>
          {t('run.cancelNo')}
        </button>
      </span>
    )
  }
  return (
    <button
      type="button"
      className={`orch-btn orch-btn-ghost ${variant === 'sm' ? 'orch-btn-sm' : ''}`}
      title={t('run.cancelConfirm')}
      onClick={() => { setConfirming(true); }}
    >
      <Icon name="block" size={13} />
      {t('run.cancel')}
    </button>
  )
}
