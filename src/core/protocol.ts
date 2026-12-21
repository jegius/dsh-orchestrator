/**
 * Wire protocol between the host plugin routes and the browser canvas.
 * Pure types and constants only; safe to import from both TypeScript programs.
 */
import type { ArtifactTreeNode } from './artifact-tree.ts'
import type {
  IsoDate,
  JevConfig,
  JevStatus,
  OrchestratorSettings,
  OrchestratorState,
  PlaybookId,
  ReviewDepth,
  ArtifactRevision,
  EditorChoice,
  RoleConfig,
  RoleId,
  Run,
  RunActionInput,
  RunId,
  RunMode,
  SkillId,
  SkillRecord,
} from './types.ts'
export const API_PREFIX = '/api/orchestrator'

export const API_ROUTES = {
  health: `${API_PREFIX}/health`,
  state: `${API_PREFIX}/state`,
  models: `${API_PREFIX}/models`,
  runs: `${API_PREFIX}/runs`,
  actions: `${API_PREFIX}/actions`,
  demo: `${API_PREFIX}/demo`,
  jevTest: `${API_PREFIX}/jev/test`,
  roles: `${API_PREFIX}/roles`,
  skills: `${API_PREFIX}/skills`,
  skillsImport: `${API_PREFIX}/skills/import`,
  skillsScout: `${API_PREFIX}/skills/scout`,
  artifactRead: `${API_PREFIX}/artifacts/read`,
  chat: `${API_PREFIX}/chat`,
  chatSessions: `${API_PREFIX}/chat/sessions`,
  chatSessionSelect: `${API_PREFIX}/chat/sessions/select`,
  chatSessionDelete: `${API_PREFIX}/chat/sessions/delete`,
  artifactOpen: `${API_PREFIX}/artifacts/open`,
  artifactRevisions: `${API_PREFIX}/artifacts/revisions`,
  settings: `${API_PREFIX}/settings`,
} as const
export type { ChatRequest, ChatResponse, CreateChatSessionRequest, SelectChatSessionRequest, ChatSessionResponse, DeleteChatSessionRequest, ChatSessionDeleteResponse } from './chat-protocol.ts'

/**
 * All host routes are exact paths registered through ctx.connection.fetch.
 * Entity ids travel in request bodies or query strings, never in path segments.
 * DSH exact Fetch routes support only GET, HEAD and POST, so every mutation
 * (including role, skill and settings updates) is a POST.
 */
export interface CreateRunRequest {
  request: string
  cwd?: string
  playbookId?: PlaybookId
  mode?: RunMode
  /** Human review gate for small PRs (default true). false = full-access-style opt-out: PRs auto-merge after tests/reviews. */
  humanGate?: boolean
  /** Optional explicit overrides that bypass Jev for this run. */
  overrides?: {
    roleIds?: RoleId[]
    extraSkillIds?: SkillId[]
    reviewDepth?: ReviewDepth
    expertRoleId?: RoleId
    /** Per-run teamlead model override (DSH catalog provider/model); does not change stored roles. */
    leadModel?: { provider: string; model: string }
  }
}

export interface CreateRunResponse {
  run: Run
  state: OrchestratorState
}

export interface RunActionRequest extends RunActionInput {
  runId: RunId
}

export interface RunActionResponse {
  run: Run
  state: OrchestratorState
}

export interface StateResponse extends OrchestratorState {}

export interface StartDemoRequest {
  request?: string
  playbookId?: PlaybookId
  cwd?: string
}

export interface HealthResponse {
  ok: true
  plugin: 'dsh-orchestrator'
  version: string
  now: IsoDate
  jev: JevStatus
  execution: {
    defaultMode: RunMode
    liveExecution: boolean
  }
}

export interface UpdateRoleRequest {
  roleId: RoleId
  title?: string
  description?: string
  systemPrompt?: string
  model?: RoleConfig['model']
  skillIds?: SkillId[]
  reviewSkillIds?: SkillId[]
  canReview?: boolean
  accent?: string
  enabled?: boolean
}

export interface UpsertSkillRequest {
  /** Omit to create a new user skill. */
  id?: SkillId
  name: string
  description: string
  content: string
  roles?: RoleId[]
  tags?: string[]
  version?: string
  license?: string
}

export interface ImportSkillRequest {
  url: string
  roleIds?: RoleId[]
  tags?: string[]
  /** Legacy flag kept for wire compatibility; imports always land in quarantine. Activation requires an explicit edit/save. */
  activate?: boolean
}

