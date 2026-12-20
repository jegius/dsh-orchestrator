/**
 * Mock OrchestratorClient for the standalone preview.
 *
 * Implements the exact same HTTP-shaped contract as the real client, including
 * error codes, but keeps everything in memory and simulates latency. All
 * mutations return a fresh state snapshot; newly created runs advance one
 * step per poll so the board visibly moves.
 */
import type {
  JevStatus,
  OrchestratorState,
  Review,
  RoleConfig,
  Run,
  RunActionInput,
  SkillRecord,
  Task,
} from '../src/core/types.ts'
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
  CreateChatSessionRequest,
  DeleteChatSessionRequest,
  SelectChatSessionRequest,
  CreateRunRequest,
  CreateRunResponse,
  ImportSkillRequest,
  ImportSkillResponse,
  JevTestRequest,
  JevTestResponse,
  ModelCatalogResponse,
  SkillScoutRequest,
  SkillScoutResponse,
  RoleUpdateResponse,
  RunActionResponse,
  SettingsPatch,
  SettingsUpdateResponse,
  SkillUpsertResponse,
  StartDemoRequest,
  UpdateRoleRequest,
  UpsertSkillRequest,
} from '../src/core/protocol.ts'
import { OrchestratorApiError, type OrchestratorClient } from '../src/client/api.ts'
import type { SkillReviewDecisionRequest, SkillReviewDecisionResponse, SkillReviewStartRequest, SkillReviewStartResponse } from '../src/core/skill-review.ts'
import type { RoleCreateRequest, RoleCreateResponse, RoleDesignStartRequest, RoleDesignStartResponse } from '../src/core/role-design.ts'
import { createMockRole, designMockRole } from './mock-role-design.ts'
import { advanceMockRuns } from './mock-advance.ts'
import { MockChat, type MockChatHost } from './mock-chat.ts'
import { mockArtifactFile } from './mock-artifact.ts'
import { deleteMockRun } from './mock-run-delete.ts'
import type { MockOrchestratorClientOptions } from './mock-options.ts'
import { decideMockSkillReview, startMockSkillReview } from './mock-skill-review.ts'
import { waitForSignal } from './mock-wait.ts'
import {
  PREVIEW_DEFAULT_REQUEST,
  buildInitialState,
  clone,
  createSimulatedRun,
  hashOf,
  iso,
  simulateJevTest,
  simulatedFinalArtifact,
  simulatedFinalReview,
  slugify,
} from './mock-data.ts'

export class MockOrchestratorClient implements OrchestratorClient {
  private state: OrchestratorState
  private readonly delayMs: number
  private readonly simulated = new Set<string>()
  private runSeq = 0
  private skillSeq = 0
  private chatSeq = 0
  private readonly chat: MockChat
  constructor(options: MockOrchestratorClientOptions = {}) {
    this.delayMs = options.delayMs ?? 70
    this.state = buildInitialState(Date.now(), { empty: options.empty === true })
    const host: MockChatHost = {
      state: this.state,
      wait: (signal, ms) => this.wait(signal, ms),
      createRun: (message, playbookId, mode) => this.createRunInternal(message, playbookId, mode, undefined),
      touch: () => { this.touch() },
      snapshot: () => this.snapshot(),
      nextSeq: () => ++this.chatSeq,
    }
    this.chat = new MockChat(host)
  }
  private async wait(signal?: AbortSignal, ms?: number): Promise<void> {
    await waitForSignal(signal, ms ?? this.delayMs)
  }

  private touch(): void {
    this.state.revision += 1
    this.state.generatedAt = iso(Date.now())
  }

  private snapshot(): OrchestratorState {
    return clone(this.state)
  }

  private findRun(runId: string): Run {
    const run = this.state.runs.find(candidate => candidate.id === runId)
    if (run === undefined) throw new OrchestratorApiError('not_found', 'Unknown run: ' + runId, 404)
    return run
  }

