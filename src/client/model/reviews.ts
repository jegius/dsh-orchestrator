/**
 * Review, finding, criterion, and check helpers plus run stats.
 *
 * Split from src/client/model.ts; re-exported by that barrel.
 */
import type { StringKey } from '../strings.ts'
import type { CheckStatus, CriterionStatus, Finding, FindingSeverity, Review, ReviewVerdict, Run, Task, TaskStatus } from '../../core/types.ts'

// ---------------------------------------------------------------------------
// Reviews / findings / criteria
// ---------------------------------------------------------------------------

export function latestReview(task: Task): Review | undefined {
  if (task.latestReviewId !== undefined) {
    const byId = task.reviews.find(review => review.id === task.latestReviewId)
    if (byId) return byId
  }
  return task.reviews.length > 0 ? task.reviews[task.reviews.length - 1] : undefined
}

export function earlierReviews(task: Task): Review[] {
  const latest = latestReview(task)
  return task.reviews.filter(review => review !== latest).toReversed()
}

export interface FindingCounts {
  blocker: number
  major: number
  minor: number
  nit: number
  total: number
  blocking: number
}

export function countFindings(review: Review | undefined): FindingCounts {
  const counts: FindingCounts = { blocker: 0, major: 0, minor: 0, nit: 0, total: 0, blocking: 0 }
  if (!review) return counts
  for (const finding of review.findings) {
    counts[finding.severity] += 1
    counts.total += 1
    if (finding.severity === 'blocker' || finding.severity === 'major') counts.blocking += 1
  }
  return counts
}

export function severityOrder(severity: FindingSeverity): number {
  switch (severity) {
    case 'blocker': return 0
    case 'major': return 1
    case 'minor': return 2
    case 'nit': return 3
  }
}

export function sortFindings(findings: readonly Finding[]): Finding[] {
  return [...findings].sort((a, b) => severityOrder(a.severity) - severityOrder(b.severity))
}

export function severityKey(severity: FindingSeverity): StringKey {
  return `severity.${severity}` as StringKey
}

export function checkStatusKey(status: CheckStatus): StringKey {
  return `check.${status}` as StringKey
}

export function criterionStatusKey(status: CriterionStatus | 'pending'): StringKey {
  return `criterion.${status}` as StringKey
}

export interface CheckSummary {
  total: number
  passed: number
  failed: number
  skipped: number
  unverified: number
  required: number
  requiredPassed: number
}

export function summarizeChecks(review: Review | undefined): CheckSummary {
  const summary: CheckSummary = { total: 0, passed: 0, failed: 0, skipped: 0, unverified: 0, required: 0, requiredPassed: 0 }
  if (!review) return summary
  for (const check of review.checks) {
    summary.total += 1
    summary[check.status] += 1
    if (check.required) {
      summary.required += 1
      if (check.status === 'passed') summary.requiredPassed += 1
    }
  }
  return summary
}

export interface CriterionTrace {
  criterion: string
  status: CriterionStatus | 'pending'
  evidence?: string
  reviewed: boolean
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').replace(/[.,;:!?]+$/g, '').trim()
}

/**
 * Trace each acceptance criterion to the latest review. Reviews should echo
 * criteria verbatim; when they do not, a positional match is used only when
 * the counts agree, otherwise the criterion stays `pending` (never faked).
 */
export function criteriaTrace(task: Task, review: Review | undefined): CriterionTrace[] {
  return task.acceptanceCriteria.map((criterion, index) => {
    if (!review) return { criterion, status: 'pending', reviewed: false }
    const normalized = normalizeText(criterion)
    const exact = review.criteria.find(item => normalizeText(item.criterion) === normalized)
    const positional = review.criteria.length === task.acceptanceCriteria.length ? review.criteria[index] : undefined
    const match = exact ?? positional
    if (!match) return { criterion, status: 'pending', reviewed: false }
    return {
      criterion,
      status: match.status,
      ...(match.evidence !== undefined ? { evidence: match.evidence } : {}),
      reviewed: true,
    }
  })
}

export function verdictLabelKey(review: Review): StringKey {
  if (review.source === 'manual') return 'card.verdict.manual'
  return `card.verdict.${review.verdict}` as StringKey
}

export function verdictTone(verdict: ReviewVerdict): 'success' | 'warn' | 'danger' {
  switch (verdict) {
    case 'pass': return 'success'
    case 'revise': return 'warn'
    case 'reject': return 'danger'
  }
}

export function reviewSourceKey(source: Review['source']): StringKey {
  return `source.${source}` as StringKey
}

export function eventTone(type: string): 'neutral' | 'info' | 'success' | 'warn' | 'danger' {
  if (/(failed|blocked|reject|error|cancelled|stalled)/.test(type)) return 'danger'
  if (/(human_gate(?!_(?:approved|bypassed))|delivery\.skipped|revised|changes|needs_human|escalat|stall_retry|guard_redirect|guard_loop|artifact_incomplete|auto_retry|lead_triage|triage_completed|superseded)/.test(type)) return 'warn'
  if (/(done|completed|reviewed|artifact|passed|pr\.(?:reviewed|tested|ready|merged)|human_gate_(?:approved|bypassed)|approved)/.test(type)) return 'success'
  if (/(started|created|route|check|verification|progress|delivery\.enabled|pr\.created|auto_resumed|resumed)/.test(type)) return 'info'
  return 'neutral'
}

// ---------------------------------------------------------------------------
// Run stats
// ---------------------------------------------------------------------------

export interface RunStats {
  total: number
  done: number
  inProgress: number
  inReview: number
  changes: number
  blocked: number
  failed: number
  backlog: number
  ready: number
  cancelled: number
  reviewRounds: number
  revisions: number
  blockingFindings: number
  latestFindings: number
  percent: number
}

type StatusCountKey = 'done' | 'inProgress' | 'inReview' | 'changes' | 'blocked' | 'failed' | 'backlog' | 'ready'

const STATUS_COUNT_KEYS: Record<TaskStatus, StatusCountKey | null> = {
  backlog: 'backlog',
  ready: 'ready',
  in_progress: 'inProgress',
  in_review: 'inReview',
  changes_requested: 'changes',
  blocked: 'blocked',
  failed: 'failed',
  done: 'done',
  cancelled: null,
}

export function runStats(run: Run): RunStats {
  const stats: RunStats = {
    total: 0, done: 0, inProgress: 0, inReview: 0, changes: 0, blocked: 0, failed: 0,
    backlog: 0, ready: 0, cancelled: 0, reviewRounds: 0, revisions: run.counters.revisions,
    blockingFindings: 0, latestFindings: 0, percent: 0,
  }
  for (const task of run.tasks) {
    if (task.status === 'cancelled') {
      stats.cancelled += 1
      continue
    }
    stats.total += 1
    const countKey = STATUS_COUNT_KEYS[task.status]
    if (countKey !== null) stats[countKey] += 1
    stats.reviewRounds += task.reviews.length
    const review = latestReview(task)
    if (review) {
      const counts = countFindings(review)
      stats.latestFindings += counts.total
      if (task.status !== 'done') stats.blockingFindings += counts.blocking
    }
  }
  stats.percent = stats.total === 0 ? 0 : Math.round((stats.done / stats.total) * 100)
  return stats
}

