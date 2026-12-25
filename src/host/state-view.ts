/** Assembles the public OrchestratorState snapshot outside the (oversized) service class. */
import type {
  ChatSessionSummary,
  ChatTurn,
  IsoDate,
  JevStatus,
  OrchestratorSettings,
  OrchestratorState,
  PlaybookSummary,
  Review,
  RoleConfig,
  Run,
  RunId,
  SkillRecord,
  Task,
} from '../core/types.ts'
import { BUILTIN_PLAYBOOKS } from '../core/index.ts'
import { nowIso } from './service-helpers.ts'

export interface StateViewInput {
  version: string
  revision: number
  settings: OrchestratorSettings
  roles: RoleConfig[]
  skills: SkillRecord[]
  playbooks: PlaybookSummary[]
  runs: Run[]
  activeRunId?: RunId | undefined
  chat: ChatTurn[]
  chatSessions?: ChatSessionSummary[] | undefined
  activeChatSessionId?: string | undefined
  jev: JevStatus
  generatedAt?: IsoDate
}

/** Heavy fields are stripped from the polling state: full traces stay in persisted runs; state stays small and loads fast. */
const STATE_ACTIVE_RUN_STATUSES: ReadonlySet<string> = new Set(['planning', 'running', 'needs_human'])
const STATE_ACTIVE_EVENT_LIMIT = 200
const FINDING_EVIDENCE_MAX = 400
const FINDING_FIX_MAX = 600

export function stateRunView(run: Run): Run {
  const active = STATE_ACTIVE_RUN_STATUSES.has(run.status)
  const copy: Run = { ...run, tasks: run.tasks.map(task => stateTaskView(task, active)) }
  delete (copy as { finalReviewTrace?: unknown }).finalReviewTrace
  if (copy.finalReviewRecord !== undefined) copy.finalReviewRecord = stateReviewView(copy.finalReviewRecord, true)
  if (run.delivery !== undefined) {
    copy.delivery = { ...run.delivery, prs: run.delivery.prs.map(pr => ({ ...pr, diff: '' })) }
  }
  copy.events = active ? run.events.slice(-STATE_ACTIVE_EVENT_LIMIT) : []
  return copy
}

function stateTaskView(task: Task, active: boolean): Task {
  const cancelled = task.status === 'cancelled'
  const latestIndex = task.latestReviewId === undefined ? task.reviews.length - 1 : task.reviews.findIndex(review => review.id === task.latestReviewId)
  const latest = latestIndex >= 0 ? task.reviews[latestIndex] : undefined
  const reviews = cancelled
    ? (latest === undefined ? [] : [stateReviewView(latest, false)])
    : task.reviews.map((review, index) => stateReviewView(review, active && index === latestIndex))
  const copy: Task = { ...task, reviews }
  delete (copy as { agentTrace?: unknown }).agentTrace
  if (cancelled) {
    delete (copy as { revisionFeedback?: unknown }).revisionFeedback
    delete (copy as { retryContext?: unknown }).retryContext
  }
  if (copy.artifact !== undefined && (cancelled || !active)) {
    const artifact = { ...copy.artifact }
    delete artifact.content
    delete artifact.structured
    copy.artifact = artifact
  }
  return copy
}

function clipText(value: string, max: number): string {
  return value.length <= max ? value : value.slice(0, max - 1) + '…'
}

/** Latest review on the active run keeps checks/criteria; earlier rounds and historical runs keep summary/findings only; raw payloads never poll. */
function stateReviewView(review: Review, full: boolean): Review {
  const copy: Review = {
    ...review,
    summary: clipText(review.summary, 1500),
    findings: review.findings.map(finding => ({
      ...finding,
      evidence: clipText(finding.evidence, FINDING_EVIDENCE_MAX),
      ...(finding.requiredFix !== undefined ? { requiredFix: clipText(finding.requiredFix, FINDING_FIX_MAX) } : {}),
    })),
    checks: review.checks.map(check => ({
      ...check,
      ...(check.evidence !== undefined ? { evidence: clipText(check.evidence, 400) } : {}),
    })),
    criteria: review.criteria.map(item => ({
      ...item,
      criterion: clipText(item.criterion, 300),
      ...(item.evidence !== undefined ? { evidence: clipText(item.evidence, 300) } : {}),
    })),
  }
  delete (copy as { raw?: unknown }).raw
  delete (copy as { usage?: unknown }).usage
  if (!full) {
    copy.checks = []
    copy.criteria = []
  }
  return copy
}

export function buildOrchestratorState(input: StateViewInput): OrchestratorState {
  return {
    version: input.version,
    revision: input.revision,
    generatedAt: input.generatedAt ?? nowIso(),
    settings: input.settings,
    roles: input.roles,
    skills: input.skills,
    playbooks: input.playbooks,
    runs: input.runs.map(stateRunView),
    ...(input.activeRunId !== undefined ? { activeRunId: input.activeRunId } : {}),
    chat: input.chat,
    ...(input.chatSessions !== undefined ? { chatSessions: input.chatSessions } : {}),
    ...(input.activeChatSessionId !== undefined ? { activeChatSessionId: input.activeChatSessionId } : {}),
    jev: input.jev,
    capabilities: { demo: true, liveExecution: true, remoteWorkers: false, skillImport: true, skillScout: true },
  }
}

/** Public summaries of the built-in playbooks for the New Run picker. */
export function playbookSummaries(): PlaybookSummary[] {
  return BUILTIN_PLAYBOOKS.map(p => ({
    id: p.id,
    title: p.title,
    description: p.description,
    whenToUse: p.whenToUse,
    stages: [...p.stages],
    reviewDepth: p.reviewDepth,
    finalReviewRequired: p.finalReview.required,
  }))
}
