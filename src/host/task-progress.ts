/**
 * Live task activity for child agents: throttled progress events, silence heartbeats and a stall watchdog.
 *
 * The observer reports activity samples on every step/tool call; when the child goes silent (e.g. it waits on a
 * long-running bash job_output), the heartbeat keeps the run log alive and the stall watchdog aborts the child
 * after stallMs so a hung tool call cannot occupy the task for the full expert timeout (or repeat on retry).
 */
import type { AgentTraceEvent } from '../core/agent-trace.ts'
import type { Task } from '../core/types.ts'

export const STALL_TIMEOUT_MS = 180_000
export const STALL_ENV = 'DSH_ORCHESTRATOR_STALL_MS'
export const HEARTBEAT_MS = 30_000
export const PROGRESS_EMIT_MS = 5_000
const MIN_STALL_MS = 5_000

export type TaskActivityEvent = 'task.progress' | 'task.stalled'

export interface TaskProgressOptions {
  task: Task
  emit: (type: TaskActivityEvent, message: string, data: Record<string, unknown>) => void
  persist: () => Promise<void>
  onStall?: (error: Error) => void
  stallMs?: number
  heartbeatMs?: number
  emitEveryMs?: number
  now?: () => number
}

export interface TaskProgressHandle {
  onTrace: (event: AgentTraceEvent) => void
  onUsage: () => void
  stop: () => void
  stalled: () => boolean
  /** Aborted with a descriptive Error when the child stalls. */
  signal: AbortSignal
}

/** Resolve the stall timeout: explicit override, then env, then the 3-minute default. */
export function resolveStallTimeoutMs(override?: number, env: Record<string, string | undefined> = process.env): number {
  if (override !== undefined && Number.isFinite(override) && override >= MIN_STALL_MS) return override
  const parsed = Number(env[STALL_ENV] ?? '')
  return Number.isFinite(parsed) && parsed >= MIN_STALL_MS ? parsed : STALL_TIMEOUT_MS
}

function compactTokens(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + 'M'
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'k'
  return String(n)
}

function seconds(ms: number): string {
  return String(Math.max(1, Math.round(ms / 1000)))
}

function activityLabel(lastStep: number | undefined, lastTool: string | undefined): string {
  const parts: string[] = []
  if (lastStep !== undefined) parts.push('step ' + String(lastStep))
  if (lastTool !== undefined) parts.push('tool ' + lastTool)
  return parts.length > 0 ? parts.join(', ') : 'no step yet'
}

function usageSummary(task: Task): string {
  const usage = task.usage
  if (usage === undefined) return 'no model usage yet'
  return String(usage.steps) + ' steps, ' + compactTokens(usage.totalTokens) + ' tokens'
}

export function createTaskProgress(options: TaskProgressOptions): TaskProgressHandle {
  const now = options.now ?? (() => Date.now())
  const stallMs = options.stallMs ?? resolveStallTimeoutMs()
  const heartbeatMs = options.heartbeatMs ?? HEARTBEAT_MS
  const emitEveryMs = options.emitEveryMs ?? PROGRESS_EMIT_MS
  const controller = new AbortController()
  let lastActivityAt = now()
  let lastEmitAt = 0
  let lastHeartbeatAt = lastActivityAt
  let lastStep: number | undefined
  let lastTool: string | undefined
  let stalled = false
  let stopped = false

  const details = (): string => activityLabel(lastStep, lastTool) + '; ' + usageSummary(options.task)
  const safePersist = (): void => { void options.persist().catch(() => undefined) }
  const emitProgress = (message: string, data: Record<string, unknown>): void => {
    options.emit('task.progress', message, data)
    safePersist()
  }
  const data = (silentMs?: number): Record<string, unknown> => ({
    step: lastStep ?? null,
    tool: lastTool ?? null,
    steps: options.task.usage?.steps ?? 0,
    totalTokens: options.task.usage?.totalTokens ?? 0,
    ...(silentMs !== undefined ? { silentMs } : {}),
  })
  const touch = (): void => {
    lastActivityAt = now()
    options.task.updatedAt = new Date(lastActivityAt).toISOString()
  }
  const progress = (): void => {
    const t = now()
    if (t - lastEmitAt < emitEveryMs) return
    lastEmitAt = t
    emitProgress('Agent active: ' + activityLabel(lastStep, lastTool) + ' (' + usageSummary(options.task) + ')', data())
  }
  const markStalled = (silent: number): void => {
    stalled = true
    clearInterval(timer)
    const reason = 'stalled: no activity for ' + seconds(silent) + 's (last: ' + details() + ')'
    options.emit('task.stalled', 'Agent stalled: no activity for ' + seconds(silent) + 's (last: ' + details() + ')', data(silent))
    safePersist()
    const error = new Error(reason)
    controller.abort(error)
    options.onStall?.(error)
  }
  const tick = (): void => {
    if (stopped || stalled) return
    const t = now()
    const silent = t - lastActivityAt
    if (silent >= stallMs) { markStalled(silent); return }
    if (silent >= heartbeatMs && t - lastHeartbeatAt >= heartbeatMs) {
      lastHeartbeatAt = t
      emitProgress('Agent silent for ' + seconds(silent) + 's (last: ' + details() + ') — possibly waiting on a long tool call', data(silent))
    }
  }
  const timer = setInterval(tick, Math.max(10, Math.min(heartbeatMs, 5_000)))
  timer.unref?.()

  return {
    onTrace: (event: AgentTraceEvent): void => {
      if (stopped || stalled) return
      touch()
      if (event.step !== undefined) lastStep = event.step
      if (event.toolName !== undefined) lastTool = event.toolName
      progress()
    },
    onUsage: (): void => {
      if (stopped || stalled) return
      touch()
      // Activity samples arrive on step/start before the first trace event; only emit once a step/tool is known.
      if (lastStep !== undefined || lastTool !== undefined) progress()
    },
    stop: (): void => { stopped = true; clearInterval(timer) },
    stalled: () => stalled,
    signal: controller.signal,
  }
}
