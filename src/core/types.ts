/**
 * Core domain types for DSH Orchestrator.
 *
 * This module is pure: no Node built-ins, no DSH imports, no network. It is
 * shared by the host runtime and the browser client (types only).
 */
// ---------------------------------------------------------------------------
// Identifiers and primitives
// ---------------------------------------------------------------------------
import type { ArtifactRevision, ChatSessionSummary, ChatTurn, EditorSettings, TaskLease } from './runtime-types.ts'
export type { TaskLease } from './runtime-types.ts'
import type { ModelUsage } from './model-usage.ts'
import type { GateDecision, Review } from './review-types.ts'
export type { GateDecision, Review, ReviewerFollowUp, ReviewerFollowUpKind } from './review-types.ts'
export type { ModelUsage } from './model-usage.ts'
export type { ArtifactComment, ArtifactRevision, ArtifactRevisionStatus, ChatSession, ChatSessionSummary, ChatTurn, EditorChoice, EditorSettings } from './runtime-types.ts'
export type RunId = string
export type TaskId = string
export type ReviewId = string
export type SkillId = string
export type RoleId = string
export type PlaybookId = string
export type EventSeq = number
export type IsoDate = string
export type RunMode = 'demo' | 'live'
export type RunStatus =
  | 'planning'
  | 'running'
  | 'needs_human'
  | 'completed'
  | 'failed'
  | 'cancelled'
export type TaskStatus =
  | 'backlog'
  | 'ready'
  | 'in_progress'
  | 'in_review'
  | 'changes_requested'
  | 'blocked'
  | 'done'
  | 'failed'
  | 'cancelled'
export type ReviewDepth = 'light' | 'standard' | 'strict'

export type ReviewVerdict = 'pass' | 'revise' | 'reject'

export type FindingSeverity = 'blocker' | 'major' | 'minor' | 'nit'

export type FindingCategory =
  | 'correctness'
  | 'requirements'
  | 'tests'
  | 'security'
  | 'architecture'
  | 'facts'
  | 'integration'
  | 'style'
  | 'other'

export type CheckStatus = 'passed' | 'failed' | 'skipped' | 'unverified'
export type CriterionStatus = 'met' | 'not_met' | 'unverified' | 'n/a'

export type GateOutcome = 'pass' | 'revise' | 'reject' | 'escalate'

export type SkillSource = 'builtin' | 'imported' | 'user'
export type SkillTrust = 'curated' | 'community' | 'unverified' | 'quarantined'
// ---------------------------------------------------------------------------
// Models and roles
// ---------------------------------------------------------------------------

/** A route that goes through the running DSH model registry and tool loop. */
export interface DshModelBinding {
  kind: 'dsh'
  /** DSH provider id registered in the running DSH model catalog. */
  provider: string
  /** Provider-owned model id. */
  model: string
  reasoningEffort?: string
  maxTokens?: number
}

/** A direct OpenAI-compatible endpoint, useful for non-tool roles such as reviewers. */
export interface OpenAIModelBinding {
  kind: 'openai'
  baseUrl: string
  model: string
  /** Name of the environment variable holding the API key; never the key itself. */
  apiKeyEnv?: string
  maxTokens?: number
}

export type ModelBinding = DshModelBinding | OpenAIModelBinding

export type RoleKind = 'lead' | 'expert' | 'reviewer'