  private findTask(run: Run, taskId: string | undefined): Task {
    if (taskId === undefined || taskId === '') throw new OrchestratorApiError('bad_request', 'taskId is required for this action.', 400)
    const task = run.tasks.find(candidate => candidate.id === taskId)
    if (task === undefined) throw new OrchestratorApiError('not_found', 'Unknown task: ' + taskId, 404)
    return task
  }

  private pushEvent(run: Run, type: string, message: string, at: string, taskId?: string): void {
    run.eventSeq += 1
    run.events.push({ seq: run.eventSeq, runId: run.id, at, type, message, ...(taskId !== undefined ? { taskId } : {}) })
    run.events = run.events.slice(-120)
  }

  /** Advance newly created (simulated) runs one visible step per poll. */
  private advance(): void {
    advanceMockRuns({ state: this.state, simulated: this.simulated, touch: () => { this.touch() } })
  }

  private finishRunIfDone(run: Run, nowIso: string): void {
    if (run.tasks.length === 0 || !run.tasks.every(task => task.status === 'done')) return
    if (run.finalReviewRecord !== undefined) return
    run.finalReviewRecord = simulatedFinalReview(run, Date.parse(nowIso))
    run.finalReviewDecision = {
      outcome: 'pass',
      reasons: ['All tasks passed their gates', 'Human manual acceptance is recorded where findings remained', 'No blocking findings are left open'],
      blockingFindingIds: [],
      manual: true,
    }
    run.artifact = simulatedFinalArtifact(run)
    run.status = 'completed'
    run.finishedAt = nowIso
    run.updatedAt = nowIso
    run.counters.tasksDone = run.tasks.length
    this.pushEvent(run, 'run.final_review_started', 'Final gate started', nowIso)
    this.pushEvent(run, 'run.final_reviewed', 'Final gate passed (round 1)', nowIso)
    this.pushEvent(run, 'run.completed', 'Run completed after manual acceptance', nowIso)
  }
  async getState(signal?: AbortSignal): Promise<OrchestratorState> {
    await this.wait(signal, 55)
    this.advance()
    return this.snapshot()
  }

