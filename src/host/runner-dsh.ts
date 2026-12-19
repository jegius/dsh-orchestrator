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
 * - Nothing here is process-local state beyond the anchor handles; remote
 *   workers implement the same ExecutionAdapter interface.
 */
import { randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent, AgentOptions } from '@deepseek-ai/dsh-agent'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { SubagentResult } from '@deepseek-ai/dsh-subagent'
import type {
  Artifact,
  ModelBinding,
  RoleConfig,
  Run,
  RunId,
  Task,
} from '../core/types.ts'
import type {
  ExecutionAdapter,
  FinalReviewInput,
  ReviewRunInput,
  ReviewRunOutput,
  TaskRunInput,
} from './runner.ts'
import {
  REVIEW_OUTPUT_SCHEMA,
  buildExpertPrompt,
  buildFinalReviewPrompt,
  buildReviewerPrompt,
} from '../core/index.ts'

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

/** Input passed to ctx.subagents.startActivation. */
interface ActivationLike {
  childId: SessionId
  result: Promise<SubagentResult>
  dispose(): Promise<void>
}

const RANDOM_SUFFIX = () => randomUUID().replace(/-/g, '').slice(0, 6)

function clip(text: string, max: number): string {
  if (text.length <= max) return text
  return `${text.slice(0, max - 1)}…`
}

