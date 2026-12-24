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
import { existsSync, statSync } from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Context, Service } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {
  JevStatus,
  ModelBinding,
  OrchestratorState,
  Review,
  RoleConfig,
  RoutingDecision,
  RoutingOverrides,
  Run,
  RunEvent,
  RunId,
  RunMode,
  SkillRecord,
  TaskId,
} from '../core/types.ts'
import {
  BUILTIN_PLAYBOOKS,
  allTasksIndependentlyReviewed,
  applyAutoRoleModels,
  applyRoutingOverrides,
  beginTask,
  buildReviewFromPayload,
  createRun as createRunState,
  expandPlaybook,
  findRunnableTasks,
  getPlaybook,
  heuristicRoute,
  parseReviewText, promoteReadyTasks,
  recordFinalReview,
  recordReview,
  routeFromJev,
  submitArtifact,
} from '../core/index.ts'
import type { RoleCreateRequest, RoleCreateResponse, RouterCatalog } from '../core/index.ts'
import type {
  ArtifactOpenRequest,
  ArtifactOpenResponse,
  ArtifactReadRequest,
  ArtifactReadResponse,
  ArtifactRevisionRequest,
  ArtifactRevisionResponse,
  ChatRequest,
  ChatResponse,
  ChatSessionDeleteResponse,
  ChatSessionResponse,
  DeleteChatSessionRequest,
  CreateChatSessionRequest,
  SelectChatSessionRequest,
  CreateRunRequest,
  CreateRunResponse,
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
  SkillScoutRequest,
  SkillScoutResponse,
  SkillUpsertResponse,
  StartDemoRequest,
  UpdateRoleRequest,
  UpsertSkillRequest,
} from '../core/protocol.ts'
import { StateStore, resolveStateDir } from './store.ts'
import { JevClient, type JevAttempt } from './jev-client.ts'
import { DemoAdapter } from './runner.ts'
import { DshSubagentAdapter } from './runner-dsh.ts'
import { scoutAnalystOp, scoutSkillsOp } from './scout-ops.ts'
import { applyRoleDesignRun } from './role-design.ts'
import { resolveFinalReviewerForRun, resolveReviewerForRun, resolveRoleForRun } from './role-overrides.ts'
import { ChatStore } from './chat-store.ts'
import { buildOrchestratorState, playbookSummaries } from './state-view.ts'
import { createChatSession as createChatSessionOp, selectChatSession as selectChatSessionOp, sendChatMessage as sendChatMessageOp } from './chat-service.ts'
import { buildChatDeps } from './chat-wiring.ts'
import { openToolPrForRun } from './tool-pr.ts'
import { createRunUsageHandle } from './run-usage.ts'
import { createFinalGateRuntime } from './final-gate-runtime.ts'
import { createTaskProgress } from './task-progress.ts'
import { askLeadOp, hasPendingInputRequest, type AskLeadInput, type LeadInputResult } from './lead-input.ts'
import { effectiveRoleForTask, recoverStalledTask } from './stall-recovery.ts'
import { recoverRunsOnBoot } from './boot-recovery.ts'
import { systemLanguage } from './system-language.ts'
import { humanGateCopy } from '../core/human-gate-text.ts'
import { createRoleGuard } from './role-guard.ts'
import { redirectGuardViolation } from './guard-redirect.ts'
import { rejectIncompleteArtifact } from './artifact-guard.ts'
import { applyTaskFollowUps } from './task-followups.ts'
import { applyReviewerFollowUpsForTask, deferFinalForReviewerFollowUps } from './reviewer-followups.ts'
import { deliverTaskChanges } from './git-delivery.ts'
import { deliverDocsBeforeReview } from './pre-review.ts'
import { recoverBlockedTask } from './blocked-recovery.ts'
import { resolveRunGitContext } from './git-context.ts'
import { applyGitPolicyToTasks } from '../core/git-policy.ts'
import { leadFollowUpGateOptions } from '../core/followup-gate.ts'
import { withActivityDeadline } from './deadline.ts'
import { initRunDelivery, onTaskPassed, prepareTaskPullRequests } from './pr-delivery.ts'
import { completeDeliveryAfterGate } from './pr-merge.ts'
import { buildRunArtifact } from '../core/run-artifact.ts'
import type { ExecutionAdapter, ReviewRunOutput } from './runner.ts'
import { openArtifactOp, readArtifactOp } from './artifact-ops.ts'
import { requestArtifactRevisionOp } from './artifact-revision.ts'
import { syncRevisionStatusOp } from './revision-status.ts'
import { executeRunAction, type RunActionDeps } from './run-actions.ts'
import { createRoleOp, updateRoleOp, type RoleOpsDeps } from './role-ops.ts'
import { approveSkillOp, deleteSkillOp, importSkillOp, upsertSkillOp } from './skill-ops.ts'
import { fetchModelCatalog, llmDirectoryOf } from './model-catalog.ts'
import { applySettingsPatch, initialJevStatus, runJevTest, settingsFromConfig } from './settings-ops.ts'
import type { Config } from './settings-ops.ts'
import { runVerificationOp } from './verification-ops.ts'
import { OrchestratorError, badRequest, limitExceeded, notFound } from './errors.ts'
import { MAX_REQUEST_CHARS, clip, delay, errorMessage, isActive, isCancelledRun, isTerminal, nowIso } from './service-helpers.ts'
import { deleteChatSessionOp } from './chat-delete.ts'
import { selectRunThread, syncChatOnBoot } from './chat-boot.ts'
import { mountRoutes } from './routes.ts'
import { registerOrchestratorTools } from './tools.ts'
export const ORCHESTRATOR_VERSION = '0.1.0'
const ORCHESTRATOR_PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const DEFAULT_DEMO_REQUEST = 'Add CSV export to the report page: an API endpoint, a UI export button, and regression tests (fullstack feature).'
export type { Config } from './settings-ops.ts'
declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Self-validating multi-agent orchestrator service. */
    orchestrator: OrchestratorService
  }
}
export class OrchestratorService extends Service {
  static inject = ['tools', 'agents', 'subagents', 'llm']
  private readonly config: Config
  private store!: StateStore
  private chatStore!: ChatStore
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
    void systemLanguage()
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
    this.chatStore = new ChatStore(this.store.getRootDir())
    await this.chatStore.init()
    await this.chatStore.reconcileRunLinks(new Set(this.store.getRuns().map(run => run.id)))
    this.activeRunId = await syncChatOnBoot({ chatStore: this.chatStore, store: this.store, activeRunId: this.store.getActiveRunId() })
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
    void this.listModels().catch(() => undefined)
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
    await recoverRunsOnBoot(runs, {
      now: nowIso,
      emit: (run, type, message, data) => { this.emit(run, type, message, undefined, data) },
      persist: run => this.persist(run),
      drive: runId => { this.drive(runId) },
    })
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
    const runs = this.store.getRuns()
    const active = this.activeRunId && runs.some(r => r.id === this.activeRunId) ? this.activeRunId : runs[0]?.id
    return buildOrchestratorState({
      version: ORCHESTRATOR_VERSION,
      revision: this.stateRevision,
      settings: this.store.getSettings(),
      roles: this.store.getRoles(),
      skills: this.store.getSkills(true),
      playbooks: playbookSummaries(),
      runs,
      ...(active !== undefined ? { activeRunId: active } : {}),
      chat: this.chatStore.activeTurns(),
      chatSessions: this.chatStore.summaries(),
      activeChatSessionId: this.chatStore.activeSessionId(),
      jev: this.jevStatus,
    })
  }
  /** Models registered in DSH's LLM service, grouped by provider route. */
  async listModels(force = false): Promise<ModelCatalogResponse> {
    this.assertReady()
    const now = Date.now()
    if (!force && this.modelCatalogCache && now - this.modelCatalogCache.at < 10_000) { if (applyAutoRoleModels(this.store.getRoles(), this.modelCatalogCache.value)) this.stateRevision += 1; return this.modelCatalogCache.value }
    const value = await fetchModelCatalog(llmDirectoryOf(this.ctx))
    this.modelCatalogCache = { at: now, value }
    if (applyAutoRoleModels(this.store.getRoles(), value)) this.stateRevision += 1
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
      ...input.overrides,
      ...(explicitPlaybook ? { playbookId: explicitPlaybook } : {}),
    }
    if (overrides.reviewDepth !== undefined && !['light', 'standard', 'strict'].includes(overrides.reviewDepth)) throw badRequest('reviewDepth must be light, standard or strict.')
    if (overrides.roleIds !== undefined && (!Array.isArray(overrides.roleIds) || overrides.roleIds.some(id => typeof id !== 'string'))) throw badRequest('overrides.roleIds must be an array of role ids.')
    if (overrides.extraSkillIds !== undefined && (!Array.isArray(overrides.extraSkillIds) || overrides.extraSkillIds.some(id => typeof id !== 'string'))) throw badRequest('overrides.extraSkillIds must be an array of skill ids.')
    if (overrides.expertRoleId !== undefined && overrides.expertRoleId === 'reviewer') {
      throw badRequest('The independent reviewer role cannot be used as the task author; choose an expert role.')
    }
    if (overrides.leadModel !== undefined) {
      if (typeof overrides.leadModel !== 'object' || overrides.leadModel === null || typeof overrides.leadModel.provider !== 'string' || overrides.leadModel.provider.trim() === '' || typeof overrides.leadModel.model !== 'string' || overrides.leadModel.model.trim() === '') {
        throw badRequest('overrides.leadModel must be {provider, model} with non-empty strings.')
      }
      overrides.leadModel = { provider: overrides.leadModel.provider.trim(), model: overrides.leadModel.model.trim() }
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
    if (input.humanGate !== undefined && typeof input.humanGate !== 'boolean') throw badRequest('humanGate must be a boolean.')
    const now = nowIso()
    const git = mode === 'live' ? await resolveRunGitContext(request, cwd) : undefined
    const plannedTasks = applyGitPolicyToTasks(tasks, git)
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
        tasks: plannedTasks,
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
    run.delivery = { humanGate: input.humanGate === true, prs: [], ...(git !== undefined ? { git } : {}) }
    this.emit(run, 'route.decided', 'Route: ' + route.playbookId + ' via ' + route.source + ' (' + route.roleIds.join(', ') + ')', undefined, {
      source: route.source,
      fallbackReason: route.fallbackReason ?? null,
      confidence: route.confidence ?? null,
      playbookId: route.playbookId,
      roleIds: route.roleIds,
      skillIds: route.skillIds,
    })
    this.emit(run, 'run.started', 'Run started in ' + mode + ' mode', undefined, { mode })
    await initRunDelivery({ run, now, emit: (type, message, data) => { this.emit(run, type, message, undefined, data) }, persist: () => this.persist(run) })
    await this.persist(run)
    await selectRunThread(this.chatStore, run)
    if (mode === 'live' && options.parent !== undefined) this.dshAdapter.registerParent(runId, options.parent)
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
        // Teamlead-designed roles are applied once the role_design run settles (idempotent by originRunId).
        void applyRoleDesignRun(this, runId).catch(() => undefined)
        // Human-gated tool PR: opens a PR for a completed tool_pr run; never merges.
        void openToolPrForRun(this, runId).catch(() => undefined)
      })
    this.driverPromises.set(runId, promise)
  }
  private async driveLoop(runId: RunId, signal: AbortSignal): Promise<void> {
    await this.listModels().catch(() => undefined)
    const inFlight = new Map<TaskId, Promise<void>>()
    let idleIterations = 0
    while (!signal.aborted && !this.shuttingDown) {
      const run = this.store.getRun(runId)
      if (!run || !isActive(run.status)) return
      run.status = 'running'
      promoteReadyTasks(run, nowIso())
      const settings = this.store.getSettings()
      const concurrency = Math.max(1, Math.min(16, settings.execution.maxConcurrentTasks))
      // Continuous scheduler: keep up to `concurrency` tasks in flight and
      // re-evaluate every 40 ms, so a task whose dependencies just submitted
      // their artifacts (in_review) starts immediately instead of waiting for
      // the whole batch to finish its reviews.
      const runnable = findRunnableTasks(run).filter(task => !inFlight.has(task.id)).slice(0, Math.max(0, concurrency - inFlight.size))
      for (const task of runnable) {
        const pending = this.processTask(run, task.id, signal)
          .catch((error: unknown) => this.blockTask(run, task.id, 'Driver error: ' + errorMessage(error)))
          .finally(() => { inFlight.delete(task.id) })
        inFlight.set(task.id, pending)
      }
      if (inFlight.size > 0) {
        idleIterations = 0
        await Promise.race([...inFlight.values(), delay(40)])
        continue
      }
      const pendingTasks = run.tasks.some(task => task.status === 'in_progress' || task.status === 'in_review')
      if (pendingTasks) {
        idleIterations += 1
        if (idleIterations > 1000) {
          run.status = 'needs_human'
          run.statusReason = 'Run exceeded the scheduling iteration guard; possible review loop.'
          run.finishedAt = nowIso()
          this.emit(run, 'run.needs_human', run.statusReason)
          await this.persist(run)
          return
        }
        await delay(25)
        continue
      }
      if (await this.finalizeRun(run, signal)) continue
      return
    }
  }
  private async processTask(run: Run, taskId: TaskId, signal: AbortSignal): Promise<void> {
    if (run.status !== 'running' || signal.aborted) return
    const task = run.tasks.find(candidate => candidate.id === taskId)
    if (!task) return
    const roles = this.store.getRoles()
    const role = resolveRoleForRun(roles, run, task.roleId)
    if (!role) { await this.blockTask(run, taskId, 'Role not found or disabled: ' + task.roleId); return }
    const reviewerRole = resolveReviewerForRun(roles, run, task)
    if (!reviewerRole) { await this.blockTask(run, taskId, 'No reviewer role is available; mandatory review cannot run.'); return }
    const runner = this.runnerFor(run)
    const usage = createRunUsageHandle(run).forTask(task)
    let attemptNo = 0
    try {
      const feedback = task.revisionFeedback
      beginTask(run, taskId, nowIso())
      attemptNo = task.attempts
      this.emit(run, 'task.started', 'Started ' + task.key + ' by ' + role.id + ' (attempt ' + task.attempts + ')', taskId, {
        roleId: role.id,
        attempt: task.attempts,
      })
      await this.persist(run)
      const otherActiveScopes = run.tasks.filter(candidate => candidate.id !== task.id && (candidate.status === 'in_progress' || candidate.status === 'in_review')).flatMap(candidate => candidate.writeScopes)
      const guard = createRoleGuard({ roleId: role.id, stage: task.stage, taskScopes: task.writeScopes, hasQa: run.tasks.some(candidate => candidate.roleId === 'tester'), cwd: run.cwd, enabled: run.mode === 'live', otherActiveScopes, diffMode: 'trace' })
      const before = guard.snapshot()
      const progress = createTaskProgress({
        task,
        emit: (type, message, data) => { this.emit(run, type, message, taskId, data) },
        persist: () => this.persist(run),
      })
      let artifact: Awaited<ReturnType<ExecutionAdapter['executeTask']>>
      try {
        artifact = await withActivityDeadline(signal, { ms: this.store.getSettings().review.taskTimeoutMs, label: 'task ' + task.key, hardMs: Math.min(this.store.getSettings().review.taskTimeoutMs * 4, 3_600_000) }, async (taskSignal, touch) => {
          const currentRoles = this.store.getRoles()
          const resolvedRole = resolveRoleForRun(currentRoles, run, task.roleId)
          if (!resolvedRole) throw new Error('Role not found or disabled: ' + task.roleId)
          const currentRole = effectiveRoleForTask(resolvedRole, task)
          return runner.executeTask({
            run,
            task,
            role: currentRole,
            skills: this.skillsFor([...currentRole.skillIds, ...task.skillIds]),
            ...(feedback !== undefined ? { feedback } : {}),
            signal: AbortSignal.any([taskSignal, progress.signal, guard.signal]),
            ...(run.cwd !== undefined ? { cwd: run.cwd } : {}),
            onUsage: event => { usage.author.record(event); progress.onUsage(); touch() },
            onTrace: event => { usage.author.trace(event); progress.onTrace(event); guard.onTrace(event); touch() },
            comments: this.chatStore.commentsForRun(run.id),
          })
        })
      } finally {
        progress.stop()
      }
      guard.assertClean(before)
      const verification = await runVerificationOp(task, run.cwd, signal)
      if (verification.evidence.length > 0) artifact.evidence = [...(artifact.evidence ?? []), ...verification.evidence]
      if (await rejectIncompleteArtifact({ run, task, artifact, cwd: run.cwd, now: nowIso(), emit: (type, message, id, data) => { this.emit(run, type, message, id, data) }, persist: () => this.persist(run) })) return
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
      const prError = await prepareTaskPullRequests({ run, task, now: nowIso(), emit: (type, message, data) => { this.emit(run, type, message, taskId, data) }, persist: () => this.persist(run) })
      if (prError !== undefined) { await this.blockTask(run, taskId, prError); return }
      await this.persist(run)
      if (await deliverDocsBeforeReview({ run, task, cwd: run.cwd, now: nowIso(), emit: (type, message, data) => { this.emit(run, type, message, taskId, data) }, persist: () => this.persist(run) })) return
      const round = task.reviews.length + 1
      const reviewUsage = usage.review()
      let resolved: { ok: true; review: Review } | { ok: false; errors: string[] } | undefined
      for (let reviewAttempt = 1; reviewAttempt <= 2; reviewAttempt++) {
        const activeReviewer = resolveReviewerForRun(this.store.getRoles(), run, task) ?? reviewerRole
        const activeReviewerSkills = this.skillsFor([...task.review.skillIds, ...(activeReviewer.reviewSkillIds ?? activeReviewer.skillIds)])
        this.emit(run, 'task.review_started', 'Review round ' + round + ' by ' + activeReviewer.id + (reviewAttempt > 1 ? ' (retry after invalid output)' : ''), taskId, { round, reviewAttempt })
        await this.persist(run)
        let raw: ReviewRunOutput
        try {
          raw = await withActivityDeadline(signal, { ms: this.store.getSettings().review.reviewerTimeoutMs, label: 'review of ' + task.key, hardMs: Math.min(this.store.getSettings().review.reviewerTimeoutMs * 2, 900_000) }, async (reviewSignal, touch) => {
            return runner.reviewTask({
              run,
              task,
              artifact,
              role: activeReviewer,
              skills: activeReviewerSkills,
              priorReviews: [...task.reviews],
              round,
              signal: reviewSignal,
              ...(run.cwd !== undefined ? { cwd: run.cwd } : {}),
              onUsage: event => { reviewUsage.record(event); touch() },
              onTrace: event => { reviewUsage.trace(event); touch() },
              comments: this.chatStore.commentsForRun(run.id),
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
        resolved = this.buildReview(raw, taskId, round, activeReviewer, run)
        if (resolved.ok) break
        this.emit(run, 'task.reviewed', 'Reviewer returned an invalid verdict: ' + resolved.errors.join('; '), taskId, { invalid: true, reviewAttempt })
        await this.persist(run)
      }
      if (signal.aborted || isCancelledRun(run)) return
      if (!resolved?.ok) {
        await this.blockTask(run, taskId, 'Reviewer failed to produce a valid verdict after retries: ' + (resolved?.errors.join('; ') ?? 'no result'))
        return
      }
      const review = resolved.review
      const reviewTokens = reviewUsage.take()
      if (reviewTokens !== undefined) review.usage = reviewTokens
      if (verification.checks.length > 0) {
        const verifiedNames = new Set(verification.checks.map(c => c.name))
        review.checks = [...verification.checks, ...review.checks.filter(c => !verifiedNames.has(c.name))]
      }
      const reviewerFollowUp = await applyReviewerFollowUpsForTask({ run, task, roles, reviewerRoleId: review.reviewerRoleId, review, now: nowIso(), emit: (type, message, addedTaskId, data) => { this.emit(run, type, message, addedTaskId, data) }, persist: () => this.persist(run) })
      const decision = recordReview(run, taskId, review, { ...leadFollowUpGateOptions(run, task, roles), ...(reviewerFollowUp.deferred ? { followUpDependencies: reviewerFollowUp.ids } : {}) }, nowIso())
      this.emit(run, 'task.reviewed', 'Review ' + review.verdict + ': ' + clip(review.summary, 300), taskId, {
        reviewId: review.id,
        verdict: review.verdict,
        outcome: decision.outcome,
        findings: review.findings.length,
        blocking: decision.blockingFindingIds.length,
        reasons: decision.reasons,
      })
      if (decision.nextStatus === 'changes_requested' || decision.outcome === 'revise') {
        this.emit(run, 'task.revised', (decision.deferred === true ? 'Waiting for reviewer follow-up dependency task(s) ' + (decision.deferredKeys ?? []).join(', ') + '; ' + task.key + ' resumes after they complete — ' : 'Returned to ' + role.id + ' with ') + decision.reasons.join('; '), taskId, { round, ...(decision.deferred === true ? { deferred: true, dependsOn: decision.deferredKeys ?? [] } : {}) })
      } else if (decision.outcome === 'pass') {
        this.emit(run, 'task.done', 'Task passed review round ' + round, taskId, { round, reviews: task.reviews.length })
      } else {
        this.emit(run, 'task.blocked', 'Task blocked: ' + decision.reasons.join('; '), taskId, { outcome: decision.outcome, round })
      }
      onTaskPassed({ run, task, now: nowIso(), emit: (type, message, data) => { this.emit(run, type, message, taskId, data) }, persist: () => this.persist(run) })
      await applyTaskFollowUps({ run, task, roles: this.store.getRoles(), jev: this.jevClient, now: nowIso(), emit: (type, message, addedTaskId, data) => { this.emit(run, type, message, addedTaskId, data) }, persist: () => this.persist(run) })
      const gitError = await deliverTaskChanges({ run, task, ...(run.cwd !== undefined ? { cwd: run.cwd } : {}), now: nowIso(), emit: (type, message, data) => { this.emit(run, type, message, taskId, data) } })
      if (gitError !== undefined) { await this.blockTask(run, taskId, gitError); return }
      await this.persist(run)
    } catch (error) {
      if (signal.aborted || isCancelledRun(run) || this.shuttingDown) return
      if (task.pausedAttempt === attemptNo) return
      if (await recoverStalledTask({ task, role, error, now: nowIso(), emit: (type, message) => { this.emit(run, type, message, taskId) }, persist: () => this.persist(run) })) return
      const message = errorMessage(error)
      await this.blockTask(run, taskId, 'Execution failed: ' + message)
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
  private async finalizeRun(run: Run, signal: AbortSignal): Promise<boolean> {
    const copy = humanGateCopy(); if (!isActive(run.status)) return false
    if (hasPendingInputRequest(run)) { await delay(100); return true }
    if (await recoverBlockedTask({ run, now: nowIso(), emit: (type, message, id, data) => { this.emit(run, type, message, id, data) }, persist: () => this.persist(run) })) return true
    const blocked = run.tasks.filter(task => task.status === 'blocked' || task.status === 'failed'); const unfinished = run.tasks.filter(task => task.status !== 'done')
    if (blocked.length > 0 || unfinished.length > 0) {
      run.status = 'needs_human'
      run.statusReason = blocked.length > 0
        ? 'Blocked tasks: ' + blocked.map(task => task.key + ' (' + (task.blockedReason ?? task.status) + ')').join('; ')
        : 'Unfinished tasks: ' + unfinished.map(task => task.key + ' (' + task.status + ')').join('; ')
      run.finishedAt = nowIso()
      this.emit(run, 'run.needs_human', run.statusReason, undefined, { blocked: blocked.map(task => task.key) })
      await this.persist(run)
      this.notifyWaiters(run.id)
      return false
    }
    const finalPolicy = run.finalReview
    if (finalPolicy?.required) {
      const role = resolveFinalReviewerForRun(this.store.getRoles(), run)
      if (!role) {
        run.status = 'needs_human'
        run.statusReason = copy.final.noReviewer
        run.finishedAt = nowIso()
        this.emit(run, 'run.needs_human', run.statusReason)
        await this.persist(run)
        this.notifyWaiters(run.id)
        return false
      }
      const skills = this.skillsFor([...finalPolicy.skillIds, ...(role.reviewSkillIds ?? role.skillIds)])
      const runner = this.runnerFor(run)
      const finalGate = createFinalGateRuntime({ run, roleId: role.id, emit: (type, message, data) => { this.emit(run, type, message, undefined, data) }, persist: () => this.persist(run) })
      let resolved: { ok: true; review: Review } | { ok: false; errors: string[] } | undefined
      for (let attempt = 1; attempt <= 2; attempt++) {
        this.emit(run, 'run.final_review_started', copy.final.gateStart(role.id, attempt > 1), undefined, { attempt })
        await this.persist(run)
        try {
          const raw = await withActivityDeadline(signal, { ms: this.store.getSettings().review.reviewerTimeoutMs, label: 'final review', hardMs: Math.min(this.store.getSettings().review.reviewerTimeoutMs * 2, 900_000) }, async (reviewSignal, touch) => {
            return await runner.reviewFinal({
              run,
              role,
              skills,
              signal: reviewSignal,
              ...(run.cwd !== undefined ? { cwd: run.cwd } : {}),
              onUsage: event => { finalGate.onUsage(event); touch() }, onTrace: event => { finalGate.onTrace(event); touch() },
              comments: this.chatStore.commentsForRun(run.id),
            })
          })
          if (raw.modelFallback) {
            this.emit(run, 'run.model_fallback', copy.final.fallback(raw.modelFallback.from, raw.modelFallback.to), undefined, raw.modelFallback)
          }
          resolved = this.buildReview(raw, run.id, 1, role, run)
          if (resolved.ok) break
          this.emit(run, 'run.final_reviewed', copy.final.invalidVerdict(resolved.errors.join('; ')), undefined, { invalid: true, attempt })
        } catch (error) {
          if (signal.aborted || isCancelledRun(run)) return false
          resolved = { ok: false, errors: ['final reviewer failed: ' + errorMessage(error)] }
          if (/timeout/i.test(errorMessage(error))) break
        }
      }
      if (signal.aborted || isCancelledRun(run)) return false
      if (!resolved?.ok) {
        run.status = 'needs_human'
        run.statusReason = copy.final.reviewerFailed(resolved?.errors.join('; ') ?? 'no result')
        run.finishedAt = nowIso()
        this.emit(run, 'run.needs_human', run.statusReason)
        await this.persist(run)
        this.notifyWaiters(run.id)
        return false
      }
      const finalTokens = finalGate.take()
      if (finalTokens !== undefined) resolved.review.usage = finalTokens
      if (await deferFinalForReviewerFollowUps({ run, roles: this.store.getRoles(), reviewerRoleId: role.id, review: resolved.review, now: nowIso(), emit: (type, message, _taskId, data) => { this.emit(run, type, message, undefined, data) }, persist: () => this.persist(run) })) return true
      const decision = recordFinalReview(run, resolved.review, nowIso())
      this.emit(run, 'run.final_reviewed', copy.final.reviewed(resolved.review.verdict, clip(resolved.review.summary, 300)), undefined, {
        reviewId: resolved.review.id,
        verdict: resolved.review.verdict,
        outcome: decision.outcome,
        findings: resolved.review.findings.length,
      })
      if (run.status === 'completed') {
        run.artifact = run.artifact ?? buildRunArtifact(run, resolved.review.summary)
        const delivery = await completeDeliveryAfterGate({ run, now: nowIso(), emit: (type, message, data) => { this.emit(run, type, message, undefined, data) }, persist: () => this.persist(run) })
        if (delivery !== 'not_applicable') { if (delivery === 'completed') this.releaseRunner(run.id); this.notifyWaiters(run.id); return false }
        this.emit(run, 'run.completed', copy.final.completed(clip(resolved.review.summary, 240)), undefined, { tasks: run.tasks.length })
        await this.persist(run)
        this.notifyWaiters(run.id)
        this.releaseRunner(run.id)
        return false
      }
      run.status = 'needs_human'
      run.statusReason = copy.final.didNotPass(decision.reasons.join('; ') || resolved.review.verdict)
      run.finishedAt = nowIso()
      this.emit(run, 'run.needs_human', run.statusReason, undefined, { outcome: decision.outcome })
      await this.persist(run)
      this.notifyWaiters(run.id)
      return false
    }
    if (!allTasksIndependentlyReviewed(run)) {
      run.status = 'needs_human'
      run.statusReason = copy.final.manualOnly
      run.finishedAt = nowIso()
      this.emit(run, 'run.needs_human', run.statusReason, undefined, { manualOnly: run.tasks.filter(task => !task.reviews.some(review => review.verdict === 'pass' && review.source !== 'manual')).map(task => task.key) })
      await this.persist(run)
      this.notifyWaiters(run.id)
      return false
    }
    run.artifact = buildRunArtifact(run, copy.final.noGateArtifact(run.playbookId))
    run.status = 'completed'
    run.finishedAt = nowIso()
    this.emit(run, 'run.completed', copy.final.completedCount(run.tasks.length), undefined, { tasks: run.tasks.length })
    await this.persist(run)
    this.notifyWaiters(run.id)
    this.releaseRunner(run.id)
    return false
  }
  private releaseRunner(runId: RunId): void {
    if (this.dshAdapter) void this.dshAdapter.releaseRun(runId).catch(() => undefined)
  }
  private async blockTask(run: Run, taskId: TaskId, reason: string): Promise<void> {
    const task = run.tasks.find(candidate => candidate.id === taskId); if (!task) return
    if (reason.includes('role boundary violation') && await redirectGuardViolation({ run, task, reason, roles: this.store.getRoles(), now: nowIso(), jev: this.jevClient, emit: (type, message, id, data) => { this.emit(run, type, message, id, data) }, persist: () => this.persist(run) })) {
      await recoverBlockedTask({ run, now: nowIso(), emit: (type, message, id, data) => { this.emit(run, type, message, id, data) }, persist: () => this.persist(run) }); return
    }
    const at = nowIso(); task.status = 'blocked'; task.blockedReason = reason; task.error = reason; task.updatedAt = at; Object.assign(run, { updatedAt: at })
    this.emit(run, 'task.blocked', reason, taskId); await this.persist(run)
    await recoverBlockedTask({ run, now: nowIso(), emit: (type, message, id, data) => { this.emit(run, type, message, id, data) }, persist: () => this.persist(run) })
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
    for (const listener of set) listener()
  }
  async askLead(agentId: string, input: AskLeadInput): Promise<LeadInputResult> { return askLeadOp(this.runActionDeps(), agentId, input) }
  async runAction(runId: RunId, input: RunActionRequest): Promise<RunActionResponse> {
    this.assertReady()
    const run = await executeRunAction(this.runActionDeps(), runId, input)
    return { run, state: this.getState() }
  }
  private runActionDeps(): RunActionDeps {
    return {
      store: this.store,
      chatStore: this.chatStore,
      drivers: this.drivers,
      emit: this.emit.bind(this),
      persist: this.persist.bind(this),
      releaseRunner: this.releaseRunner.bind(this),
      blockTask: this.blockTask.bind(this),
      syncRevisionStatus: this.syncRevisionStatus.bind(this),
      drive: this.drive.bind(this),
      notifyWaiters: this.notifyWaiters.bind(this),
      setActiveRunId: (activeRunId: RunId | undefined): void => { this.activeRunId = activeRunId },
      bumpRevision: (): void => { this.stateRevision += 1 },
    }
  }
  // ---------------------------------------------------------------------
  // Configuration, roles, skills, Jev
  // ---------------------------------------------------------------------
  /** Persist a mutated run (used by post-completion hooks such as human-gated tool PRs). */
  async saveRun(run: Run): Promise<void> {
    this.assertReady()
    await this.persist(run)
    this.stateRevision += 1
  }
  /** Persist a role created manually or by the teamlead role_design pipeline. */
  async createRole(input: RoleCreateRequest): Promise<RoleCreateResponse> {
    this.assertReady()
    const role = await createRoleOp(this.store, input)
    this.stateRevision += 1
    return { role, state: this.getState() }
  }
  async updateRole(roleId: string, patch: Omit<UpdateRoleRequest, 'roleId'>): Promise<RoleUpdateResponse> {
    this.assertReady()
    const role = await updateRoleOp(this.roleOpsDeps(), roleId, patch)
    this.stateRevision += 1
    return { role, state: this.getState() }
  }
  private roleOpsDeps(): RoleOpsDeps {
    return { store: this.store, emit: this.emit.bind(this), persist: this.persist.bind(this) }
  }
  async upsertSkill(input: UpsertSkillRequest): Promise<SkillUpsertResponse> {
    this.assertReady()
    const skill = await upsertSkillOp(this.store, input)
    this.stateRevision += 1
    return { skill, state: this.getState() }
  }
  async importSkill(input: ImportSkillRequest): Promise<ImportSkillResponse> {
    this.assertReady()
    const imported = await importSkillOp(this.store, input)
    this.stateRevision += 1
    return { ...imported, state: this.getState() }
  }
  /** Explicit owner approval of a user/imported skill after teamlead review. */
  async approveSkill(skillId: string): Promise<{ state: OrchestratorState }> {
    this.assertReady()
    await approveSkillOp(this.store, skillId)
    this.stateRevision += 1
    return { state: this.getState() }
  }
  /** Delete a user/imported skill; built-in skills are never removable. */
  async deleteSkill(skillId: string): Promise<{ state: OrchestratorState }> {
    this.assertReady()
    await deleteSkillOp(this.store, skillId)
    this.stateRevision += 1
    return { state: this.getState() }
  }
  // ---------------------------------------------------------------------
  // Teamlead chat: a normal chat message starts an orchestrated run
  // ---------------------------------------------------------------------
  private chatDeps(): ReturnType<typeof buildChatDeps> {
    return buildChatDeps({
      chatStore: this.chatStore,
      createRun: input => this.createRun(input),
      requestRevision: input => this.requestArtifactRevision(input),
      emit: (run, type, message, data) => { this.emit(run, type, message, undefined, data) },
      persist: run => this.persist(run),
      getRun: runId => this.store.getRun(runId),
      selectRun: async runId => { this.activeRunId = runId; await this.store.setActiveRun(runId) },
      getState: () => this.getState(),
      bumpRevision: () => { this.stateRevision += 1 }, drive: (runId: RunId): void => { this.drive(runId) },
    })
  }
  /** Send a chat message to the teamlead; creates a normal orchestrated run and appends it to the session. */
  async sendChatMessage(input: ChatRequest): Promise<ChatResponse> {
    this.assertReady()
    return sendChatMessageOp(this.chatDeps(), input)
  }
  /** Open a new empty chat session (visible context reset; old sessions stay available). */
  async createChatSession(input: CreateChatSessionRequest = {}): Promise<ChatSessionResponse> {
    this.assertReady()
    return createChatSessionOp(this.chatDeps(), input)
  }
  /** Switch the active chat session. */
  async selectChatSession(input: SelectChatSessionRequest): Promise<ChatSessionResponse> {
    this.assertReady()
    return selectChatSessionOp(this.chatDeps(), input)
  }
  /** Delete a chat session and its linked terminal runs; active runs must be cancelled first. */
  async deleteChatSession(input: DeleteChatSessionRequest): Promise<ChatSessionDeleteResponse> {
    this.assertReady()
    return deleteChatSessionOp({
      store: this.store,
      chatStore: this.chatStore,
      releaseRunner: runId => { this.releaseRunner(runId) },
      selectRun: async runId => { this.activeRunId = runId; await this.store.setActiveRun(runId) },
      getState: () => this.getState(),
      bumpRevision: () => { this.stateRevision += 1 },
    }, input)
  }
  // ---------------------------------------------------------------------
  // Final artifact viewer, editor launch and revision workflow
  // ---------------------------------------------------------------------
  /** Read README or another text file of the final artifact (falls back to artifact text). */
  async readArtifact(input: ArtifactReadRequest): Promise<ArtifactReadResponse> {
    this.assertReady()
    return readArtifactOp(this.store, input)
  }
  /** Open the artifact README/file in VS Code or IntelliJ IDEA (default from settings). */
  async openArtifact(input: ArtifactOpenRequest): Promise<ArtifactOpenResponse> {
    this.assertReady()
    return openArtifactOp(this.store, input)
  }
  /** Send pinpoint artifact comments back to the teamlead, who picks a subagent + skills and starts a revision run. */
  async requestArtifactRevision(input: ArtifactRevisionRequest): Promise<ArtifactRevisionResponse> {
    this.assertReady()
    const result = await requestArtifactRevisionOp({
      store: this.store,
      emit: this.emit.bind(this),
      persist: this.persist.bind(this),
      catalog: this.catalog.bind(this),
      catalogRevision: this.catalogRevision.bind(this),
      defaultCwd: this.defaultCwd.bind(this),
      analyst: () => scoutAnalystOp(this.ctx, this.listModels.bind(this)),
    }, input)
    this.activeRunId = result.run.id
    await this.store.setActiveRun(result.run.id)
    await selectRunThread(this.chatStore, result.run)
    this.stateRevision += 1
    this.drive(result.run.id)
    return { ...result, state: this.getState() }
  }
  /** Propagate the revision run's terminal status back to the source run's revision record. */
  private async syncRevisionStatus(run: Run): Promise<void> {
    await syncRevisionStatusOp({
      store: this.store,
      emit: this.emit.bind(this),
      persist: this.persist.bind(this),
      bumpRevision: () => { this.stateRevision += 1 },
    }, run)
  }
  /** Search the internet for skills, analyze candidates and import the best into quarantine. */
  async scoutSkills(input: SkillScoutRequest): Promise<SkillScoutResponse> {
    this.assertReady()
    const result = await scoutSkillsOp({ store: this.store, analyst: () => scoutAnalystOp(this.ctx, this.listModels.bind(this)) }, input)
    this.stateRevision += 1
    return { ...result, state: this.getState() }
  }
  async updateSettings(patch: SettingsPatch): Promise<SettingsUpdateResponse> {
    this.assertReady()
    await applySettingsPatch(this.store, patch)
    this.stateRevision += 1
    void this.refreshJevStatus()
    return { state: this.getState() }
  }
  async testJev(input: JevTestRequest = {}): Promise<JevTestResponse> {
    this.assertReady()
    const status = await runJevTest(this.store, input)
    this.applyJevStatus(status)
    return { status, state: this.getState() }
  }
}
export type { Config as OrchestratorConfig } from './settings-ops.ts'