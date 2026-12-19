/**
 * Wire protocol between the host plugin routes and the browser canvas.
 * Pure types and constants only; safe to import from both TypeScript programs.
 */
import type {
  IsoDate,
  JevConfig,
  JevStatus,
  OrchestratorSettings,
  OrchestratorState,
  PlaybookId,
  ReviewDepth,
  RoleConfig,
  RoleId,
  Run,
  RunActionInput,
  RunId,
  RunMode,
  SkillId,
  SkillRecord,
  TaskId,
} from './types.ts'

export const API_PREFIX = '/api/orchestrator'

export const API_ROUTES = {
  health: `${API_PREFIX}/health`,
  state: `${API_PREFIX}/state`,
  runs: `${API_PREFIX}/runs`,
  actions: `${API_PREFIX}/actions`,
  demo: `${API_PREFIX}/demo`,
  jevTest: `${API_PREFIX}/jev/test`,
  roles: `${API_PREFIX}/roles`,
  skills: `${API_PREFIX}/skills`,
  skillsImport: `${API_PREFIX}/skills/import`,
  settings: `${API_PREFIX}/settings`,
} as const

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
  /** Optional explicit overrides that bypass Jev for this run. */
  overrides?: {
    roleIds?: RoleId[]
    extraSkillIds?: SkillId[]
    reviewDepth?: ReviewDepth
    expertRoleId?: RoleId
  }
}

export interface CreateRunRequest {
  request: string
  cwd?: string
  playbookId?: PlaybookId
  mode?: RunMode
  /** Optional explicit overrides that bypass Jev for this run. */
  overrides?: {
    roleIds?: RoleId[]
    extraSkillIds?: SkillId[]
    reviewDepth?: ReviewDepth
    expertRoleId?: RoleId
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
}

export interface JevTestRequest {
  baseUrl?: string
  mode?: JevConfig['mode']
}

export interface JevTestResponse {
  status: JevStatus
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