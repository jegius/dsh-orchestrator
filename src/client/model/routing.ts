/**
 * Jev badge state and routing summary helpers.
 *
 * Split from src/client/model.ts; re-exported by that barrel.
 */
import type { StringKey } from '../strings.ts'
import type { OrchestratorState, RoutingSource, Run } from '../../core/types.ts'

// ---------------------------------------------------------------------------
// Jev / routing
// ---------------------------------------------------------------------------

export type JevBadgeState = 'connected' | 'fallback' | 'unknown'

export interface JevBadgeInfo {
  state: JevBadgeState
  hintKey: StringKey
  hintParams: Record<string, string | number>
  mode: string
  detail?: string
}

function detailField(detail: string | undefined): { detail?: string } {
  return detail !== undefined ? { detail } : {}
}

function fallbackBadge(hintKey: StringKey, hintParams: Record<string, string | number>, mode: string, detail: string | undefined): JevBadgeInfo {
  return {
    state: 'fallback',
    hintKey,
    hintParams,
    mode,
    ...detailField(detail),
  }
}

export function jevBadge(state: OrchestratorState): JevBadgeInfo {
  const jev = state.jev
  const enabled = state.settings.jev.enabled
  const mode = jev.mode
  const detail = jev.detail
  if (enabled && mode !== 'heuristic' && jev.reachable) {
    return {
      state: 'connected',
      hintKey: 'jev.connectedHint',
      hintParams: { mode },
      mode,
      ...detailField(detail),
    }
  }
  if (!enabled || mode === 'heuristic') {
    return fallbackBadge('jev.disabledHint', {}, mode, detail)
  }
  if (jev.configured || jev.checkedAt !== undefined) {
    return fallbackBadge('jev.fallbackHint', { detail: detail ?? '' }, mode, detail)
  }
  return { state: 'unknown', hintKey: 'jev.unknownHint', hintParams: {}, mode }
}

// ---------------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------------

export interface RoutingInfo {
  source: RoutingSource
  labelKey: StringKey
  confidence?: number
  fallbackReason?: string
  rationale?: string
  endpoint?: string
  model?: string
  latencyMs?: number
  overridden: boolean
}

function routingLabelKey(source: RoutingSource): StringKey {
  if (source === 'jev') return 'route.jev'
  if (source === 'heuristic') return 'route.heuristic'
  if (source === 'user') return 'route.user'
  return 'route.llm-router'
}

function nonEmpty(value: string | undefined): string | undefined {
  return value !== undefined && value !== '' ? value : undefined
}

type RoutingTextField = 'fallbackReason' | 'rationale' | 'endpoint' | 'model'

function routingTextFields(routing: Run['routing']): Pick<RoutingInfo, RoutingTextField> {
  const fields: Pick<RoutingInfo, RoutingTextField> = {}
  const fallbackReason = nonEmpty(routing.fallbackReason)
  if (fallbackReason !== undefined) fields.fallbackReason = fallbackReason
  const rationale = nonEmpty(routing.rationale)
  if (rationale !== undefined) fields.rationale = rationale
  const endpoint = nonEmpty(routing.endpoint)
  if (endpoint !== undefined) fields.endpoint = endpoint
  const model = nonEmpty(routing.model)
  if (model !== undefined) fields.model = model
  return fields
}

export function routingInfo(run: Run): RoutingInfo {
  const routing = run.routing
  return {
    source: routing.source,
    labelKey: routingLabelKey(routing.source),
    overridden: routing.overrides !== undefined,
    ...(routing.confidence !== undefined ? { confidence: routing.confidence } : {}),
    ...routingTextFields(routing),
    ...(routing.latencyMs !== undefined ? { latencyMs: routing.latencyMs } : {}),
  }
}

export function confidencePercent(confidence: number): number {
  return Math.max(0, Math.min(100, Math.round(confidence * 100)))
}