export interface ImportSkillResponse {
  skill: SkillRecord
  quarantine: boolean
  state: OrchestratorState
}

export interface RoleUpdateResponse {
  role: RoleConfig
  state: OrchestratorState
}

export interface SkillUpsertResponse {
  skill: SkillRecord
  state: OrchestratorState
}

export interface SettingsUpdateResponse {
  state: OrchestratorState
}

export interface SettingsPatch {
  execution?: Partial<OrchestratorSettings['execution']>
  review?: Partial<OrchestratorSettings['review']>
  jev?: Partial<OrchestratorSettings['jev']>
  planning?: Partial<OrchestratorSettings['planning']>
  editor?: Partial<OrchestratorSettings['editor']>
}

/** One model advertised by a DSH LLM provider (from ctx.llm.listModels). */
export interface DshModelOption {
  provider: string
  id: string
  name: string
  description?: string
}

/** Models registered for one DSH provider route. */
export interface DshProviderModels {
  id: string
  name: string
  models: DshModelOption[]
  error?: string
}

/** GET /models — the model catalog currently registered in DSH. */
export interface ModelCatalogResponse {
  providers: DshProviderModels[]
  fetchedAt: IsoDate
  detail?: string
}

export interface JevTestRequest {
  baseUrl?: string
  mode?: JevConfig['mode']
}

export interface JevTestResponse {
  status: JevStatus
  state: OrchestratorState
}

export interface SkillScoutRequest {
  /** Topic or task description, e.g. "React accessibility" or "PostgreSQL migrations". */
  query: string
  /** Optional role filter/inference hint; defaults to roles inferred from the query. */
  roles?: RoleId[]
  /** How many of the best candidates to import (1..5, default 3). */
  limit?: number
}

export interface SkillScoutCandidate {
  url: string
  repo: string
  name: string
  description: string
  stars: number
  /** Combined analysis score 0..1. */
  score: number
  /** Why the scout selected or rejected this candidate. */
  why: string
  tags: string[]
  roles: RoleId[]
  status: 'imported' | 'skipped' | 'rejected' | 'error'
  skillId?: string
  error?: string
  risk?: string[]
}

export interface SkillScoutResponse {
  query: string
  analysis: 'llm' | 'heuristic'
  candidates: SkillScoutCandidate[]
  imported: number
  report: string
  state: OrchestratorState
}

export interface ArtifactCommentInput {
  text: string
  quote?: string
  line?: number
  file?: string
}

export interface ArtifactReadRequest {
  runId: RunId
  /** Optional file from artifact.files; defaults to README or the artifact text. */
  file?: string
}

export interface ArtifactReadResponse {
  runId: RunId
  title: string
  kind: 'readme' | 'file' | 'artifact-text'
  file?: string
  content: string
  truncated: boolean
  files: string[]
  revisions: ArtifactRevision[]
  /** Directory bundle: absolute root path, display name, main file and nested tree. */
  root?: string
  rootName?: string
  mainFile?: string
  tree?: ArtifactTreeNode[]
}

export interface ArtifactOpenRequest {
  runId: RunId
  editor?: EditorChoice
  file?: string
  /** Resolve the path/app only; do not launch the editor (tests). */
  dryRun?: boolean
}

export interface ArtifactOpenResponse {
  runId: RunId
  editor: EditorChoice
  app: string
  path: string
  opened: boolean
  materialized: boolean
}

export interface ArtifactRevisionRequest {
  runId: RunId
  comments: ArtifactCommentInput[]
  note?: string
}

export interface ArtifactRevisionResponse {
  revision: ArtifactRevision
  /** The new revision run. */
  run: Run
  sourceRun: Run
  state: OrchestratorState
}

export interface ApiErrorBody {
  error: {
    code: string
    message: string
    details?: unknown
  }
}

export interface ApiSuccess<T> {
  ok: true
  value: T
}

export type ApiResult<T> = ApiSuccess<T> | { ok: false; error: ApiErrorBody['error'] }

/** Error codes shared by host responses and client handling. */
export const ERROR_CODES = {
  badRequest: 'bad_request',
  notFound: 'not_found',
  conflict: 'conflict',
  limit: 'limit_exceeded',
  busy: 'busy',
  forbidden: 'forbidden',
  internal: 'internal',
} as const

export const ORCHESTRATOR_PANEL_ID = 'orchestrator'

export const DEFAULT_STATE_RUN_LIMIT = 12