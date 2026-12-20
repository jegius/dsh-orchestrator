/** Status/role/verdict/severity pills and tiny icon helpers (pure presentational primitives). */
import type { CSSProperties, ReactElement } from 'react'
import type { Finding, Review, ReviewCheck, ReviewCriterion, Run, TaskStatus } from '../core/types.ts'
import { Icon, type IconName } from './icons.tsx'
import {
  runStatusKey,
  severityKey,
  taskStatusKey,
  taskStatusTone,
  verdictLabelKey,
  verdictTone,
  type RoleView,
} from './model.ts'
import type { Translate } from './strings.ts'

export function roleAccentStyle(accent: string): CSSProperties {
  return { '--orch-role-accent': accent } as CSSProperties
}

export function RoleLabel({ role }: { role: RoleView }): ReactElement {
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
export function StatusPill({ status, t, small = false }: { status: TaskStatus; t: Translate; small?: boolean }): ReactElement {
  const active = status === 'in_progress' || status === 'in_review'
  return (
    <span className={small ? 'orch-pill orch-pill-xs' : 'orch-pill'} data-tone={taskStatusTone(status)} data-pulse={active ? 'true' : undefined}>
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

export function RunStatusPill({ run, t }: { run: Run; t: Translate }): ReactElement {
  const active = run.status === 'planning' || run.status === 'running'
  return (
    <span className="orch-pill" data-tone={RUN_STATUS_TONE[run.status]} data-pulse={active ? 'true' : undefined}>
      {active ? <span className="orch-pill-dot" aria-hidden="true" /> : <Icon name={RUN_STATUS_ICON[run.status]} size={11} />}
      {t(runStatusKey(run.status))}
    </span>
  )
}

const VERDICT_ICON: Record<Review['verdict'], IconName> = { pass: 'check', revise: 'rotate', reject: 'x' }

export function VerdictPill({ review, t, small = false }: { review: Review; t: Translate; small?: boolean }): ReactElement {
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

export function SeverityPill({ severity, t, small = true }: { severity: Finding['severity']; t: Translate; small?: boolean }): ReactElement {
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
