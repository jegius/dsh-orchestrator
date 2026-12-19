/**
 * Pure view-model helpers for the canvas: column projection, pipeline stages,
 * stats, review traces, conflict detection, formatting, and error copy.
 * No React, no DOM, no network — easy to reason about and reuse in tests.
 */
import { errorMessage, isOrchestratorApiError } from './api.ts'
import type { IconName } from './icons.tsx'
import type { Lang, StringKey, Translate } from './strings.ts'
import type {
  CheckStatus,
  CriterionStatus,
  Finding,
  FindingSeverity,
  GateOutcome,
  ModelBinding,
  OrchestratorState,
  PlaybookSummary,
  Review,
  ReviewVerdict,
  RoleId,
  RoleKind,
  RoutingSource,
  Run,
  RunStatus,
  SkillRecord,
  SkillSource,
  SkillTrust,
  Task,
  TaskId,
  TaskStatus,
} from '../core/types.ts'

// ---------------------------------------------------------------------------
// Columns
// ---------------------------------------------------------------------------

export type ColumnId = 'backlog' | 'in_progress' | 'in_review' | 'changes_requested' | 'blocked' | 'done'

export interface ColumnDef {
  id: ColumnId
  statuses: readonly TaskStatus[]
  icon: IconName
}

/** Six board columns; `cancelled` tasks are archived outside the board. */
export const COLUMN_DEFS: readonly ColumnDef[] = [
  { id: 'backlog', statuses: ['backlog', 'ready'], icon: 'layers' },
  { id: 'in_progress', statuses: ['in_progress'], icon: 'play' },
  { id: 'in_review', statuses: ['in_review'], icon: 'eye' },
  { id: 'changes_requested', statuses: ['changes_requested'], icon: 'rotate' },
  { id: 'blocked', statuses: ['blocked', 'failed'], icon: 'block' },
  { id: 'done', statuses: ['done'], icon: 'check' },
]

const COLUMN_OF_STATUS: Record<TaskStatus, ColumnId | null> = {
  backlog: 'backlog',
  ready: 'backlog',
  in_progress: 'in_progress',
  in_review: 'in_review',
  changes_requested: 'changes_requested',
  blocked: 'blocked',
  failed: 'blocked',
  done: 'done',
  cancelled: null,
}

export function columnOfTask(status: TaskStatus): ColumnId | null {
  return COLUMN_OF_STATUS[status]
}

export function tasksInColumn(tasks: readonly Task[], column: ColumnId): Task[] {
  const def = COLUMN_DEFS.find(entry => entry.id === column)
  if (!def) return []
  return tasks.filter(task => def.statuses.includes(task.status))
}

export function columnLabelKey(column: ColumnId): StringKey {
  return `col.${column}` as StringKey
}

// ---------------------------------------------------------------------------
// Run / task state
// ---------------------------------------------------------------------------

export function isActiveRunStatus(status: RunStatus): boolean {
  return status === 'planning' || status === 'running'
}

export function isActiveRun(run: Run | undefined): boolean {
  return run !== undefined && isActiveRunStatus(run.status)
}

export function isTerminalRunStatus(status: RunStatus): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled'
}

export function runStatusKey(status: RunStatus): StringKey {
  return `run.status.${status}` as StringKey
}

export function taskStatusKey(status: TaskStatus): StringKey {
  return `status.${status}` as StringKey
}

export function taskStatusTone(status: TaskStatus): 'neutral' | 'info' | 'accent' | 'warn' | 'danger' | 'success' {
  switch (status) {
    case 'backlog': return 'neutral'
    case 'ready': return 'info'
    case 'in_progress': return 'accent'
    case 'in_review': return 'info'
    case 'changes_requested': return 'warn'
    case 'blocked':
    case 'failed': return 'danger'
    case 'done': return 'success'
    case 'cancelled': return 'neutral'
  }
}

