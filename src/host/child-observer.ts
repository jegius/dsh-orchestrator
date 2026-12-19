/**
 * Observes one live child session for per-task token/activity accounting and
 * loop detection. Listens on the host's session/event channel; only events of
 * the exact child session are considered. Reports incremental activity/token
 * deltas and a loop reason; never mutates DSH state.
 */
import { activitySample, addTokenSample, mergeModelUsage, tokenSampleFromRaw } from '../core/model-usage.ts'
import { emptyLoopGuard, observeLoopEvent, type LoopGuardLimits, type LoopGuardState } from '../core/loop-guard.ts'
import type { ModelUsage, TokenSample } from '../core/model-usage.ts'

interface RawEvent {
  type: string
  data?: unknown
}

interface RawSession {
  id?: string
}

interface EventSource {
  on(event: 'session/event', handler: (session: RawSession, event: RawEvent) => void): () => void
}

export interface ObserveChildOptions {
  childId: string
  /** Route label used when an event does not name its provider/model. */
  model: string
  onUsage?: (usage: ModelUsage) => void
  onLoop?: (reason: string) => void
  limits?: LoopGuardLimits
}

export interface ChildObserver {
  dispose(): void
  loopReason(): string | undefined
  usage(): ModelUsage | undefined
}

interface HandlerContext {
  state: LoopGuardState
  options: ObserveChildOptions
  emit: (delta: ModelUsage | undefined) => void
  checkLoop: (event: { type: 'step' | 'tool'; name?: string; arguments?: string }) => void
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined
}

/** Last provider usage chunk embedded in an assistant stream, if the event has no top-level usage. */
function streamUsage(stream: unknown): unknown {
  if (!Array.isArray(stream)) return undefined
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const chunk = asRecord(stream[index])
    if (chunk?.['type'] === 'usage' && chunk['usage'] !== undefined) return chunk['usage']
  }
  return undefined
}

function routeLabel(message: unknown): string | undefined {
  const source = asRecord(asRecord(message)?.['source'])
  const provider = source?.['provider']
  const model = source?.['model']
  return typeof provider === 'string' && typeof model === 'string' && provider !== '' && model !== '' ? provider + '/' + model : undefined
}

function emitSample(context: HandlerContext, raw: unknown, model: string): void {
  const sample: TokenSample | undefined = tokenSampleFromRaw(raw, model)
  if (sample !== undefined) context.emit(addTokenSample(undefined, sample))
}

function handleStep(context: HandlerContext): void {
  context.emit(activitySample(false))
  context.checkLoop({ type: 'step' })
}

function handleTool(context: HandlerContext, data: Record<string, unknown> | undefined): void {
  const name = typeof data?.['name'] === 'string' ? data['name'] : undefined
  const args = typeof data?.['arguments'] === 'string' ? data['arguments'] : undefined
  context.emit(activitySample(true))
  context.checkLoop({ type: 'tool', ...(name !== undefined ? { name } : {}), ...(args !== undefined ? { arguments: args } : {}) })
}

function handleMessage(context: HandlerContext, data: Record<string, unknown> | undefined): void {
  const model = routeLabel(data?.['message']) ?? context.options.model
  emitSample(context, data?.['usage'] ?? streamUsage(data?.['stream']), model)
}

function handleAttempt(context: HandlerContext, data: Record<string, unknown> | undefined): void {
  emitSample(context, streamUsage(data?.['stream']), context.options.model)
}

/** Attach an observer to the child session; returns a disposer and inspection helpers. */
export function observeChildSession(ctx: unknown, options: ObserveChildOptions): ChildObserver {
  const source = ctx as EventSource | null | undefined
  const state = emptyLoopGuard()
  let usage: ModelUsage | undefined
  let loopReason: string | undefined
  let disposed = false
  const emit = (delta: ModelUsage | undefined): void => {
    if (delta === undefined) return
    usage = mergeModelUsage(usage, delta)
    options.onUsage?.(delta)
  }
  const checkLoop = (event: { type: 'step' | 'tool'; name?: string; arguments?: string }): void => {
    if (loopReason !== undefined) return
    const reason = observeLoopEvent(state, event, options.limits)
    if (reason === undefined) return
    loopReason = reason
    options.onLoop?.(reason)
  }
  const context: HandlerContext = { state, options, emit, checkLoop }
  const handle = (session: RawSession, event: RawEvent): void => {
    if (disposed || session.id !== options.childId) return
    if (event.type === 'step/start') { handleStep(context); return }
    if (event.type === 'tool/call') { handleTool(context, asRecord(event.data)); return }
    if (event.type === 'assistant/message') { handleMessage(context, asRecord(event.data)); return }
    if (event.type === 'assistant/attempt') handleAttempt(context, asRecord(event.data))
  }
  const off = typeof source?.on === 'function' ? source.on('session/event', handle) : undefined
  return {
    dispose: () => {
      if (disposed) return
      disposed = true
      try {
        off?.()
      } catch {
        // Cordis disposal is best-effort; listeners are removed with the scope anyway.
      }
    },
    loopReason: () => loopReason,
    usage: () => usage,
  }
}