export interface RoleConfig {
  id: RoleId
  title: string
  /** Short user-facing description of the archetype's mission. */
  description: string
  kind: RoleKind
  /** Built-in role instruction used when the role works a task or reviews it. */
  systemPrompt: string; archetypeVersion?: number | undefined
  model: ModelBinding
  /** True when the model is auto-selected from the DSH model registry; resolved at runtime and editable in Team. */
  modelAuto?: boolean | undefined
  /** Optional degraded-mode model used when the primary provider fails (registry-resolved when fallbackAuto). */
  fallbackModel?: ModelBinding
  /** True when the fallback is auto-selected from the DSH registry; explicit user fallbacks set this to false. */
  fallbackAuto?: boolean | undefined
  /** Default skills for this role; a task may add more. */
  skillIds: SkillId[]
  /** Extra review skills applied when this role acts as a reviewer. */
  reviewSkillIds?: SkillId[]
  /** Whether this role may be assigned as a task reviewer. */
  canReview: boolean
  /** Short accent token used by the board (e.g. "violet", "cyan"). */
  accent?: string
  /** Competencies the archetype is expected to cover (manual or teamlead authoring). */
  competencies?: string[] | undefined
  /** Run that designed this role through the teamlead pipeline (audit / UI grouping). */
  originRunId?: RunId | undefined
  /** True for roles created manually or by the teamlead (not built-in archetypes). */
  custom?: boolean | undefined
  enabled: boolean
  updatedAt?: IsoDate
}

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

export interface SkillMeta {
  id: SkillId
  name: string
  description: string
  version: string
  roles: RoleId[]
  tags: string[]
  source: SkillSource
  trust: SkillTrust
  license?: string | undefined
  /** Original URL for imported/scouted skills (provenance and dedupe). */
  sourceUrl?: string | undefined
  /** Content hash of the SKILL.md body (sha256 hex), when known. */
  hash?: string | undefined
  builtin?: boolean | undefined
  createdAt?: IsoDate | undefined
  updatedAt?: IsoDate | undefined
}

export interface SkillRecord extends SkillMeta {
  /** Full Markdown body of the skill (frontmatter removed or kept; host normalizes). */
  content: string
}

export interface SkillCatalogView {
  id: SkillId
  name: string
  description: string
  roles: string[]
  tags: string[]
  trust: SkillTrust
}

// ---------------------------------------------------------------------------
// Playbooks, tasks, reviews
// ---------------------------------------------------------------------------

export interface VerificationCommand {
  name: string
  /** Shell command executed in the run's working directory by the host verifier. */
  command: string
  required: boolean
  timeoutMs?: number
}

export interface VerificationSpec {
  commands: VerificationCommand[]
  /** Require a source citation for each factual claim (research / fact answers). */
  requireSources?: boolean
  /** Require a diff or changed-file list (code tasks). */
  requireDiff?: boolean
}

export interface ReviewPolicy {
  /** The mandatory review gate. Always true for artifact-producing tasks. */
  required: boolean
  depth: ReviewDepth
  /** Role assigned as reviewer; normally the independent `reviewer` role. */
  reviewerRoleId: RoleId
  /** Review skills injected into the reviewer prompt. */
  skillIds: SkillId[]
  /** Per-task revision budget; falls back to the run limit when omitted. */
  maxRevisions?: number
}

export interface FinalReviewPolicy {
  required: boolean
  reviewerRoleId: RoleId
  skillIds: SkillId[]
  maxRevisions?: number
}

export interface Playbook {
  id: PlaybookId
  title: string
  description: string
  whenToUse: string
  stages: string[]
  /** Default review depth for tasks in this playbook. */
  reviewDepth: ReviewDepth
  finalReview: FinalReviewPolicy
}

export interface TaskSeed {
  /** Stable key local to the run, used for dependencies before IDs are assigned. */
  key: string
  title: string
  description: string
  roleId: RoleId
  stage: string
  dependsOnKeys: string[]
  skillIds: SkillId[]
  acceptanceCriteria: string[]
  writeScopes: string[]
  review: ReviewPolicy
  verification?: VerificationSpec
  /** Marks tasks whose artifact must contain code/diff evidence. */
  producesCode?: boolean
}

