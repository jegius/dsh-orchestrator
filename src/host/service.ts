/**
 * OrchestratorService: the host half of dsh-orchestrator.
 *
 * It owns the durable run state, the Jev/heuristic router, the execution
 * adapters (demo and DSH subagents), the mandatory review gates, the skill
 * library and the authenticated HTTP routes consumed by the canvas.
 *
 * Verdict rules live in the pure core (src/core); this service only
 * coordinates I/O, timeouts, persistence and DSH integration.
 */
import { createHash, randomUUID } from 'node:crypto'
import { execFile, spawn } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { Context, Service } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-subagent'
import type {
  Artifact,
  ArtifactComment,
  ArtifactRevision,
  ArtifactRevisionStatus,
  ChatTurn,
  CheckStatus,
  EditorChoice,
  EvidenceItem,
  GateDecision,
  JevConfig,
  JevStatus,
  ModelBinding,
  OrchestratorSettings,
  OrchestratorState,
  Playbook,
  PlaybookSummary,
  Review,
  ReviewCheck,
  ReviewCriterion,
  RoleConfig,
  RoleId,
  RoutingDecision,
  RoutingOverrides,
  Run,
  RunActionInput,
  RunEvent,
  RunId,
  RunMode,
  RunStatus,
  SkillId,
  SkillRecord,
  Task,
  TaskSeed,
  TaskId,
  VerificationCommand,
} from '../core/types.ts'
import {
  BUILTIN_PLAYBOOKS,
  DEFAULT_SETTINGS,
  allTasksIndependentlyReviewed,
  applyRoutingOverrides,
  beginTask,
  buildReviewFromPayload,
  cancelRun,
  createRun as createRunState,
  expandPlaybook,
  findRunnableTasks,
  getPlaybook,
  heuristicRoute,
  mergeSettings,
  parseReviewText,
  promoteReadyTasks,
  recordFinalReview,
  recordReview,
  recoverInterruptedRun,
  routeFromJev,
  submitArtifact,
} from '../core/index.ts'
import type { RouterCatalog } from '../core/index.ts'
import type {
  ArtifactCommentInput,
  ArtifactOpenRequest,
  ArtifactOpenResponse,
  ArtifactReadRequest,
  ArtifactReadResponse,
  ArtifactRevisionRequest,
  ArtifactRevisionResponse,
  ChatRequest,
  ChatResponse,
  CreateRunRequest,
  CreateRunResponse,
  DshProviderModels,
  ModelCatalogResponse,
  HealthResponse,
  ImportSkillRequest,
  ImportSkillResponse,
  JevTestRequest,
  JevTestResponse,
  RoleUpdateResponse,
  RunActionRequest,
  RunActionResponse,
  SettingsPatch,
  SettingsUpdateResponse,
  SkillScoutCandidate,
  SkillScoutRequest,
  SkillScoutResponse,
  SkillUpsertResponse,
  StartDemoRequest,
  UpdateRoleRequest,
  UpsertSkillRequest,
} from '../core/protocol.ts'
import { API_PREFIX } from '../core/protocol.ts'
import { StateStore, defaultStateDir, resolveStateDir } from './store.ts'
import { JevClient, type JevAttempt } from './jev-client.ts'
import { DemoAdapter } from './runner.ts'
import { DshSubagentAdapter } from './runner-dsh.ts'
import { runSkillScout, type ScoutLlm } from './scout.ts'
import type { ExecutionAdapter, ReviewRunOutput } from './runner.ts'
import { OrchestratorError, badRequest, conflict, limitExceeded, notFound } from './errors.ts'
import { mountRoutes } from './routes.ts'
import { registerOrchestratorTools } from './tools.ts'

export const ORCHESTRATOR_VERSION = '0.1.0'
const ORCHESTRATOR_PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const DEFAULT_DEMO_REQUEST = 'Add CSV export to the report page: an API endpoint, a UI export button, and regression tests (fullstack feature).'
const TERMINAL_RUN_STATUSES: RunStatus[] = ['completed', 'failed', 'cancelled', 'needs_human']
const MAX_REQUEST_CHARS = 20_000
const execFileAsync = promisify(execFile)
const EDITOR_APPS: Record<EditorChoice, string[]> = {
  vscode: ['Visual Studio Code', 'Visual Studio Code - Insiders', 'VSCodium'],
  idea: ['IntelliJ IDEA', 'IntelliJ IDEA Ultimate', 'IntelliJ IDEA CE', 'IntelliJ IDEA Community Edition'],
}

function isPathInside(root: string, target: string): boolean {
  const rel = relative(root, target)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

function resolveEditorApp(editor: EditorChoice): string | undefined {
  const roots = ['/Applications', join(homedir(), 'Applications')]
  for (const name of EDITOR_APPS[editor]) {
    for (const root of roots) {
      if (existsSync(join(root, name + '.app'))) return name
    }
  }
  return undefined
}

function clipText(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max - 1) + '…'
}

function extractJsonObject(text: string): Record<string, unknown> | undefined {
  const cleaned = text.trim().replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\s*\x60{3}$/, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end <= start) return undefined
  const slice = cleaned.slice(start, end + 1)
  try {
    const parsed = JSON.parse(slice) as unknown
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : undefined
  } catch {
    try {
      const parsed = JSON.parse(slice.replace(/,\s*([}\]])/g, '$1')) as unknown
      return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : undefined
    } catch {
      return undefined
    }
  }
}

interface RevisionPlan {
  roleId: RoleId
  skillIds: SkillId[]
  title: string
  acceptanceCriteria: string[]
  rationale: string
  source: 'teamlead-llm' | 'heuristic'
}

export interface Config {
  stateDir?: string
  execution?: {
    defaultMode?: RunMode
    memberProvider?: string
    maxConcurrentTasks?: number
    demoDelayMs?: number
  }
  review?: Partial<OrchestratorSettings['review']>
  jev?: Partial<JevConfig>
  planning?: Partial<OrchestratorSettings['planning']>
  editor?: Partial<OrchestratorSettings['editor']>
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Self-validating multi-agent orchestrator service. */
    orchestrator: OrchestratorService
  }
}

function isTerminal(status: RunStatus): boolean {
  return TERMINAL_RUN_STATUSES.includes(status)
}

function isActive(status: RunStatus): boolean {
  return status === 'planning' || status === 'running'
}