export function taskHintKey(status: TaskStatus): StringKey {
  switch (status) {
    case 'backlog': return 'card.queuedHint'
    case 'ready': return 'card.readyHint'
    case 'in_progress': return 'card.working'
    case 'in_review': return 'card.inReviewHint'
    case 'changes_requested': return 'card.changesHint'
    case 'blocked': return 'card.blockedNoReason'
    case 'failed': return 'card.failedHint'
    case 'done': return 'card.doneHint'
    case 'cancelled': return 'card.cancelledHint'
  }
}

export function taskMaxAttempts(task: Task, run: Run): number {
  const maxRevisions = task.review.maxRevisions ?? run.limits.maxRevisionsPerTask
  return Math.max(1, maxRevisions + 1)
}

export function taskMaxReviewRounds(task: Task, run: Run): number {
  return Math.max(taskMaxAttempts(task, run), task.reviewRound, task.reviews.length)
}

export function canRetryTask(task: Task): boolean {
  return task.status === 'blocked' || task.status === 'failed'
}

/** Host gate: manual acceptance is only accepted for blocked and changes-requested tasks. */
export function canManuallyAcceptTask(task: Task): boolean {
  return task.status === 'blocked' || task.status === 'changes_requested'
}

/** Host gate: planning, running, and needs_human runs can be cancelled; terminal runs cannot. */
export function canCancelRun(run: Run): boolean {
  return run.status === 'planning' || run.status === 'running' || run.status === 'needs_human'
}

// ---------------------------------------------------------------------------
// Playbooks / pipeline
// ---------------------------------------------------------------------------

export function playbookFor(state: OrchestratorState, run: Run): PlaybookSummary {
  const known = state.playbooks.find(playbook => playbook.id === run.playbookId)
  if (known) return known
  const stages: string[] = []
  for (const task of run.tasks) {
    if (!stages.includes(task.stage)) stages.push(task.stage)
  }
  return {
    id: run.playbookId,
    title: run.playbookId,
    description: '',
    whenToUse: '',
    stages,
    reviewDepth: run.routing.reviewDepth,
    finalReviewRequired: run.finalReview.required,
  }
}

export type StageState = 'done' | 'active' | 'attention' | 'changes' | 'pending'

export interface PipelineStage {
  key: string
  kind: 'stage' | 'final'
  state: StageState
  done: number
  total: number
  rawStage?: string
}

function stageState(tasks: readonly Task[]): StageState {
  if (tasks.length === 0) return 'pending'
  if (tasks.some(task => task.status === 'blocked' || task.status === 'failed')) return 'attention'
  if (tasks.some(task => task.status === 'changes_requested')) return 'changes'
  if (tasks.some(task => task.status === 'in_progress' || task.status === 'in_review')) return 'active'
  if (tasks.every(task => task.status === 'done')) return 'done'
  return 'pending'
}

function finalStageState(run: Run): StageState {
  if (run.status === 'completed') return 'done'
  if (run.status === 'failed') return 'attention'
  if (run.status === 'needs_human') return 'attention'
  const outcome: GateOutcome | undefined = run.finalReviewDecision?.outcome ?? run.finalReviewRecord?.verdict
  if (outcome === 'pass') return 'done'
  if (outcome === 'revise') return 'changes'
  if (outcome === 'reject' || outcome === 'escalate') return 'attention'
  return 'pending'
}

/**
 * Ordered pipeline stages from the playbook definition, enriched with task
 * stages that are not declared there. Always ends with the final gate.
 */
