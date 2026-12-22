/** Live final-gate runtime: accumulates the final reviewer's trace and emits throttled progress/persistence. */
import type { AgentTraceEvent } from '../core/agent-trace.ts'
import { mergeModelUsage, type ModelUsage } from '../core/model-usage.ts'
import type { Run } from '../core/types.ts'
import { createRunUsageHandle } from './run-usage.ts'

export const FINAL_PROGRESS_EMIT_MS = 3_000

export interface FinalGateRuntimeOptions {
  run: Run
  roleId: string
  emit: (type: string, message: string, data?: Record<string, unknown>) => void
  persist: () => Promise<void>
  emitEveryMs?: number
  now?: () => number
}

export interface FinalGateRuntime {
  onUsage: (usage: ModelUsage) => void
  onTrace: (event: AgentTraceEvent) => void
  take: () => ModelUsage | undefined
}

function compactTokens(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + 'M'
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'k'
  return String(n)
}

interface ProgressSnapshot {
  roleId: string
  model: string | undefined
  step: number | undefined
  tool: string | undefined
  entries: number
  local: ModelUsage | undefined
}

function progressData(input: ProgressSnapshot): Record<string, unknown> {
  return {
    roleId: input.roleId, step: input.step ?? null, tool: input.tool ?? null, model: input.model ?? null, entries: input.entries,
    ...(input.local !== undefined ? { totalTokens: input.local.totalTokens, steps: input.local.steps } : {}),
  }
}

/**
 * Creates the final-gate trace/progress session. Resets the previous trace, appends every reviewer trace event to
 * run.finalReviewTrace, updates run.usage, and emits a throttled run.final_review_progress event plus persistence so the
 * UI can show live reasoning while the gate is running. take() returns the gate-local usage for review.usage.
 */
export function createFinalGateRuntime(options: FinalGateRuntimeOptions): FinalGateRuntime {
  const { run, roleId } = options
  const now = options.now ?? (() => Date.now())
  const emitEveryMs = options.emitEveryMs ?? FINAL_PROGRESS_EMIT_MS
  const usageHandle = createRunUsageHandle(run).final(roleId)
  run.finalReviewTrace = undefined
  let lastEmitAt = 0
  let lastStep: number | undefined
  let lastTool: string | undefined
  let lastModel: string | undefined
  let local: ModelUsage | undefined

  const snapshot = (): { entries: number; message: string; data: Record<string, unknown> } => {
    const entries = run.finalReviewTrace?.entries.length ?? 0
    const parts: string[] = []
    if (lastModel !== undefined) parts.push('model ' + lastModel)
    if (lastStep !== undefined) parts.push('step ' + String(lastStep))
    if (lastTool !== undefined) parts.push('tool ' + lastTool)
    parts.push(String(entries) + ' record(s)')
    if (local !== undefined) parts.push(compactTokens(local.totalTokens) + ' tokens')
    return { entries, message: 'Final gate active: ' + parts.join(', '), data: progressData({ roleId, model: lastModel, step: lastStep, tool: lastTool, entries, local }) }
  }

  const progress = (force = false): void => {
    const at = now()
    if (!force && at - lastEmitAt < emitEveryMs) return
    const current = snapshot()
    if (current.entries === 0 && lastStep === undefined) return
    lastEmitAt = at
    options.emit('run.final_review_progress', current.message, current.data)
    run.updatedAt = new Date(at).toISOString()
    void options.persist().catch(() => undefined)
  }

  return {
    onUsage: (usage: ModelUsage): void => {
      usageHandle.record(usage)
      local = mergeModelUsage(local, usage)
      if (lastStep !== undefined || lastTool !== undefined) progress()
    },
    onTrace: (event: AgentTraceEvent): void => {
      usageHandle.trace(event)
      if (event.model !== undefined && event.model !== '') lastModel = event.model
      if (event.step !== undefined) lastStep = event.step
      if (event.toolName !== undefined) lastTool = event.toolName
      progress()
    },
    take: () => usageHandle.take(),
  }
}

