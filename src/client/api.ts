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
  type ArtifactOpenRequest,
  type ArtifactOpenResponse,
  type ArtifactReadRequest,
  type ArtifactReadResponse,
  type ArtifactRevisionRequest,
  type ArtifactRevisionResponse,
  type ChatRequest,
  type ChatResponse,
  type CreateRunRequest,
  type CreateRunResponse,
  type ImportSkillRequest,
  type ImportSkillResponse,
  type JevTestRequest,
  type JevTestResponse,
  type ModelCatalogResponse,
  type RoleUpdateResponse,
  type RunActionResponse,
  type SettingsPatch,
  type SettingsUpdateResponse,
  type SkillScoutRequest,
  type SkillScoutResponse,
  type SkillUpsertResponse,
  type StartDemoRequest,
  type UpdateRoleRequest,
  type UpsertSkillRequest,
} from '../core/protocol.ts'
import type { OrchestratorState, RoleId, RunActionInput, RunId } from '../core/types.ts'

/** Business error surfaced by the host as { error: { code, message, details? } }. */
export class OrchestratorApiError extends Error {
  readonly code: string
  readonly status: number
  readonly details?: unknown

  constructor(code: string, message: string, status = 0, details?: unknown) {
    super(message)
    this.name = 'OrchestratorApiError'
    this.code = code
    this.status = status
    this.details = details
  }
}

export function isOrchestratorApiError(error: unknown): error is OrchestratorApiError {
  return error instanceof OrchestratorApiError
}

/** Abort errors and our own 'aborted' code are expected during unmount/run switch. */
export function isAbortError(error: unknown): boolean {
  if (isOrchestratorApiError(error)) return error.code === 'aborted'
  if (error instanceof DOMException && error.name === 'AbortError') return true
  if (error instanceof Error && error.name === 'AbortError') return true
  return false
}

