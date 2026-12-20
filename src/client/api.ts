/**
 * Browser-side transport for the orchestrator canvas.
 *
 * The client talks to the host over exact HTTP paths under /api/orchestrator:
 * GET for state, POST for every mutation (DSH Fetch routes allow GET/HEAD/POST
 * only; ids travel in bodies). Responses are shape-checked before use so a
 * 200 with garbage can never replace the last known-good snapshot.
 *
 * No Node imports: this module is bundled into the DSH browser client and the
 * standalone preview.
 */
import {
  API_PREFIX,
  API_ROUTES,
  type CreateRunRequest,
  type CreateRunResponse,
  type RoleUpdateResponse,
  type ChatSessionResponse,
  type CreateChatSessionRequest,
  type SelectChatSessionRequest,
  type RunActionResponse,
  type SettingsPatch,
  type SettingsUpdateResponse,
  type SkillScoutRequest,
  type SkillScoutResponse,
  type SkillUpsertResponse,
  type StartDemoRequest,
  type UpdateRoleRequest,
  type UpsertSkillRequest,
  type ImportSkillRequest,
  type ImportSkillResponse,
  type JevTestRequest,
  type JevTestResponse,
  type ModelCatalogResponse,
} from '../core/protocol.ts'
import type { OrchestratorState, RoleId, RunActionInput, RunId } from '../core/types.ts'
import type { ArtifactOpenRequest, ArtifactOpenResponse, ArtifactReadRequest, ArtifactReadResponse, ArtifactRevisionRequest, ArtifactRevisionResponse, ChatRequest, ChatResponse, ChatSessionDeleteResponse, DeleteChatSessionRequest } from '../core/protocol.ts'
import {
  ROLE_DESIGN_ROUTES,
  type RoleCreateRequest,
  type RoleCreateResponse,
  type RoleDesignStartRequest,
  type RoleDesignStartResponse,
} from '../core/role-design.ts'
import {
  SKILL_REVIEW_ROUTES,
  type SkillReviewDecisionRequest,
  type SkillReviewDecisionResponse,
  type SkillReviewStartRequest,
  type SkillReviewStartResponse,
} from '../core/skill-review.ts'
import { OrchestratorApiError, isAbortError, isOrchestratorApiError } from './api-errors.ts'
import { errorFromResponse, parseJsonText } from './api-http.ts'
import {
  invalidResponse,
  parseArtifactOpenResponse,
  parseArtifactReadResponse,
  parseArtifactRevisionResponse,
  parseChatResponse,
  parseChatSessionDeleteResponse,
  parseChatSessionResponse,
  parseImportResponse,
  parseJevTestResponse,
  parseModelCatalog,
  parseRoleResponse,
  parseRunResponse,
  parseScoutResponse,
  parseSettingsResponse,
  parseSkillResponse,
  parseStateResponse,
} from './api-parsers.ts'
import { parseSkillReviewDecisionResponse, parseSkillReviewStartResponse } from './skill-review-parsers.ts'
import { parseRoleCreateResponse, parseRoleDesignStartResponse } from './role-design-parsers.ts'

export { OrchestratorApiError, isAbortError, isOrchestratorApiError } from './api-errors.ts'
export { parseStateResponse } from './api-parsers.ts'



