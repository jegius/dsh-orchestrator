/**
 * Playbook lookup, pipeline stages, and final gate state.
 *
 * Split from src/client/model.ts; re-exported by that barrel.
 */
import { finalGatePhase } from '../final-gate-live.ts'
import type { StringKey } from '../strings.ts'
import { humanGatePending } from '../../core/delivery.ts'
import type { GateOutcome, OrchestratorState, PlaybookSummary, Run, Task } from '../../core/types.ts'

// ---------------------------------------------------------------------------
// Playbooks / pipeline
// ---------------------------------------------------------------------------

export function playbookFor(state: OrchestratorState, run: Run): PlaybookSummary {
  const known = state.playbooks.find(playbook => playbook.id === run.playbookId)
  if (known) return known
  const stages: string[] = []
  for (const task of run.tasks) {
    if (!stages.includes(task.stage)) stages.push(task.stage)
  }
  return {
    id: run.playbookId,
    title: run.playbookId,
    description: '',
    whenToUse: '',
    stages,
    reviewDepth: run.routing.reviewDepth,
    finalReviewRequired: run.finalReview.required,
  }
}

export type StageState = 'done' | 'active' | 'attention' | 'changes' | 'pending'

export interface PipelineStage {
  key: string
  kind: 'stage' | 'final'
  state: StageState
  done: number
  total: number
  rawStage?: string
}

function stageState(tasks: readonly Task[]): StageState {
  if (tasks.length === 0) return 'pending'
  if (tasks.some(task => task.status === 'blocked' || task.status === 'failed')) return 'attention'
  if (tasks.some(task => task.status === 'changes_requested')) return 'changes'
  if (tasks.some(task => task.status === 'in_progress' || task.status === 'in_review')) return 'active'
  if (tasks.every(task => task.status === 'done')) return 'done'
  return 'pending'
}

const OUTCOME_STATES: Record<GateOutcome, StageState> = {
  pass: 'done',
  revise: 'changes',
  reject: 'attention',
  escalate: 'attention',
}

function finalStageState(run: Run): StageState {
  if (run.status === 'completed') return 'done'
  if (run.status === 'failed' || run.status === 'needs_human') return 'attention'
  if (finalGatePhase(run) !== 'idle') return 'active'
  const outcome = finalGateOutcome(run)
  return outcome === undefined ? 'pending' : OUTCOME_STATES[outcome]
}

/**
 * Ordered pipeline stages from the playbook definition, enriched with task
 * stages that are not declared there. Always ends with the final gate.
 */
export function buildPipeline(state: OrchestratorState, run: Run): PipelineStage[] {
  const playbook = playbookFor(state, run)
  // Keep declared playbook order, but only show stages this run actually has
  // tasks for (a sparse plan should not render empty "no tasks" chips); task
  // stages not declared by the playbook are appended.
  const stages: string[] = playbook.stages.filter(stage => run.tasks.some(task => task.stage === stage))
  for (const task of run.tasks) {
    if (!stages.includes(task.stage)) stages.push(task.stage)
  }
  const result: PipelineStage[] = stages.map(stage => {
    const tasks = run.tasks.filter(task => task.stage === stage)
    const done = tasks.filter(task => task.status === 'done').length
    return {
      key: stage,
      kind: 'stage',
      state: stageState(tasks),
      done,
      total: tasks.filter(task => task.status !== 'cancelled').length,
      rawStage: stage,
    }
  })
  result.push({ key: 'final-gate', kind: 'final', state: finalStageState(run), done: 0, total: 0 })
  return result
}

export function finalGateOutcome(run: Run): GateOutcome | undefined {
  return run.finalReviewDecision?.outcome ?? run.finalReviewRecord?.verdict
}

export function finalGateState(run: Run): StageState {
  return finalStageState(run)
}

/** Reason recorded by the latest human final-acceptance override (if any). */
export function manualFinalAcceptance(run: Run): string | undefined {
  const events = run.events ?? []
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type !== 'run.manual_accept') continue
    const reason = event.data?.['reason']
    return typeof reason === 'string' && reason !== '' ? reason : event.message
  }
  return undefined
}

/** Summary key for the small-PR human gate; undefined when the run has no PR delivery state to show. */
function humanGateSummaryKey(run: Run): StringKey | undefined {
  const delivery = run.delivery
  if (delivery === undefined || delivery.prs.length === 0) return undefined
  // A failed auto-merge (human gate off) also lands in needs_human + merge_failed and is recovered via approve_merge.
  const awaitingHuman = humanGatePending(run) || delivery.humanGateStatus === 'merge_failed'
  if (run.status === 'needs_human' && awaitingHuman) {
    return delivery.humanGateStatus === 'merge_failed' ? 'run.humanGateMergeFailed' : 'run.humanGatePending'
  }
  if (run.status !== 'completed') return undefined
  if (delivery.humanGateStatus === 'approved') return 'run.humanGateApproved'
  if (delivery.humanGateStatus === 'auto_approved') return 'run.humanGateAutoApproved'
  return undefined
}

function activeGateKey(run: Run): StringKey | undefined {
  const phase = finalGatePhase(run)
  if (phase === 'running') return 'run.finalGateRunning'
  return phase === 'preparing' ? 'run.finalGatePreparing' : undefined
}

export function finalGateSummaryKey(run: Run): StringKey {
  if (manualFinalAcceptance(run) !== undefined) return 'run.finalGateManual'
  const activeKey = activeGateKey(run)
  if (activeKey !== undefined) return activeKey
  const humanGateKey = humanGateSummaryKey(run)
  if (humanGateKey !== undefined) return humanGateKey
  const outcome = finalGateOutcome(run)
  switch (outcome) {
    case 'pass': return 'run.finalGatePass'
    case 'revise': return 'run.finalGateRevise'
    case 'reject': return 'run.finalGateReject'
    case 'escalate': return 'run.finalGateEscalate'
    default: return run.status === 'completed' ? 'run.finalGatePass' : run.status === 'needs_human' ? 'run.finalGateHumanDecision' : 'run.finalGatePending'
  }
}