export function buildPipeline(state: OrchestratorState, run: Run): PipelineStage[] {
  const playbook = playbookFor(state, run)
  // Keep declared playbook order, but only show stages this run actually has
  // tasks for (a sparse plan should not render empty "no tasks" chips); task
  // stages not declared by the playbook are appended.
  const stages: string[] = playbook.stages.filter(stage => run.tasks.some(task => task.stage === stage))
  for (const task of run.tasks) {
    if (!stages.includes(task.stage)) stages.push(task.stage)
  }
  const result: PipelineStage[] = stages.map(stage => {
    const tasks = run.tasks.filter(task => task.stage === stage)
    const done = tasks.filter(task => task.status === 'done').length
    return {
      key: stage,
      kind: 'stage',
      state: stageState(tasks),
      done,
      total: tasks.filter(task => task.status !== 'cancelled').length,
      rawStage: stage,
    }
  })
  result.push({ key: 'final-gate', kind: 'final', state: finalStageState(run), done: 0, total: 0 })
  return result
}

export function finalGateOutcome(run: Run): GateOutcome | undefined {
  return run.finalReviewDecision?.outcome ?? run.finalReviewRecord?.verdict
}

export function finalGateState(run: Run): StageState {
  return finalStageState(run)
}

export function finalGateSummaryKey(run: Run): StringKey {
  const outcome = finalGateOutcome(run)
  switch (outcome) {
    case 'pass': return 'run.finalGatePass'
    case 'revise': return 'run.finalGateRevise'
    case 'reject': return 'run.finalGateReject'
    case 'escalate': return 'run.finalGateEscalate'
    default: return run.status === 'completed' ? 'run.finalGatePass' : 'run.finalGatePending'
  }
}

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
  return task.reviews.filter(review => review !== latest).slice().reverse()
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
  return findings.slice().sort((a, b) => severityOrder(a.severity) - severityOrder(b.severity))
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
  if (/(failed|blocked|reject|error|cancelled)/.test(type)) return 'danger'
  if (/(revised|changes|needs_human|escalat)/.test(type)) return 'warn'
  if (/(done|completed|reviewed|artifact|passed)/.test(type)) return 'success'
  if (/(started|created|route|check|verification)/.test(type)) return 'info'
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
    switch (task.status) {
      case 'done': stats.done += 1; break
      case 'in_progress': stats.inProgress += 1; break
      case 'in_review': stats.inReview += 1; break
      case 'changes_requested': stats.changes += 1; break
      case 'blocked': stats.blocked += 1; break
      case 'failed': stats.failed += 1; break
      case 'backlog': stats.backlog += 1; break
      case 'ready': stats.ready += 1; break
    }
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

// ---------------------------------------------------------------------------
// Jev / routing
// ---------------------------------------------------------------------------

export type JevBadgeState = 'connected' | 'fallback' | 'unknown'

export interface JevBadgeInfo {
  state: JevBadgeState
  hintKey: StringKey
  hintParams: Record<string, string | number>
  mode: string
  detail?: string
}

export function jevBadge(state: OrchestratorState): JevBadgeInfo {
  const jev = state.jev
  const enabled = state.settings.jev.enabled
  const mode = jev.mode
  const detail = jev.detail
  if (enabled && mode !== 'heuristic' && jev.reachable) {
    return {
      state: 'connected',
      hintKey: 'jev.connectedHint',
      hintParams: { mode },
      mode,
      ...(detail !== undefined ? { detail } : {}),
    }
  }
  if (!enabled || mode === 'heuristic') {
    return {
      state: 'fallback',
      hintKey: 'jev.disabledHint',
      hintParams: {},
      mode,
      ...(detail !== undefined ? { detail } : {}),
    }
  }
  if (jev.configured || jev.checkedAt !== undefined) {
    return {
      state: 'fallback',
      hintKey: 'jev.fallbackHint',
      hintParams: { detail: detail ?? '' },
      mode,
      ...(detail !== undefined ? { detail } : {}),
    }
  }
  return { state: 'unknown', hintKey: 'jev.unknownHint', hintParams: {}, mode }
}

// ---------------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------------

export interface RoutingInfo {
  source: RoutingSource
  labelKey: StringKey
  confidence?: number
  fallbackReason?: string
  rationale?: string
  endpoint?: string
  model?: string
  latencyMs?: number
  overridden: boolean
}