function isCancelledRun(run: Run): boolean {
  return run.status === 'cancelled'
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function nowIso(): string {
  return new Date().toISOString()
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text
  return text.slice(0, max - 1) + '…'
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function settingsFromConfig(config: Config): Partial<OrchestratorSettings> {
  const execution = {
    ...(config.execution?.defaultMode !== undefined ? { defaultMode: config.execution.defaultMode } : {}),
    ...(config.execution?.memberProvider !== undefined ? { memberProvider: config.execution.memberProvider } : {}),
    ...(config.execution?.maxConcurrentTasks !== undefined ? { maxConcurrentTasks: config.execution.maxConcurrentTasks } : {}),
    ...(config.execution?.demoDelayMs !== undefined ? { demoDelayMs: config.execution.demoDelayMs } : {}),
  }
  return {
    ...(Object.keys(execution).length > 0 ? { execution: { ...DEFAULT_SETTINGS.execution, ...execution } } : {}),
    ...(config.review !== undefined ? { review: { ...DEFAULT_SETTINGS.review, ...config.review } } : {}),
    ...(config.jev !== undefined ? { jev: { ...DEFAULT_SETTINGS.jev, ...config.jev } } : {}),
    ...(config.planning !== undefined ? { planning: { ...DEFAULT_SETTINGS.planning, ...config.planning } } : {}),
    ...(config.editor !== undefined ? { editor: { ...DEFAULT_SETTINGS.editor, ...config.editor } } : {}),
  }
}

function initialJevStatus(settings: OrchestratorSettings): JevStatus {
  return {
    configured: Boolean(settings.jev.enabled && settings.jev.mode !== 'heuristic'),
    reachable: false,
    mode: settings.jev.mode,
    ...(settings.jev.baseUrl ? { endpoint: settings.jev.baseUrl } : {}),
    detail: 'not checked yet',
  }
}

function assertFiniteInt(name: string, value: unknown, min: number, max: number): void {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw badRequest(name + ' must be an integer between ' + min + ' and ' + max + '.')
  }
}

function validateSettingsPatch(patch: SettingsPatch): void {
  if (patch.execution) {
    const e = patch.execution
    if (e.defaultMode !== undefined && e.defaultMode !== 'demo' && e.defaultMode !== 'live') throw badRequest('execution.defaultMode must be demo or live.')
    if (e.maxConcurrentTasks !== undefined) assertFiniteInt('execution.maxConcurrentTasks', e.maxConcurrentTasks, 1, 16)
    if (e.demoDelayMs !== undefined) assertFiniteInt('execution.demoDelayMs', e.demoDelayMs, 0, 10_000)
    if (e.memberProvider !== undefined && (typeof e.memberProvider !== 'string' || e.memberProvider.trim().length === 0)) throw badRequest('execution.memberProvider must be a non-empty string.')
  }
  if (patch.editor) {
    if (patch.editor.default !== undefined && patch.editor.default !== 'vscode' && patch.editor.default !== 'idea') throw badRequest('editor.default must be vscode or idea.')
  }
  if (patch.review) {
    const r = patch.review
    if (r.maxRevisionsPerTask !== undefined) assertFiniteInt('review.maxRevisionsPerTask', r.maxRevisionsPerTask, 0, 10)
    if (r.maxRevisionsPerRun !== undefined) assertFiniteInt('review.maxRevisionsPerRun', r.maxRevisionsPerRun, 0, 100)
    if (r.maxTasksPerRun !== undefined) assertFiniteInt('review.maxTasksPerRun', r.maxTasksPerRun, 1, 200)
    if (r.reviewerTimeoutMs !== undefined) assertFiniteInt('review.reviewerTimeoutMs', r.reviewerTimeoutMs, 5_000, 3_600_000)
    if (r.taskTimeoutMs !== undefined) assertFiniteInt('review.taskTimeoutMs', r.taskTimeoutMs, 5_000, 7_200_000)
  }
  if (patch.jev) {
    const j = patch.jev
    if (j.mode !== undefined && !['auto', 'systemone', 'decide', 'openai', 'heuristic'].includes(j.mode)) throw badRequest('jev.mode must be auto, systemone, decide, openai or heuristic.')
    if (j.timeoutMs !== undefined) assertFiniteInt('jev.timeoutMs', j.timeoutMs, 200, 60_000)
    if (j.apiKeyEnv !== undefined && j.apiKeyEnv.trim() !== '' && !/^(JEV|JEVSTYLE|TYPESAFE|AUTOJEV|KEV)_[A-Z0-9_]*$/i.test(j.apiKeyEnv.trim())) {
      throw badRequest('jev.apiKeyEnv must name a Jev-dedicated environment variable (JEV_*, JEVSTYLE_*, TYPESAFE_*, AUTOJEV_*, KEV_*). Do not reuse model-provider keys.')
    }
    if (j.confidenceThreshold !== undefined) {
      if (typeof j.confidenceThreshold !== 'number' || !Number.isFinite(j.confidenceThreshold) || j.confidenceThreshold < 0 || j.confidenceThreshold > 1) {
        throw badRequest('jev.confidenceThreshold must be between 0 and 1.')
      }
    }
    if (j.baseUrl !== undefined && j.baseUrl.trim() !== '') {
      let parsed: URL
      try { parsed = new URL(j.baseUrl.trim()) } catch { throw badRequest('jev.baseUrl must be a valid http(s) URL.') }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw badRequest('jev.baseUrl must use http or https.')
    }
  }
}

function validateModelBinding(binding: ModelBinding): void {
  if (binding === null || typeof binding !== 'object') throw badRequest('model must be an object.')
  if (binding.kind === 'dsh') {
    if (typeof binding.provider !== 'string' || binding.provider.trim() === '') throw badRequest('model.provider is required for a DSH route.')
    if (typeof binding.model !== 'string' || binding.model.trim() === '') throw badRequest('model.model is required for a DSH route.')
    return
  }
  if (binding.kind === 'openai') {
    if (typeof binding.baseUrl !== 'string' || binding.baseUrl.trim() === '') throw badRequest('model.baseUrl is required for an OpenAI-compatible route.')
    let parsed: URL
    try { parsed = new URL(binding.baseUrl.trim()) } catch { throw badRequest('model.baseUrl must be a valid http(s) URL.') }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw badRequest('model.baseUrl must use http or https.')
    if (typeof binding.model !== 'string' || binding.model.trim() === '') throw badRequest('model.model is required.')
    return
  }
  throw badRequest('model.kind must be dsh or openai.')
}

interface LlmStreamChunk {
  type: string
  text?: string
  reason?: { kind?: string; failure?: { message?: string } }
}

interface LlmDirectory {
  listProviders(): { id: string; name: string }[]
  listModels(provider: string): Promise<{ provider: string; id: string; name: string; description?: string }[]>
  stream?(options: {
    provider: string
    model: string
    messages: Array<{ role: 'user'; content: Array<{ type: 'text'; text: string }> }>
    maxTokens?: number
    temperature?: number
    signal?: AbortSignal
  }): AsyncIterable<LlmStreamChunk>
}

export class OrchestratorService extends Service {
  static inject = ['tools', 'agents', 'subagents', 'llm']

  private readonly config: Config
  private store!: StateStore
  private jevClient!: JevClient
  private dshAdapter!: DshSubagentAdapter
  private jevStatus: JevStatus = { configured: false, reachable: false, mode: 'heuristic', detail: 'not initialized' }
  private stateRevision = 0
  private activeRunId: RunId | undefined
  private readonly drivers = new Map<RunId, AbortController>()
  private readonly driverPromises = new Map<RunId, Promise<void>>()
  private readonly waiters = new Map<RunId, Set<() => void>>()
  private persistChain: Promise<void> = Promise.resolve()
  private shuttingDown = false
  private initialized = false
  private toolsRegistered = false
  private modelCatalogCache?: { at: number; value: ModelCatalogResponse }

  constructor(ctx: Context, config: Config = {}) {
    super(ctx, 'orchestrator')
    this.config = config ?? {}
  }

  protected async [Service.init](): Promise<void> {
    const stateDir = resolveStateDir(this.config.stateDir)
    this.store = new StateStore({
      rootDir: stateDir,
      packageRoot: ORCHESTRATOR_PACKAGE_ROOT,
      initialSettings: settingsFromConfig(this.config),
      warn: (message) => { console.warn('[dsh-orchestrator] ' + message) },
    })
    await this.store.init()
    this.jevStatus = initialJevStatus(this.store.getSettings())
    this.jevClient = new JevClient({
      config: () => this.store.getSettings().jev,
      env: process.env,
    })
    this.dshAdapter = new DshSubagentAdapter(this.ctx, {
      memberProvider: this.store.getSettings().execution.memberProvider,
      anchorBinding: () => this.anchorBinding(),
      defaultCwd: () => this.defaultCwd(),
    })
    this.activeRunId = this.store.getActiveRunId()
    await this.recoverRuns()
    this.registerTools()
    mountRoutes(this.ctx, this)
    this.ctx.effect(() => async () => { await this.shutdown() }, 'orchestrator: runtime')
    this.initialized = true
    void this.refreshJevStatus()
  }

  // ---------------------------------------------------------------------
  // Lifecycle helpers
  // ---------------------------------------------------------------------

  private assertReady(): void {
    if (!this.initialized) throw new OrchestratorError('internal', 'Orchestrator is not initialized yet.', 503)
  }

  private anchorBinding(): ModelBinding | undefined {
    const roles = this.store.getRoles()
    return roles.find(r => r.id === 'teamlead' && r.enabled)?.model
      ?? roles.find(r => r.kind === 'lead' && r.enabled)?.model
      ?? roles.find(r => r.canReview && r.enabled)?.model
  }

  private defaultCwd(): string | undefined {
    try {
      const registry = (this.ctx as unknown as { get?: (name: string) => unknown }).get?.('workspaceRegistry') as
        | { list?: () => { path?: string }[] }
        | undefined
      const list = registry?.list?.()
      if (Array.isArray(list)) {
        const first = list.find(item => typeof item?.path === 'string' && item.path.length > 0)
        if (first?.path) return first.path
      }
    } catch {
      // Workspace registry is optional (headless profiles).
    }
    return process.cwd()
  }

  private async recoverRuns(): Promise<void> {
    const runs = this.store.getRuns()
    for (const run of runs) {
      const needsRecovery = isActive(run.status) || run.tasks.some(t => t.status === 'in_progress' || t.status === 'in_review')
      if (!needsRecovery) continue
      try {
        recoverInterruptedRun(run, nowIso())
        await this.persist(run)
      } catch (error) {
        console.warn('[dsh-orchestrator] failed to recover run ' + run.id + ': ' + errorMessage(error))
      }
    }
    const active = this.store.getActiveRunId()
    if (active && this.store.getRun(active)) this.activeRunId = active
    else if (runs[0]) this.activeRunId = runs[0].id
  }

  private async shutdown(): Promise<void> {
    if (this.shuttingDown) return
    this.shuttingDown = true
    for (const controller of this.drivers.values()) controller.abort(new Error('orchestrator stopped'))
    const drivers = [...this.driverPromises.values()]
    await Promise.race([Promise.allSettled(drivers), delay(1500)])
    try { await this.dshAdapter?.dispose() } catch { /* best effort */ }
    await this.persistChain.catch(() => undefined)
    this.waiters.clear()
  }

  // ---------------------------------------------------------------------
  // Tools and public state
  // ---------------------------------------------------------------------

  private registerTools(): void {
    if (this.toolsRegistered) return
    this.toolsRegistered = true
    registerOrchestratorTools(this.ctx, this)
  }

  getState(): OrchestratorState {
    this.assertReady()
    const settings = this.store.getSettings()
    const runs = this.store.getRuns()
    const active = this.activeRunId && runs.some(r => r.id === this.activeRunId) ? this.activeRunId : runs[0]?.id
    return {
      version: ORCHESTRATOR_VERSION,
      revision: this.stateRevision,
      generatedAt: nowIso(),
      settings,
      roles: this.store.getRoles(),
      skills: this.store.getSkills(true),
      playbooks: this.playbookSummaries(),
      runs,
      ...(active !== undefined ? { activeRunId: active } : {}),
      chat: this.store.getChatTurns(),
      jev: this.jevStatus,
      capabilities: {
        demo: true,
        liveExecution: true,
        remoteWorkers: false,
        skillImport: true,
        skillScout: true,
      },
    }
  }

  /** Models registered in DSH's LLM service, grouped by provider route. */
  async listModels(force = false): Promise<ModelCatalogResponse> {
    this.assertReady()
    const now = Date.now()
    if (!force && this.modelCatalogCache && now - this.modelCatalogCache.at < 10_000) return this.modelCatalogCache.value
    const llm = (this.ctx as unknown as { llm?: LlmDirectory }).llm
    if (!llm || typeof llm.listProviders !== 'function' || typeof llm.listModels !== 'function') {
      const value: ModelCatalogResponse = { providers: [], fetchedAt: nowIso(), detail: 'DSH LLM service is not available in this profile.' }
      this.modelCatalogCache = { at: now, value }
      return value
    }
    let routes: { id: string; name: string }[] = []
    try {
      routes = llm.listProviders()
    } catch (error) {
      const value: ModelCatalogResponse = { providers: [], fetchedAt: nowIso(), detail: 'Could not list DSH providers: ' + errorMessage(error) }
      this.modelCatalogCache = { at: now, value }
      return value
    }
    const providers: DshProviderModels[] = await Promise.all(routes.map(async (route) => {
      try {
        const models = await Promise.race([
          llm.listModels(route.id),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000)),
        ])
        return {
          id: route.id,
          name: route.name || route.id,
          models: models.map(model => ({
            provider: model.provider || route.id,
            id: model.id,
            name: model.name || model.id,
            ...(model.description !== undefined ? { description: model.description } : {}),
          })),
        }
      } catch (error) {
        return { id: route.id, name: route.name || route.id, models: [], error: errorMessage(error) }
      }
    }))
    const nonEmpty = providers.filter(provider => provider.models.length > 0)
    const errors = providers.filter(provider => provider.models.length === 0 && provider.error).map(provider => provider.id + ': ' + provider.error)
    const value: ModelCatalogResponse = {
      providers: nonEmpty,
      fetchedAt: nowIso(),
      ...(nonEmpty.length === 0 ? { detail: 'No DSH models are currently registered' + (errors.length > 0 ? ' (' + errors.join('; ') + ')' : '') } : {}),
    }
    this.modelCatalogCache = { at: now, value }
    return value
  }

  health(): HealthResponse {
    this.assertReady()
    return {
      ok: true,
      plugin: 'dsh-orchestrator',
      version: ORCHESTRATOR_VERSION,
      now: nowIso(),
      jev: this.jevStatus,
      execution: {
        defaultMode: this.store.getSettings().execution.defaultMode,
        liveExecution: true,
      },
    }
  }

  private playbookSummaries(): PlaybookSummary[] {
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

  getRun(runId: RunId): Run | undefined {
    return this.store.getRun(runId)
  }

  getActiveRun(): Run | undefined {
    const id = this.activeRunId
    return id ? this.store.getRun(id) : this.store.getRuns()[0]
  }

  private catalog(): RouterCatalog {
    return {
      playbooks: BUILTIN_PLAYBOOKS,
      roles: this.store.getRoles().filter(role => role.enabled),
      skills: this.store.getSkills(false),
    }
  }

  private catalogRevision(catalog: RouterCatalog): string {
    const payload = JSON.stringify({
      playbooks: catalog.playbooks.map(p => [p.id, p.reviewDepth]),
      roles: catalog.roles.map(r => [r.id, r.enabled, r.skillIds]),
      skills: catalog.skills.map(s => [s.id, s.version, s.trust]),
    })
    return createHash('sha1').update(payload).digest('hex').slice(0, 12)
  }

  private skillsFor(ids: readonly string[]): SkillRecord[] {
    const seen = new Set<string>()
    const out: SkillRecord[] = []
    for (const id of ids) {
      if (seen.has(id)) continue
      const skill = this.store.getSkill(id)
      if (!skill || skill.trust === 'quarantined') continue
      seen.add(id)
      out.push(skill)
    }
    return out
  }

  private roleFor(roleId: string): RoleConfig | undefined {
    return this.store.getRole(roleId) ?? this.store.getRoles().find(role => role.id === roleId)
  }

  private reviewerRoleFor(task: Task): RoleConfig | undefined {
    const preferred = this.roleFor(task.review.reviewerRoleId)
    // Independence is enforced structurally: the author role can never review itself.
    if (preferred && preferred.enabled && preferred.canReview && preferred.id !== task.roleId) return preferred
    return this.store.getRoles().find(role => role.enabled && role.canReview && role.id !== task.roleId)
  }

  private finalReviewerRole(run: Run): RoleConfig | undefined {
    const preferred = this.roleFor(run.finalReview.reviewerRoleId)
    if (preferred && preferred.enabled && preferred.canReview) return preferred
    return this.store.getRoles().find(role => role.enabled && role.canReview && role.id !== 'reviewer')
      ?? this.store.getRoles().find(role => role.enabled && role.canReview)
  }

  private runnerFor(run: Run): ExecutionAdapter {
    if (run.demo || run.mode === 'demo') {
      return new DemoAdapter(this.store.getSettings().execution.demoDelayMs)
    }
    return this.dshAdapter
  }

  // ---------------------------------------------------------------------
  // Persistence and events
  // ---------------------------------------------------------------------

  private async persist(run: Run): Promise<void> {
    this.stateRevision += 1
    this.activeRunId = run.id
    const previous = this.persistChain
    const next = previous.then(() => this.store.saveRun(run))
    this.persistChain = next.catch((error) => {
      console.warn('[dsh-orchestrator] failed to persist run ' + run.id + ': ' + errorMessage(error))
    })
    await next
  }

  private emit(run: Run, type: RunEvent['type'], message: string, taskId?: TaskId, data?: Record<string, unknown>): RunEvent {
    const seq = (run.eventSeq ?? 0) + 1
    run.eventSeq = seq
    const event: RunEvent = {
      seq,
      runId: run.id,
      at: nowIso(),
      type,
      message,
      ...(taskId !== undefined ? { taskId } : {}),
      ...(data !== undefined ? { data } : {}),
    }
    run.events.push(event)
    if (run.events.length > 1000) run.events.splice(0, run.events.length - 1000)
    run.updatedAt = event.at
    if (!isTerminal(run.status) || type.startsWith('run.')) run.revision = (run.revision ?? 0) + 1
    return event
  }

  private applyJevStatus(status: JevStatus): void {
    this.jevStatus = status
    this.stateRevision += 1
  }

  private async refreshJevStatus(): Promise<JevStatus> {
    try {
      const status = await this.jevClient.check()
      this.applyJevStatus(status)
      return status
    } catch (error) {
      const status: JevStatus = {
        configured: Boolean(this.store.getSettings().jev.enabled && this.store.getSettings().jev.mode !== 'heuristic'),
        reachable: false,
        mode: this.store.getSettings().jev.mode,
        checkedAt: nowIso(),
        detail: errorMessage(error),
      }
      this.applyJevStatus(status)
      return status
    }
  }

  private resolveCwd(inputCwd: string | undefined, parent: Agent | undefined, mode: RunMode): string | undefined {
    const parentCwd = (parent as unknown as { session?: { header?: { cwd?: string } } } | undefined)?.session?.header?.cwd
    let cwd: string | undefined
    if (typeof inputCwd === 'string' && inputCwd.trim() !== '') {
      const raw = inputCwd.trim()
      cwd = isAbsolute(raw) ? raw : resolve(parentCwd ?? this.defaultCwd() ?? process.cwd(), raw)
    } else if (typeof parentCwd === 'string' && parentCwd.trim() !== '') {
      cwd = parentCwd
    } else {
      cwd = this.defaultCwd()
    }
    if (cwd === undefined) {
      if (mode === 'live') throw badRequest('No working directory is available for a live run. Pass cwd explicitly.')
      return undefined
    }
    if (!existsSync(cwd)) throw badRequest('Working directory does not exist: ' + cwd)
    try {
      if (!statSync(cwd).isDirectory()) throw badRequest('Working directory is not a directory: ' + cwd)
    } catch (error) {
      if (error instanceof OrchestratorError) throw error
      throw badRequest('Cannot access working directory: ' + cwd)
    }
    return cwd
  }

  // ---------------------------------------------------------------------
  // Run creation and routing
  // ---------------------------------------------------------------------

  async createRun(input: CreateRunRequest, options: { parent?: Agent; modeOverride?: RunMode } = {}): Promise<CreateRunResponse> {
    this.assertReady()
    if (input === null || typeof input !== 'object') throw badRequest('Expected a JSON object.')
    const request = typeof input.request === 'string' ? input.request.trim() : ''
    if (request.length === 0) throw badRequest('request is required and must not be empty.')
    if (request.length > MAX_REQUEST_CHARS) throw badRequest('request is too long (max ' + MAX_REQUEST_CHARS + ' characters).')
    const settings = this.store.getSettings()
    const mode: RunMode = options.modeOverride ?? input.mode ?? settings.execution.defaultMode
    if (mode !== 'demo' && mode !== 'live') throw badRequest('mode must be demo or live.')
    if (input.mode !== undefined && input.mode !== 'demo' && input.mode !== 'live') throw badRequest('mode must be demo or live.')
    const explicitPlaybook = typeof input.playbookId === 'string' && input.playbookId.trim() !== '' ? input.playbookId.trim() : undefined
    if (explicitPlaybook && !getPlaybook(explicitPlaybook)) throw badRequest('Unknown playbook: ' + explicitPlaybook)
    const cwd = this.resolveCwd(input.cwd, options.parent, mode)
    const overrides: RoutingOverrides = {
      ...(input.overrides ?? {}),
      ...(explicitPlaybook ? { playbookId: explicitPlaybook } : {}),
    }
    if (overrides.reviewDepth !== undefined && !['light', 'standard', 'strict'].includes(overrides.reviewDepth)) throw badRequest('reviewDepth must be light, standard or strict.')
    if (overrides.roleIds !== undefined && (!Array.isArray(overrides.roleIds) || overrides.roleIds.some(id => typeof id !== 'string'))) throw badRequest('overrides.roleIds must be an array of role ids.')
    if (overrides.extraSkillIds !== undefined && (!Array.isArray(overrides.extraSkillIds) || overrides.extraSkillIds.some(id => typeof id !== 'string'))) throw badRequest('overrides.extraSkillIds must be an array of skill ids.')
    if (overrides.expertRoleId !== undefined && overrides.expertRoleId === 'reviewer') {
      throw badRequest('The independent reviewer role cannot be used as the task author; choose an expert role.')
    }

    const catalog = this.catalog()
    const catalogRevision = this.catalogRevision(catalog)
    let route!: RoutingDecision
    let attempt: JevAttempt | undefined

    if (mode === 'demo') {
      route = heuristicRoute(request, catalog, overrides)
      route.fallbackReason = 'demo-mode'
    } else {
      const jevSettings = settings.jev
      let usedJev = false
      let fallbackReason: string | undefined
      if (jevSettings.enabled && jevSettings.mode !== 'heuristic' && explicitPlaybook === undefined) {
        attempt = await this.jevClient.decide(request, catalog)
        this.applyJevStatus(attempt.status)
        if (attempt.ok && attempt.answers) {
          const jevRoute = routeFromJev(attempt.answers, request, catalog, {
            endpoint: attempt.endpoint,
            mode: attempt.mode,
            model: attempt.model,
            latencyMs: attempt.latencyMs,
            confidenceThreshold: jevSettings.confidenceThreshold,
            catalogRevision,
            source: attempt.llmRouter ? 'llm-router' : 'jev',
          })
          if (jevRoute && getPlaybook(jevRoute.playbookId)) {
            route = applyRoutingOverrides(jevRoute, overrides)
            if (attempt.endpoint !== undefined) route.endpoint = attempt.endpoint
            if (attempt.mode !== undefined) route.mode = attempt.mode
            if (attempt.model !== undefined) route.model = attempt.model
            if (attempt.latencyMs !== undefined) route.latencyMs = attempt.latencyMs
            if (attempt.llmRouter) route.source = 'llm-router'
            else route.source = 'jev'
            usedJev = true
          } else {
            fallbackReason = 'low-confidence-or-invalid'
          }
        } else {
          fallbackReason = attempt.error ?? 'jev-unavailable'
        }
      } else {
        fallbackReason = explicitPlaybook !== undefined ? 'explicit-playbook' : (jevSettings.enabled ? 'heuristic-mode' : 'jev-disabled')
      }
      if (!usedJev) {
        route = heuristicRoute(request, catalog, overrides)
        if (fallbackReason !== undefined) route.fallbackReason = fallbackReason
        if (attempt) {
          if (attempt.endpoint !== undefined) route.endpoint = attempt.endpoint
          if (attempt.mode !== undefined) route.mode = attempt.mode
          if (attempt.model !== undefined) route.model = attempt.model
          if (attempt.latencyMs !== undefined) route.latencyMs = attempt.latencyMs
        }
      }
    }
    if (route.catalogRevision === undefined) route.catalogRevision = catalogRevision
    const playbook = getPlaybook(route.playbookId)
    if (!playbook) throw badRequest('Unknown playbook selected: ' + route.playbookId)
    let tasks
    try {
      tasks = expandPlaybook(playbook, route, request)
    } catch (error) {
      throw badRequest('Could not build a task plan for playbook ' + playbook.id + ': ' + errorMessage(error))
    }
    if (tasks.length === 0) throw new OrchestratorError('internal', 'Playbook ' + playbook.id + ' produced no tasks.', 500)
    if (tasks.length > settings.review.maxTasksPerRun) {
      throw limitExceeded('The plan has ' + tasks.length + ' tasks, exceeding maxTasksPerRun=' + settings.review.maxTasksPerRun + '.')
    }
    const limits = { ...settings.review }
    const now = nowIso()
    const runId = 'run-' + randomUUID().slice(0, 8)
    let run: Run
    try {
      run = createRunState({
        id: runId,
        request,
        ...(cwd !== undefined ? { cwd } : {}),
        mode,
        demo: mode === 'demo',
        playbook,
        routing: route,
        tasks,
        limits,
        now,
      })
    } catch (error) {
      throw new OrchestratorError('internal', 'Could not create run: ' + errorMessage(error), 500)
    }
    if (run.status === 'planning') run.status = 'running'
    if (run.startedAt === undefined) run.startedAt = now
    run.updatedAt = now
    run.demo = mode === 'demo'
    this.emit(run, 'route.decided', 'Route: ' + route.playbookId + ' via ' + route.source + ' (' + route.roleIds.join(', ') + ')', undefined, {
      source: route.source,
      fallbackReason: route.fallbackReason ?? null,
      confidence: route.confidence ?? null,
      playbookId: route.playbookId,
      roleIds: route.roleIds,
      skillIds: route.skillIds,
    })
    this.emit(run, 'run.started', 'Run started in ' + mode + ' mode', undefined, { mode })
    await this.persist(run)
    this.drive(runId)
    return { run, state: this.getState() }
  }

  async startDemo(input: StartDemoRequest = {}): Promise<CreateRunResponse> {
    const request = typeof input.request === 'string' && input.request.trim() !== '' ? input.request.trim() : DEFAULT_DEMO_REQUEST
    const req: CreateRunRequest = {
      request,
      mode: 'demo',
      ...(typeof input.playbookId === 'string' && input.playbookId.trim() !== '' ? { playbookId: input.playbookId.trim() } : {}),
      ...(typeof input.cwd === 'string' && input.cwd.trim() !== '' ? { cwd: input.cwd.trim() } : {}),
    }
    return this.createRun(req, { modeOverride: 'demo' })
  }

  // ---------------------------------------------------------------------
  // Run driver: waves of tasks, mandatory review, final gate
  // ---------------------------------------------------------------------

  private drive(runId: RunId): void {
    if (this.shuttingDown) return
    if (this.drivers.has(runId)) return
    const run = this.store.getRun(runId)
    if (!run || !isActive(run.status)) return
    const controller = new AbortController()
    this.drivers.set(runId, controller)
    const promise = this.driveLoop(runId, controller.signal)
      .catch((error) => {
        console.warn('[dsh-orchestrator] run ' + runId + ' driver failed: ' + errorMessage(error))
        const current = this.store.getRun(runId)
        if (current && isActive(current.status) && !this.shuttingDown) {
          current.status = 'needs_human'
          current.statusReason = 'Orchestrator driver failed: ' + errorMessage(error)
          current.finishedAt = nowIso()
          this.emit(current, 'run.needs_human', current.statusReason)
          void this.persist(current).catch(() => undefined)
        }
      })
      .finally(() => {
        this.drivers.delete(runId)
        this.driverPromises.delete(runId)
        this.notifyWaiters(runId)
        const settled = this.store.getRun(runId)
        if (settled && !isActive(settled.status)) void this.syncRevisionStatus(settled).catch(() => undefined)
      })
    this.driverPromises.set(runId, promise)
  }

  private async driveLoop(runId: RunId, signal: AbortSignal): Promise<void> {
    let iterations = 0
    while (!signal.aborted && !this.shuttingDown) {
      if (++iterations > 1000) {
        const run = this.store.getRun(runId)
        if (run && isActive(run.status)) {
          run.status = 'needs_human'
          run.statusReason = 'Run exceeded the scheduling iteration guard; possible review loop.'
          run.finishedAt = nowIso()
          this.emit(run, 'run.needs_human', run.statusReason)
          await this.persist(run)
        }
        return
      }
      const run = this.store.getRun(runId)
      if (!run) return
      if (!isActive(run.status)) return
      if (run.status === 'planning') run.status = 'running'
      promoteReadyTasks(run, nowIso())
      const settings = this.store.getSettings()
      const concurrency = Math.max(1, Math.min(16, settings.execution.maxConcurrentTasks))
      const runnable = findRunnableTasks(run).slice(0, concurrency)
      if (runnable.length === 0) {
        const pending = run.tasks.some(task => task.status === 'in_progress' || task.status === 'in_review')
        if (pending) { await delay(25); continue }
        await this.finalizeRun(run, signal)
        return
      }
      await Promise.all(runnable.map(task => this.processTask(run, task.id, signal)))
      if (signal.aborted || this.shuttingDown) return
    }
  }

  private async processTask(run: Run, taskId: TaskId, signal: AbortSignal): Promise<void> {
    if (run.status !== 'running' || signal.aborted) return
    const task = run.tasks.find(candidate => candidate.id === taskId)
    if (!task) return
    const role = this.roleFor(task.roleId)
    if (!role) { await this.blockTask(run, taskId, 'Role not found or disabled: ' + task.roleId); return }
    const reviewerRole = this.reviewerRoleFor(task)
    if (!reviewerRole) { await this.blockTask(run, taskId, 'No reviewer role is available; mandatory review cannot run.'); return }
    const skills = this.skillsFor([...role.skillIds, ...task.skillIds])
    const reviewerSkills = this.skillsFor([...(reviewerRole.reviewSkillIds ?? reviewerRole.skillIds), ...task.review.skillIds])
    const runner = this.runnerFor(run)
    try {
      const feedback = task.revisionFeedback
      beginTask(run, taskId, nowIso())
      this.emit(run, 'task.started', 'Started ' + task.key + ' by ' + role.id + ' (attempt ' + task.attempts + ')', taskId, {
        roleId: role.id,
        attempt: task.attempts,
      })
      await this.persist(run)

      const artifact = await this.withDeadline(signal, run.limits.taskTimeoutMs, 'task ' + task.key, async (taskSignal) => {
        return runner.executeTask({
          run,
          task,
          role,
          skills,
          ...(feedback !== undefined ? { feedback } : {}),
          signal: taskSignal,
          ...(run.cwd !== undefined ? { cwd: run.cwd } : {}),
        })
      })
      const verification = await this.runVerification(run, task, signal)
      if (verification.evidence.length > 0) {
        artifact.evidence = [...(artifact.evidence ?? []), ...verification.evidence]
      }
      submitArtifact(run, taskId, artifact, nowIso())
      this.emit(run, 'task.artifact', 'Artifact ready for ' + task.key, taskId, {
        files: artifact.files ?? [],
        links: artifact.links ?? [],
        evidenceCount: artifact.evidence?.length ?? 0,
      })
      const fallbackNote = artifact.evidence?.find(item => item.label === 'model fallback')
      if (fallbackNote) {
        this.emit(run, 'task.model_fallback', 'Model fallback for ' + task.key + ': ' + fallbackNote.value, taskId, { value: fallbackNote.value })
      }
      await this.persist(run)

      const round = task.reviews.length + 1
      let resolved: { ok: true; review: Review } | { ok: false; errors: string[] } | undefined
      for (let reviewAttempt = 1; reviewAttempt <= 2; reviewAttempt++) {
        this.emit(run, 'task.review_started', 'Review round ' + round + ' by ' + reviewerRole.id + (reviewAttempt > 1 ? ' (retry after invalid output)' : ''), taskId, { round, reviewAttempt })
        await this.persist(run)
        let raw: ReviewRunOutput
        try {
          raw = await this.withDeadline(signal, run.limits.reviewerTimeoutMs, 'review of ' + task.key, async (reviewSignal) => {
            return runner.reviewTask({
              run,
              task,
              artifact,
              role: reviewerRole,
              skills: reviewerSkills,
              priorReviews: [...task.reviews],
              round,
              signal: reviewSignal,
              ...(run.cwd !== undefined ? { cwd: run.cwd } : {}),
            })
          })
        } catch (error) {
          if (signal.aborted || isCancelledRun(run)) return
          resolved = { ok: false, errors: ['reviewer execution failed: ' + errorMessage(error)] }
          this.emit(run, 'task.reviewed', 'Reviewer execution failed: ' + errorMessage(error), taskId, { invalid: true, reviewAttempt })
          await this.persist(run)
          continue
        }
        if (raw.modelFallback) {
          this.emit(run, 'task.model_fallback', `Reviewer model ${raw.modelFallback.from} unavailable; used fallback ${raw.modelFallback.to}`, taskId, raw.modelFallback)
        }
        resolved = this.buildReview(raw, taskId, round, reviewerRole, run)
        if (resolved.ok) break
        this.emit(run, 'task.reviewed', 'Reviewer returned an invalid verdict: ' + resolved.errors.join('; '), taskId, { invalid: true, reviewAttempt })
        await this.persist(run)
      }
      if (signal.aborted || isCancelledRun(run)) return
      if (!resolved || !resolved.ok) {
        await this.blockTask(run, taskId, 'Reviewer failed to produce a valid verdict after retries: ' + (resolved?.errors.join('; ') ?? 'no result'))
        return
      }
      const review = resolved.review
      if (verification.checks.length > 0) {
        const verifiedNames = new Set(verification.checks.map(c => c.name))
        review.checks = [...verification.checks, ...review.checks.filter(c => !verifiedNames.has(c.name))]
      }
      const decision = recordReview(run, taskId, review, undefined, nowIso())
      this.emit(run, 'task.reviewed', 'Review ' + review.verdict + ': ' + clip(review.summary, 300), taskId, {
        reviewId: review.id,
        verdict: review.verdict,
        outcome: decision.outcome,
        findings: review.findings.length,
        blocking: decision.blockingFindingIds.length,
        reasons: decision.reasons,
      })
      if (decision.nextStatus === 'changes_requested' || decision.outcome === 'revise') {
        this.emit(run, 'task.revised', 'Returned to ' + role.id + ' with ' + decision.reasons.join('; '), taskId, { round })
      } else if (decision.outcome === 'pass') {
        this.emit(run, 'task.done', 'Task passed review round ' + round, taskId, { round, reviews: task.reviews.length })
      } else {
        this.emit(run, 'task.blocked', 'Task blocked: ' + decision.reasons.join('; '), taskId, { outcome: decision.outcome, round })
      }
      await this.persist(run)
    } catch (error) {
      if (signal.aborted || isCancelledRun(run) || this.shuttingDown) return
      const message = errorMessage(error)
      await this.blockTask(run, taskId, 'Execution failed: ' + message)
    }
  }

  private async withDeadline<T>(parent: AbortSignal, ms: number, label: string, operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (parent.aborted) throw new Error(parent.reason instanceof Error ? parent.reason.message : 'aborted')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(new Error('timeout after ' + ms + 'ms during ' + label)), Math.max(1, ms))
    const signal = AbortSignal.any([parent, controller.signal])
    try {
      return await operation(signal)
    } finally {
      clearTimeout(timer)
    }
  }

  private buildReview(
    raw: ReviewRunOutput,
    taskId: TaskId,
    round: number,
    reviewerRole: RoleConfig,
    run: Run,
  ): { ok: true; review: Review } | { ok: false; errors: string[] } {
    if (raw.review) {
      const review = raw.review
      if (!['pass', 'revise', 'reject'].includes(review.verdict)) return { ok: false, errors: ['demo/manual review has an invalid verdict'] }
      if (!Array.isArray(review.findings) || !Array.isArray(review.checks) || !Array.isArray(review.criteria)) {
        return { ok: false, errors: ['demo/manual review is missing findings/checks/criteria arrays'] }
      }
      return { ok: true, review }
    }
    const meta = {
      taskId,
      round,
      reviewerRoleId: reviewerRole.id,
      ...(raw.reviewerModel !== undefined ? { reviewerModel: raw.reviewerModel } : {}),
      source: (run.demo || run.mode === 'demo') ? 'demo' as const : 'dsh' as const,
      now: nowIso(),
    }
    if (raw.payload !== undefined) {
      const built = buildReviewFromPayload(raw.payload, meta)
      if (built.ok) return { ok: true, review: built.review }
      return { ok: false, errors: built.errors }
    }
    if (typeof raw.rawText === 'string' && raw.rawText.trim() !== '') {
      const parsed = parseReviewText(raw.rawText)
      if (parsed === undefined) return { ok: false, errors: ['reviewer returned no parseable JSON verdict'] }
      const built = buildReviewFromPayload(parsed, meta)
      if (built.ok) return { ok: true, review: built.review }
      return { ok: false, errors: built.errors }
    }
    return { ok: false, errors: [raw.error ?? 'reviewer returned no verdict'] }
  }

  private async finalizeRun(run: Run, signal: AbortSignal): Promise<void> {
    if (!isActive(run.status)) return
    const blocked = run.tasks.filter(task => task.status === 'blocked' || task.status === 'failed')
    const unfinished = run.tasks.filter(task => task.status !== 'done')
    if (blocked.length > 0 || unfinished.length > 0) {
      run.status = 'needs_human'
      run.statusReason = blocked.length > 0
        ? 'Blocked tasks: ' + blocked.map(task => task.key + ' (' + (task.blockedReason ?? task.status) + ')').join('; ')
        : 'Unfinished tasks: ' + unfinished.map(task => task.key + ' (' + task.status + ')').join('; ')
      run.finishedAt = nowIso()
      this.emit(run, 'run.needs_human', run.statusReason, undefined, { blocked: blocked.map(task => task.key) })
      await this.persist(run)
      this.notifyWaiters(run.id)
      return
    }
    const finalPolicy = run.finalReview
    if (finalPolicy?.required) {
      const role = this.finalReviewerRole(run)
      if (!role) {
        run.status = 'needs_human'
        run.statusReason = 'No enabled reviewer role is available for the final delivery gate.'
        run.finishedAt = nowIso()
        this.emit(run, 'run.needs_human', run.statusReason)
        await this.persist(run)
        this.notifyWaiters(run.id)
        return
      }
      const skills = this.skillsFor([...(role.reviewSkillIds ?? role.skillIds), ...finalPolicy.skillIds])
      const runner = this.runnerFor(run)
      let resolved: { ok: true; review: Review } | { ok: false; errors: string[] } | undefined
      for (let attempt = 1; attempt <= 2; attempt++) {
        this.emit(run, 'run.final_review_started', 'Final delivery gate by ' + role.id + (attempt > 1 ? ' (retry after invalid output)' : ''), undefined, { attempt })
        await this.persist(run)
        try {
          const raw = await this.withDeadline(signal, run.limits.reviewerTimeoutMs, 'final review', async (reviewSignal) => {
            return runner.reviewFinal({
              run,
              role,
              skills,
              signal: reviewSignal,
              ...(run.cwd !== undefined ? { cwd: run.cwd } : {}),
            })
          })
          if (raw.modelFallback) {
            this.emit(run, 'run.model_fallback', `Final reviewer model ${raw.modelFallback.from} unavailable; used fallback ${raw.modelFallback.to}`, undefined, raw.modelFallback)
          }
          resolved = this.buildReview(raw, run.id, 1, role, run)
          if (resolved.ok) break
          this.emit(run, 'run.final_reviewed', 'Final reviewer returned an invalid verdict: ' + resolved.errors.join('; '), undefined, { invalid: true, attempt })
        } catch (error) {
          if (signal.aborted || isCancelledRun(run)) return
          resolved = { ok: false, errors: ['final reviewer failed: ' + errorMessage(error)] }
        }
      }
      if (signal.aborted || isCancelledRun(run)) return
      if (!resolved || !resolved.ok) {
        run.status = 'needs_human'
        run.statusReason = 'Final reviewer failed to produce a valid verdict: ' + (resolved?.errors.join('; ') ?? 'no result')
        run.finishedAt = nowIso()
        this.emit(run, 'run.needs_human', run.statusReason)
        await this.persist(run)
        this.notifyWaiters(run.id)
        return
      }
      const decision = recordFinalReview(run, resolved.review, nowIso())
      this.emit(run, 'run.final_reviewed', 'Final review ' + resolved.review.verdict + ': ' + clip(resolved.review.summary, 300), undefined, {
        reviewId: resolved.review.id,
        verdict: resolved.review.verdict,
        outcome: decision.outcome,
        findings: resolved.review.findings.length,
      })
      if (run.status === 'completed') {
        run.artifact = run.artifact ?? this.aggregateArtifact(run, resolved.review.summary)
        this.emit(run, 'run.completed', 'Run completed: ' + clip(resolved.review.summary, 240), undefined, { tasks: run.tasks.length })
        await this.persist(run)
        this.notifyWaiters(run.id)
        this.releaseRunner(run.id)
        return
      }
      run.status = 'needs_human'
      run.statusReason = 'Final gate did not pass: ' + (decision.reasons.join('; ') || resolved.review.verdict)
      run.finishedAt = nowIso()
      this.emit(run, 'run.needs_human', run.statusReason, undefined, { outcome: decision.outcome })
      await this.persist(run)
      this.notifyWaiters(run.id)
      return
    }
    if (!allTasksIndependentlyReviewed(run)) {
      run.status = 'needs_human'
      run.statusReason = 'Manual acceptance is not an independent review; this playbook has no separate final gate, so an explicit delivery decision is required.'
      run.finishedAt = nowIso()
      this.emit(run, 'run.needs_human', run.statusReason, undefined, { manualOnly: run.tasks.filter(task => !task.reviews.some(review => review.verdict === 'pass' && review.source !== 'manual')).map(task => task.key) })
      await this.persist(run)
      this.notifyWaiters(run.id)
      return
    }
    run.artifact = this.aggregateArtifact(run, 'All tasks passed review. Playbook ' + run.playbookId + ' does not require a separate final gate.')
    run.status = 'completed'
    run.finishedAt = nowIso()
    this.emit(run, 'run.completed', 'Run completed: ' + run.tasks.length + ' tasks passed review', undefined, { tasks: run.tasks.length })
    await this.persist(run)
    this.notifyWaiters(run.id)
    this.releaseRunner(run.id)
  }

  private aggregateArtifact(run: Run, summary: string): Artifact {
    const files = [...new Set(run.tasks.flatMap(task => task.artifact?.files ?? []))]
    const links = [...new Set(run.tasks.flatMap(task => task.artifact?.links ?? []))]
    const evidence = run.tasks.flatMap(task => task.artifact?.evidence ?? [])
    return {
      summary: summary + ' (' + run.tasks.filter(task => task.status === 'done').length + '/' + run.tasks.length + ' tasks done)',
      content: run.tasks.map(task => '# ' + task.title + '\n' + (task.artifact?.summary ?? '')).join('\n\n'),
      ...(files.length > 0 ? { files } : {}),
      ...(links.length > 0 ? { links } : {}),
      ...(evidence.length > 0 ? { evidence } : {}),
      ...(run.demo ? { demo: true } : {}),
    }
  }

  private releaseRunner(runId: RunId): void {
    if (this.dshAdapter) void this.dshAdapter.releaseRun(runId).catch(() => undefined)
  }

  private async blockTask(run: Run, taskId: TaskId, reason: string): Promise<void> {
    const task = run.tasks.find(candidate => candidate.id === taskId)
    if (!task) return
    const at = nowIso()
    task.status = 'blocked'
    task.blockedReason = reason
    task.error = reason
    task.updatedAt = at
    run.updatedAt = at
    this.emit(run, 'task.blocked', reason, taskId)
    await this.persist(run)
  }

  // ---------------------------------------------------------------------
  // Deterministic verification commands
  // ---------------------------------------------------------------------

  private async runVerification(run: Run, task: Task, signal: AbortSignal): Promise<{ evidence: EvidenceItem[]; checks: ReviewCheck[] }> {
    const commands = task.verification?.commands ?? []
    if (commands.length === 0) return { evidence: [], checks: [] }
    const cwd = run.cwd ?? task.writeScopes[0] ?? process.cwd()
    const evidence: EvidenceItem[] = []
    const checks: ReviewCheck[] = []
    for (const command of commands) {
      if (signal.aborted) break
      const result = await this.runCommand(command, cwd, signal)
      const label = 'verify:' + command.name
      evidence.push({
        kind: 'command',
        label: command.name,
        value: clip(result.output, 8000),
        passed: result.passed,
      })
      checks.push({
        name: label,
        status: result.passed ? 'passed' : 'failed',
        required: command.required,
        command: command.command,
        evidence: clip(result.output, 1200),
      })
    }
    return { evidence, checks }
  }

  private runCommand(command: VerificationCommand, cwd: string, parent: AbortSignal): Promise<{ passed: boolean; output: string }> {
    return new Promise((resolve) => {
      const timeoutMs = Math.max(1000, Math.min(command.timeoutMs ?? 120_000, 600_000))
      let output = ''
      let settled = false
      let child: ReturnType<typeof spawn>
      const finish = (passed: boolean): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        parent.removeEventListener('abort', onAbort)
        resolve({ passed, output: output.trim() || (passed ? 'ok (no output)' : 'no output') })
      }
      const onAbort = (): void => {
        try { child?.kill('SIGTERM') } catch { /* ignore */ }
        output += '\n[aborted]'
        finish(false)
      }
      const timer = setTimeout(() => {
        try { child?.kill('SIGTERM') } catch { /* ignore */ }
        output += '\n[timeout after ' + timeoutMs + 'ms]'
        finish(false)
      }, timeoutMs)
      try {
        child = spawn(command.command, { cwd, shell: true, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] })
      } catch (error) {
        output = 'spawn failed: ' + errorMessage(error)
        finish(false)
        return
      }
      const append = (chunk: Buffer): void => {
        if (output.length < 16_000) output += chunk.toString('utf8')
      }
      child.stdout?.on('data', append)
      child.stderr?.on('data', append)
      child.on('error', (error) => { output += '\nspawn error: ' + error.message; finish(false) })
      child.on('close', (code, sig) => {
        if (code !== 0 && sig) output += '\n[signal ' + sig + ']'
        finish(code === 0)
      })
      parent.addEventListener('abort', onAbort, { once: true })
      if (parent.aborted) onAbort()
    })
  }

  // ---------------------------------------------------------------------
  // Waiting and actions
  // ---------------------------------------------------------------------

  waitForRun(runId: RunId, signal?: AbortSignal): Promise<Run> {
    const current = this.store.getRun(runId)
    if (!current) return Promise.reject(notFound('Unknown run: ' + runId))
    if (isTerminal(current.status)) return Promise.resolve(current)
    return new Promise<Run>((resolve, reject) => {
      let settled = false
      const cleanup = (): void => {
        const set = this.waiters.get(runId)
        if (set) {
          set.delete(onTerminal)
          if (set.size === 0) this.waiters.delete(runId)
        }
        signal?.removeEventListener('abort', onAbort)
      }
      const onTerminal = (): void => {
        if (settled) return
        const run = this.store.getRun(runId)
        if (!run) return
        if (!isTerminal(run.status)) return
        settled = true
        cleanup()
        resolve(run)
      }
      const onAbort = (): void => {
        if (settled) return
        settled = true
        cleanup()
        void this.runAction(runId, { runId, action: 'cancel', reason: 'Tool call was cancelled.' }).catch(() => undefined)
        reject(new Error('Waiting for run ' + runId + ' was cancelled.'))
      }
      const set = this.waiters.get(runId) ?? new Set<() => void>()
      set.add(onTerminal)
      this.waiters.set(runId, set)
      if (signal) {
        if (signal.aborted) { onAbort(); return }
        signal.addEventListener('abort', onAbort, { once: true })
      }
      onTerminal()
    })
  }

  private notifyWaiters(runId: RunId): void {
    const set = this.waiters.get(runId)
    if (!set) return
    for (const listener of [...set]) listener()
  }

  async runAction(runId: RunId, input: RunActionRequest): Promise<RunActionResponse> {
    this.assertReady()
    if (input === null || typeof input !== 'object') throw badRequest('Expected a JSON object.')
    const run = this.store.getRun(runId)
    if (!run) throw notFound('Unknown run: ' + runId)
    const action = input.action
    const reason = typeof input.reason === 'string' ? input.reason.trim() : ''
    if (action === 'cancel') {
      // A needs_human run is still cancellable; only an already-settled outcome is a no-op.
      if (run.status === 'completed' || run.status === 'failed' || run.status === 'cancelled') return { run, state: this.getState() }
      const controller = this.drivers.get(runId)
      controller?.abort(new Error('cancelled by user'))
      cancelRun(run, reason || 'Cancelled by user.', nowIso())
      await this.syncRevisionStatus(run)
      for (const task of run.tasks) {
        if (task.status !== 'done' && task.status !== 'cancelled' && task.status !== 'blocked' && task.status !== 'failed') {
          task.status = 'cancelled'
          task.updatedAt = nowIso()
        }
      }
      run.status = 'cancelled'
      run.finishedAt = run.finishedAt ?? nowIso()
      run.statusReason = reason || 'Cancelled by user.'
      this.emit(run, 'run.cancelled', run.statusReason)
      await this.persist(run)
      this.releaseRunner(runId)
      this.notifyWaiters(runId)
      return { run, state: this.getState() }
    }
    if (action === 'retry_task') {
      const taskId = input.taskId
      if (!taskId) throw badRequest('taskId is required for retry_task.')
      const task = run.tasks.find(candidate => candidate.id === taskId)
      if (!task) throw notFound('Unknown task: ' + taskId)
      if (task.status === 'done') throw conflict('Task ' + task.key + ' is already done.')
      if (task.status === 'in_progress' || task.status === 'in_review') throw conflict('Task ' + task.key + ' is currently running.')
      const previous = task.status
      task.status = 'ready'
      task.blockedReason = undefined
      task.error = undefined
      if (isTerminal(run.status) && run.status !== 'cancelled' && run.status !== 'failed') {
        run.status = 'running'
        run.finishedAt = undefined
        run.statusReason = undefined
      }
      this.emit(run, 'task.retry', 'Manual retry of ' + task.key + ' (previous status: ' + previous + ')', taskId, { reason: reason || null })
      await this.persist(run)
      this.drive(runId)
      return { run, state: this.getState() }
    }
    if (action === 'replan' || action === 'unblock') {
      const targets = action === 'replan'
        ? run.tasks.filter(task => task.status === 'blocked' || task.status === 'failed' || task.status === 'changes_requested')
        : run.tasks.filter(task => input.taskId ? task.id === input.taskId : (task.status === 'blocked' || task.status === 'failed'))
      if (targets.length === 0) throw conflict('No blocked tasks to replan.')
      for (const task of targets) {
        task.status = 'ready'
        task.blockedReason = undefined
        task.error = undefined
        task.finishedAt = undefined
        task.updatedAt = nowIso()
      }
      run.status = 'running'
      run.finishedAt = undefined
      run.statusReason = undefined
      this.emit(run, 'run.replanned', 'Manual replan: ' + targets.length + ' task(s) returned to the queue' + (reason ? ' (' + reason + ')' : ''), undefined, { tasks: targets.map(task => task.key) })
      await this.persist(run)
      this.drive(runId)
      return { run, state: this.getState() }
    }
    if (action === 'manual_accept') {
      if (run.status === 'cancelled' || run.status === 'failed' || run.status === 'completed') throw conflict('Run is already ' + run.status + '; manual acceptance is not available.')
      const taskId = input.taskId
      if (!taskId) throw badRequest('taskId is required for manual_accept.')
      if (reason.length === 0) throw badRequest('A reason is required for manual_accept.')
      const task = run.tasks.find(candidate => candidate.id === taskId)
      if (!task) throw notFound('Unknown task: ' + taskId)
      if (task.status === 'done') throw conflict('Task ' + task.key + ' is already done.')
      if (task.status === 'in_progress' || task.status === 'in_review') throw conflict('Task ' + task.key + ' is currently running; wait for it to settle before manual acceptance.')
      const now = nowIso()
      const review: Review = {
        id: 'manual-' + randomUUID().slice(0, 8),
        taskId,
        round: task.reviews.length + 1,
        reviewerRoleId: 'owner',
        reviewerModel: 'human',
        verdict: 'pass',
        summary: 'Manual acceptance by owner: ' + clip(reason, 500),
        findings: [],
        checks: [{ name: 'manual-acceptance', status: 'passed', required: false, evidence: reason }],
        criteria: task.acceptanceCriteria.map(criterion => ({ criterion, status: 'met' as const, evidence: 'Accepted manually by owner: ' + reason })),
        confidence: 1,
        source: 'manual',
        createdAt: now,
      }
      let decision: GateDecision
      try {
        decision = recordReview(run, taskId, review, { maxRevisions: 0, manual: true }, now)
      } catch (error) {
        throw conflict('Could not record manual acceptance: ' + errorMessage(error))
      }
      if (decision.outcome !== 'pass') {
        throw conflict('Manual acceptance was not applied: ' + decision.reasons.join('; '))
      }
      this.emit(run, 'task.manual_accept', 'Manual acceptance of ' + task.key + ': ' + clip(reason, 200), taskId, { reason })
      if (run.status === 'needs_human') {
        run.status = 'running'
        run.finishedAt = undefined
        run.statusReason = undefined
      }
      await this.persist(run)
      if (isActive(run.status)) this.drive(runId)
      return { run, state: this.getState() }
    }
    if (action === 'reject_task') {
      const taskId = input.taskId
      if (!taskId) throw badRequest('taskId is required for reject_task.')
      const task = run.tasks.find(candidate => candidate.id === taskId)
      if (!task) throw notFound('Unknown task: ' + taskId)
      await this.blockTask(run, taskId, 'Rejected by owner' + (reason ? ': ' + reason : '.'))
      if (isActive(run.status)) {
        run.status = 'needs_human'
        run.statusReason = 'Owner rejected task ' + task.key + (reason ? ': ' + reason : '.')
        run.finishedAt = nowIso()
        this.emit(run, 'run.needs_human', run.statusReason)
        await this.persist(run)
        this.notifyWaiters(runId)
      }
      return { run, state: this.getState() }
    }
    throw badRequest('Unsupported action: ' + String(action))
  }

  // ---------------------------------------------------------------------
  // Configuration, roles, skills, Jev
  // ---------------------------------------------------------------------

  async updateRole(roleId: string, patch: Omit<UpdateRoleRequest, 'roleId'>): Promise<RoleUpdateResponse> {
    this.assertReady()
    if (typeof roleId !== 'string' || roleId.length === 0) throw badRequest('roleId is required.')
    if (patch === null || typeof patch !== 'object') throw badRequest('Expected a JSON object.')
    if (patch.model !== undefined) validateModelBinding(patch.model)
    if (patch.skillIds !== undefined && (!Array.isArray(patch.skillIds) || patch.skillIds.some(id => typeof id !== 'string'))) throw badRequest('skillIds must be an array of skill ids.')
    if (patch.reviewSkillIds !== undefined && (!Array.isArray(patch.reviewSkillIds) || patch.reviewSkillIds.some(id => typeof id !== 'string'))) throw badRequest('reviewSkillIds must be an array of skill ids.')
    if (roleId === 'reviewer') {
      if (patch.enabled === false) throw badRequest('The independent reviewer role cannot be disabled: every task requires an independent review gate.')
      if (patch.canReview === false) throw badRequest('The independent reviewer role must keep canReview=true: every task requires an independent review gate.')
      if (patch.reviewSkillIds !== undefined && patch.reviewSkillIds.length === 0) throw badRequest('The independent reviewer role must keep at least one review skill.')
    }
    const allowed: Array<keyof Omit<UpdateRoleRequest, 'roleId'>> = ['title', 'description', 'systemPrompt', 'model', 'skillIds', 'reviewSkillIds', 'canReview', 'accent', 'enabled']
    const clean: Partial<RoleConfig> = {}
    for (const key of allowed) {
      const value = (patch as unknown as Record<string, unknown>)[key]
      if (value === undefined) continue
      if (key === 'enabled' || key === 'canReview') {
        if (typeof value !== 'boolean') throw badRequest(key + ' must be a boolean.')
      } else if (key === 'model') {
        // validated above
      } else if (key === 'skillIds' || key === 'reviewSkillIds') {
        // validated above
      } else if (typeof value !== 'string') {
        throw badRequest(key + ' has an invalid type.')
      }
      ;(clean as Record<string, unknown>)[key] = value
    }
    const role = await this.store.updateRole(roleId, clean)
    this.stateRevision += 1
    return { role, state: this.getState() }
  }

  async upsertSkill(input: UpsertSkillRequest): Promise<SkillUpsertResponse> {
    this.assertReady()
    if (input === null || typeof input !== 'object') throw badRequest('Expected a JSON object.')
    if (typeof input.name !== 'string' || input.name.trim() === '') throw badRequest('Skill name is required.')
    if (typeof input.content !== 'string' || input.content.trim() === '') throw badRequest('Skill content is required.')
    if (input.description !== undefined && typeof input.description !== 'string') throw badRequest('Skill description must be a string.')
    if (input.roles !== undefined && (!Array.isArray(input.roles) || input.roles.some(role => typeof role !== 'string'))) throw badRequest('Skill roles must be an array of role ids.')
    if (input.tags !== undefined && (!Array.isArray(input.tags) || input.tags.some(tag => typeof tag !== 'string'))) throw badRequest('Skill tags must be an array of strings.')
    const skill = await this.store.upsertSkill({
      ...(typeof input.id === 'string' && input.id.trim() !== '' ? { id: input.id.trim() } : {}),
      name: input.name.trim(),
      description: typeof input.description === 'string' ? input.description.trim() : '',
      content: input.content,
      ...(input.roles !== undefined ? { roles: input.roles } : {}),
      ...(input.tags !== undefined ? { tags: input.tags } : {}),
      ...(typeof input.version === 'string' && input.version.trim() !== '' ? { version: input.version.trim() } : {}),
      ...(typeof input.license === 'string' && input.license.trim() !== '' ? { license: input.license.trim() } : {}),
    })
    this.stateRevision += 1
    return { skill, state: this.getState() }
  }

  async importSkill(input: ImportSkillRequest): Promise<ImportSkillResponse> {
    this.assertReady()
    if (input === null || typeof input !== 'object') throw badRequest('Expected a JSON object.')
    if (typeof input.url !== 'string' || input.url.trim() === '') throw badRequest('URL is required.')
    let url: URL
    try {
      url = new URL(input.url.trim())
    } catch {
      throw badRequest('URL is not valid.')
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw badRequest('Only http(s) URLs can be imported.')
    let response: Response
    try {
      response = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        headers: { accept: 'text/markdown, text/plain;q=0.9, */*;q=0.1' },
        signal: AbortSignal.timeout(15_000),
      })
    } catch (error) {
      throw badRequest('Could not fetch skill URL: ' + errorMessage(error))
    }
    if (!response.ok) throw badRequest('Skill URL returned HTTP ' + response.status + '.')
    const declaredLength = Number(response.headers.get('content-length') ?? '')
    if (Number.isFinite(declaredLength) && declaredLength > 250_000) throw badRequest('Imported skill exceeds 250000 bytes (content-length).')
    const contentType = response.headers.get('content-type') ?? ''
    // Many raw-file hosts (including simple static servers) serve .md as
    // application/octet-stream; accept that only if the body is actually text.
    if (contentType !== '' && !/(text\/|markdown|plain|octet-stream)/i.test(contentType)) {
      throw badRequest('URL did not return text (content-type: ' + contentType + '). Use a raw SKILL.md or README URL.')
    }
    let raw: string
    try {
      raw = await response.text()
    } catch (error) {
      throw badRequest('Could not read skill body: ' + errorMessage(error))
    }
    if (raw.length > 250_000) throw badRequest('Imported skill exceeds 250000 characters.')
    if (raw.includes('\u0000')) throw badRequest('URL returned binary data, not a text SKILL.md.')
    if (/<html[\s>]|<!doctype html/i.test(raw.slice(0, 4096))) throw badRequest('URL returned HTML, not a raw SKILL.md/README file. Use the raw file URL.')
    const imported = await this.store.importSkill({
      url: url.toString(),
      raw,
      ...(input.roleIds !== undefined ? { roleIds: input.roleIds } : {}),
      ...(input.tags !== undefined ? { tags: input.tags } : {}),
      ...(input.activate !== undefined ? { activate: input.activate } : {}),
    })
    this.stateRevision += 1
    return { ...imported, state: this.getState() }
  }

  // ---------------------------------------------------------------------
  // Teamlead chat: a normal chat message starts an orchestrated run
  // ---------------------------------------------------------------------

  /** Send a chat message to the teamlead; creates a normal orchestrated run and records the turn. */
  async sendChatMessage(input: ChatRequest): Promise<ChatResponse> {
    this.assertReady()
    if (input === null || typeof input !== 'object') throw badRequest('Expected a JSON object.')
    const message = typeof input.message === 'string' ? input.message.trim() : ''
    if (message.length === 0) throw badRequest('message is required and must not be empty.')
    if (message.length > 4000) throw badRequest('message is too long (max 4000 characters).')
    const mode: RunMode = input.mode === 'demo' ? 'demo' : 'live'
    if (input.playbookId !== undefined && typeof input.playbookId !== 'string') throw badRequest('playbookId must be a string.')
    const created = await this.createRun({
      request: message,
      mode,
      ...(input.playbookId !== undefined ? { playbookId: input.playbookId } : {}),
    })
    const run = created.run
    run.origin = 'chat'
    this.emit(run, 'run.started', 'Teamlead chat message: ' + clipText(message, 140), undefined, { origin: 'chat', mode })
    await this.persist(run)
    const turn: ChatTurn = {
      id: 'chat-' + randomUUID().slice(0, 8),
      roleId: 'teamlead',
      text: message,
      runId: run.id,
      mode,
      createdAt: nowIso(),
    }
    await this.store.appendChatTurn(turn)
    this.stateRevision += 1
    return { turn, run, state: this.getState() }
  }

  // ---------------------------------------------------------------------
  // Final artifact viewer, editor launch and revision workflow
  // ---------------------------------------------------------------------

  private artifactRoot(run: Run): string | undefined {
    return run.cwd ?? this.defaultCwd() ?? undefined
  }

  /** Resolve a file listed on the artifact (README preferred) inside the run workspace. */
  private async resolveArtifactFile(run: Run, requested?: string): Promise<{ abs: string; rel: string } | undefined> {
    const files = run.artifact?.files ?? []
    const root = this.artifactRoot(run)
    if (root === undefined || files.length === 0) return undefined
    const candidates: string[] = []
    if (requested !== undefined && requested.trim() !== '') {
      const wanted = requested.trim()
      const match = files.find(file => file === wanted || basename(file) === wanted)
      if (match === undefined) throw badRequest('File is not listed in the run artifact: ' + wanted)
      candidates.push(match)
    } else {
      const readme = files.find(file => /^readme(\.md|\.txt)?$/i.test(basename(file)))
      if (readme !== undefined) candidates.push(readme)
      for (const file of files) if (!candidates.includes(file)) candidates.push(file)
    }
    for (const rel of candidates) {
      const abs = isAbsolute(rel) ? resolve(rel) : resolve(root, rel)
      if (!isPathInside(root, abs)) continue
      try {
        const stat = statSync(abs)
        if (stat.isFile()) return { abs, rel }
      } catch {
        // Missing artifact file: fall through to the next candidate/artifact text.
      }
    }
    return undefined
  }

  /** Read README or another text file of the final artifact (falls back to artifact text). */
  async readArtifact(input: ArtifactReadRequest): Promise<ArtifactReadResponse> {
    this.assertReady()
    if (input === null || typeof input !== 'object' || typeof input.runId !== 'string' || input.runId.trim() === '') throw badRequest('runId is required.')
    const run = this.store.getRun(input.runId)
    if (!run) throw notFound('Unknown run: ' + input.runId)
    const artifact = run.artifact
    if (!artifact) throw badRequest('Run has no final artifact yet.')
    const files = artifact.files ?? []
    const revisions = run.artifactRevisions ?? []
    if (input.file !== undefined && (typeof input.file !== 'string' || input.file.trim() === '')) throw badRequest('file must be a non-empty string.')
    const resolved = await this.resolveArtifactFile(run, input.file)
    if (resolved !== undefined) {
      let raw: string
      try {
        raw = await readFile(resolved.abs, 'utf8')
      } catch (error) {
        throw badRequest('Could not read artifact file: ' + errorMessage(error))
      }
      if (raw.includes('\u0000')) throw badRequest('Artifact file is binary, not a text/README file.')
      const truncated = raw.length > 300_000
      const title = basename(resolved.abs)
      return {
        runId: run.id,
        title,
        kind: /^readme/i.test(title) ? 'readme' : 'file',
        file: resolved.rel,
        content: truncated ? raw.slice(0, 300_000) : raw,
        truncated,
        files,
        revisions,
      }
    }
    if (input.file !== undefined) throw notFound('Artifact file not found: ' + input.file)
    const content = (artifact.content ?? '').trim() || artifact.summary || ''
    const truncated = content.length > 300_000
    return {
      runId: run.id,
      title: 'README.md',
      kind: 'artifact-text',
      content: truncated ? content.slice(0, 300_000) : content,
      truncated,
      files,
      revisions,
    }
  }

  /** Open the artifact README/file in VS Code or IntelliJ IDEA (default from settings). */
  async openArtifact(input: ArtifactOpenRequest): Promise<ArtifactOpenResponse> {
    this.assertReady()
    if (input === null || typeof input !== 'object' || typeof input.runId !== 'string' || input.runId.trim() === '') throw badRequest('runId is required.')
    const run = this.store.getRun(input.runId)
    if (!run) throw notFound('Unknown run: ' + input.runId)
    const artifact = run.artifact
    if (!artifact) throw badRequest('Run has no final artifact yet.')
    const editor: EditorChoice = input.editor ?? this.store.getSettings().editor.default
    if (editor !== 'vscode' && editor !== 'idea') throw badRequest('editor must be vscode or idea.')
    if (input.file !== undefined && (typeof input.file !== 'string' || input.file.trim() === '')) throw badRequest('file must be a non-empty string.')
    const app = resolveEditorApp(editor)
    if (app === undefined) {
      throw badRequest('Editor ' + editor + ' was not found in /Applications or ~/Applications. Install it or choose another default editor in Settings.')
    }
    let target: string
    let materialized = false
    const resolved = await this.resolveArtifactFile(run, input.file)
    if (resolved !== undefined) {
      target = resolved.abs
    } else if (input.file !== undefined) {
      throw notFound('Artifact file not found: ' + input.file)
    } else {
      // Materialize a text artifact as README.md under the orchestrator state dir.
      const dir = join(this.store.getRootDir(), 'artifacts', run.id)
      await mkdir(dir, { recursive: true })
      target = join(dir, 'README.md')
      const body = (artifact.content ?? artifact.summary ?? '').trim()
      await writeFile(target, body + (body.endsWith('\n') ? '' : '\n'), 'utf8')
      materialized = true
    }
    if (input.dryRun === true) {
      return { runId: run.id, editor, app, path: target, opened: false, materialized }
    }
    try {
      await execFileAsync('open', ['-a', app, target], { timeout: 5_000 })
    } catch (error) {
      throw new OrchestratorError('internal', 'Could not open ' + app + ': ' + errorMessage(error), 500)
    }
    return { runId: run.id, editor, app, path: target, opened: true, materialized }
  }

  private revisionTaskDescription(source: Run, comments: readonly ArtifactComment[], note: string | undefined, plan: RevisionPlan): string {
    const lines: string[] = []
    lines.push('You are revising the final artifact of run ' + source.id + ' according to pinpoint owner comments.')
    lines.push('')
    lines.push('Original request:')
    lines.push(source.request)
    lines.push('')
    lines.push('Previous final artifact summary:')
    lines.push(source.artifact?.summary ?? '(none)')
    if ((source.artifact?.content ?? '').trim() !== '') {
      lines.push('')
      lines.push('Previous final artifact content (excerpt):')
      lines.push(clipText((source.artifact?.content ?? '').trim(), 4000))
    }
    lines.push('')
    lines.push('Owner comments to address:')
    comments.forEach((comment, index) => {
      const where = [comment.file, comment.line !== undefined ? 'line ' + comment.line : undefined].filter(Boolean).join(': ')
      lines.push((index + 1) + '. ' + (where !== '' ? '[' + where + '] ' : '') + comment.text)
      if (comment.quote !== undefined && comment.quote.trim() !== '') lines.push('   Quoted text: "' + clipText(comment.quote.trim(), 600) + '"')
    })
    if (note !== undefined && note.trim() !== '') {
      lines.push('')
      lines.push('Owner note: ' + clipText(note.trim(), 1500))
    }
    lines.push('')
    lines.push('Teamlead plan: role ' + plan.roleId + '; skills ' + (plan.skillIds.length > 0 ? plan.skillIds.join(', ') : '(role defaults)') + '. ' + plan.rationale)
    lines.push('')
    lines.push('Apply every comment to the artifact, keep the accepted parts intact, and report what changed with evidence. Address each numbered comment explicitly; if a comment is rejected, explain why.')
    return lines.join('\n')
  }

  private async planRevision(source: Run, comments: readonly ArtifactComment[], note: string | undefined, catalog: RouterCatalog): Promise<RevisionPlan> {
    const roles = this.store.getRoles().filter(role => role.enabled && role.id !== 'teamlead' && role.id !== 'reviewer')
    const selectable = catalog.skills.filter(skill => skill.trust !== 'quarantined' && !skill.id.startsWith('review-'))
    const sourceAuthorRoles = new Set(source.tasks.map(task => task.roleId))
    const text = [
      source.request,
      source.artifact?.summary ?? '',
      clipText(source.artifact?.content ?? '', 4000),
      note ?? '',
      ...comments.map(comment => [comment.file ?? '', comment.line !== undefined ? String(comment.line) : '', comment.quote ?? '', comment.text].join(' ')),
    ].join('\n').toLowerCase()
    const tokens = [...new Set(text.match(/[a-zа-яё0-9]+/gi) ?? [])].filter(token => token.length >= 3)
    const scoreText = (haystack: string, weight: number): number => {
      const lower = haystack.toLowerCase()
      let score = 0
      for (const token of tokens) if (lower.includes(token)) score += weight
      return score
    }
    const roleScores = roles.map(role => {
      let score = scoreText(role.title + ' ' + role.description, 1)
      for (const skillId of role.skillIds) {
        const skill = selectable.find(item => item.id === skillId)
        if (skill) score += scoreText(skill.name + ' ' + skill.description + ' ' + skill.tags.join(' '), 0.5)
      }
      if (sourceAuthorRoles.has(role.id)) score += 1.2
      if ((source.playbookId === 'coding' || source.playbookId === 'fullstack' || source.playbookId === 'bugfix') && (role.id === 'backend-dev' || role.id === 'frontend-dev' || role.id === 'tester')) score += 0.5
      if (source.playbookId === 'research' && role.id === 'researcher') score += 0.8
      if (source.playbookId === 'design' && role.id === 'solution-architect') score += 0.8
      return { role, score }
    }).sort((a, b) => b.score - a.score || a.role.id.localeCompare(b.role.id))
    const chosenRole = roleScores[0]?.role ?? roles[0] ?? this.store.getRole('backend-dev') ?? this.store.getRoles()[0]!
    const skillScores = selectable.map(skill => {
      let score = scoreText(skill.name + ' ' + skill.description + ' ' + skill.tags.join(' '), 1)
      if (chosenRole.skillIds.includes(skill.id)) score += 1.5
      if (source.tasks.some(task => task.skillIds.includes(skill.id))) score += 0.5
      if (skill.roles.includes(chosenRole.id)) score += 0.5
      return { skill, score }
    }).sort((a, b) => b.score - a.score || a.skill.id.localeCompare(b.skill.id))
    const heuristicSkills = [...new Set([
      ...chosenRole.skillIds.filter(id => selectable.some(skill => skill.id === id)),
      ...skillScores.filter(item => item.score > 1).slice(0, 3).map(item => item.skill.id),
    ])].slice(0, 4) as SkillId[]
    const commentCriteria = comments.map((comment, index) => 'Revision comment ' + (index + 1) + ' addressed: ' + clipText(comment.text, 110))
    const baseCriteria = [
      'All revision comments are addressed or explicitly explained in the updated artifact',
      'Updated artifact stays consistent with the original request',
    ]
    let plan: RevisionPlan = {
      roleId: chosenRole.id,
      skillIds: heuristicSkills,
      title: 'Revise final artifact: ' + clipText(source.request, 56),
      acceptanceCriteria: [...new Set([...commentCriteria, ...baseCriteria])].slice(0, 16),
      rationale: 'Selected ' + chosenRole.id + ' with ' + (heuristicSkills.length > 0 ? heuristicSkills.join(', ') : 'role defaults') + ' by matching the comments and the source playbook (' + source.playbookId + ').',
      source: 'heuristic',
    }
    if (source.mode === 'live') {
      const llm = await this.scoutAnalyst().catch(() => undefined)
      if (llm !== undefined) {
        const prompt = [
          'You are the team lead of an engineering team. The owner reviewed the final artifact and left pinpoint comments.',
          'Pick exactly ONE expert subagent role and 1-4 skills that best fit the revision. Do not choose teamlead or reviewer.',
          'Return ONLY valid JSON: {"roleId":"...","skillIds":["..."],"title":"short task title","acceptanceCriteria":["criterion 1","criterion 2"],"rationale":"why this role and these skills"}.',
          '',
          'Original request: ' + clipText(source.request, 1200),
          'Source playbook: ' + source.playbookId,
          'Artifact summary: ' + clipText(source.artifact?.summary ?? '', 600),
          'Artifact content excerpt: ' + clipText(source.artifact?.content ?? '', 1600),
          'Comments:',
          ...comments.map((comment, index) => (index + 1) + '. ' + (comment.quote !== undefined ? '"' + clipText(comment.quote, 240) + '" — ' : '') + comment.text),
          ...(note !== undefined && note.trim() !== '' ? ['Owner note: ' + clipText(note.trim(), 800)] : []),
          '',
          'Available roles: ' + JSON.stringify(roles.map(role => ({ id: role.id, title: role.title, description: clipText(role.description, 140) }))),
          'Available skills: ' + JSON.stringify(selectable.slice(0, 40).map(skill => ({ id: skill.id, name: skill.name, description: clipText(skill.description, 120), roles: skill.roles, tags: skill.tags.slice(0, 6) }))),
        ].join('\n')
        try {
          const answer = await llm.complete(prompt)
          const parsed = extractJsonObject(answer)
          const roleId = typeof parsed?.['roleId'] === 'string' ? parsed['roleId'] : ''
          const roleOk = roles.find(role => role.id === roleId)
          const skillIds = Array.isArray(parsed?.['skillIds'])
            ? (parsed['skillIds'] as unknown[]).filter((id): id is string => typeof id === 'string' && selectable.some(skill => skill.id === id)).slice(0, 4) as SkillId[]
            : []
          if (roleOk && (skillIds.length > 0 || Array.isArray(parsed?.['skillIds']))) {
            const llmCriteria = Array.isArray(parsed?.['acceptanceCriteria'])
              ? (parsed['acceptanceCriteria'] as unknown[]).filter((item): item is string => typeof item === 'string' && item.trim() !== '').map(item => clipText(item.trim(), 140)).slice(0, 3)
              : []
            plan = {
              roleId: roleOk.id,
              skillIds: skillIds.length > 0 ? skillIds : heuristicSkills,
              title: typeof parsed?.['title'] === 'string' && parsed['title'].trim() !== '' ? clipText(parsed['title'].trim(), 120) : plan.title,
              acceptanceCriteria: [...new Set([...commentCriteria, ...baseCriteria, ...llmCriteria])].slice(0, 16),
              rationale: (typeof parsed?.['rationale'] === 'string' && parsed['rationale'].trim() !== '' ? clipText(parsed['rationale'].trim(), 360) + ' ' : '') + '(teamlead planner: ' + llm.provider + '/' + llm.model + ')',
              source: 'teamlead-llm',
            }
          }
        } catch {
          // Teamlead planner unavailable: keep the deterministic plan above.
        }
      }
    }
    return plan
  }

  /** Send pinpoint artifact comments back to the teamlead, who picks a subagent + skills and starts a revision run. */
  async requestArtifactRevision(input: ArtifactRevisionRequest): Promise<ArtifactRevisionResponse> {
    this.assertReady()
    if (input === null || typeof input !== 'object') throw badRequest('Expected a JSON object.')
    if (typeof input.runId !== 'string' || input.runId.trim() === '') throw badRequest('runId is required.')
    const source = this.store.getRun(input.runId)
    if (!source) throw notFound('Unknown run: ' + input.runId)
    if (!source.artifact) throw badRequest('Run has no final artifact to revise.')
    if (isActive(source.status)) throw conflict('Run is still active; wait until the final artifact is ready.')
    if (source.status !== 'completed' && source.status !== 'needs_human') throw badRequest('Only a completed or escalated run can be sent for revision (current status: ' + source.status + ').')
    if (!Array.isArray(input.comments) || input.comments.length === 0) throw badRequest('At least one pinpoint comment is required.')
    if (input.comments.length > 12) throw badRequest('At most 12 comments can be sent in one revision request.')
    if (input.note !== undefined && (typeof input.note !== 'string' || input.note.length > 4000)) throw badRequest('note must be a string up to 4000 characters.')
    const now = nowIso()
    const comments: ArtifactComment[] = input.comments.map((raw, index) => {
      if (raw === null || typeof raw !== 'object') throw badRequest('comments[' + index + '] must be an object.')
      const text = typeof raw.text === 'string' ? raw.text.trim() : ''
      if (text.length === 0 || text.length > 2000) throw badRequest('comments[' + index + '].text must be 1..2000 characters.')
      const quote = typeof raw.quote === 'string' ? raw.quote.trim() : ''
      if (quote.length > 1000) throw badRequest('comments[' + index + '].quote is too long (max 1000 characters).')
      let line: number | undefined
      if (raw.line !== undefined) {
        if (typeof raw.line !== 'number' || !Number.isInteger(raw.line) || raw.line < 1 || raw.line > 1_000_000) throw badRequest('comments[' + index + '].line must be a positive integer.')
        line = raw.line
      }
      const file = typeof raw.file === 'string' && raw.file.trim() !== '' ? clipText(raw.file.trim(), 300) : undefined
      return {
        id: 'c-' + randomUUID().slice(0, 8),
        text,
        ...(quote !== '' ? { quote } : {}),
        ...(line !== undefined ? { line } : {}),
        ...(file !== undefined ? { file } : {}),
        createdAt: now,
      }
    })
    const note = typeof input.note === 'string' && input.note.trim() !== '' ? input.note.trim() : undefined
    const catalog = this.catalog()
    const plan = await this.planRevision(source, comments, note, catalog)
    const settings = this.store.getSettings()
    const sourcePlaybook = getPlaybook(source.playbookId) ?? getPlaybook('coding')!
    const reviewSkills = [...new Set([...sourcePlaybook.finalReview.skillIds, 'review-core', 'review-final', 'delivery'])] as SkillId[]
    const basePlaybook: Playbook = {
      ...sourcePlaybook,
      finalReview: { ...sourcePlaybook.finalReview, required: true, reviewerRoleId: 'teamlead', skillIds: reviewSkills },
    }
    const revisionId = 'rev-' + randomUUID().slice(0, 8)
    const runId = 'run-' + randomUUID().slice(0, 8)
    const mode = source.mode
    const cwd = source.cwd ?? (mode === 'live' ? this.defaultCwd() : undefined)
    if (mode === 'live' && cwd === undefined) throw badRequest('No working directory is available for a live revision run.')
    const routing: RoutingDecision = {
      source: 'user',
      playbookId: basePlaybook.id,
      roleIds: [plan.roleId, 'reviewer'],
      expertRoleId: plan.roleId,
      skillIds: plan.skillIds,
      reviewDepth: 'strict',
      confidence: 1,
      fallbackReason: 'revision-request',
      catalogRevision: this.catalogRevision(catalog),
      rationale: 'Owner revision request; teamlead selected ' + plan.roleId + ' with ' + (plan.skillIds.length > 0 ? plan.skillIds.join(', ') : 'role defaults') + ' (' + plan.source + ')',
    }
    const taskSeed: TaskSeed = {
      key: 'revision',
      title: plan.title,
      description: this.revisionTaskDescription(source, comments, note, plan),
      roleId: plan.roleId,
      // A revision task is a text/artifact edit, not a code-diff task; 'revision'
      // keeps the code-evidence gate from misfiring on prose-only artifacts while
      // review + final gate still apply.
      stage: 'revision',
      dependsOnKeys: [],
      skillIds: plan.skillIds,
      acceptanceCriteria: plan.acceptanceCriteria,
      writeScopes: source.artifact?.files ?? [],
      review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: ['review-core', 'review-code'] as SkillId[] },
      producesCode: false,
    }
    let run: Run
    try {
      run = createRunState({
        id: runId,
        request: source.request,
        ...(cwd !== undefined ? { cwd } : {}),
        mode,
        demo: mode === 'demo',
        playbook: basePlaybook,
        routing,
        tasks: [taskSeed],
        limits: { ...settings.review },
        now,
      })
    } catch (error) {
      throw new OrchestratorError('internal', 'Could not create revision run: ' + errorMessage(error), 500)
    }
    run.status = 'running'
    run.startedAt = now
    run.revisionOf = source.id
    const revision: ArtifactRevision = {
      id: revisionId,
      sourceRunId: source.id,
      revisionRunId: run.id,
      comments,
      ...(note !== undefined ? { note } : {}),
      createdAt: now,
      status: 'running',
      planSource: plan.source,
      plannedRoleId: plan.roleId,
      plannedSkillIds: plan.skillIds,
      planRationale: plan.rationale,
      taskTitle: plan.title,
    }
    source.artifactRevisions = [...(source.artifactRevisions ?? []), revision]
    this.emit(source, 'artifact.revision_requested', 'Revision ' + revisionId + ' requested: ' + comments.length + ' comment(s); teamlead selected ' + plan.roleId + ' (' + plan.source + ') → ' + run.id, undefined, {
      revisionId,
      revisionRunId: run.id,
      comments: comments.length,
      roleId: plan.roleId,
      skillIds: plan.skillIds,
      planSource: plan.source,
    })
    await this.persist(source)
    this.emit(run, 'route.decided', 'Revision: teamlead selected ' + plan.roleId + ' with ' + (plan.skillIds.length > 0 ? plan.skillIds.join(', ') : 'role defaults') + ' (' + plan.source + ')', undefined, {
      source: plan.source,
      playbookId: basePlaybook.id,
      roleIds: routing.roleIds,
      skillIds: plan.skillIds,
      revisionOf: source.id,
      revisionId,
    })
    this.emit(run, 'run.started', 'Revision run started in ' + mode + ' mode', undefined, { mode, revisionOf: source.id, revisionId })
    await this.persist(run)
    this.activeRunId = run.id
    await this.store.setActiveRun(run.id)
    this.stateRevision += 1
    this.drive(run.id)
    return { revision, run, sourceRun: source, state: this.getState() }
  }

  /** Propagate the revision run's terminal status back to the source run's revision record. */
  private async syncRevisionStatus(run: Run): Promise<void> {
    if (run.revisionOf === undefined) return
    const source = this.store.getRun(run.revisionOf)
    if (!source?.artifactRevisions) return
    const record = source.artifactRevisions.find(item => item.revisionRunId === run.id)
    if (!record) return
    const status: ArtifactRevisionStatus = run.status === 'completed' ? 'completed' : run.status === 'needs_human' ? 'needs_human' : run.status === 'failed' ? 'failed' : run.status === 'cancelled' ? 'cancelled' : 'running'
    if (record.status === status) return
    record.status = status
    this.emit(source, 'artifact.revision_updated', 'Revision ' + record.id + ' is ' + status + ' (' + run.id + ')', undefined, { revisionId: record.id, revisionRunId: run.id, status })
    await this.persist(source)
    this.stateRevision += 1
  }

  /** Choose a reachable model for Skill Scout analysis (prefer the cheap fallback route). */
  private async scoutAnalyst(): Promise<ScoutLlm | undefined> {
    const llm = (this.ctx as unknown as { llm?: LlmDirectory }).llm
    if (!llm || typeof llm.stream !== 'function') return undefined
    const catalog = await this.listModels().catch(() => undefined)
    const providers = catalog?.providers ?? []
    // Try the cheap/account routes first, then any other registered provider that
    // advertises a model. The mutable provider/model fields reflect the route that
    // actually answered, so audit notes and revision plans name the real model.
    const candidates: Array<{ provider: string; model: string }> = []
    const add = (providerId: string): void => {
      const match = providers.find(item => item.id === providerId && item.models.length > 0)
      const first = match?.models[0]
      if (match && first && !candidates.some(candidate => candidate.provider === match.id)) candidates.push({ provider: match.id, model: first.id })
    }
    for (const providerId of ['deepseek-account', 'qwen-tailscale', 'alfagen']) add(providerId)
    for (const provider of providers) add(provider.id)
    const firstCandidate = candidates[0]
    if (firstCandidate === undefined) return undefined
    const runtime = llm
    const result: ScoutLlm = {
      provider: firstCandidate.provider,
      model: firstCandidate.model,
      complete: async (prompt: string): Promise<string> => {
        let lastError: unknown = new Error('no LLM route attempted')
        for (const candidate of candidates) {
          let text = ''
          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(new Error('timeout')), 35_000)
          try {
            for await (const chunk of runtime.stream!({
              provider: candidate.provider,
              model: candidate.model,
              messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
              maxTokens: 2400,
              temperature: 0,
              signal: controller.signal,
            })) {
              if (chunk.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text
              if (chunk.type === 'finish') {
                const kind = chunk.reason?.kind
                if (kind === 'error' || kind === 'aborted' || kind === 'cancelled') {
                  throw new Error('LLM ' + kind + (chunk.reason?.failure?.message ? ': ' + chunk.reason.failure.message : ''))
                }
              }
            }
            if (text.trim() === '') throw new Error('LLM returned an empty response')
            result.provider = candidate.provider
            result.model = candidate.model
            return text
          } catch (error) {
            lastError = error
          } finally {
            clearTimeout(timer)
          }
        }
        throw lastError instanceof Error ? lastError : new Error(String(lastError))
      },
    }
    return result
  }

  /** Search the internet for skills, analyze candidates and import the best into quarantine. */
  async scoutSkills(input: SkillScoutRequest): Promise<SkillScoutResponse> {
    this.assertReady()
    if (input === null || typeof input !== 'object') throw badRequest('Expected a JSON object.')
    if (typeof input.query !== 'string' || input.query.trim().length < 3) throw badRequest('query must be at least 3 characters.')
    if (input.query.length > 240) throw badRequest('query must be at most 240 characters.')
    const knownRoles = new Set(this.store.getRoles().map(role => role.id))
    const roles = Array.isArray(input.roles)
      ? input.roles.filter((role): role is RoleId => typeof role === 'string' && knownRoles.has(role as RoleId))
      : []
    const limit = typeof input.limit === 'number' && Number.isFinite(input.limit) ? Math.min(5, Math.max(1, Math.trunc(input.limit))) : 3
    const query = input.query.trim()
    const llm = await this.scoutAnalyst()
    const result = await runSkillScout({ query, roles, limit, ...(llm !== undefined ? { llm } : {}) })
    const existing = this.store.getSkills(true)
    const existingUrls = new Set(existing.map(skill => skill.sourceUrl).filter((url): url is string => typeof url === 'string'))
    const candidates: SkillScoutCandidate[] = []
    let imported = 0
    for (const candidate of result.candidates) {
      let status: SkillScoutCandidate['status']
      let skillId: string | undefined
      let error: string | undefined
      // Import the best safe candidates up to the requested limit. If a top
      // candidate was already imported earlier, backfill from the next safe one.
      if (candidate.risk.length > 0) {
        status = 'rejected'
      } else if (imported >= limit) {
        status = 'skipped'
      } else if (existingUrls.has(candidate.url)) {
        status = 'skipped'
        error = 'already imported'
      } else {
        try {
          const recorded = await this.store.importSkill({
            url: candidate.url,
            raw: candidate.raw,
            name: candidate.name,
            description: candidate.description,
            roleIds: candidate.roles,
            tags: candidate.tags,
          })
          imported += 1
          status = 'imported'
          skillId = recorded.skill.id
          existingUrls.add(candidate.url)
        } catch (err) {
          status = 'error'
          error = errorMessage(err)
        }
      }
      candidates.push({
        url: candidate.url,
        repo: candidate.repo,
        name: candidate.name,
        description: candidate.description,
        stars: candidate.stars,
        score: Math.round(candidate.score * 100) / 100,
        why: candidate.why,
        tags: candidate.tags,
        roles: candidate.roles,
        status,
        ...(skillId !== undefined ? { skillId } : {}),
        ...(error !== undefined ? { error } : {}),
        ...(candidate.risk.length > 0 ? { risk: candidate.risk } : {}),
      })
    }
    this.stateRevision += 1
    const rejected = candidates.filter(candidate => candidate.status === 'rejected').length
    const report = 'Skill Scout: ' + result.candidates.length + ' candidate(s) found on GitHub; analysis=' + result.analysis +
      '; imported ' + imported + ' into quarantine' + (rejected > 0 ? '; rejected ' + rejected + ' by safety checks' : '') +
      (result.notes.length > 0 ? ' (' + result.notes.slice(0, 3).join('; ') + ')' : '')
    return { query, analysis: result.analysis, candidates, imported, report, state: this.getState() }
  }

  async updateSettings(patch: SettingsPatch): Promise<SettingsUpdateResponse> {
    this.assertReady()
    if (patch === null || typeof patch !== 'object') throw badRequest('Expected a JSON object.')
    validateSettingsPatch(patch)
    const current = this.store.getSettings()
    const merged = mergeSettings(current, patch as Partial<OrchestratorSettings>)
    await this.store.updateSettings(merged)
    this.stateRevision += 1
    void this.refreshJevStatus()
    return { state: this.getState() }
  }

  async testJev(input: JevTestRequest = {}): Promise<JevTestResponse> {
    this.assertReady()
    const current = this.store.getSettings().jev
    if (input.baseUrl !== undefined && input.baseUrl.trim() !== '') {
      try {
        const parsed = new URL(input.baseUrl.trim())
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('bad protocol')
      } catch {
        throw badRequest('baseUrl must be a valid http(s) URL.')
      }
    }
    if (input.mode !== undefined && !['auto', 'systemone', 'decide', 'openai', 'heuristic'].includes(input.mode)) throw badRequest('mode must be auto, systemone, decide, openai or heuristic.')
    const merged: JevConfig = {
      ...current,
      ...(input.baseUrl !== undefined ? { baseUrl: input.baseUrl.trim() } : {}),
      ...(input.mode !== undefined ? { mode: input.mode } : {}),
    }
    const client = new JevClient({ config: () => merged, env: process.env })
    const status = await client.check()
    this.applyJevStatus(status)
    return { status, state: this.getState() }
  }
}

export type { Config as OrchestratorConfig }