  private createRunInternal(request: string, playbookId: string | undefined, mode: 'demo' | 'live', cwd: string | undefined): Run {
    const limit = this.state.settings.review
    this.runSeq += 1
    const run = createSimulatedRun(
      {
        request,
        ...(playbookId !== undefined && playbookId !== '' ? { playbookId } : {}),
        mode,
        ...(cwd !== undefined && cwd !== '' ? { cwd } : {}),
        seq: this.runSeq,
      },
      limit,
      Date.now(),
    )
    this.simulated.add(run.id)
    this.state.runs = [run, ...this.state.runs].slice(0, 12)
    this.state.activeRunId = run.id
    this.touch()
    return run
  }
  async createRun(input: CreateRunRequest, signal?: AbortSignal): Promise<CreateRunResponse> {
    await this.wait(signal, 220)
    const request = input.request.trim()
    if (request === '') throw new OrchestratorApiError('bad_request', 'A request is required to create a run.', 400)
    const run = this.createRunInternal(request, input.playbookId, input.mode ?? 'live', input.cwd)
    return { run: clone(run), state: this.snapshot() }
  }
  async startDemo(input: StartDemoRequest = {}, signal?: AbortSignal): Promise<CreateRunResponse> {
    await this.wait(signal, 220)
    const request = (input.request ?? '').trim() !== '' ? (input.request ?? '').trim() : PREVIEW_DEFAULT_REQUEST
    const run = this.createRunInternal(request, input.playbookId, 'demo', input.cwd)
    return { run: clone(run), state: this.snapshot() }
  }
  async runAction(runId: string, input: RunActionInput, signal?: AbortSignal): Promise<RunActionResponse> {
    await this.wait(signal, 170)
    const run = this.findRun(runId)
    const now = Date.now()
    const nowIso = iso(now)
    switch (input.action) {
      case 'cancel': {
        // Mirror the host: cancelling an already-terminal run returns the run
        // unchanged (no error), so the UI can report that nothing was cancelled.
        if (run.status === 'completed' || run.status === 'cancelled' || run.status === 'failed') {
          return { run: clone(run), state: this.snapshot() }
        }
        run.status = 'cancelled'
        run.statusReason = 'Cancelled by operator'
        run.finishedAt = nowIso
        for (const task of run.tasks) {
          if (task.status !== 'done' && task.status !== 'cancelled') {
            task.status = 'cancelled'
            task.finishedAt = nowIso
            task.updatedAt = nowIso
          }
        }
        this.pushEvent(run, 'run.cancelled', 'Run cancelled by operator', nowIso)
        run.updatedAt = nowIso
        if (this.state.activeRunId === run.id) {
          const nextActive = this.state.runs.find(candidate => candidate.id !== run.id && (candidate.status === 'running' || candidate.status === 'planning'))
          this.state.activeRunId = nextActive?.id
        }
        this.touch()
        return { run: clone(run), state: this.snapshot() }
      }
      case 'delete_run': {
        return deleteMockRun({ state: this.state, chat: this.chat, touch: () => { this.touch() }, snapshot: () => this.snapshot() }, run)
      }
      case 'retry_task': {
        const task = this.findTask(run, input.taskId)
        if (task.status !== 'blocked' && task.status !== 'failed') {
          throw new OrchestratorApiError('conflict', 'Only blocked or failed tasks can be retried.', 409)
        }
        task.status = 'in_progress'
        task.attempts += 1
        task.startedAt = nowIso
        task.finishedAt = undefined
        task.blockedReason = undefined
        task.error = undefined
        task.revisionFeedback = undefined
        task.reviewRound = Math.max(task.reviewRound, task.reviews.length + 1)
        task.updatedAt = nowIso
        this.pushEvent(run, 'task.started', 'Operator retried ' + task.key + ' (attempt ' + task.attempts + ')', nowIso, task.id)
        if (run.status === 'needs_human') {
          run.status = 'running'
          run.statusReason = undefined
        }
        run.updatedAt = nowIso
        this.touch()
        return { run: clone(run), state: this.snapshot() }
      }
      case 'manual_accept': {
        const task = this.findTask(run, input.taskId)
        // Host gate: manual acceptance is accepted only for blocked and changes-requested tasks.
        if (task.status !== 'blocked' && task.status !== 'changes_requested') {
          throw new OrchestratorApiError('conflict', 'Manual acceptance is only available for blocked and changes-requested tasks.', 409)
        }
        const reason = (input.reason ?? '').trim()
        if (reason.length < 3) throw new OrchestratorApiError('bad_request', 'A reason is required for manual acceptance.', 400)
        const round = Math.max(task.reviews.length, task.reviewRound, 0) + 1
        const manualReview: Review = {
          id: 'rev-manual-' + task.id + '-' + round,
          taskId: task.id,
          round,
          reviewerRoleId: 'human-operator',
          reviewerModel: 'human',
          verdict: 'pass',
          summary: 'Manually accepted by operator: ' + reason,
          findings: [],
          checks: [],
          criteria: task.acceptanceCriteria.map(criterion => ({ criterion, status: 'met', evidence: 'Manually accepted by operator: ' + reason })),
          source: 'manual',
          createdAt: nowIso,
        }
        task.reviews.push(manualReview)
        task.latestReviewId = manualReview.id
        task.reviewRound = round
        task.status = 'done'
        task.finishedAt = nowIso
        task.blockedReason = undefined
        task.error = undefined
        task.revisionFeedback = undefined
        task.updatedAt = nowIso
        run.counters.tasksDone = run.tasks.filter(candidate => candidate.status === 'done').length
        this.pushEvent(run, 'task.reviewed', 'Operator manually accepted ' + task.key + ' (round ' + round + '): ' + reason, nowIso, task.id)
        this.pushEvent(run, 'task.done', task.key + ' moved to done by manual acceptance', nowIso, task.id)
        if (run.status === 'needs_human') {
          run.status = 'running'
          run.statusReason = undefined
        }
        run.updatedAt = nowIso
        this.finishRunIfDone(run, nowIso)
        this.touch()
        return { run: clone(run), state: this.snapshot() }
      }
      case 'reject_task': {
        const task = this.findTask(run, input.taskId)
        const reason = (input.reason ?? '').trim() || 'Rejected by operator'
        task.status = 'blocked'
        task.blockedReason = reason
        task.updatedAt = nowIso
        this.pushEvent(run, 'task.blocked', 'Operator rejected ' + task.key + ': ' + reason, nowIso, task.id)
        run.updatedAt = nowIso
        this.touch()
        return { run: clone(run), state: this.snapshot() }
      }
      case 'unblock': {
        const task = this.findTask(run, input.taskId)
        task.status = 'in_progress'
        task.blockedReason = undefined
        task.attempts += 1
        task.startedAt = nowIso
        task.updatedAt = nowIso
        this.pushEvent(run, 'task.started', 'Operator unblocked ' + task.key + ' (attempt ' + task.attempts + ')', nowIso, task.id)
        run.updatedAt = nowIso
        this.touch()
        return { run: clone(run), state: this.snapshot() }
      }
      case 'replan': {
        this.pushEvent(run, 'route.decided', 'Operator requested a replan; the preview mock keeps the current plan.', nowIso)
        run.updatedAt = nowIso
        this.touch()
        return { run: clone(run), state: this.snapshot() }
      }
      default:
        throw new OrchestratorApiError('bad_request', 'Unsupported action in preview: ' + input.action, 400)
    }
  }
  async updateRole(roleId: string, patch: Omit<UpdateRoleRequest, 'roleId'>, signal?: AbortSignal): Promise<RoleUpdateResponse> {
    await this.wait(signal, 160)
    const role = this.state.roles.find(candidate => candidate.id === roleId)
    if (role === undefined) throw new OrchestratorApiError('not_found', 'Unknown role: ' + roleId, 404)
    if (patch.title !== undefined) role.title = patch.title
    if (patch.description !== undefined) role.description = patch.description
    if (patch.systemPrompt !== undefined) role.systemPrompt = patch.systemPrompt
    if (patch.model !== undefined) role.model = patch.model
    if (patch.skillIds !== undefined) role.skillIds = [...patch.skillIds]
    if (patch.reviewSkillIds !== undefined) role.reviewSkillIds = [...patch.reviewSkillIds]
    if (patch.canReview !== undefined) role.canReview = patch.canReview
    if (patch.accent !== undefined) role.accent = patch.accent
    if (patch.enabled !== undefined) role.enabled = patch.enabled
    this.touch()
    return { role: clone(role), state: this.snapshot() }
  }