export function routingInfo(run: Run): RoutingInfo {
  const routing = run.routing
  const labelKey: StringKey = routing.source === 'jev'
    ? 'route.jev'
    : routing.source === 'heuristic'
      ? 'route.heuristic'
      : routing.source === 'user'
        ? 'route.user'
        : 'route.llm-router'
  return {
    source: routing.source,
    labelKey,
    overridden: routing.overrides !== undefined,
    ...(routing.confidence !== undefined ? { confidence: routing.confidence } : {}),
    ...(routing.fallbackReason !== undefined && routing.fallbackReason !== '' ? { fallbackReason: routing.fallbackReason } : {}),
    ...(routing.rationale !== undefined && routing.rationale !== '' ? { rationale: routing.rationale } : {}),
    ...(routing.endpoint !== undefined && routing.endpoint !== '' ? { endpoint: routing.endpoint } : {}),
    ...(routing.model !== undefined && routing.model !== '' ? { model: routing.model } : {}),
    ...(routing.latencyMs !== undefined ? { latencyMs: routing.latencyMs } : {}),
  }
}

export function confidencePercent(confidence: number): number {
  return Math.max(0, Math.min(100, Math.round(confidence * 100)))
}

// ---------------------------------------------------------------------------
// Roles / models
// ---------------------------------------------------------------------------

export interface AccentDef {
  id: string
  color: string
}

export const ACCENTS: readonly AccentDef[] = [
  { id: 'violet', color: '#7c6cf5' },
  { id: 'cyan', color: '#0e9aa7' },
  { id: 'amber', color: '#d97706' },
  { id: 'rose', color: '#e5484d' },
  { id: 'emerald', color: '#0f9d6e' },
  { id: 'blue', color: '#3b82f6' },
  { id: 'orange', color: '#e8730c' },
  { id: 'slate', color: '#64748b' },
]