export interface OrchestratorClient {
  /** Snapshot of settings, roles, skills, playbooks, runs, and Jev status. */
  getState(signal?: AbortSignal): Promise<OrchestratorState>
  /** POST /runs — create a run (live or demo; the host may route and plan it). */
  createRun(input: CreateRunRequest, signal?: AbortSignal): Promise<CreateRunResponse>
  /** POST /demo — deterministic simulated run for a first look at the board. */
  startDemo(input?: StartDemoRequest, signal?: AbortSignal): Promise<CreateRunResponse>
  /** POST /actions — cancel / retry_task / manual_accept / replan / unblock / reject_task. */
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

type RouteName = keyof typeof API_ROUTES

function invalidResponse(what: string): OrchestratorApiError {
  return new OrchestratorApiError('invalid_response', `The host returned an unexpected response (${what}).`, 0)
}

function asRecord(value: unknown, what: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw invalidResponse(what)
  return value as Record<string, unknown>
}

function requireState(value: unknown, what: string): OrchestratorState {
  const record = asRecord(value, what)
  if (typeof record['revision'] !== 'number') throw invalidResponse(`${what}.revision`)
  if (!Array.isArray(record['runs'])) throw invalidResponse(`${what}.runs`)
  if (!Array.isArray(record['roles'])) throw invalidResponse(`${what}.roles`)
  if (!Array.isArray(record['skills'])) throw invalidResponse(`${what}.skills`)
  if (!Array.isArray(record['playbooks'])) throw invalidResponse(`${what}.playbooks`)
  if (record['settings'] === null || typeof record['settings'] !== 'object') throw invalidResponse(`${what}.settings`)
  if (record['jev'] === null || typeof record['jev'] !== 'object') throw invalidResponse(`${what}.jev`)
  for (const run of record['runs'] as unknown[]) {
    const r = asRecord(run, `${what}.runs[]`)
    if (typeof r['id'] !== 'string' || typeof r['status'] !== 'string' || !Array.isArray(r['tasks'])) {
      throw invalidResponse(`${what}.runs[].shape`)
    }
  }
  return record as unknown as OrchestratorState
}

function requireEntity(value: unknown, what: string): void {
  const record = asRecord(value, what)
  if (typeof record['id'] !== 'string') throw invalidResponse(`${what}.id`)
}

/** Validate GET /state. Exported for tests and the preview mock. */
export function parseStateResponse(value: unknown): OrchestratorState {
  return requireState(value, 'state')
}

function parseRunResponse(value: unknown): CreateRunResponse {
  const record = asRecord(value, 'run response')
  const state = requireState(record['state'], 'run response.state')
  requireEntity(record['run'], 'run response.run')
  return { run: record['run'] as CreateRunResponse['run'], state }
}

function parseRoleResponse(value: unknown): RoleUpdateResponse {
  const record = asRecord(value, 'role response')
  const state = requireState(record['state'], 'role response.state')
  requireEntity(record['role'], 'role response.role')
  return { role: record['role'] as RoleUpdateResponse['role'], state }
}

function parseSkillResponse(value: unknown): SkillUpsertResponse {
  const record = asRecord(value, 'skill response')
  const state = requireState(record['state'], 'skill response.state')
  requireEntity(record['skill'], 'skill response.skill')
  return { skill: record['skill'] as SkillUpsertResponse['skill'], state }
}

function parseImportResponse(value: unknown): ImportSkillResponse {
  const record = asRecord(value, 'import response')
  const state = requireState(record['state'], 'import response.state')
  requireEntity(record['skill'], 'import response.skill')
  if (typeof record['quarantine'] !== 'boolean') throw invalidResponse('import response.quarantine')
  return { skill: record['skill'] as ImportSkillResponse['skill'], quarantine: record['quarantine'], state }
}

function parseChatResponse(value: unknown): ChatResponse {
  const record = asRecord(value, 'chat response')
  const state = requireState(record['state'], 'chat response.state')
  requireEntity(record['run'], 'chat response.run')
  requireEntity(record['turn'], 'chat response.turn')
  return { turn: record['turn'] as ChatResponse['turn'], run: record['run'] as ChatResponse['run'], state }
}

function parseArtifactReadResponse(value: unknown): ArtifactReadResponse {
  const record = asRecord(value, 'artifact read response')
  if (typeof record['runId'] !== 'string' || typeof record['title'] !== 'string' || typeof record['content'] !== 'string' || typeof record['truncated'] !== 'boolean') {
    throw invalidResponse('artifact read response.shape')
  }
  if (record['kind'] !== 'readme' && record['kind'] !== 'file' && record['kind'] !== 'artifact-text') throw invalidResponse('artifact read response.kind')
  if (!Array.isArray(record['files']) || !Array.isArray(record['revisions'])) throw invalidResponse('artifact read response.lists')
  return {
    runId: record['runId'],
    title: record['title'],
    kind: record['kind'],
    ...(typeof record['file'] === 'string' ? { file: record['file'] } : {}),
    content: record['content'],
    truncated: record['truncated'],
    files: record['files'] as string[],
    revisions: record['revisions'] as ArtifactReadResponse['revisions'],
  }
}

function parseArtifactOpenResponse(value: unknown): ArtifactOpenResponse {
  const record = asRecord(value, 'artifact open response')
  if (typeof record['runId'] !== 'string' || typeof record['editor'] !== 'string' || typeof record['app'] !== 'string' || typeof record['path'] !== 'string' || typeof record['opened'] !== 'boolean' || typeof record['materialized'] !== 'boolean') {
    throw invalidResponse('artifact open response.shape')
  }
  return {
    runId: record['runId'],
    editor: record['editor'] as ArtifactOpenResponse['editor'],
    app: record['app'],
    path: record['path'],
    opened: record['opened'],
    materialized: record['materialized'],
  }
}

function parseArtifactRevisionResponse(value: unknown): ArtifactRevisionResponse {
  const record = asRecord(value, 'artifact revision response')
  const state = requireState(record['state'], 'artifact revision response.state')
  requireEntity(record['run'], 'artifact revision response.run')
  requireEntity(record['sourceRun'], 'artifact revision response.sourceRun')
  requireEntity(record['revision'], 'artifact revision response.revision')
  return {
    revision: record['revision'] as ArtifactRevisionResponse['revision'],
    run: record['run'] as ArtifactRevisionResponse['run'],
    sourceRun: record['sourceRun'] as ArtifactRevisionResponse['sourceRun'],
    state,
  }
}

function parseScoutResponse(value: unknown): SkillScoutResponse {
  const record = asRecord(value, 'scout response')
  const state = requireState(record['state'], 'scout response.state')
  if (typeof record['query'] !== 'string' || typeof record['report'] !== 'string' || typeof record['imported'] !== 'number') {
    throw invalidResponse('scout response.shape')
  }
  if (record['analysis'] !== 'llm' && record['analysis'] !== 'heuristic') throw invalidResponse('scout response.analysis')
  if (!Array.isArray(record['candidates'])) throw invalidResponse('scout response.candidates')
  return {
    query: record['query'],
    analysis: record['analysis'],
    candidates: record['candidates'] as SkillScoutResponse['candidates'],
    imported: record['imported'],
    report: record['report'],
    state,
  }
}

function parseSettingsResponse(value: unknown): SettingsUpdateResponse {
  const record = asRecord(value, 'settings response')
  return { state: requireState(record['state'], 'settings response.state') }
}

function parseJevTestResponse(value: unknown): JevTestResponse {
  const record = asRecord(value, 'jev test response')
  const state = requireState(record['state'], 'jev test response.state')
  const status = asRecord(record['status'], 'jev test response.status')
  if (typeof status['reachable'] !== 'boolean' || typeof status['mode'] !== 'string') {
    throw invalidResponse('jev test response.status.shape')
  }
  return { status: record['status'] as JevTestResponse['status'], state }
}

function parseModelCatalog(value: unknown): ModelCatalogResponse {
  const record = asRecord(value, 'models response')
  if (!Array.isArray(record['providers'])) throw invalidResponse('models response.providers')
  const providers = record['providers'].map((entry, index) => {
    const provider = asRecord(entry, 'models response.providers[' + index + ']')
    if (typeof provider['id'] !== 'string' || typeof provider['name'] !== 'string' || !Array.isArray(provider['models'])) {
      throw invalidResponse('models response.providers[' + index + '].shape')
    }
    const models = provider['models'].map((model, modelIndex) => {
      const item = asRecord(model, 'models response.providers[' + index + '].models[' + modelIndex + ']')
      if (typeof item['provider'] !== 'string' || typeof item['id'] !== 'string' || typeof item['name'] !== 'string') {
        throw invalidResponse('models response.providers[' + index + '].models[' + modelIndex + '].shape')
      }
      return item as unknown as ModelCatalogResponse['providers'][number]['models'][number]
    })
    return { ...provider, models } as unknown as ModelCatalogResponse['providers'][number]
  })
  return {
    providers,
    fetchedAt: typeof record['fetchedAt'] === 'string' ? record['fetchedAt'] : new Date().toISOString(),
    ...(typeof record['detail'] === 'string' ? { detail: record['detail'] } : {}),
  }
}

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
    const suffix = API_ROUTES[route].slice(API_PREFIX.length)
    return this.baseUrl === '' ? API_ROUTES[route] : `${this.baseUrl}${suffix}`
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
    let text = ''
    try {
      text = await response.text()
    } catch {
      text = ''
    }
    let parsed: unknown
    let parsedOk = false
    if (text.trim() !== '') {
      try {
        parsed = JSON.parse(text)
        parsedOk = true
      } catch {
        parsedOk = false
      }
    }
    if (!response.ok) {
      if (parsedOk) {
        const bodyRecord = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined
        const err = bodyRecord?.['error']
        if (err !== null && typeof err === 'object' && !Array.isArray(err)) {
          const errRecord = err as Record<string, unknown>
          const code = typeof errRecord['code'] === 'string' && errRecord['code'].length > 0 ? errRecord['code'] : `http_${response.status}`
          const message = typeof errRecord['message'] === 'string' && errRecord['message'].length > 0 ? errRecord['message'] : `HTTP ${response.status}`
          throw new OrchestratorApiError(code, message, response.status, errRecord['details'])
        }
      }
      throw new OrchestratorApiError(`http_${response.status}`, text.trim().slice(0, 300) || `HTTP ${response.status} ${response.statusText}`.trim(), response.status)
    }
    if (!parsedOk) throw invalidResponse(`${route} was not JSON`)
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
