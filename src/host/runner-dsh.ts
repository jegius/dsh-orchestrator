/**
 * Live execution adapter: runs each expert and reviewer as a fresh in-process
 * DSH subagent.
 *
 * - A run gets one anchor agent (or the live caller Agent when invoked through
 *   the orchestrator_run tool). Expert/reviewer children are spawned with
 *   delivery: 'caller' and awaited by the coordinator; the parent model never
 *   receives noisy completion notices.
 * - Reviewers are called with the review output schema and a fresh context;
 *   they never see the author's transcript, only the task, artifact, evidence
 *   and prior review rounds.
 * - Every child is observed: token/reasoning usage and step/tool activity are
 *   reported for task-detail accounting, and a loop guard cancels a runaway
 *   model; deadlines also dispose the activation instead of leaving it running.
 * - Nothing here is process-local state beyond the anchor handles; remote
 *   workers implement the same ExecutionAdapter interface.
 */
import { randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent, CreateAgentOptions } from '@deepseek-ai/dsh-agent'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { Artifact, ModelBinding, Run, RunId, Task } from '../core/types.ts'
import type { ExecutionAdapter, FinalReviewInput, ReviewRunInput, ReviewRunOutput, TaskRunInput } from './runner.ts'
import { REVIEW_OUTPUT_SCHEMA, buildExpertPrompt, buildFinalReviewPrompt, buildReviewerPrompt } from '../core/index.ts'
import { bindingLabel, bindingToAgentOptions, clip } from './runner-utils.ts'
import { runSubagentChild, type ChildRunResult, type ChildRunSpec } from './subagent-child.ts'
import { ensureGhTokenEnv } from './gh-auth-env.ts'

export { modelCandidates } from './runner-utils.ts'

export interface DshAdapterOptions {
  /** Subagent provider name, normally 'spawn'. */
  memberProvider: string
  /** Model used for the anchor agent (only needs a valid route; it does not run turns). */
  anchorBinding?: () => ModelBinding | undefined
  /** Default working directory when a run has none. */
  defaultCwd?: () => string | undefined
  /** Maximum length of an artifact summary kept inline. */
  summaryChars?: number
}

interface AnchorHandle {
  handle: { dispose(): Promise<void> }
  agent: Agent
}

interface PresetRegistryLike {
  resolve(id?: string): Promise<{ id: string }>
  mount(ctx: Context, id: string): Promise<unknown>
}

export class DshSubagentAdapter implements ExecutionAdapter {
  private readonly ctx: Context
  private readonly options: DshAdapterOptions
  private readonly anchors = new Map<RunId, AnchorHandle>()
  private readonly externalParents = new Map<RunId, Agent>()
  private readonly summaryChars: number

  constructor(ctx: Context, options: DshAdapterOptions) {
    this.ctx = ctx
    this.options = options
    this.summaryChars = options.summaryChars ?? 1200
  }

  /** Use an already-live Agent (the orchestrator_run caller) as parent for a run. */
  registerParent(runId: RunId, parent: Agent): void {
    this.externalParents.set(runId, parent)
  }

  private resolveCwd(run: Run): string | undefined {
    return run.cwd ?? this.options.defaultCwd?.()
  }

  private presetRegistry(): PresetRegistryLike | undefined {
    const getter = (this.ctx as unknown as { get?: (name: string) => unknown }).get
    const service = typeof getter === 'function' ? getter.call(this.ctx, 'agentPresets') : undefined
    if (service === null || typeof service !== 'object') return undefined
    const candidate = service as Partial<PresetRegistryLike>
    return typeof candidate.resolve === 'function' && typeof candidate.mount === 'function' ? candidate as PresetRegistryLike : undefined
  }

  /**
   * Create the anchor parent for runs without a live caller (UI/HTTP/chat).
   * The anchor must compose the deployment's default preset: otherwise its
   * children join a preset-free composition and get no file/shell tools, which
   * breaks live coding/bugfix tasks. Runs invoked from a session register the
   * caller agent instead (see registerParent), so children inherit the caller's
   * preset revision directly.
   */
  private async createAnchor(run: Run, binding: ModelBinding, signal: AbortSignal): Promise<Agent> {
    const cwd = this.resolveCwd(run)
    const sessionId = randomUUID() as SessionId
    const agentOptions = bindingToAgentOptions(binding, { id: 'anchor', title: 'Anchor', description: '', kind: 'lead', systemPrompt: '', model: binding, skillIds: [], canReview: false, enabled: true })
    const presets = this.presetRegistry()
    const preset = presets === undefined ? undefined : await presets.resolve()
    const setup: CreateAgentOptions['setup'] = presets === undefined || preset === undefined
      ? undefined
      : async (agentCtx) => { await presets.mount(agentCtx, preset.id) }
    const handle = await this.ctx.agents.create({
      sessionId,
      ...(cwd !== undefined || preset !== undefined
        ? { meta: { ...(cwd !== undefined ? { cwd } : {}), ...(preset !== undefined ? { agentPreset: preset.id } : {}) } }
        : {}),
      agentOptions,
      signal,
      ...(setup !== undefined ? { setup } : {}),
    })
    const anchor: AnchorHandle = { handle, agent: handle.agent }
    this.anchors.set(run.id, anchor)
    return anchor.agent
  }

  private async getParent(run: Run, signal: AbortSignal): Promise<Agent> {
    const external = this.externalParents.get(run.id)
    if (external) return external
    const existing = this.anchors.get(run.id)
    if (existing) return existing.agent
    const binding = this.options.anchorBinding?.()
    if (!binding || binding.kind !== 'dsh' || !binding.provider || !binding.model) {
      throw new Error(
        'No DSH anchor model configured. Set the teamlead role to a DSH provider/model or configure execution.anchorModel.',
      )
    }
    return this.createAnchor(run, binding, signal)
  }

