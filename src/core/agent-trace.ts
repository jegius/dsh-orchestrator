/** Per-task agent trace: reasoning, assistant messages, tool calls/results from live subagent sessions. */
export type AgentTraceKind = 'reasoning' | 'message' | 'tool_call' | 'tool_result'
export type AgentTraceStage = 'author' | 'review'

export interface AgentTraceEntry {
  id: string
  kind: AgentTraceKind
  at: string
  stage: AgentTraceStage
  roleId: string
  round?: number
  attempt?: number
  model?: string
  step?: number
  text?: string
  toolName?: string
  arguments?: string
  toolCallId?: string
  ok?: boolean
  /** Stream fragment from an attempt that ended without a committed message. */
  incomplete?: boolean
}

export interface AgentTrace {
  entries: AgentTraceEntry[]
  truncated?: boolean
}

export interface AgentTraceMeta {
  stage: AgentTraceStage
  roleId: string
  round?: number
  attempt?: number
}

export interface AgentTraceEvent {
  kind: AgentTraceKind
  step?: number
  model?: string
  text?: string
  toolName?: string
  arguments?: string
  toolCallId?: string
  ok?: boolean
  incomplete?: boolean
}

export const AGENT_TRACE_LIMITS = {
  maxEntries: 240,
  maxEntryChars: 6000,
  maxArgumentChars: 3000,
  maxTotalChars: 90000,
} as const

function limited(value: string, max: number): string {
  return value.length <= max ? value : value.slice(0, max) + '…'
}

function traceChars(trace: AgentTrace): number {
  let total = 0
  for (const entry of trace.entries) {
    total += (entry.text ?? '').length + (entry.arguments ?? '').length
  }
  return total
}

function entryId(meta: AgentTraceMeta, sequence: number): string {
  const scope = meta.stage === 'review' ? 'r' + String(meta.round ?? 1) : 'a' + String(meta.attempt ?? 1)
  return meta.stage + ':' + meta.roleId + ':' + scope + ':' + String(sequence)
}

function applyMeta(entry: AgentTraceEntry, meta: AgentTraceMeta): void {
  if (meta.round !== undefined) entry.round = meta.round
  if (meta.attempt !== undefined) entry.attempt = meta.attempt
}

function applyTextFields(entry: AgentTraceEntry, event: AgentTraceEvent): void {
  if (event.model !== undefined && event.model !== '') entry.model = event.model
  if (event.toolName !== undefined) entry.toolName = event.toolName
  if (event.toolCallId !== undefined) entry.toolCallId = event.toolCallId
  if (event.text !== undefined && event.text !== '') entry.text = limited(event.text, AGENT_TRACE_LIMITS.maxEntryChars)
  if (event.arguments !== undefined && event.arguments !== '') entry.arguments = limited(event.arguments, AGENT_TRACE_LIMITS.maxArgumentChars)
}

function applyStatusFields(entry: AgentTraceEntry, event: AgentTraceEvent): void {
  if (event.step !== undefined) entry.step = event.step
  if (event.ok !== undefined) entry.ok = event.ok
  if (event.incomplete === true) entry.incomplete = true
}

function buildEntry(meta: AgentTraceMeta, event: AgentTraceEvent, sequence: number): AgentTraceEntry {
  const entry: AgentTraceEntry = { id: entryId(meta, sequence), kind: event.kind, at: new Date().toISOString(), stage: meta.stage, roleId: meta.roleId }
  applyMeta(entry, meta)
  applyTextFields(entry, event)
  applyStatusFields(entry, event)
  return entry
}

/** Append one observed event, enforcing entry/character caps; once truncated, later events are dropped. */
export function appendAgentTrace(trace: AgentTrace | undefined, meta: AgentTraceMeta, event: AgentTraceEvent): AgentTrace {
  const current = trace ?? { entries: [] }
  if (current.truncated === true) return current
  if (current.entries.length >= AGENT_TRACE_LIMITS.maxEntries || traceChars(current) >= AGENT_TRACE_LIMITS.maxTotalChars) {
    return { ...current, truncated: true }
  }
  const entry = buildEntry(meta, event, current.entries.length + 1)
  return { ...current, entries: [...current.entries, entry] }
}