export interface EvidenceItem {
  kind: 'command' | 'file' | 'url' | 'quote' | 'note'
  label: string
  value: string
  /** For command evidence: whether the command succeeded. */
  passed?: boolean
}
export interface Artifact {
  /** Human-readable result summary; the only part always required. */
  summary: string
  /** Optional full answer or code block. */
  content?: string
  files?: string[]
  links?: string[]
  evidence?: EvidenceItem[]
  /** Structured payload produced by the executor (e.g. plan JSON). */
  structured?: unknown
  /** True when produced by the deterministic demo runner. */
  demo?: boolean
}

export interface Finding {
  id: string
  severity: FindingSeverity
  category: FindingCategory
  title: string
  /** Concrete evidence: file:line, command output, quote, URL. */
  evidence: string
  /** What the author must change for blocker/major findings. */
  requiredFix?: string
  location?: string
}

export interface ReviewCheck {
  name: string
  status: CheckStatus
  required: boolean
  command?: string
  evidence?: string
}

export interface ReviewCriterion {
  criterion: string
  status: CriterionStatus
  evidence?: string
}

export interface Task {
  id: TaskId
  runId: RunId
  key: string
  title: string
  description: string
  roleId: RoleId
  stage: string
  status: TaskStatus
  /** Task IDs this task waits for. */
  dependsOn: TaskId[]
  skillIds: SkillId[]
  acceptanceCriteria: string[]
  writeScopes: string[]
  review: ReviewPolicy
  verification?: VerificationSpec
  producesCode?: boolean
  /** 1-based expert attempt counter. */
  attempts: number
  /** 1-based review round counter. */
  reviewRound: number
  artifact?: Artifact
  reviews: Review[]
  latestReviewId?: ReviewId
  /** Findings carried back to the expert on the next attempt. */
  revisionFeedback?: string | undefined
  revisionsUsed?: number | undefined
  /** Retry after a watchdog stall on the role's documented fallback model. */
  forceFallbackModel?: boolean | undefined
  blockedReason?: string | undefined
  error?: string | undefined
  /** Last failure/blocked reason carried into the next attempt prompt (retry_task/replan); cleared by successful progress. */
  retryContext?: string | undefined
  /** pending ask_lead request pausing this task; cleared when the user answers or the task is retried. */
  inputRequestId?: string | undefined
  /** User answer relayed by the teamlead to the next attempt of this task. */
  inputAnswer?: import('./input-requests.ts').TaskInputAnswer | undefined
  /** Attempt number that was paused by ask_lead (stale attempt results are ignored). */
  pausedAttempt?: number | undefined
  /** Guard redirects: retries after role-boundary violations with capable-subagent handoff (loop protection). */
  guardRedirects?: number | undefined
  /** Signature of each guard violation already redirected for this task (same signature twice = loop). */
  guardSignatures?: string[] | undefined
  /** Incomplete/monologue artifact rejections in the current attempt cycle (loop protection; reset on accepted artifact). */
  artifactRejects?: number | undefined
  /** Lease metadata reserved for remote workers; unused in local M0/M1. */
  lease?: TaskLease
  /** Model tokens/activity spent on this task (author attempts + task reviews). */
  usage?: ModelUsage | undefined; agentTrace?: import('./agent-trace.ts').AgentTrace | undefined
  createdAt: IsoDate
  startedAt?: IsoDate | undefined
  finishedAt?: IsoDate | undefined
  updatedAt?: IsoDate
}


// ---------------------------------------------------------------------------
// Routing (Jev + fallback)
// ---------------------------------------------------------------------------

export type RoutingSource = 'jev' | 'heuristic' | 'user' | 'llm-router'

export interface RoutingOverrides {
  playbookId?: PlaybookId
  roleIds?: RoleId[]
  extraSkillIds?: SkillId[]
  reviewDepth?: ReviewDepth
  expertRoleId?: RoleId
  /** Per-run teamlead model override; applied only to the teamlead role (author/reviewer/final gate). */
  leadModel?: { provider: string; model: string } | undefined
}