export interface OrchestratorClient {
  /** Snapshot of settings, roles, skills, playbooks, runs, and Jev status. */
  getState(signal?: AbortSignal): Promise<OrchestratorState>
  /** POST /runs — create a run (live or demo; the host may route and plan it). */
  createRun(input: CreateRunRequest, signal?: AbortSignal): Promise<CreateRunResponse>
  /** POST /demo — deterministic simulated run for a first look at the board. */
  startDemo(input?: StartDemoRequest, signal?: AbortSignal): Promise<CreateRunResponse>
  /** POST /actions — cancel / retry_task / manual_accept / accept_final / retry_final_gate / replan / unblock / reject_task / delete_run. */
  runAction(runId: RunId, input: RunActionInput, signal?: AbortSignal): Promise<RunActionResponse>
  /** POST /roles — update one role; roleId travels in the body. */
  updateRole(roleId: RoleId, patch: Omit<UpdateRoleRequest, 'roleId'>, signal?: AbortSignal): Promise<RoleUpdateResponse>
  /** POST /skills — create (no id) or update (id present) a user/imported skill. */
  upsertSkill(input: UpsertSkillRequest, signal?: AbortSignal): Promise<SkillUpsertResponse>
  /** POST /skills/import — fetch a SKILL.md by URL into quarantine. */
  importSkill(input: ImportSkillRequest, signal?: AbortSignal): Promise<ImportSkillResponse>
  /** POST /skills/scout — search the internet, analyze candidates and import the best into quarantine. */
  scoutSkills(input: SkillScoutRequest, signal?: AbortSignal): Promise<SkillScoutResponse>
  /** POST /chat — send a normal chat message to the teamlead; starts an orchestrated run. */
  sendChatMessage(input: ChatRequest, signal?: AbortSignal): Promise<ChatResponse>
  /** POST /chat/sessions — open a new empty chat session (context reset). */
  createChatSession(input?: CreateChatSessionRequest, signal?: AbortSignal): Promise<ChatSessionResponse>
  /** POST /chat/sessions/select — switch active chat session. */
  selectChatSession(input: SelectChatSessionRequest, signal?: AbortSignal): Promise<ChatSessionResponse>
  deleteChatSession(input: DeleteChatSessionRequest, signal?: AbortSignal): Promise<ChatSessionDeleteResponse>
  /** POST /artifacts/read — read README or the final artifact text (with revision history). */
  readArtifact(input: ArtifactReadRequest, signal?: AbortSignal): Promise<ArtifactReadResponse>
  /** POST /artifacts/open — open the artifact README/file in VS Code or IntelliJ IDEA. */
  openArtifact(input: ArtifactOpenRequest, signal?: AbortSignal): Promise<ArtifactOpenResponse>
  /** POST /artifacts/revisions — send pinpoint comments to the teamlead for a revision run. */
  requestArtifactRevision(input: ArtifactRevisionRequest, signal?: AbortSignal): Promise<ArtifactRevisionResponse>
  /** POST /settings — merge a settings patch (execution / review / jev / planning). */
  updateSettings(patch: SettingsPatch, signal?: AbortSignal): Promise<SettingsUpdateResponse>
  /** POST /jev/test — probe Jev with optional draft overrides; returns status + fresh state. */
  testJev(input?: JevTestRequest, signal?: AbortSignal): Promise<JevTestResponse>
  /** POST /roles/create — add a team member from the manual form. */
  createRole(input: RoleCreateRequest, signal?: AbortSignal): Promise<RoleCreateResponse>
  /** POST /roles/design — let the teamlead design a new archetype (skills, models, competencies). */
  designRole(input: RoleDesignStartRequest, signal?: AbortSignal): Promise<RoleDesignStartResponse>
  /** POST /skills/review — teamlead analyzes a skill through the skill_review pipeline. */
  startSkillReview(input: SkillReviewStartRequest, signal?: AbortSignal): Promise<SkillReviewStartResponse>
  /** POST /skills/review/decision — agree with the teamlead: promote out of quarantine or delete. */
  decideSkillReview(input: SkillReviewDecisionRequest, signal?: AbortSignal): Promise<SkillReviewDecisionResponse>
  /** GET /models — models currently registered in DSH, grouped by provider. */
  listModels(signal?: AbortSignal): Promise<ModelCatalogResponse>
}

/**
 * Relative by default so the canvas also works when the DSH Web GUI is mounted
 * under a subpath (e.g. /plugins/...): the browser resolves 'api/orchestrator'
 * against the current document base. Pass baseUrl for an absolute override.
 */
export const DEFAULT_API_BASE = 'api/orchestrator'

export interface HttpOrchestratorClientOptions {
  /** Defaults to the relative 'api/orchestrator'; may be absolute or '/api/...'. */
  baseUrl?: string
  /** Injectable for tests and non-browser hosts. */
  fetchImpl?: typeof fetch
}

type RouteName = keyof typeof API_ROUTES | keyof typeof SKILL_REVIEW_ROUTES | keyof typeof ROLE_DESIGN_ROUTES

/**
 * HTTP implementation of OrchestratorClient.
 *
 * Errors are normalized to OrchestratorApiError:
 * - { error: { code, message, details } } bodies keep their code/message;
 * - non-JSON failures fall back to http_<status>;
 * - transport failures become code 'network';
 * - aborted requests become code 'aborted'.
 */
export class HttpOrchestratorClient implements OrchestratorClient {
  private readonly baseUrl: string
  private readonly fetchImpl: typeof fetch

