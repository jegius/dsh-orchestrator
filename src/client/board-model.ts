/**
 * Pure view derivations for the board: pipeline stages, run-banner data and
 * the final-gate summary. No React, no DOM.
 */
import type { GateDecision, OrchestratorState, PlaybookSummary, Review, Run } from '../core/types.ts'
import type { IconName } from './icons.tsx'
import {
  buildPipeline,
  confidencePercent,
  finalGateOutcome,
  finalGateState,
  finalGateSummaryKey,
  manualFinalAcceptance,
  playbookFor,
  routingInfo,
  runElapsedMs,
  runStats,
  type PipelineStage,
  type RoutingInfo,
  type RunStats,
  type StageState,
} from './model.ts'
import { stageLabel, type StringKey, type Translate } from './strings.ts'

const STAGE_STATE_KEY: Record<StageState, StringKey> = {
  done: 'pipeline.stageDone',
  active: 'pipeline.stageActive',
  attention: 'pipeline.stageBlocked',
  changes: 'pipeline.stageChanges',
  pending: 'pipeline.stagePending',
}

const STAGE_ICON: Record<StageState, IconName> = {
  done: 'check',
  active: 'play',
  attention: 'alert',
  changes: 'rotate',
  pending: 'circle',
}

export const FINAL_ICON: Record<StageState, IconName> = {
  done: 'check',
  active: 'play',
  attention: 'alert',
  changes: 'rotate',
  pending: 'shield',
}

export const ROUTE_ICON: Record<string, IconName> = {
  jev: 'zap',
  heuristic: 'activity',
  user: 'edit',
  'llm-router': 'sparkles',
}

/** Count copy for a pipeline stage: final-gate verdict, done/total, or empty. */
export function stageCountLabel(stage: PipelineStage, run: Run, t: Translate): string {
  if (stage.kind === 'final') {
    const outcome = finalGateOutcome(run)
    if (outcome === 'pass') return t('card.verdict.pass')
    if (outcome === 'revise') return t('card.verdict.revise')
    if (outcome === 'reject') return t('card.verdict.reject')
    if (outcome === 'escalate') return t('run.finalGateEscalate')
    if (run.status === 'completed') return t('card.verdict.pass')
    return t('pipeline.stagePending')
  }
  if (stage.total === 0) return t('pipeline.stageEmpty')
  return t('pipeline.stageCount', { done: stage.done, total: stage.total })
}

export interface PipelineStageModel {
  key: string
  kind: 'stage' | 'final'
  state: StageState
  name: string
  count: string
  stateLabel: string
  icon: IconName
  ariaLabel: string
  title: string
  showArrow: boolean
}

function stageName(stage: PipelineStage, t: Translate): string {
  if (stage.kind === 'final') return t('pipeline.finalStage')
  return stage.rawStage !== undefined ? stageLabel(t, stage.rawStage) : stage.key
}

function stageIcon(stage: PipelineStage): IconName {
  return stage.kind === 'final' ? FINAL_ICON[stage.state] : STAGE_ICON[stage.state]
}

function toPipelineStageModel(stage: PipelineStage, run: Run, t: Translate): PipelineStageModel {
  const name = stageName(stage, t)
  const count = stageCountLabel(stage, run, t)
  const stateLabel = t(STAGE_STATE_KEY[stage.state])
  const countSuffix = stage.kind === 'stage' && stage.total > 0 ? ` — ${count}` : ''
  return {
    key: stage.key,
    kind: stage.kind,
    state: stage.state,
    name,
    count,
    stateLabel,
    icon: stageIcon(stage),
    ariaLabel: `${name} — ${stateLabel}${countSuffix}`,
    title: `${name} — ${stateLabel}`,
    showArrow: false,
  }
}

/** Pipeline stages prepared for rendering (arrows are derived from position). */
export function pipelineStageModels(state: OrchestratorState, run: Run, t: Translate): PipelineStageModel[] {
  return buildPipeline(state, run).map((stage, index) => ({
    ...toPipelineStageModel(stage, run, t),
    showArrow: index > 0,
  }))
}

export interface RunBannerViewInput {
  state: OrchestratorState
  run: Run
  t: Translate
  nowMs: number
}

export interface RunBannerModel {
  playbook: PlaybookSummary
  stats: RunStats
  route: RoutingInfo
  routeTitle: string
  elapsed: number | undefined
  depthKey: StringKey
  needsHuman: boolean
  pipeline: PipelineStageModel[]
}

function routeTitleText(route: RoutingInfo, t: Translate): string {
  const parts: string[] = [t(route.labelKey)]
  if (route.confidence !== undefined) parts.push(t('route.confidence', { n: confidencePercent(route.confidence) }))
  if (route.rationale !== undefined && route.rationale !== '') parts.push(route.rationale)
  if (route.overridden) parts.push(t('run.overrideNote'))
  return parts.join(' · ')
}

/** Everything the run banner renders, derived once from the run and snapshot. */
export function runBannerView(input: RunBannerViewInput): RunBannerModel {
  const { state, run, t, nowMs } = input
  const route = routingInfo(run)
  return {
    playbook: playbookFor(state, run),
    stats: runStats(run),
    route,
    routeTitle: routeTitleText(route, t),
    elapsed: runElapsedMs(run, nowMs),
    depthKey: `depth.${run.routing.reviewDepth}` as StringKey,
    needsHuman: run.status === 'needs_human',
    pipeline: pipelineStageModels(state, run, t),
  }
}

export interface FinalGateModel {
  review: Review | undefined
  decision: GateDecision | undefined
  state: StageState
  summary: string
  summaryKey: StringKey
  manualReason: string | undefined
  allTasksDone: boolean
  canAccept: boolean
  canRetry: boolean
}

export interface FinalGateReasonState {
  tooShort: boolean
  canSubmit: boolean
}

/** Reason validation for the human final-acceptance form (shared by UI and tests). */
export function finalGateReasonState(reason: string): FinalGateReasonState {
  const length = reason.trim().length
  return { tooShort: length > 0 && length < 3, canSubmit: length >= 3 }
}

/** Final-gate card data plus whether a human decision is currently possible. */
export function finalGateView(run: Run): FinalGateModel {
  const review = run.finalReviewRecord
  const decision = run.finalReviewDecision
  const manualReason = manualFinalAcceptance(run)
  const allTasksDone = run.tasks.length > 0 && run.tasks.every(task => task.status === 'done')
  const needsHuman = run.status === 'needs_human'
  return {
    review,
    decision,
    state: finalGateState(run),
    summary: manualReason ?? review?.summary ?? decision?.reasons.join(' ') ?? '',
    summaryKey: finalGateSummaryKey(run),
    manualReason,
    allTasksDone,
    canAccept: needsHuman && allTasksDone,
    canRetry: needsHuman && allTasksDone && run.finalReview.required,
  }
}
