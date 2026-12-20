/**
 * Simulated run progression: one state transition per poll.
 */
import type { Review, ReviewCheck, ReviewCriterion, Run, Task } from '../../src/core/types.ts'
import { check, crit, finding } from './builders.ts'
import { REVIEWER_ID, REVIEWER_MODEL, iso } from './shared.ts'
import { simulatedArtifact, simulatedFinalArtifact, simulatedFinalReview } from './simulated-artifacts.ts'

interface SimStepContext {
  run: Run
  tasks: Task[]
  nowIso: string
}

interface StepReviewResult {
  review: Review
  shouldRevise: boolean
  revisionFeedback: string
}

function createStepContext(run: Run, now: number): SimStepContext {
  return { run, tasks: run.tasks, nowIso: iso(now) }
}

function emitEvent(ctx: SimStepContext, type: string, message: string, task?: Task): void {
  ctx.run.eventSeq += 1
  ctx.run.events.push({
    seq: ctx.run.eventSeq,
    runId: ctx.run.id,
    at: ctx.nowIso,
    type,
    message,
    ...(task !== undefined ? { taskId: task.id } : {}),
  })
  ctx.run.events = ctx.run.events.slice(-80)
}

function depsDone(ctx: SimStepContext, task: Task): boolean {
  return task.dependsOn.every(id => ctx.tasks.find(candidate => candidate.id === id)?.status === 'done')
}

function startTask(ctx: SimStepContext, task: Task, rework: boolean): boolean {
  if (task.status === 'backlog' || task.status === 'ready') task.status = 'ready'
  task.status = 'in_progress'
  task.attempts += 1
  task.startedAt = ctx.nowIso
  task.updatedAt = ctx.nowIso
  emitEvent(ctx, 'task.started', task.roleId + ' started ' + task.key + ' (attempt ' + String(task.attempts) + ')' + (rework ? ' after requested changes' : ''), task)
  ctx.run.updatedAt = ctx.nowIso
  ctx.run.revision += 1
  return true
}

function startPlanning(ctx: SimStepContext): boolean {
  ctx.run.status = 'running'
  emitEvent(ctx, 'run.started', 'Run started in ' + ctx.run.mode + ' mode')
  ctx.run.updatedAt = ctx.nowIso
  ctx.run.revision += 1
  return true
}

function startNextTask(ctx: SimStepContext, maxConcurrent: number): boolean {
  const inProgressCount = ctx.tasks.filter(task => task.status === 'in_progress').length
  const startable = ctx.tasks.find(task => (task.status === 'ready' || task.status === 'backlog') && depsDone(ctx, task))
  if (startable === undefined || inProgressCount >= Math.max(1, maxConcurrent)) return false
  if (startable.status === 'backlog') startable.status = 'ready'
  return startTask(ctx, startable, false)
}

function submitWorking(ctx: SimStepContext): boolean {
  const working = ctx.tasks.find(task => task.status === 'in_progress')
  if (working === undefined) return false
  working.artifact = simulatedArtifact(working, ctx.run)
  working.status = 'in_review'
  working.reviewRound = working.reviews.length + 1
  working.updatedAt = ctx.nowIso
  emitEvent(ctx, 'task.artifact', working.key + ' submitted ' + (working.attempts > 1 ? 'a revised artifact' : 'an artifact'), working)
  ctx.run.updatedAt = ctx.nowIso
  ctx.run.revision += 1
  return true
}

function restartChanged(ctx: SimStepContext): boolean {
  const changes = ctx.tasks.find(task => task.status === 'changes_requested')
  if (changes === undefined) return false
  return startTask(ctx, changes, true)
}

function shouldReviseTask(task: Task): boolean {
  return (task.key === 'backend' || task.key === 'fix') && task.reviews.length === 0
}

function stepCriteria(task: Task, shouldRevise: boolean): ReviewCriterion[] {
  return task.acceptanceCriteria.map((criterion, index) => shouldRevise
    ? crit(criterion, index === 0 ? 'met' : 'not_met', index === 0 ? 'Verified against the contract' : 'Not verified: the empty-result path is broken')
    : crit(criterion, 'met', 'Verified on attempt ' + String(task.attempts)))
}

function stepChecks(shouldRevise: boolean): ReviewCheck[] {
  if (shouldRevise) {
    return [
      check('typecheck', 'passed', true, { evidence: 'tsc --noEmit: 0 errors', command: 'pnpm typecheck' }),
      check('tests', 'failed', true, { evidence: '1 failed: empty result set returns an empty body', command: 'pnpm test' }),
    ]
  }
  return [
    check('typecheck', 'passed', true, { evidence: 'tsc --noEmit: 0 errors', command: 'pnpm typecheck' }),
    check('tests', 'passed', true, { evidence: 'all tests passed', command: 'pnpm test' }),
    check('lint', 'skipped', false, { evidence: 'lint runs in CI', command: 'pnpm lint' }),
  ]
}

