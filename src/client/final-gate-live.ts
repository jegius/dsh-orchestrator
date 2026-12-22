/** Final-gate live state: running/preparing phase, model/step progress, trace and trace-browser copy. */
import type { AgentTrace, AgentTraceEntry } from '../core/agent-trace.ts'
import type { OrchestratorState, Run, RunEvent } from '../core/types.ts'
import { agentTraceCopy, type AgentTraceCopy } from './agent-trace-strings.ts'
import type { Lang, Translate } from './strings.ts'

export type FinalGatePhase = 'idle' | 'preparing' | 'running'

export interface FinalGateLive {
  phase: FinalGatePhase
  roleId: string
  model: string | undefined
  step: number | undefined
  tool: string | undefined
  entries: number
  reasoning: number
  startedAt: string | undefined
  elapsedMs: number | undefined
  /** Time since the last trace event while running (undefined when idle/preparing or no trace). */
  silenceMs: number | undefined
  lastAt: string | undefined
  trace: AgentTrace | undefined
}

function lastEventOf(run: Run, types: readonly string[]): RunEvent | undefined {
  const events = run.events ?? []
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event !== undefined && types.includes(event.type)) return event
  }
  return undefined
}

/** 'running' while the final reviewer is active, 'preparing' after all tasks are done before it starts. */
export function finalGatePhase(run: Run): FinalGatePhase {
  if (run.status !== 'running' || !run.finalReview.required) return 'idle'
  const started = lastEventOf(run, ['run.final_review_started'])
  const finished = lastEventOf(run, ['run.final_reviewed', 'run.final_gate_retry', 'run.needs_human', 'run.completed'])
  if (started !== undefined && (finished === undefined || started.seq > finished.seq)) return 'running'
  if (run.finalReviewRecord !== undefined) return 'idle'
  const allDone = run.tasks.length > 0 && run.tasks.every(task => task.status === 'done' || task.status === 'cancelled')
  return allDone ? 'preparing' : 'idle'
}

function lastWith<T>(entries: readonly AgentTraceEntry[], pick: (entry: AgentTraceEntry) => T | undefined): T | undefined {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index]
    const value = entry === undefined ? undefined : pick(entry)
    if (value !== undefined) return value
  }
  return undefined
}

function roleIdOf(run: Run, entries: readonly AgentTraceEntry[]): string {
  return run.finalReviewRecord?.reviewerRoleId ?? entries[0]?.roleId ?? run.finalReview.reviewerRoleId ?? 'teamlead'
}

function liveModel(run: Run, entries: readonly AgentTraceEntry[]): string | undefined {
  return lastWith(entries, entry => (entry.model !== undefined && entry.model !== '' ? entry.model : undefined)) ?? run.finalReviewRecord?.reviewerModel
}

function liveSilence(phase: FinalGatePhase, lastAt: string | undefined, nowMs: number | undefined): number | undefined {
  if (phase !== 'running' || lastAt === undefined || nowMs === undefined) return undefined
  const at = Date.parse(lastAt)
  return Number.isFinite(at) ? Math.max(0, nowMs - at) : undefined
}

function liveElapsed(phase: FinalGatePhase, startedAt: string | undefined, nowMs: number | undefined): number | undefined {
  if (phase !== 'running' || startedAt === undefined || nowMs === undefined) return undefined
  const started = Date.parse(startedAt)
  return Number.isFinite(started) ? Math.max(0, nowMs - started) : undefined
}

/** Derived live data for the plaque, pipeline chip and live trace panel. */
export function finalGateLiveView(run: Run, nowMs?: number): FinalGateLive {
  const phase = finalGatePhase(run)
  const trace = run.finalReviewTrace
  const entries = trace?.entries ?? []
  const startedAt = lastEventOf(run, ['run.final_review_started'])?.at
  return {
    phase,
    roleId: roleIdOf(run, entries),
    model: liveModel(run, entries),
    step: lastWith(entries, entry => entry.step),
    tool: lastWith(entries.filter(entry => entry.kind === 'tool_call'), entry => entry.toolName),
    entries: entries.length,
    reasoning: entries.filter(entry => entry.kind === 'reasoning').length,
    startedAt,
    elapsedMs: liveElapsed(phase, startedAt, nowMs),
    silenceMs: liveSilence(phase, entries[entries.length - 1]?.at, nowMs),
    lastAt: entries[entries.length - 1]?.at,
    trace,
  }
}

/** Role display label for the final gate reviewer (Team title, falling back to role id). */
export function finalGateRoleLabel(state: OrchestratorState | undefined, roleId: string): string {
  const role = state?.roles.find(candidate => candidate.id === roleId)
  return role?.title !== undefined && role.title !== '' ? role.title : roleId
}

/** AgentTraceCopy variant for the final-gate trace browser (titles/empty state instead of task wording). */
export function finalGateTraceCopy(lang: Lang, t: Translate, roleLabel: string): AgentTraceCopy {
  const base = agentTraceCopy(lang)
  const subtitleText = t('run.finalGateTraceModalSubtitle', { role: roleLabel })
  return {
    ...base,
    title: t('run.finalGateTraceModalTitle'),
    subtitle: () => subtitleText,
    groupsAria: t('run.finalGateTraceModalAria'),
    viewAria: t('run.finalGateTraceViewAria'),
    empty: t('run.finalGateTraceEmpty'),
    emptyHint: t('run.finalGateTraceEmptyHint'),
  }
}