  private async runChild(spec: ChildRunSpec): Promise<ChildRunResult> {
    ensureGhTokenEnv()
    const parent = await this.getParent(spec.run, spec.signal)
    const cwd = this.resolveCwd(spec.run)
    return runSubagentChild({
      ...spec,
      ctx: this.ctx,
      memberProvider: this.options.memberProvider,
      parent,
      ...(cwd !== undefined ? { cwd } : {}),
    })
  }

  async executeTask(input: TaskRunInput): Promise<Artifact> {
    const prompt = buildExpertPrompt({
      run: input.run,
      task: input.task,
      role: input.role,
      skills: input.skills,
      ...(input.feedback !== undefined ? { revisionFeedback: input.feedback } : {}),
      ...(input.comments !== undefined ? { comments: input.comments } : {}),
    })
    const result = await this.runChild({
      run: input.run,
      task: input.task,
      role: input.role,
      namePrefix: 'expert',
      prompt,
      askLead: true,
      signal: input.signal,
      ...(input.onUsage !== undefined ? { onUsage: input.onUsage } : {}),
      ...(input.onTrace !== undefined ? { onTrace: input.onTrace } : {}),
    })
    const text = result.text.trim()
    if (text.length === 0) {
      throw new Error('Expert "' + input.role.id + '" returned an empty artifact for task "' + input.task.key + '".')
    }
    const evidence: { kind: 'note'; label: string; value: string }[] = [
      {
        kind: 'note',
        label: 'subagent',
        value: 'Produced by ' + input.role.id + ' via DSH subagent ' + bindingLabel(result.binding) + '.',
      },
    ]
    if (result.fallbackFrom) {
      evidence.push({
        kind: 'note',
        label: 'model fallback',
        value: 'Primary model ' + bindingLabel(result.fallbackFrom) + ' was unavailable; used fallback ' + bindingLabel(result.binding) + '.',
      })
    }
    return {
      summary: clip(text.split(/\n\s*\n/)[0] ?? text, this.summaryChars),
      content: text,
      evidence,
    }
  }

  async reviewTask(input: ReviewRunInput): Promise<ReviewRunOutput> {
    const prompt = buildReviewerPrompt({
      run: input.run,
      task: input.task,
      artifact: input.artifact,
      role: input.role,
      skills: input.skills,
      priorReviews: input.priorReviews,
      round: input.round,
      ...(input.comments !== undefined ? { comments: input.comments } : {}),
    })
    const result = await this.runChild({
      run: input.run,
      task: input.task,
      role: input.role,
      namePrefix: 'review',
      prompt,
      signal: input.signal,
      outputSchema: REVIEW_OUTPUT_SCHEMA,
      ...(input.onUsage !== undefined ? { onUsage: input.onUsage } : {}),
      ...(input.onTrace !== undefined ? { onTrace: input.onTrace } : {}),
    })
    return {
      ...(result.structured !== undefined ? { payload: result.structured } : {}),
      rawText: result.text,
      reviewerModel: bindingLabel(result.binding),
      ...(result.fallbackFrom ? { modelFallback: { from: bindingLabel(result.fallbackFrom), to: bindingLabel(result.binding) } } : {}),
    }
  }

  async reviewFinal(input: FinalReviewInput): Promise<ReviewRunOutput> {
    const prompt = buildFinalReviewPrompt({
      run: input.run,
      role: input.role,
      skills: input.skills,
      ...(input.comments !== undefined ? { comments: input.comments } : {}),
    })
    const syntheticTask: Task = {
      id: input.run.id,
      runId: input.run.id,
      key: 'final-review',
      title: 'Final delivery gate',
      description: 'Review the complete run before delivery.',
      roleId: input.role.id,
      stage: 'delivery',
      status: 'in_review',
      dependsOn: [],
      skillIds: [],
      acceptanceCriteria: ['All tasks passed review and no blocking findings remain.'],
      writeScopes: [],
      review: { required: true, depth: 'strict', reviewerRoleId: input.role.id, skillIds: [] },
      attempts: 1,
      reviewRound: 1,
      reviews: [],
      createdAt: input.run.createdAt,
      updatedAt: input.run.updatedAt,
    }
    const result = await this.runChild({
      run: input.run,
      task: syntheticTask,
      role: input.role,
      namePrefix: 'final',
      prompt,
      signal: input.signal,
      outputSchema: REVIEW_OUTPUT_SCHEMA,
      ...(input.onUsage !== undefined ? { onUsage: input.onUsage } : {}),
      ...(input.onTrace !== undefined ? { onTrace: input.onTrace } : {}),
    })
    return {
      ...(result.structured !== undefined ? { payload: result.structured } : {}),
      rawText: result.text,
      reviewerModel: bindingLabel(result.binding),
      ...(result.fallbackFrom ? { modelFallback: { from: bindingLabel(result.fallbackFrom), to: bindingLabel(result.binding) } } : {}),
    }
  }

  /** Dispose the anchor agent for a finished/cancelled run. */
  async releaseRun(runId: RunId): Promise<void> {
    this.externalParents.delete(runId)
    const anchor = this.anchors.get(runId)
    if (!anchor) return
    this.anchors.delete(runId)
    try {
      await anchor.handle.dispose()
    } catch {
      // Anchor cleanup is best-effort; the subagent runtime owns child teardown.
    }
  }

  async dispose(): Promise<void> {
    const ids = [...this.anchors.keys()]
    for (const id of ids) await this.releaseRun(id)
    this.externalParents.clear()
  }
}