  private uniqueSkillId(name: string): string {
    const base = slugify(name)
    const ids = new Set(this.state.skills.map(skill => skill.id))
    if (!ids.has(base)) return base
    let n = 2
    while (ids.has(base + '-' + n)) n += 1
    return base + '-' + n
  }
  async upsertSkill(input: UpsertSkillRequest, signal?: AbortSignal): Promise<SkillUpsertResponse> {
    await this.wait(signal, 180)
    const content = input.content.trim()
    if (content === '') throw new OrchestratorApiError('bad_request', 'Skill content must not be empty.', 400)
    const current = input.id !== undefined ? this.state.skills.find(skill => skill.id === input.id) : undefined
    const id = input.id !== undefined && input.id !== '' ? slugify(input.id) : this.uniqueSkillId(input.name !== '' ? input.name : 'skill')
    const nowIso = iso(Date.now())
    const name = input.name.trim() !== '' ? input.name.trim() : (current?.name ?? id)
    const licenseValue = input.license ?? current?.license
    const record: SkillRecord = {
      id,
      name,
      description: input.description.trim() !== '' ? input.description.trim() : (current?.description ?? ''),
      version: input.version !== undefined && input.version.trim() !== '' ? input.version.trim() : (current?.version ?? '1.0.0'),
      roles: input.roles !== undefined ? [...input.roles] : (current?.roles ?? []),
      tags: input.tags !== undefined ? [...input.tags] : (current?.tags ?? []),
      source: current?.source === 'imported' ? 'imported' : 'user',
      // Saving a quarantined imported skill is explicit human confirmation (mirrors the host store).
      trust: current?.trust === 'quarantined' ? 'community' : (current?.trust ?? 'community'),
      ...(licenseValue !== undefined && licenseValue !== '' ? { license: licenseValue } : {}),
      hash: hashOf(content),
      builtin: false,
      createdAt: current?.createdAt ?? nowIso,
      updatedAt: nowIso,
      content,
    }
    const index = this.state.skills.findIndex(skill => skill.id === id)
    if (index === -1) this.state.skills.push(record)
    else this.state.skills[index] = record
    this.state.skills = this.state.skills.filter(skill => !(skill.builtin === true && skill.id === id))
    this.touch()
    return { skill: clone(record), state: this.snapshot() }
  }
  async importSkill(input: ImportSkillRequest, signal?: AbortSignal): Promise<ImportSkillResponse> {
    await this.wait(signal, 260)
    const url = input.url.trim()
    if (!/^https?:\/\//i.test(url)) throw new OrchestratorApiError('bad_request', 'Import URL must start with http:// or https://.', 400)
    let baseName = 'imported-skill'
    try {
      const parsed = new URL(url)
      const last = parsed.pathname.split('/').findLast(Boolean) ?? ''
      const cleaned = decodeURIComponent(last).replace(/\.(md|markdown|txt)$/i, '').replace(/[-_]+/g, ' ').trim()
      if (cleaned !== '') baseName = cleaned
    } catch {
      // keep fallback name
    }
    this.skillSeq += 1
    const nowIso = iso(Date.now())
    const id = this.uniqueSkillId(baseName)
    const quarantine = input.activate !== true
    const content = [
      '# ' + baseName,
      '',
      'Imported from ' + url + ' by the preview mock.',
      '',
      '## Workflow',
      '',
      '1. Confirm the source and license before relying on this skill.',
      '2. Extract only the instructions relevant to the task.',
      '3. Record the source URL and access date in the artifact evidence.',
      '',
      '## Audit',
      '',
      '- Imported skills are quarantined until a human reviews and confirms them.',
      '- Saving this skill in the editor is the confirmation step (community trust).',
    ].join('\n')
    const record: SkillRecord = {
      id,
      name: baseName.replace(/\b\w/g, letter => letter.toUpperCase()),
      description: 'Imported from ' + url,
      version: '1.0.0',
      roles: input.roleIds !== undefined ? [...input.roleIds] : [],
      tags: [...new Set([...(input.tags ?? []), 'imported'])],
      source: 'imported',
      trust: quarantine ? 'quarantined' : 'community',
      license: 'Unknown',
      hash: hashOf(content),
      builtin: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      content,
    }
    this.state.skills.push(record)
    this.touch()
    return { skill: clone(record), quarantine, state: this.snapshot() }
  }
  async updateSettings(patch: SettingsPatch, signal?: AbortSignal): Promise<SettingsUpdateResponse> {
    await this.wait(signal, 170)
    const current = this.state.settings
    this.state.settings = {
      execution: { ...current.execution, ...patch.execution },
      review: { ...current.review, ...patch.review },
      jev: { ...current.jev, ...patch.jev },
      planning: { ...current.planning, ...patch.planning },
      editor: { ...current.editor, ...patch.editor },
    }
    this.state.jev = simulateJevTest(
      {
        ...(patch.jev?.baseUrl !== undefined ? { baseUrl: patch.jev.baseUrl } : {}),
        ...(patch.jev?.mode !== undefined ? { mode: patch.jev.mode } : {}),
      },
      this.state.settings,
      Date.now(),
    )
    this.touch()
    return { state: this.snapshot() }
  }
  async sendChatMessage(input: ChatRequest, signal?: AbortSignal): Promise<ChatResponse> {
    return this.chat.sendChatMessage(input, signal)
  }
  async createChatSession(input: CreateChatSessionRequest = {}, signal?: AbortSignal): Promise<ChatSessionResponse> {
    return this.chat.createChatSession(input, signal)
  }
  async selectChatSession(input: SelectChatSessionRequest, signal?: AbortSignal): Promise<ChatSessionResponse> {
    return this.chat.selectChatSession(input, signal)
  }

  deleteChatSession(input: DeleteChatSessionRequest, signal?: AbortSignal): Promise<ChatSessionDeleteResponse> {
    return this.chat.deleteChatSession(input, signal)
  }
  async readArtifact(input: ArtifactReadRequest, signal?: AbortSignal): Promise<ArtifactReadResponse> {
    await this.wait(signal, 90)
    const run = this.state.runs.find(item => item.id === input.runId)
    if (!run) throw new OrchestratorApiError('not_found', 'Unknown run: ' + input.runId, 404)
    if (!run.artifact) throw new OrchestratorApiError('bad_request', 'Run has no final artifact yet.', 400)
    const selected = mockArtifactFile(run, input.file)
    if (!selected) throw new OrchestratorApiError('not_found', 'Artifact file not found: ' + String(input.file), 404)
    return {
      runId: run.id, title: selected.title, kind: selected.kind, file: selected.file, content: selected.content, truncated: false,
      files: selected.bundle.files, revisions: run.artifactRevisions ?? [], root: selected.bundle.root, rootName: selected.bundle.rootName, mainFile: selected.bundle.mainFile, tree: selected.bundle.tree,
    }
  }
  async openArtifact(input: ArtifactOpenRequest, signal?: AbortSignal): Promise<ArtifactOpenResponse> {
    await this.wait(signal, 120)
    const run = this.state.runs.find(item => item.id === input.runId)
    if (!run?.artifact) throw new OrchestratorApiError('bad_request', 'Run has no final artifact yet.', 400)
    const editor = input.editor ?? this.state.settings.editor.default
    return {
      runId: run.id,
      editor,
      app: editor === 'idea' ? 'IntelliJ IDEA (preview)' : 'Visual Studio Code (preview)',
      path: 'preview://' + run.id + (input.file !== undefined ? '/' + input.file : ''),
      opened: false,
      materialized: true,
    }
  }
  async requestArtifactRevision(input: ArtifactRevisionRequest, signal?: AbortSignal): Promise<ArtifactRevisionResponse> {
    await this.wait(signal, 420)
    const source = this.state.runs.find(item => item.id === input.runId)
    if (!source?.artifact) throw new OrchestratorApiError('bad_request', 'Run has no final artifact to revise.', 400)
    if (input.comments.length === 0) throw new OrchestratorApiError('bad_request', 'At least one pinpoint comment is required.', 400)
    const now = new Date().toISOString()
    const comments = input.comments.map((raw, index) => ({
      id: 'c-mock-' + (index + 1),
      text: raw.text,
      ...(raw.quote !== undefined ? { quote: raw.quote } : {}),
      ...(raw.line !== undefined ? { line: raw.line } : {}),
      ...(raw.file !== undefined ? { file: raw.file } : {}),
      createdAt: now,
    }))
    const revisionId = 'rev-mock-' + String(++this.runSeq)
    const runId = 'run-rev-' + String(this.runSeq)
    const revision = {
      id: revisionId,
      sourceRunId: source.id,
      revisionRunId: runId,
      comments,
      ...(input.note !== undefined && input.note.trim() !== '' ? { note: input.note.trim() } : {}),
      createdAt: now,
      status: 'completed' as const,
      planSource: 'heuristic' as const,
      plannedRoleId: 'system-analyst' as const,
      plannedSkillIds: ['requirements', 'review-core'] as const,
      planRationale: 'Preview mock: teamlead picked system-analyst for the revision.',
      taskTitle: 'Revise final artifact (preview)',
    }
    source.artifactRevisions = [...(source.artifactRevisions ?? []), revision as unknown as NonNullable<typeof source.artifactRevisions>[number]]
    const revised = clone(source)
    revised.id = runId
    revised.revisionOf = source.id
    revised.status = 'completed'
    revised.createdAt = now
    revised.updatedAt = now
    revised.finishedAt = now
    revised.artifact = {
      ...clone(source.artifact),
      summary: source.artifact.summary + ' — revised for ' + comments.length + ' comment(s) (preview).',
      content: (source.artifact.content ?? '') + '\n\n---\nRevision applied (preview): ' + comments.map(comment => comment.text).join('; '),
    }
    revised.events = [{ seq: 1, runId, at: now, type: 'run.created', message: 'Revision run for ' + source.id + ' (preview)' }]
    revised.eventSeq = 1
    this.state.runs = [...this.state.runs, revised]
    this.state.activeRunId = runId
    this.touch()
    return { revision: revision as unknown as ArtifactRevisionResponse['revision'], run: clone(revised), sourceRun: clone(source), state: this.snapshot() }
  }

  async scoutSkills(input: SkillScoutRequest, signal?: AbortSignal): Promise<SkillScoutResponse> {
    await this.wait(signal, 900)
    const query = input.query.trim()
    const slug = query.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'scout'
    const skillId = 'scout-' + slug
    let imported = 0
    let record = this.state.skills.find(skill => skill.id === skillId)
    if (!record) {
      record = {
        id: skillId,
        name: 'Scout: ' + query.slice(0, 48),
        description: 'Imported from the internet by Skill Scout (preview simulation).',
        version: '1.0.0',
        roles: ['frontend-dev'] as RoleConfig['id'][],
        tags: ['scout', 'preview'],
        source: 'imported',
        sourceUrl: 'https://github.com/anthropics/skills',
        trust: 'quarantined',
        builtin: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        content: '# ' + query + '\n\nSimulated skill content imported by the preview Skill Scout. Confirm it in the editor to activate.',
      }
      this.state.skills = [...this.state.skills, record]
      imported = 1
      this.touch()
    }
    const candidates: SkillScoutResponse['candidates'] = [
      {
        url: 'https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md',
        repo: 'anthropics/skills',
        name: 'Scout: ' + query.slice(0, 48),
        description: 'Imported from the internet by Skill Scout (preview simulation).',
        stars: 4200,
        score: 0.87,
        why: 'Preview simulation: strong topic match; official examples repository; imported into quarantine.',
        tags: ['scout', 'preview'],
        roles: ['frontend-dev'],
        status: imported > 0 || record !== undefined ? 'imported' : 'skipped',
        skillId,
      },
      {
        url: 'https://github.com/example/agent-skills/blob/main/skills/a11y/SKILL.md',
        repo: 'example/agent-skills',
        name: 'Accessibility audit',
        description: 'Preview candidate rejected by the safety heuristic.',
        stars: 120,
        score: 0.12,
        why: 'Preview simulation: rejected by safety checks (prompt-injection).',
        tags: ['scout'],
        roles: ['tester'],
        status: 'rejected',
        risk: ['prompt-injection'],
      },
    ]
    return {
      query,
      analysis: 'heuristic',
      candidates,
      imported,
      report: 'Skill Scout (preview mock): 2 candidates analyzed; imported ' + imported + ' into quarantine; 1 rejected by safety checks.',
      state: this.snapshot(),
    }
  }

  async listModels(signal?: AbortSignal): Promise<ModelCatalogResponse> {
    await this.wait(signal, 80)
    return {
      fetchedAt: new Date().toISOString(),
      providers: [
        { id: 'alfagen', name: 'ALFAGEN EVC', models: [
          { provider: 'alfagen', id: 'VIP-EVC-DeepSeek-V4.1-Flash', name: 'DeepSeek V4.1 Flash (ALFAGEN)' },
          { provider: 'alfagen', id: 'VIP-EVC-DeepSeek-V4.1-Pro', name: 'DeepSeek V4.1 Pro (ALFAGEN)' },
        ] },
        { id: 'deepseek-account', name: 'DeepSeek account', models: [
          { provider: 'deepseek-account', id: 'deepseek-flash', name: 'DeepSeek Flash (account)' },
        ] },
        { id: 'qwen-station', name: 'Qwen Station (LAN)', models: [
          { provider: 'qwen-station', id: 'Qwen3.8-Flash-Next', name: 'Qwen 3.8 Flash-Next' },
          { provider: 'qwen-station', id: 'Qwen3.5-35B-A3B', name: 'Qwen 3.5 35B A3B' },
          { provider: 'qwen-station', id: 'qwen3-coder:30b', name: 'Qwen3 Coder 30B' },
        ] },
        { id: 'qwen-tailscale', name: 'Qwen Station (Tailscale)', models: [
          { provider: 'qwen-tailscale', id: 'Qwen3.8-Flash-Next-MLX-Serve-iQ-MLX-4.7bpw', name: 'Qwen 3.8 Flash-Next (Tailscale)' },
        ] },
      ],
    }
  }

  async testJev(input: JevTestRequest = {}, signal?: AbortSignal): Promise<JevTestResponse> {
    await this.wait(signal, 260)
    const status: JevStatus = simulateJevTest(
      {
        ...(input.baseUrl !== undefined ? { baseUrl: input.baseUrl } : {}),
        ...(input.mode !== undefined ? { mode: input.mode } : {}),
      },
      this.state.settings,
      Date.now(),
    )
    this.state.jev = status
    this.touch()
    return { status: clone(status), state: this.snapshot() }
  }

  async createRole(input: RoleCreateRequest, signal?: AbortSignal): Promise<RoleCreateResponse> {
    await this.wait(signal, 240)
    return createMockRole({ state: this.state, nextRunSeq: () => { this.runSeq += 1; return this.runSeq }, snapshot: () => this.snapshot(), touch: () => { this.touch() } }, input)
  }

  async designRole(input: RoleDesignStartRequest, signal?: AbortSignal): Promise<RoleDesignStartResponse> {
    await this.wait(signal, 320)
    return designMockRole({ state: this.state, nextRunSeq: () => { this.runSeq += 1; return this.runSeq }, snapshot: () => this.snapshot(), touch: () => { this.touch() } }, input)
  }

  async startSkillReview(input: SkillReviewStartRequest, signal?: AbortSignal): Promise<SkillReviewStartResponse> {
    await this.wait(signal, 300)
    return startMockSkillReview({ state: this.state, nextRunSeq: () => { this.runSeq += 1; return this.runSeq }, snapshot: () => this.snapshot(), touch: () => { this.touch() } }, input)
  }

  async decideSkillReview(input: SkillReviewDecisionRequest, signal?: AbortSignal): Promise<SkillReviewDecisionResponse> {
    await this.wait(signal, 220)
    return decideMockSkillReview({ state: this.state, nextRunSeq: () => { this.runSeq += 1; return this.runSeq }, snapshot: () => this.snapshot(), touch: () => { this.touch() } }, input)
  }
}
