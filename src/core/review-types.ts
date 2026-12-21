/** Review/gate record types, split from types.ts to keep the legacy file budget. */
import type { Finding, GateOutcome, IsoDate, ModelUsage, ReviewCheck, ReviewCriterion, ReviewId, ReviewVerdict, RoleId, TaskId, TaskStatus } from './types.ts'

export type ReviewerFollowUpKind = 'fix' | 'implementation' | 'rootcause' | 'testing' | 'regression' | 'reproduce' | 'architecture' | 'analysis'

/** Reviewer-requested dependency task (from the review payload's followUpTasks). */
export interface ReviewerFollowUp {
  kind: ReviewerFollowUpKind
  title: string
  description: string
  reason?: string | undefined
  targetRoleId?: string | undefined
  scope?: string | undefined
  acceptanceCriteria?: string[] | undefined
  dependsOn?: string[] | undefined
}

export interface Review {
  id: ReviewId
  taskId: TaskId
  /** 1-based review round for this task (or for the final run gate when taskId === run.id). */
  round: number
  reviewerRoleId: RoleId
  reviewerModel?: string
  verdict: ReviewVerdict
  summary: string
  findings: Finding[]
  checks: ReviewCheck[]
  criteria: ReviewCriterion[]
  confidence?: number
  /** Tokens/model activity spent on this review call (live DSH only). */
  usage?: ModelUsage | undefined
  /** Who produced the review: deterministic demo, live DSH subagent, or a human override. */
  source: 'demo' | 'dsh' | 'manual'
  createdAt: IsoDate
  /** Optional raw payload for audit; bounded by the host. */
  raw?: unknown
  /** Reviewer-requested dependency tasks (validated; applied by the host). */
  followUpTasks?: ReviewerFollowUp[] | undefined
}

export interface GateDecision {
  outcome: GateOutcome
  /** Human-readable reasons for the decision, always non-empty. */
  reasons: string[]
  blockingFindingIds: string[]
  /** Status the engine assigned to the task; absent for final-run gates. */
  nextStatus?: TaskStatus
  /** True when the decision exceeded the revision budget. */
  budgetExhausted?: boolean
  /** True when a human explicitly accepted despite findings. */
  manual?: boolean
  /** True when the review was deferred: the task waits for reviewer-requested follow-up dependencies. */
  deferred?: boolean
  /** Task keys the reviewed task now depends on (deferred reviews). */
  deferredKeys?: string[]
}
