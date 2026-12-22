/**
 * Live child execution: one DSH subagent activation per model attempt, with
 * token/activity observation, loop detection and cancellation on abort or loop.
 * The model fallback chain is bounded (primary + optional fallback, once each).
 */
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from '@deepseek-ai/cordis'
import type { ModelBinding, RoleConfig, Run, Task } from '../core/types.ts'
import type { ModelUsage } from '../core/model-usage.ts'
import type { AgentTraceEvent } from '../core/agent-trace.ts'
import { bindingLabel, bindingToAgentOptions, contentText, modelCandidates, raceWithAbort, safeName } from './runner-utils.ts'
import { observeChildSession } from './child-observer.ts'
import { InputRequestStop, registerOrchestratorChild } from './active-children.ts'

export interface ChildRunSpec {
  run: Run
  task: Task
  role: RoleConfig
  namePrefix: string
  prompt: string
  signal: AbortSignal
  outputSchema?: unknown
  /** Receives incremental token/activity deltas for this child (including failed attempts). */
  onUsage?: (usage: ModelUsage) => void
  /** Receives observed reasoning/messages/tool calls/results for this child. */
  onTrace?: (event: AgentTraceEvent) => void
  /** Author task agents may call ask_lead; the teamlead then asks the user in chat and restarts the task. */
  askLead?: boolean
}

export interface ChildRunRequest extends ChildRunSpec {
  ctx: Context
  memberProvider: string
  parent: Agent
  cwd?: string
}

export interface ChildRunResult {
  text: string
  structured?: unknown
  stopReason: string
  diagnostic?: string
  binding: ModelBinding
  fallbackFrom?: ModelBinding
}

interface SubagentOutput {
  output?: readonly unknown[]
  structured?: unknown
  diagnostic?: string
  stopReason: string
}

interface ActivationLike {
  childId: string
  result: Promise<SubagentOutput>
  dispose(): Promise<void>
  unregister?: () => void
  stopSignal?: AbortSignal
}

interface SubagentRuntime {
  startActivation?: (spec: Record<string, unknown>) => Promise<ActivationLike>
}

async function startChildActivation(request: ChildRunRequest, binding: ModelBinding): Promise<ActivationLike> {
  const runtime = (request.ctx as unknown as { subagents?: SubagentRuntime }).subagents
  if (runtime === undefined || typeof runtime.startActivation !== 'function') {
    throw new TypeError('This DSH runtime has no ctx.subagents.startActivation(); live execution is unavailable.')
  }
  const { task, role } = request
  const stopController = new AbortController()
  const activation = await runtime.startActivation({
    provider: request.memberProvider,
    label: task.key + ':' + role.id + (binding === role.model ? '' : ':fallback'),
    name: safeName(request.namePrefix, task),
    parent: request.parent,
    prompt: [{ type: 'text', text: request.prompt }],
    agentOptions: bindingToAgentOptions(binding, role),
    ...(request.cwd !== undefined ? { cwd: request.cwd } : {}),
    ...(request.outputSchema !== undefined ? { outputSchema: request.outputSchema } : {}),
    delivery: 'caller',
    signal: AbortSignal.any([request.signal, stopController.signal]),
  })
  if (request.askLead !== true) return activation
  const unregister = registerOrchestratorChild(activation.childId, { runId: request.run.id, taskId: request.task.id, stop: () => { stopController.abort(new InputRequestStop()) } })
  return { ...activation, unregister, stopSignal: stopController.signal }
}