  constructor(options: HttpOrchestratorClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? DEFAULT_API_BASE).replace(/\/+$/, '')
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init))
  }

  private url(route: RouteName): string {
    const path = route in API_ROUTES ? API_ROUTES[route as keyof typeof API_ROUTES] : route in SKILL_REVIEW_ROUTES ? SKILL_REVIEW_ROUTES[route as keyof typeof SKILL_REVIEW_ROUTES] : ROLE_DESIGN_ROUTES[route as keyof typeof ROLE_DESIGN_ROUTES]
    const suffix = path.slice(API_PREFIX.length)
    return this.baseUrl === '' ? path : `${this.baseUrl}${suffix}`
  }

  private async request(route: RouteName, method: 'GET' | 'POST', body?: unknown, signal?: AbortSignal): Promise<unknown> {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const init: RequestInit = {
      method,
      cache: 'no-store',
      credentials: 'same-origin',
      headers,
      ...(signal !== undefined ? { signal } : {}),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }
    let response: Response
    try {
      response = await this.fetchImpl(this.url(route), init)
    } catch (error: unknown) {
      if (isAbortError(error)) throw new OrchestratorApiError('aborted', 'Request was cancelled.', 0)
      throw new OrchestratorApiError('network', 'Network error — the orchestrator host did not respond.', 0)
    }
    const text = await response.text().catch(() => '')
    const parsed = parseJsonText(text)
    if (!response.ok) throw errorFromResponse(response, text, parsed)
    if (parsed === undefined) throw invalidResponse(`${route} was not JSON`)
    return parsed
  }

  async getState(signal?: AbortSignal): Promise<OrchestratorState> {
    return parseStateResponse(await this.request('state', 'GET', undefined, signal))
  }

  async createRun(input: CreateRunRequest, signal?: AbortSignal): Promise<CreateRunResponse> {
    return parseRunResponse(await this.request('runs', 'POST', input, signal))
  }

  async startDemo(input: StartDemoRequest = {}, signal?: AbortSignal): Promise<CreateRunResponse> {
    return parseRunResponse(await this.request('demo', 'POST', input, signal))
  }

  async runAction(runId: RunId, input: RunActionInput, signal?: AbortSignal): Promise<RunActionResponse> {
    return parseRunResponse(await this.request('actions', 'POST', { ...input, runId }, signal))
  }

  async updateRole(roleId: RoleId, patch: Omit<UpdateRoleRequest, 'roleId'>, signal?: AbortSignal): Promise<RoleUpdateResponse> {
    return parseRoleResponse(await this.request('roles', 'POST', { ...patch, roleId }, signal))
  }

  async upsertSkill(input: UpsertSkillRequest, signal?: AbortSignal): Promise<SkillUpsertResponse> {
    return parseSkillResponse(await this.request('skills', 'POST', input, signal))
  }

  async importSkill(input: ImportSkillRequest, signal?: AbortSignal): Promise<ImportSkillResponse> {
    return parseImportResponse(await this.request('skillsImport', 'POST', input, signal))
  }

  async scoutSkills(input: SkillScoutRequest, signal?: AbortSignal): Promise<SkillScoutResponse> {
    return parseScoutResponse(await this.request('skillsScout', 'POST', input, signal))
  }

  async sendChatMessage(input: ChatRequest, signal?: AbortSignal): Promise<ChatResponse> {
    return parseChatResponse(await this.request('chat', 'POST', input, signal))
  }

  async createChatSession(input: CreateChatSessionRequest = {}, signal?: AbortSignal): Promise<ChatSessionResponse> {
    return parseChatSessionResponse(await this.request('chatSessions', 'POST', input, signal))
  }

  async selectChatSession(input: SelectChatSessionRequest, signal?: AbortSignal): Promise<ChatSessionResponse> {
    return parseChatSessionResponse(await this.request('chatSessionSelect', 'POST', input, signal))
  }

  async deleteChatSession(input: DeleteChatSessionRequest, signal?: AbortSignal): Promise<ChatSessionDeleteResponse> {
    return parseChatSessionDeleteResponse(await this.request('chatSessionDelete', 'POST', input, signal))
  }

  async readArtifact(input: ArtifactReadRequest, signal?: AbortSignal): Promise<ArtifactReadResponse> {
    return parseArtifactReadResponse(await this.request('artifactRead', 'POST', input, signal))
  }

  async openArtifact(input: ArtifactOpenRequest, signal?: AbortSignal): Promise<ArtifactOpenResponse> {
    return parseArtifactOpenResponse(await this.request('artifactOpen', 'POST', input, signal))
  }

  async requestArtifactRevision(input: ArtifactRevisionRequest, signal?: AbortSignal): Promise<ArtifactRevisionResponse> {
    return parseArtifactRevisionResponse(await this.request('artifactRevisions', 'POST', input, signal))
  }

  async updateSettings(patch: SettingsPatch, signal?: AbortSignal): Promise<SettingsUpdateResponse> {
    return parseSettingsResponse(await this.request('settings', 'POST', patch, signal))
  }

  async testJev(input: JevTestRequest = {}, signal?: AbortSignal): Promise<JevTestResponse> {
    return parseJevTestResponse(await this.request('jevTest', 'POST', input, signal))
  }

  async createRole(input: RoleCreateRequest, signal?: AbortSignal): Promise<RoleCreateResponse> {
    return parseRoleCreateResponse(await this.request('createRole', 'POST', input, signal))
  }

  async designRole(input: RoleDesignStartRequest, signal?: AbortSignal): Promise<RoleDesignStartResponse> {
    return parseRoleDesignStartResponse(await this.request('designRole', 'POST', input, signal))
  }

  async startSkillReview(input: SkillReviewStartRequest, signal?: AbortSignal): Promise<SkillReviewStartResponse> {
    return parseSkillReviewStartResponse(await this.request('start', 'POST', input, signal))
  }

  async decideSkillReview(input: SkillReviewDecisionRequest, signal?: AbortSignal): Promise<SkillReviewDecisionResponse> {
    return parseSkillReviewDecisionResponse(await this.request('decision', 'POST', input, signal))
  }

  async listModels(signal?: AbortSignal): Promise<ModelCatalogResponse> {
    return parseModelCatalog(await this.request('models', 'GET', undefined, signal))
  }
}

/** Human-readable message for a thrown value. */
export function errorMessage(error: unknown): string {
  if (isOrchestratorApiError(error)) return error.message
  if (error instanceof Error && error.message.trim() !== '') return error.message
  return 'Unknown error'
}
