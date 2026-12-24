/**
 * Loop guard for a single model/tool child activation. DSH's agent loop has no
 * hard step cap, so an orchestrator task can loop forever calling tools or
 * repeating the same call. This pure detector observes child session events
 * and reports a reason as soon as configurable limits are exceeded; the live
 * adapter then disposes the activation and blocks the task.
 */
export interface LoopGuardLimits {
  /** Maximum agent-loop steps (model requests + tool continuations). */
  maxSteps: number
  /** Maximum tool calls emitted by the model. */
  maxToolCalls: number
  /** Maximum total occurrences of one identical tool call (name + arguments). */
  maxRepeatedSignature: number
  /** Maximum occurrences of one tool name across the whole task. */
  maxSameTool: number
  /** Maximum consecutive identical calls (same name + arguments). */
  maxConsecutiveSignature: number
}

export const DEFAULT_LOOP_LIMITS: LoopGuardLimits = {
  maxSteps: 300,
  maxToolCalls: 600,
  maxRepeatedSignature: 8,
  maxSameTool: 300,
  maxConsecutiveSignature: 5,
}

export interface LoopEvent {
  type: 'step' | 'tool'
  name?: string
  arguments?: string
}

export interface LoopGuardState {
  steps: number
  toolCalls: number
  bySignature: Record<string, number>
  byTool: Record<string, number>
  lastSignature?: string
  consecutiveSignature: number
}

export function emptyLoopGuard(): LoopGuardState {
  return { steps: 0, toolCalls: 0, bySignature: {}, byTool: {}, consecutiveSignature: 0 }
}

function signatureOf(event: { name?: string; arguments?: string }): string {
  const name = event.name ?? ''
  const args = (event.arguments ?? '').replace(/\s+/g, ' ').trim().slice(0, 400)
  return name + '\u0000' + args
}

function shortName(event: { name?: string; arguments?: string }): string {
  const name = event.name ?? 'tool'
  const args = (event.arguments ?? '').replace(/\s+/g, ' ').trim()
  return args === '' ? name : name + '(' + (args.length > 80 ? args.slice(0, 77) + '…' : args) + ')'
}

function observeStep(state: LoopGuardState, limits: LoopGuardLimits): string | undefined {
  state.steps += 1
  return state.steps > limits.maxSteps ? 'model exceeded ' + String(limits.maxSteps) + ' steps in one task' : undefined
}

function observeTool(state: LoopGuardState, event: LoopEvent, limits: LoopGuardLimits): string | undefined {
  state.toolCalls += 1
  if (state.toolCalls > limits.maxToolCalls) return 'model emitted more than ' + String(limits.maxToolCalls) + ' tool calls in one task'
  const name = event.name ?? 'tool'
  const signature = signatureOf(event)
  const count = (state.bySignature[signature] ?? 0) + 1
  state.bySignature[signature] = count
  const toolCount = (state.byTool[name] ?? 0) + 1
  state.byTool[name] = toolCount
  state.consecutiveSignature = state.lastSignature === signature ? state.consecutiveSignature + 1 : 1
  state.lastSignature = signature
  const label = shortName(event)
  if (state.consecutiveSignature > limits.maxConsecutiveSignature) return 'repeated identical tool call ' + label + ' ' + String(state.consecutiveSignature) + ' times in a row'
  if (count > limits.maxRepeatedSignature) return 'identical tool call ' + label + ' repeated ' + String(count) + ' times'
  return toolCount > limits.maxSameTool ? 'tool ' + name + ' called ' + String(toolCount) + ' times in one task' : undefined
}

/** Observe one step/tool event; returns a human-readable loop reason when a limit is hit. */
export function observeLoopEvent(state: LoopGuardState, event: LoopEvent, limits: LoopGuardLimits = DEFAULT_LOOP_LIMITS): string | undefined {
  return event.type === 'step' ? observeStep(state, limits) : observeTool(state, event, limits)
}