function safeName(prefix: string, task: Task): string {
  const base = `${prefix}-${task.key}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '')
  return `${base.slice(0, 25)}-${RANDOM_SUFFIX()}`.slice(0, 32)
}

function contentText(blocks: readonly ContentBlock[]): string {
  const parts: string[] = []
  for (const block of blocks) {
    if (block && typeof block === 'object' && (block as { type?: string }).type === 'text') {
      const text = (block as { text?: unknown }).text
      if (typeof text === 'string') parts.push(text)
    }
  }
  return parts.join('\n').trim()
}

function bindingLabel(binding: ModelBinding): string {
  return binding.kind === 'dsh' ? `${binding.provider}/${binding.model}` : binding.model
}

function sameBinding(a: ModelBinding, b: ModelBinding): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'openai' && b.kind === 'openai') return a.baseUrl === b.baseUrl && a.model === b.model && a.apiKeyEnv === b.apiKeyEnv
  if (a.kind === 'dsh' && b.kind === 'dsh') return a.provider === b.provider && a.model === b.model && a.reasoningEffort === b.reasoningEffort
  return false
}

/** Ordered model bindings for a role: primary, then the optional degraded-mode fallback. */
export function modelCandidates(role: RoleConfig): Array<{ binding: ModelBinding; fallback: boolean }> {
  const list: Array<{ binding: ModelBinding; fallback: boolean }> = [{ binding: role.model, fallback: false }]
  if (role.fallbackModel && !sameBinding(role.model, role.fallbackModel)) list.push({ binding: role.fallbackModel, fallback: true })
  return list
}

function bindingToAgentOptions(binding: ModelBinding, role: RoleConfig): AgentOptions {
  if (binding.kind === 'openai') {
    throw new Error(
      `Role "${role.id}" uses a direct OpenAI-compatible endpoint (${binding.baseUrl || 'not configured'}). ` +
      'Live tool-using tasks and reviewers must use a DSH provider/model route so they can call tools. ' +
      'Change the role model to kind "dsh" in Team settings.',
    )
  }
  if (!binding.provider || !binding.model) {
    throw new Error(`Role "${role.id}" has an incomplete DSH model binding (provider and model are required).`)
  }
  const options: Record<string, unknown> = { provider: binding.provider, model: binding.model }
  if (binding.reasoningEffort) options['reasoningEffort'] = binding.reasoningEffort
  if (typeof binding.maxTokens === 'number' && binding.maxTokens > 0) options['maxTokens'] = binding.maxTokens
  return options as AgentOptions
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
    const cwd = this.resolveCwd(run)
    const sessionId = randomUUID() as SessionId
    const agentOptions = bindingToAgentOptions(binding, { id: 'anchor', title: 'Anchor', description: '', kind: 'lead', systemPrompt: '', model: binding, skillIds: [], canReview: false, enabled: true })
    const handle = await this.ctx.agents.create({
      sessionId,
      ...(cwd !== undefined ? { meta: { cwd } } : {}),
      agentOptions,
      signal,
    })
    const anchor: AnchorHandle = { handle, agent: handle.agent }
    this.anchors.set(run.id, anchor)
    return anchor.agent
  }

  private async runChildOnce(
    run: Run,
    task: Task,
    role: RoleConfig,
    namePrefix: string,
    prompt: string,
    signal: AbortSignal,
    outputSchema: unknown,
    binding: ModelBinding,
  ): Promise<{ text: string; structured?: unknown; stopReason: string; diagnostic?: string; binding: ModelBinding }> {
    const parent = await this.getParent(run, signal)
    const cwd = this.resolveCwd(run)
    const overrides = bindingToAgentOptions(binding, role)
    const name = safeName(namePrefix, task)
    const runtime = this.ctx.subagents as unknown as {
      startActivation: (spec: Record<string, unknown>) => Promise<ActivationLike>
    }
    if (typeof runtime.startActivation !== 'function') {
      throw new Error('This DSH runtime has no ctx.subagents.startActivation(); live execution is unavailable.')
    }
    let activation: ActivationLike
    try {
      activation = await runtime.startActivation({
        provider: this.options.memberProvider,
        label: `${task.key}: ${role.id}${binding === role.model ? '' : ':fallback'}`,
        name,
        parent,
        prompt: [{ type: 'text', text: prompt }],
        agentOptions: overrides,
        ...(cwd !== undefined ? { cwd } : {}),
        ...(outputSchema !== undefined ? { outputSchema } : {}),
        delivery: 'caller',
        signal,
      })
    } catch (error) {
      throw new Error(`Failed to start subagent for "${task.key}" (${role.id}, ${bindingLabel(binding)}): ${error instanceof Error ? error.message : String(error)}`)
    }
    try {
      const result = await activation.result
      const text = contentText(result.output)
      if (result.stopReason !== 'completed' && text.length === 0) {
        throw new Error(
          `Subagent for "${task.key}" (${bindingLabel(binding)}) ended with stopReason=${result.stopReason}${result.diagnostic ? `: ${result.diagnostic}` : ''}`,
        )
      }
      return {
        text,
        ...(result.structured !== undefined ? { structured: result.structured } : {}),
        stopReason: result.stopReason,
        ...(result.diagnostic !== undefined ? { diagnostic: result.diagnostic } : {}),
        binding,
      }
    } finally {
      try {
        await activation.dispose()
      } catch {
        // Cleanup failures are reported by the subagent runtime; the task result is already captured.
      }
    }
  }

  /** Run a child with the role's primary model; on failure retry once with the documented fallback. */
  private async runChild(
    run: Run,
    task: Task,
    role: RoleConfig,
    namePrefix: string,
    prompt: string,
    signal: AbortSignal,
    outputSchema?: unknown,
  ): Promise<{ text: string; structured?: unknown; stopReason: string; diagnostic?: string; binding: ModelBinding; fallbackFrom?: ModelBinding }> {
    const candidates = modelCandidates(role)
    const failures: string[] = []
    for (const candidate of candidates) {
      try {
        const result = await this.runChildOnce(run, task, role, namePrefix, prompt, signal, outputSchema, candidate.binding)
        return { ...result, ...(candidate.fallback ? { fallbackFrom: role.model } : {}) }
      } catch (error) {
        if (signal.aborted) throw error
        const message = error instanceof Error ? error.message : String(error)
        failures.push(`${bindingLabel(candidate.binding)}: ${message}`)
      }
    }
    throw new Error(`All model attempts failed for "${task.key}" (${role.id}): ${failures.join(' | ')}`)
  }

  async executeTask(input: TaskRunInput): Promise<Artifact> {
    const prompt = buildExpertPrompt({
      run: input.run,
      task: input.task,
      role: input.role,
      skills: input.skills,
      ...(input.feedback !== undefined ? { revisionFeedback: input.feedback } : {}),
    })
    const result = await this.runChild(input.run, input.task, input.role, 'expert', prompt, input.signal)
    const text = result.text.trim()
    if (text.length === 0) {
      throw new Error(`Expert "${input.role.id}" returned an empty artifact for task "${input.task.key}".`)
    }
    const evidence: { kind: 'note'; label: string; value: string }[] = [
      {
        kind: 'note',
        label: 'subagent',
        value: `Produced by ${input.role.id} via DSH subagent ${bindingLabel(result.binding)}.`,
      },
    ]
    if (result.fallbackFrom) {
      evidence.push({
        kind: 'note',
        label: 'model fallback',
        value: `Primary model ${bindingLabel(result.fallbackFrom)} was unavailable; used fallback ${bindingLabel(result.binding)}.`,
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
    })
    const result = await this.runChild(
      input.run,
      input.task,
      input.role,
      'review',
      prompt,
      input.signal,
      REVIEW_OUTPUT_SCHEMA,
    )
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
    const result = await this.runChild(
      input.run,
      syntheticTask,
      input.role,
      'final',
      prompt,
      input.signal,
      REVIEW_OUTPUT_SCHEMA,
    )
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