function outcomeOf(input: { result: SubagentOutput; loopReason: string | undefined; signal: AbortSignal; binding: ModelBinding; task: Task }): ChildRunResult {
  const { result, loopReason, signal, binding, task } = input
  if (loopReason !== undefined) throw new Error('Loop guard: ' + loopReason)
  if (signal.aborted) {
    const reason: unknown = signal.reason
    throw reason instanceof Error ? reason : new Error('aborted')
  }
  const text = contentText(result.output ?? [])
  if (result.stopReason !== 'completed' && text.length === 0) {
    throw new Error('Subagent for "' + task.key + '" (' + bindingLabel(binding) + ') ended with stopReason=' + result.stopReason + (result.diagnostic ? ': ' + result.diagnostic : ''))
  }
  return {
    text,
    ...(result.structured !== undefined ? { structured: result.structured } : {}),
    stopReason: result.stopReason,
    ...(result.diagnostic !== undefined ? { diagnostic: result.diagnostic } : {}),
    binding,
  }
}

/** Wait for activation teardown, but never let a stuck dispose() keep a loop/deadline failure pending forever. */
async function disposeWithin(activation: ActivationLike, timeoutMs: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const fallback = new Promise<void>(resolve => { timer = setTimeout(resolve, timeoutMs) })
    await Promise.race([activation.dispose().catch(() => undefined), fallback])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

async function runAttempt(request: ChildRunRequest, binding: ModelBinding): Promise<ChildRunResult> {
  const activation = await startChildActivation(request, binding)
  let disposed = false
  const disposeOnce = async (): Promise<void> => {
    if (disposed) return
    disposed = true
    activation.unregister?.()
    await disposeWithin(activation, 3000)
  }
  let loopReason: string | undefined
  let rejectLoop: ((error: Error) => void) | undefined
  const loopPromise = new Promise<never>((_resolve, reject) => { rejectLoop = reject })
  loopPromise.catch(() => undefined)
  const observer = observeChildSession(request.ctx, {
    childId: activation.childId,
    model: bindingLabel(binding),
    ...(request.onUsage !== undefined ? { onUsage: request.onUsage } : {}),
    ...(request.onTrace !== undefined ? { onTrace: request.onTrace } : {}),
    onLoop: (reason: string) => {
      loopReason = reason
      rejectLoop?.(new Error('Loop guard: ' + reason))
      void disposeOnce()
    },
  })
  const stopSignal = activation.stopSignal
  const waitSignal = stopSignal === undefined ? request.signal : AbortSignal.any([request.signal, stopSignal])
  try {
    const result = await Promise.race([
      raceWithAbort(activation.result, waitSignal, () => { void disposeOnce() }),
      loopPromise,
    ])
    return outcomeOf({ result, loopReason, signal: waitSignal, binding, task: request.task })
  } catch (error) {
    if (loopReason !== undefined) throw new Error('Loop guard: ' + loopReason)
    if (stopSignal?.aborted === true) throw new InputRequestStop()
    throw error instanceof Error ? error : new Error(String(error))
  } finally {
    observer.dispose()
    await disposeOnce()
  }
}

async function tryCandidates(request: ChildRunRequest, candidates: readonly { binding: ModelBinding; fallback: boolean }[], index: number, failures: readonly string[]): Promise<ChildRunResult> {
  const candidate = candidates[index]
  if (candidate === undefined) {
    throw new Error('All model attempts failed for "' + request.task.key + '" (' + request.role.id + '): ' + failures.join(' | '))
  }
  try {
    const result = await runAttempt(request, candidate.binding)
    return { ...result, ...(candidate.fallback ? { fallbackFrom: request.role.model } : {}) }
  } catch (error) {
    if (request.signal.aborted) throw error
    // A loop-guard abort is a safety stop, not a provider failure: never retry it on the fallback model.
    if (error instanceof InputRequestStop) throw error
    if (error instanceof Error && error.message.startsWith('Loop guard:')) throw error
    const message = error instanceof Error ? error.message : String(error)
    return tryCandidates(request, candidates, index + 1, [...failures, bindingLabel(candidate.binding) + ': ' + message])
  }
}

/** Run one child activation with primary→fallback model retries; aborts/disposes on deadline or loop guard. */
export async function runSubagentChild(request: ChildRunRequest): Promise<ChildRunResult> {
  return tryCandidates(request, modelCandidates(request.role), 0, [])
}