export function accentColor(accent: string | undefined): string {
  if (accent !== undefined && /^#[0-9a-fA-F]{3,8}$/.test(accent)) return accent
  return ACCENTS.find(entry => entry.id === accent)?.color ?? '#64748b'
}

export function accentId(accent: string | undefined): string {
  if (accent !== undefined && ACCENTS.some(entry => entry.id === accent)) return accent
  return ACCENTS.find(entry => entry.color.toLowerCase() === (accent ?? '').toLowerCase())?.id ?? 'slate'
}

export function accentNameKey(accent: string): StringKey {
  const known = ACCENTS.find(entry => entry.id === accent)
  return known ? (`team.accent.${known.id}` as StringKey) : 'team.accent.slate'
}

export interface RoleView {
  id: RoleId
  title: string
  accent: string
  accentId: string
  kind: RoleKind
  canReview: boolean
  enabled: boolean
  model?: ModelBinding
}

export function roleView(state: OrchestratorState, roleId: RoleId): RoleView {
  const role = state.roles.find(entry => entry.id === roleId)
  if (role) {
    return {
      id: role.id,
      title: role.title,
      accent: accentColor(role.accent),
      accentId: accentId(role.accent),
      kind: role.kind,
      canReview: role.canReview,
      enabled: role.enabled,
      model: role.model,
    }
  }
  return { id: roleId, title: roleId, accent: accentColor('slate'), accentId: 'slate', kind: 'expert', canReview: false, enabled: true }
}

export function roleTitle(state: OrchestratorState, roleId: RoleId): string {
  return state.roles.find(role => role.id === roleId)?.title ?? roleId
}

export function skillName(state: OrchestratorState, skillId: string): string {
  return state.skills.find(skill => skill.id === skillId)?.name ?? skillId
}

export function modelHost(baseUrl: string): string {
  try {
    return new URL(baseUrl).host
  } catch {
    return baseUrl.replace(/^https?:\/\//, '').replace(/\/.*$/, '') || baseUrl
  }
}

export function modelLabel(model: ModelBinding | undefined): string {
  if (!model) return '—'
  if (model.kind === 'dsh') return `${model.provider} / ${model.model}`
  return `${model.model} @ ${modelHost(model.baseUrl)}`
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '').toLowerCase()
}

/** Comparable identity of a model route (ignores capacity knobs and env names). */
export function modelSignature(model: ModelBinding): string {
  if (model.kind === 'dsh') return `dsh|${model.provider.trim().toLowerCase()}|${model.model.trim().toLowerCase()}`
  return `openai|${normalizeBaseUrl(model.baseUrl)}|${model.model.trim().toLowerCase()}`
}

export interface ConflictRole {
  id: RoleId
  title: string
  kind: RoleKind
  canReview: boolean
  enabled: boolean
  model: ModelBinding
}

export interface RoleConflict {
  reviewerId: RoleId
  reviewerTitle: string
  authors: { id: RoleId; title: string }[]
}

/**
 * Find reviewer-capable roles that share a model route with an enabled
 * authoring role (lead/expert). Reviewer independence is weaker in that case.
 */
export function findRoleConflicts(roles: readonly ConflictRole[]): RoleConflict[] {
  const enabled = roles.filter(role => role.enabled)
  const reviewers = enabled.filter(role => role.canReview || role.kind === 'reviewer')
  const authors = enabled.filter(role => role.kind !== 'reviewer')
  const conflicts: RoleConflict[] = []
  for (const reviewer of reviewers) {
    const signature = modelSignature(reviewer.model)
    const matches = authors.filter(author => author.id !== reviewer.id && modelSignature(author.model) === signature)
    if (matches.length > 0) {
      conflicts.push({
        reviewerId: reviewer.id,
        reviewerTitle: reviewer.title,
        authors: matches.map(author => ({ id: author.id, title: author.title })),
      })
    }
  }
  return conflicts
}

export function conflictForRole(conflicts: readonly RoleConflict[], roleId: RoleId): RoleConflict | undefined {
  return conflicts.find(conflict => conflict.reviewerId === roleId)
}

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

export type TrustFilter = SkillTrust | 'all'

export const TRUST_FILTERS: readonly TrustFilter[] = ['all', 'curated', 'community', 'unverified', 'quarantined']

export function trustKey(trust: SkillTrust): StringKey {
  return `skills.trust.${trust}` as StringKey
}

export function skillSourceKey(source: SkillSource): StringKey {
  return `skills.source.${source}` as StringKey
}

export function filterSkills(skills: readonly SkillRecord[], query: string, trust: TrustFilter): SkillRecord[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return skills.filter(skill => {
    if (trust !== 'all' && skill.trust !== trust) return false
    if (tokens.length === 0) return true
    const haystack = [skill.id, skill.name, skill.description, skill.source, skill.trust, ...skill.tags, ...skill.roles].join(' ').toLowerCase()
    return tokens.every(token => haystack.includes(token))
  })
}

export function trustCounts(skills: readonly SkillRecord[]): Record<TrustFilter, number> {
  const counts: Record<TrustFilter, number> = { all: skills.length, curated: 0, community: 0, unverified: 0, quarantined: 0 }
  for (const skill of skills) counts[skill.trust] += 1
  return counts
}

export function parseTags(raw: string): string[] {
  const seen = new Set<string>()
  const tags: string[] = []
  for (const part of raw.split(/[,;\n]+/)) {
    const tag = part.trim().replace(/^#/, '')
    if (tag.length === 0) continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    tags.push(tag.slice(0, 40))
    if (tags.length >= 24) break
  }
  return tags
}

export function joinTags(tags: readonly string[]): string {
  return tags.join(', ')
}

export function skillRoleTitles(state: OrchestratorState, skill: SkillRecord): string[] {
  return skill.roles.map(roleId => roleTitle(state, roleId))
}

export function isSkillSelectable(skill: SkillRecord): boolean {
  return skill.trust !== 'quarantined'
}

// ---------------------------------------------------------------------------
// Task dependencies / events
// ---------------------------------------------------------------------------

export interface DependencyInfo {
  id: TaskId
  key: string
  title: string
  done: boolean
}

export function taskDependencies(run: Run, task: Task): DependencyInfo[] {
  return task.dependsOn.map(depId => {
    const dep = run.tasks.find(candidate => candidate.id === depId)
    if (!dep) return { id: depId, key: depId, title: depId, done: false }
    return { id: dep.id, key: dep.key, title: dep.title, done: dep.status === 'done' }
  })
}

export function dependencyKeys(run: Run, task: Task): string[] {
  return taskDependencies(run, task).map(dep => dep.key)
}

export function taskEvents(run: Run, taskId: TaskId) {
  return run.events.filter(event => event.taskId === taskId).slice().sort((a, b) => a.seq - b.seq)
}

// ---------------------------------------------------------------------------
// Time formatting
// ---------------------------------------------------------------------------

function parseIso(value: string | undefined): number | undefined {
  if (value === undefined || value === '') return undefined
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

export function formatClock(iso: string | undefined, lang: Lang, seconds = false): string {
  const ms = parseIso(iso)
  if (ms === undefined) return '—'
  try {
    return new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      ...(seconds ? { second: '2-digit' } : {}),
    }).format(new Date(ms))
  } catch {
    return '—'
  }
}

export function formatDateTime(iso: string | undefined, lang: Lang): string {
  const ms = parseIso(iso)
  if (ms === undefined) return '—'
  try {
    return new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-GB', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms))
  } catch {
    return '—'
  }
}

export function formatRelative(iso: string | undefined, nowMs: number, t: Translate): string {
  const ms = parseIso(iso)
  if (ms === undefined) return '—'
  const diff = Math.max(0, nowMs - ms)
  const seconds = Math.floor(diff / 1000)
  if (seconds < 5) return t('time.justNow')
  if (seconds < 60) return t('time.secondsAgo', { n: seconds })
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return t('time.minutesAgo', { n: minutes })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return t('time.hoursAgo', { n: hours })
  return t('time.daysAgo', { n: Math.floor(hours / 24) })
}

export function formatDuration(ms: number, lang: Lang): string {
  if (!Number.isFinite(ms) || ms < 0) return '—'
  const totalSeconds = Math.floor(ms / 1000)
  if (totalSeconds < 60) return lang === 'ru' ? `${totalSeconds} с` : `${totalSeconds}s`
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes < 60) {
    const secs = String(seconds).padStart(2, '0')
    return lang === 'ru' ? `${minutes} мин ${secs} с` : `${minutes}m ${secs}s`
  }
  const hours = Math.floor(minutes / 60)
  const rem = minutes % 60
  return lang === 'ru' ? `${hours} ч ${rem} мин` : `${hours}h ${rem}m`
}

export function runElapsedMs(run: Run, nowMs: number): number | undefined {
  const start = parseIso(run.startedAt ?? run.createdAt)
  if (start === undefined) return undefined
  const end = parseIso(run.finishedAt) ?? nowMs
  return Math.max(0, end - start)
}

export function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length <= max ? clean : `${clean.slice(0, Math.max(0, max - 1))}…`
}

// ---------------------------------------------------------------------------
// Error copy
// ---------------------------------------------------------------------------

export function describeError(t: Translate, error: unknown): string {
  if (isOrchestratorApiError(error)) {
    if (error.code === 'network') return t('error.network')
    if (error.code === 'invalid_response') return t('error.invalidResponse')
    if (error.code === 'aborted') return t('error.aborted')
    return error.message
  }
  const message = errorMessage(error)
  return message === 'Unknown error' ? t('error.unknown') : message
}