export interface RoutingDecision {
  source: RoutingSource
  mode?: string | undefined
  endpoint?: string | undefined
  model?: string | undefined
  latencyMs?: number | undefined
  confidence?: number | undefined
  fallbackReason?: string | undefined
  catalogRevision?: string | undefined
  playbookId: PlaybookId
  /** Ordered role ids needed for the selected playbook (excluding reviewer only if clear). */
  roleIds: RoleId[]
  /** Role used for the `$expert` placeholder in quick_answer. */
  expertRoleId?: RoleId
  skillIds: SkillId[]
  reviewDepth: ReviewDepth
  rationale?: string
  overrides?: RoutingOverrides
}

export interface JevQuestion {
  id: string
  type: 'choice' | 'noul' | 'score'
  prompt: string
  choices?: string[]
}

export interface JevRequestPayload {
  state: Record<string, unknown>
  questions: JevQuestion[]
}

/** Normalized answer for one typed question, independent of Jev's wire dialect. */
export interface JevAnswer {
  choice?: string
  /** Probability/confidence of the selected choice or yes/no answer, 0..1. */
  confidence?: number
  noul?: boolean
  score?: number
}

export type JevAnswers = Record<string, JevAnswer>

// ---------------------------------------------------------------------------
// Runs, events, settings
// ---------------------------------------------------------------------------

export type RunEventType =
  | 'run.created'
  | 'run.started'
  | 'route.decided'
  | 'task.started'
  | 'task.artifact'
  | 'task.verification'
  | 'task.review_started'
  | 'task.reviewed'
  | 'task.model_fallback'
  | 'run.model_fallback'
  | 'artifact.revision_requested'
  | 'artifact.revision_updated'
  | 'task.revised'
  | 'task.done'
  | 'task.blocked'
  | 'task.failed'
  | 'task.cancelled'
  | 'run.final_review_started'
  | 'run.final_review_progress'
  | 'run.input_requested'
  | 'run.input_answered'
  | 'run.final_reviewed'
  | 'run.completed'
  | 'run.needs_human'
  | 'run.failed'
  | 'run.cancelled'
  | 'run.recovered'
  | 'settings.updated'
  | 'role.updated'
  | 'skill.updated'
  | 'jev.checked'
  | 'demo.step'

export interface RunEvent {
  seq: EventSeq
  runId: RunId
  at: IsoDate
  type: RunEventType | string
  message: string
  taskId?: TaskId
  data?: Record<string, unknown>
}

export interface RunCounters {
  revisions: number
  tasksTotal: number
  tasksDone: number
}
export interface Run {
  id: RunId
  request: string
  cwd?: string
  mode: RunMode
  demo: boolean
  status: RunStatus
  playbookId: PlaybookId
  routing: RoutingDecision
  tasks: Task[]
  finalReview: FinalReviewPolicy
  finalReviewRecord?: Review
  finalReviewDecision?: GateDecision
  /** Questions from agents relayed by the teamlead to the user in chat (ask_lead); pending ones pause the run. */
  inputRequests?: import('./input-requests.ts').InputRequest[] | undefined
  /** Live trace/reasoning of the final delivery gate reviewer (live DSH only). */
  finalReviewTrace?: import('./agent-trace.ts').AgentTrace | undefined
  /** Small PR delivery / human gate state (live git coder runs). */
  delivery?: import('./delivery.ts').RunDelivery
  /** Model tokens/activity across all tasks and the final gate (live DSH only). */
  usage?: ModelUsage | undefined
  /** Source run when this run was created to revise a final artifact. */
  revisionOf?: RunId
  /** Artifact revision requests recorded on the source run. */
  artifactRevisions?: ArtifactRevision[]
  /** Final artifact returned to the user. */
  artifact?: Artifact
  counters: RunCounters
  limits: ReviewLimits
  statusReason?: string | undefined
  error?: string | undefined
  createdAt: IsoDate
  updatedAt: IsoDate
  startedAt?: IsoDate | undefined
  finishedAt?: IsoDate | undefined
  /** Origin of the run: ordinary UI/board or the teamlead chat. */
  origin?: 'chat' | 'ui'
  /** Monotone snapshot revision for optimistic UI and persistence. */
  revision: number
  eventSeq: number
  events: RunEvent[]
}

