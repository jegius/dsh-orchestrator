/**
 * Pure view derivations for the board: pipeline stages, run-banner data and
 * the final-gate summary. No React, no DOM.
 */
import type { GateDecision, OrchestratorState, PlaybookSummary, Review, Run } from '../core/types.ts'
import { humanGatePending } from '../core/delivery.ts'
import type { HumanGateStatus, PullRequest, RunDelivery } from '../core/delivery.ts'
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
import { finalGatePhase } from './final-gate-live.ts'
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
  active: 'rotate',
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
    const phase = finalGatePhase(run)
    if (phase !== 'idle') return t(phase === 'running' ? 'run.finalGateRunning' : 'run.finalGatePreparing')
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
  /** PR delivery is waiting for the owner (human gate pending, or a PR merge failed and needs retry). */
  humanGate: boolean
  humanGateStatus: HumanGateStatus | undefined
  /** PRs delivered by the run (empty for non-git or demo runs). */
  prs: readonly PullRequest[]
  baseBranch: string
  mergeError: string | undefined
  /** Recorded human approval note/time after the PRs were approved and merged. */
  humanReviewNote: string | undefined
  humanReviewedAt: string | undefined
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

interface HumanGateFields {
  humanGate: boolean
  humanGateStatus: HumanGateStatus | undefined
  prs: readonly PullRequest[]
  baseBranch: string
  mergeError: string | undefined
  summary: string | undefined
  humanReviewNote: string | undefined
  humanReviewedAt: string | undefined
}

function deliveryBaseBranch(delivery: RunDelivery | undefined): string {
  const baseline = delivery?.baseline
  return baseline === undefined ? 'main' : baseline.baseBranch
}

/** True when PR delivery is blocked on the owner: human gate pending or merge failed (including auto-merge). */
function deliveryAwaitingHuman(run: Run): boolean {
  if (humanGatePending(run)) return true
  const delivery = run.delivery
  return delivery !== undefined && delivery.prs.length > 0 && delivery.humanGateStatus === 'merge_failed'
}

function humanGateWaiting(run: Run): boolean {
  return run.status === 'needs_human' && deliveryAwaitingHuman(run)
}

function approvedDelivery(run: Run): RunDelivery | undefined {
  const delivery = run.delivery
  return delivery?.humanGateStatus === 'approved' ? delivery : undefined
}

/** Compact data summary for the human gate card: merge error, or PR count and base branch. */
function humanGateSummaryText(prs: readonly PullRequest[], baseBranch: string, mergeError: string | undefined): string {
  if (mergeError !== undefined && mergeError !== '') return mergeError
  return String(prs.length) + ' PR · ' + baseBranch
}

/** Delivery fields the final-gate card needs, separate from gate verdict logic. */
function humanGateFields(run: Run): HumanGateFields {
  const delivery = run.delivery
  const prs = delivery === undefined ? [] : delivery.prs
  const baseBranch = deliveryBaseBranch(delivery)
  const mergeError = delivery?.mergeError
  const humanGateStatus = delivery?.humanGateStatus
  const humanGate = humanGateWaiting(run)
  const summary = humanGate ? humanGateSummaryText(prs, baseBranch, mergeError) : undefined
  const approved = approvedDelivery(run)
  return {
    humanGate,
    humanGateStatus,
    prs,
    baseBranch,
    mergeError,
    summary,
    humanReviewNote: approved?.humanReviewNote,
    humanReviewedAt: approved?.humanReviewedAt,
  }
}

function gateSummaryText(manualReason: string | undefined, review: Review | undefined, decision: GateDecision | undefined): string {
  if (manualReason !== undefined) return manualReason
  if (review !== undefined) return review.summary
  return decision?.reasons.join(' ') ?? ''
}

function canAcceptFinal(needsHuman: boolean, allTasksDone: boolean, humanGate: boolean): boolean {
  return needsHuman && allTasksDone && !humanGate
}

function canRetryFinal(needsHuman: boolean, allTasksDone: boolean, required: boolean, humanGate: boolean): boolean {
  return needsHuman && allTasksDone && required && !humanGate
}

/** Final-gate card data plus whether a human decision is currently possible. */
export function finalGateView(run: Run): FinalGateModel {
  const review = run.finalReviewRecord
  const decision = run.finalReviewDecision
  const manualReason = manualFinalAcceptance(run)
  const delivery = humanGateFields(run)
  const allTasksDone = run.tasks.length > 0 && run.tasks.every(task => task.status === 'done')
  const needsHuman = run.status === 'needs_human'
  return {
    review,
    decision,
    state: finalGateState(run),
    summary: delivery.summary ?? gateSummaryText(manualReason, review, decision),
    summaryKey: finalGateSummaryKey(run),
    manualReason,
    allTasksDone,
    canAccept: canAcceptFinal(needsHuman, allTasksDone, delivery.humanGate),
    canRetry: canRetryFinal(needsHuman, allTasksDone, run.finalReview.required, delivery.humanGate),
    humanGate: delivery.humanGate,
    humanGateStatus: delivery.humanGateStatus,
    prs: delivery.prs,
    baseBranch: delivery.baseBranch,
    mergeError: delivery.mergeError,
    humanReviewNote: delivery.humanReviewNote,
    humanReviewedAt: delivery.humanReviewedAt,
  }
}