function buildStepReview(ctx: SimStepContext, task: Task): StepReviewResult {
  const round = task.reviews.length + 1
  const shouldRevise = shouldReviseTask(task)
  const firstFinding = finding({
    id: 'f-sim-' + task.key + '-' + String(round),
    severity: 'major',
    category: 'correctness',
    title: 'Empty result path is not handled',
    evidence: 'apps/api/src/export/orders.ts:88 — the header row is written only after the first row is read',
    requiredFix: 'Always write the header row, then stream zero or more rows; add an empty-result test.',
    location: 'apps/api/src/export/orders.ts:88',
  })
  const review: Review = {
    id: 'rev-sim-' + task.id + '-' + String(round),
    taskId: task.id,
    round,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: shouldRevise ? 'revise' : 'pass',
    summary: shouldRevise
      ? 'One major defect blocks the pass: the empty-result path is not handled and has no test.'
      : 'Artifact matches the contract; checks pass and every criterion is traced with evidence.',
    findings: shouldRevise ? [firstFinding] : [],
    checks: stepChecks(shouldRevise),
    criteria: stepCriteria(task, shouldRevise),
    confidence: shouldRevise ? 0.84 : 0.93,
    source: 'demo',
    createdAt: ctx.nowIso,
  }
  return { review, shouldRevise, revisionFeedback: firstFinding.requiredFix ?? firstFinding.title }
}

function applyStepReview(ctx: SimStepContext, task: Task, result: StepReviewResult): boolean {
  const { review, shouldRevise } = result
  task.reviews.push(review)
  task.latestReviewId = review.id
  task.reviewRound = review.round
  task.updatedAt = ctx.nowIso
  if (shouldRevise) {
    task.status = 'changes_requested'
    task.revisionFeedback = result.revisionFeedback
    ctx.run.counters.revisions += 1
    emitEvent(ctx, 'task.reviewed', task.key + ' returned for revision (round ' + String(review.round) + '): 1 major finding', task)
    emitEvent(ctx, 'task.revised', task.key + ' returned to ' + task.roleId + ' with required fixes', task)
  } else {
    task.status = 'done'
    task.finishedAt = ctx.nowIso
    ctx.run.counters.tasksDone = ctx.tasks.filter(candidate => candidate.status === 'done').length
    emitEvent(ctx, 'task.reviewed', task.key + ' passed review (round ' + String(review.round) + ')', task)
    emitEvent(ctx, 'task.done', task.key + ' moved to done', task)
  }
  ctx.run.updatedAt = ctx.nowIso
  ctx.run.revision += 1
  return true
}

function reviewInFlight(ctx: SimStepContext): boolean {
  const reviewing = ctx.tasks.find(task => task.status === 'in_review')
  if (reviewing === undefined) return false
  return applyStepReview(ctx, reviewing, buildStepReview(ctx, reviewing))
}

function finalizeStepRun(ctx: SimStepContext, now: number): boolean {
  if (ctx.tasks.length === 0 || !ctx.tasks.every(task => task.status === 'done') || ctx.run.finalReviewRecord !== undefined) return false
  ctx.run.finalReviewRecord = simulatedFinalReview(ctx.run, now)
  ctx.run.finalReviewDecision = {
    outcome: 'pass',
    reasons: ['All tasks passed their review gates', 'No blocking findings remain', 'Final criteria are traced with evidence'],
    blockingFindingIds: [],
  }
  ctx.run.artifact = simulatedFinalArtifact(ctx.run)
  ctx.run.status = 'completed'
  ctx.run.finishedAt = ctx.nowIso
  ctx.run.updatedAt = ctx.nowIso
  ctx.run.counters.tasksDone = ctx.tasks.length
  emitEvent(ctx, 'run.final_review_started', 'Final gate started')
  emitEvent(ctx, 'run.final_reviewed', 'Final gate passed (round 1)')
  emitEvent(ctx, 'run.completed', 'Run completed: all criteria traced, no blocking findings')
  ctx.run.revision += 1
  return true
}

/** One simulated transition per poll. Returns true when the run changed. */
export function stepSimulatedRun(run: Run, maxConcurrent: number, now: number): boolean {
  if (run.status === 'completed' || run.status === 'cancelled' || run.status === 'failed') return false
  const ctx = createStepContext(run, now)
  if (run.status === 'planning') return startPlanning(ctx)
  if (startNextTask(ctx, maxConcurrent)) return true
  if (submitWorking(ctx)) return true
  if (restartChanged(ctx)) return true
  if (reviewInFlight(ctx)) return true
  return finalizeStepRun(ctx, now)
}