export interface ReviewLimits {
  maxRevisionsPerTask: number
  maxRevisionsPerRun: number
  maxTasksPerRun: number
  reviewerTimeoutMs: number
  taskTimeoutMs: number
}

export interface ExecutionSettings {
  /** Default execution mode when a run does not override it. */
  defaultMode: RunMode
  /** Subagent provider name used for live runs (normally `spawn`). */
  memberProvider: string
  maxConcurrentTasks: number
  /** Delay between simulated demo steps; makes board movement observable. */
  demoDelayMs: number
  /** Optional anchor/lead agent model override for live runs. */
  anchorModel?: ModelBinding
}

export type JevMode = 'auto' | 'systemone' | 'decide' | 'openai' | 'heuristic'

export interface JevConfig {
  enabled: boolean
  mode: JevMode
  baseUrl: string
  systemOnePath: string
  /** Model id for openai-compatible Jev gateways (e.g. autojev/quality). */
  model: string
  /** Environment variable name holding the Jev API key, if any. */
  apiKeyEnv: string
  timeoutMs: number
  confidenceThreshold: number
}

export interface PlanningSettings {
  mode: 'template' | 'llm'
}

export interface OrchestratorSettings {
  execution: ExecutionSettings
  review: ReviewLimits
  jev: JevConfig
  planning: PlanningSettings
  editor: EditorSettings
}

export interface JevStatus {
  configured: boolean
  reachable: boolean
  mode: JevMode
  endpoint?: string
  model?: string
  checkedAt?: IsoDate
  latencyMs?: number
  detail?: string
}

export interface PlaybookSummary {
  id: PlaybookId
  title: string
  description: string
  whenToUse: string
  stages: string[]
  reviewDepth: ReviewDepth
  finalReviewRequired: boolean
}

export interface OrchestratorCapabilities {
  demo: boolean
  liveExecution: boolean
  remoteWorkers: boolean
  skillImport: boolean
  skillScout: boolean
}

/** The complete state snapshot served to the canvas and consumed by tests. */
export interface OrchestratorState {
  version: string
  revision: number
  generatedAt: IsoDate
  settings: OrchestratorSettings
  roles: RoleConfig[]
  skills: SkillRecord[]
  playbooks: PlaybookSummary[]
  runs: Run[]
  activeRunId?: RunId | undefined
  /** Active teamlead chat transcript (user messages; lead replies are derived from runs). */
  chat?: ChatTurn[]
  /** Chat sessions (newest first) for the session switcher. */
  chatSessions?: ChatSessionSummary[]
  activeChatSessionId?: string
  jev: JevStatus
  capabilities: OrchestratorCapabilities
}

export interface RunSummary {
  id: RunId
  request: string
  status: RunStatus
  playbookId: PlaybookId
  mode: RunMode
  createdAt: IsoDate
  updatedAt: IsoDate
  taskCount: number
  doneCount: number
  openFindings: number
  revisions: number
}

export type RunAction =
  | 'cancel'
  | 'retry_task'
  | 'manual_accept'
  | 'replan'
  | 'unblock'
  | 'reject_task'
  | 'delete_run' | 'accept_final' | 'retry_final_gate' | 'approve_merge' | 'detect_pr_approval'

export interface RunActionInput {
  action: RunAction
  taskId?: TaskId
  reason?: string
}

export interface ActorInfo {
  /** "owner" for the authenticated DSH browser, or a worker id. */
  id: string
  kind: 'human' | 'worker' | 'system'
}

export interface RunActionRecord {
  action: RunAction
  taskId?: TaskId
  reason?: string
  actor: ActorInfo
  at: IsoDate
}