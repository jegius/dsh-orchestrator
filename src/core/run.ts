/** Durable run state machine: task lifecycle, mandatory review gate, budgets, recovery. */
import type {
  Artifact,
  GateDecision,
  Playbook,
  Review,
  ReviewLimits,
  Run,
  RunEvent,
  RunId,
  RunMode,
  RoutingDecision,
  Task,
  TaskId,
  TaskSeed,
} from './types.ts'
import { validateTaskDag } from './playbooks.ts'
import { depsSatisfied } from './deps.ts'
import { buildRevisionFeedback, evaluateFinalGate, evaluateGate, type GateOptions } from './review.ts'
import { deferTaskForFollowUps } from './review-defer.ts'

export interface CreateRunInput {
  id: RunId
  request: string
  cwd?: string
  mode: RunMode
  demo: boolean
  playbook: Playbook
  routing: RoutingDecision
  tasks: TaskSeed[]
  limits: ReviewLimits
  now?: string
}
export interface AppendEventExtra {
  taskId?: TaskId
  data?: Record<string, unknown>
  at?: string
}
function nowOr(now?: string): string {
  return now ?? new Date().toISOString()
}
function isActiveStatus(status: Run['status']): boolean {
  return status === 'planning' || status === 'running'
}
function isTerminalStatus(status: Run['status']): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled' || status === 'needs_human'
}
function syncCounters(run: Run): void {
  run.counters.tasksTotal = run.tasks.length
  run.counters.tasksDone = run.tasks.filter(task => task.status === 'done').length
}
/** Append an audit event and bump the snapshot revision. */
export function appendEvent(run: Run, type: RunEvent['type'], message: string, extra: AppendEventExtra = {}): RunEvent {
  const at = extra.at ?? nowOr()
  const event: RunEvent = {
    seq: (run.eventSeq ?? 0) + 1,
    runId: run.id,
    at,
    type,
    message,
    ...(extra.taskId !== undefined ? { taskId: extra.taskId } : {}),
    ...(extra.data !== undefined ? { data: extra.data } : {}),
  }
  run.eventSeq = event.seq
  run.events.push(event)
  if (run.events.length > 1000) run.events.splice(0, run.events.length - 1000)
  run.updatedAt = at
  run.revision = (run.revision ?? 0) + 1
  return event
}

/** Build a run and its DAG. Every task is forced through a review gate. */
export function createRun(input: CreateRunInput): Run {
  const now = nowOr(input.now)
  if (!input.request || input.request.trim() === '') throw new Error('createRun: request must not be empty')
  if (!input.playbook) throw new Error('createRun: playbook is required')
  if (!input.routing?.playbookId) throw new Error('createRun: routing decision is required')
  if (input.tasks.length > input.limits.maxTasksPerRun) {
    throw new Error('createRun: plan has ' + input.tasks.length + ' tasks, above maxTasksPerRun=' + input.limits.maxTasksPerRun)
  }
  const dagErrors = validateTaskDag(input.tasks)
  if (dagErrors.length > 0) throw new Error('createRun: invalid task DAG: ' + dagErrors.join('; '))

  const idByKey = new Map<string, TaskId>()
  input.tasks.forEach((seed, index) => idByKey.set(seed.key, 't' + (index + 1)))
  const tasks: Task[] = input.tasks.map(seed => {
    const id = idByKey.get(seed.key)!
    const dependsOn = seed.dependsOnKeys.map(key => {
      const dep = idByKey.get(key)
      if (!dep) throw new Error('createRun: unknown dependency key ' + key + ' for ' + seed.key)
      return dep
    })
    return {
      id,
      runId: input.id,
      key: seed.key,
      title: seed.title,
      description: seed.description,
      roleId: seed.roleId,
      stage: seed.stage,
      status: dependsOn.length === 0 ? 'ready' : 'backlog',
      dependsOn,
      skillIds: [...seed.skillIds],
      acceptanceCriteria: [...seed.acceptanceCriteria],
      writeScopes: [...seed.writeScopes],
      // The mandatory gate is a hard invariant: no task may opt out of review.
      review: { ...seed.review, required: true, skillIds: [...seed.review.skillIds] },
      ...(seed.verification !== undefined ? { verification: { ...seed.verification, commands: seed.verification.commands.map(command => ({ ...command })) } } : {}),
      ...(seed.producesCode !== undefined ? { producesCode: seed.producesCode } : {}),
      attempts: 0,
      reviewRound: 0,
      reviews: [],
      createdAt: now,
      updatedAt: now,
    } satisfies Task
  })
  const finalReview = {
    ...input.playbook.finalReview,
    skillIds: [...input.playbook.finalReview.skillIds],
  }
  const run: Run = {
    id: input.id,
    request: input.request,
    ...(input.cwd !== undefined ? { cwd: input.cwd } : {}),
    mode: input.mode,
    demo: input.demo,
    status: 'running',
    playbookId: input.playbook.id,
    routing: input.routing,
    tasks,
    finalReview,
    counters: {
      revisions: 0,
      tasksTotal: tasks.length,
      tasksDone: 0,
    },
    limits: { ...input.limits },
    createdAt: now,
    updatedAt: now,
    startedAt: now,
    revision: 0,
    eventSeq: 0,
    events: [],
  }
  appendEvent(run, 'run.created', 'Run created for playbook ' + input.playbook.id + ' with ' + tasks.length + ' task(s)', {
    at: now,
    data: { request: input.request.slice(0, 2000), playbookId: input.playbook.id, taskCount: tasks.length, mode: input.mode },
  })
  return run
}

/** Promote backlog tasks whose dependencies are all done. */
export function promoteReadyTasks(run: Run, now?: string): Task[] {
  if (!isActiveStatus(run.status)) return []
  const at = nowOr(now)
  const promoted: Task[] = []
  for (const task of run.tasks) {
    if (task.status !== 'backlog') continue
    if (!depsSatisfied(run, task)) continue
    task.status = 'ready'
    task.updatedAt = at
    promoted.push(task)
  }
  if (promoted.length > 0) {
    run.updatedAt = at
    run.revision = (run.revision ?? 0) + 1
  }
  return promoted
}

/** Claim a ready (or changes-requested) task for an expert attempt. */
export function beginTask(run: Run, taskId: TaskId, now?: string): Task {
  if (!isActiveStatus(run.status)) throw new Error('beginTask: run is not active (' + run.status + ')')
  const at = nowOr(now)
  const task = run.tasks.find(candidate => candidate.id === taskId)
  if (!task) throw new Error('beginTask: unknown task ' + taskId)
  if (task.status !== 'ready' && task.status !== 'changes_requested') throw new Error('beginTask: task ' + task.key + ' is ' + task.status + ', not runnable')
  if (!depsSatisfied(run, task)) throw new Error('beginTask: dependencies of ' + task.key + ' are not ready')
  task.status = 'in_progress'
  task.attempts += 1
  task.startedAt = at
  task.updatedAt = at
  task.blockedReason = undefined
  task.error = undefined
  task.finishedAt = undefined
  run.updatedAt = at
  run.revision = (run.revision ?? 0) + 1
  return task
}

/** Attach an expert artifact and move the task into review. */
export function submitArtifact(run: Run, taskId: TaskId, artifact: Artifact, now?: string): Task {
  const at = nowOr(now)
  const task = run.tasks.find(candidate => candidate.id === taskId)
  if (!task) throw new Error('submitArtifact: unknown task ' + taskId)
  if (task.status !== 'in_progress' && task.status !== 'changes_requested') {
    throw new Error('submitArtifact: task ' + task.key + ' is ' + task.status + ', not in progress')
  }
  task.artifact = artifact
  task.status = 'in_review'
  task.revisionFeedback = undefined
  task.guardRedirects = 0; task.guardSignatures = []; task.artifactRejects = 0; if (/^\[(?:guard-redirect|artifact-rejected)\]/.test(task.retryContext ?? '')) task.retryContext = undefined
  task.updatedAt = at
  if (task.startedAt === undefined) task.startedAt = at
  run.updatedAt = at
  run.revision = (run.revision ?? 0) + 1
  return task
}

/**
 * Record a review and apply the mandatory gate. The engine, not the reviewer,
 * decides whether the task passes, goes back for revision, or escalates.
 */
export function recordReview(run: Run, taskId: TaskId, review: Review, options?: GateOptions, now?: string): GateDecision {
  const at = nowOr(now ?? options?.now)
  const task = run.tasks.find(candidate => candidate.id === taskId)
  if (!task) throw new Error('recordReview: unknown task ' + taskId)
  if (task.status !== 'in_review' && task.status !== 'changes_requested' && task.status !== 'blocked') {
    throw new Error('recordReview: task ' + task.key + ' is ' + task.status + ', not awaiting review')
  }
  const round = Math.max(1, review.round || task.reviews.length + 1)
  const normalized: Review = {
    ...review,
    taskId,
    round,
    id: review.id || ('rev-' + taskId + '-r' + round),
    createdAt: review.createdAt || at,
  }
  const revisionsUsed = options?.revisionsUsed ?? task.revisionsUsed ?? task.reviews.filter(prior => prior.verdict !== 'pass').length
  const decision = evaluateGate(normalized, task, run.limits, {
    ...options,
    revisionsUsed,
    runRevisionsUsed: options?.runRevisionsUsed ?? run.counters.revisions,
  })
  task.reviews.push(normalized)
  task.reviewRound = Math.max(task.reviewRound, round)
  task.latestReviewId = normalized.id
  task.updatedAt = at
  run.updatedAt = at
  run.revision = (run.revision ?? 0) + 1

  const deferred = deferTaskForFollowUps({ run, task, review: normalized, followUpDependencies: options?.followUpDependencies, decision, revisionsUsed })
  if (deferred !== undefined) return deferred

  if (decision.outcome === 'pass') {
    task.status = 'done'
    task.finishedAt = at
    task.blockedReason = undefined
    task.error = undefined
    task.revisionFeedback = undefined
    syncCounters(run)
    promoteReadyTasks(run, at)
  } else if (decision.outcome === 'revise') {
    task.status = 'changes_requested'
    task.revisionsUsed = revisionsUsed + 1
    task.revisionFeedback = buildRevisionFeedback(normalized, task)
    task.blockedReason = undefined
    task.error = undefined
    task.finishedAt = undefined
    run.counters.revisions += 1
  } else {
    task.status = decision.nextStatus ?? 'blocked'
    task.blockedReason = decision.reasons.join('; ')
    task.error = decision.reasons.join('; ')
    task.revisionFeedback = buildRevisionFeedback(normalized, task)
    task.finishedAt = at
    syncCounters(run)
  }
  return decision
}
/** Final delivery gate; a run can never complete without a passing final review when required. */
export function recordFinalReview(run: Run, review: Review, now?: string): GateDecision {
  const at = nowOr(now)
  const decision = evaluateFinalGate(review, run)
  run.finalReviewRecord = review
  run.finalReviewDecision = decision
  run.updatedAt = at
  run.revision = (run.revision ?? 0) + 1
  if (decision.outcome === 'pass') {
    run.status = 'completed'
    run.statusReason = undefined
    run.finishedAt = at
    run.artifact = run.artifact ?? finalizeArtifact(run)
  } else {
    run.status = 'needs_human'
    run.statusReason = 'Final gate did not pass: ' + decision.reasons.join('; ')
    run.finishedAt = at
  }
  syncCounters(run)
  return decision
}

/** Tasks the driver may claim now (run active; ready/changes-requested; deps done). */
export function findRunnableTasks(run: Run): Task[] {
  if (!isActiveStatus(run.status)) return []
  return run.tasks.filter(task => (task.status === 'ready' || task.status === 'changes_requested') && depsSatisfied(run, task))
}

export function allTasksDone(run: Run): boolean {
  return run.tasks.length > 0 && run.tasks.every(task => task.status === 'done')
}

export function cancelRun(run: Run, reason = 'Cancelled by user.', now?: string): Run {
  const at = nowOr(now)
  const wasTerminal = isTerminalStatus(run.status)
  if (run.status !== 'completed' && run.status !== 'failed' && run.status !== 'cancelled') {
    run.status = 'cancelled'
    run.finishedAt = at
    run.statusReason = reason
    for (const task of run.tasks) {
      if (task.status !== 'done' && task.status !== 'failed' && task.status !== 'cancelled') {
        task.status = 'cancelled'
        task.updatedAt = at
      }
    }
    run.updatedAt = at
    run.revision = (run.revision ?? 0) + 1
  } else if (!wasTerminal) {
    run.statusReason = reason
  }
  syncCounters(run)
  return run
}

export function failRun(run: Run, reason: string, now?: string): Run {
  const at = nowOr(now)
  if (run.status === 'cancelled' || run.status === 'completed') return run
  run.status = 'failed'
  run.statusReason = reason
  run.finishedAt = at
  for (const task of run.tasks) {
    if (task.status === 'in_progress' || task.status === 'in_review') {
      task.status = 'failed'
      task.error = reason
      task.updatedAt = at
    }
  }
  run.updatedAt = at
  run.revision = (run.revision ?? 0) + 1
  syncCounters(run)
  return run
}
export function retryTask(run: Run, taskId: TaskId, now?: string): Task {
  const at = nowOr(now)
  const task = run.tasks.find(candidate => candidate.id === taskId)
  if (!task) throw new Error('retryTask: unknown task ' + taskId)
  if (task.status === 'done') throw new Error('retryTask: task ' + task.key + ' is already done')
  if (task.blockedReason?.startsWith('Execution failed: stalled:')) task.forceFallbackModel = true
  task.status = 'ready'
  task.blockedReason = undefined
  task.error = undefined
  task.finishedAt = undefined
  task.revisionsUsed = 0
  task.updatedAt = at
  if (run.status === 'needs_human') {
    run.status = 'running'
    run.statusReason = undefined
    run.finishedAt = undefined
  }
  run.updatedAt = at
  run.revision = (run.revision ?? 0) + 1
  return task
}
export function markTaskBlocked(run: Run, taskId: TaskId, reason: string, now?: string): Task {
  const at = nowOr(now)
  const task = run.tasks.find(candidate => candidate.id === taskId)
  if (!task) throw new Error('markTaskBlocked: unknown task ' + taskId)
  task.status = 'blocked'
  task.blockedReason = reason
  task.error = reason
  task.updatedAt = at
  task.finishedAt = at
  run.updatedAt = at
  run.revision = (run.revision ?? 0) + 1
  return task
}

export function markTaskFailed(run: Run, taskId: TaskId, error: string, now?: string): Task {
  const at = nowOr(now)
  const task = run.tasks.find(candidate => candidate.id === taskId)
  if (!task) throw new Error('markTaskFailed: unknown task ' + taskId)
  task.status = 'failed'
  task.error = error
  task.updatedAt = at
  task.finishedAt = at
  run.updatedAt = at
  run.revision = (run.revision ?? 0) + 1
  return task
}

/** Synthetic owner override: recorded explicitly as source 'manual', never as a reviewer pass. */
export function manualAcceptTask(run: Run, taskId: TaskId, reason: string, now?: string): GateDecision {
  const at = nowOr(now)
  const task = run.tasks.find(candidate => candidate.id === taskId)
  if (!task) throw new Error('manualAcceptTask: unknown task ' + taskId)
  if (!reason || reason.trim() === '') throw new Error('manualAcceptTask: reason is required')
  const review: Review = {
    id: 'manual-' + taskId + '-' + (task.reviews.length + 1),
    taskId,
    round: task.reviews.length + 1,
    reviewerRoleId: 'owner',
    reviewerModel: 'human',
    verdict: 'pass',
    summary: 'Manual acceptance by owner: ' + reason.trim().slice(0, 500),
    findings: [],
    checks: [{ name: 'manual-acceptance', status: 'passed', required: false, evidence: reason.trim() }],
    criteria: task.acceptanceCriteria.map(criterion => ({ criterion, status: 'met' as const, evidence: 'Accepted manually by owner: ' + reason.trim() })),
    confidence: 1,
    source: 'manual',
    createdAt: at,
  }
  return recordReview(run, taskId, review, { maxRevisions: 0, manual: true }, at)
}

/** Mark an interrupted run as needing human attention; never silently resume or pass it. */
export function recoverInterruptedRun(run: Run, now?: string): Run {
  const at = nowOr(now)
  const active = isActiveStatus(run.status)
  const pending = run.tasks.some(task => task.status === 'in_progress' || task.status === 'in_review')
  if (!active && !pending) return run
  if (run.status !== 'cancelled' && run.status !== 'completed' && run.status !== 'failed') {
    run.status = 'needs_human'
    run.statusReason = 'Run was interrupted by a host restart or unload; unresolved work is blocked for human review.'
    run.finishedAt = at
  }
  for (const task of run.tasks) {
    if (task.status === 'in_progress' || task.status === 'in_review') {
      task.status = 'blocked'
      task.blockedReason = 'Interrupted by host restart or unload.'
      task.error = task.blockedReason
      task.updatedAt = at
      task.finishedAt = at
    }
  }
  run.updatedAt = at
  run.revision = (run.revision ?? 0) + 1
  appendEvent(run, 'run.recovered', run.statusReason ?? 'Run recovered after interruption', { at })
  syncCounters(run)
  return run
}

/** Aggregate a completed run's task artifacts into one delivery artifact. */
export function finalizeArtifact(run: Run): Artifact {
  const done = run.tasks.filter(task => task.status === 'done')
  const files = [...new Set(run.tasks.flatMap(task => task.artifact?.files ?? []))]
  const links = [...new Set(run.tasks.flatMap(task => task.artifact?.links ?? []))]
  const evidence = run.tasks.flatMap(task => task.artifact?.evidence ?? [])
  const summary = (run.finalReviewRecord?.verdict === 'pass'
    ? run.finalReviewRecord.summary
    : 'Run ' + run.id + ': ' + done.length + '/' + run.tasks.length + ' tasks done.') + ' [' + done.length + '/' + run.tasks.length + ' tasks]'
  return {
    summary,
    content: run.tasks.map(task => '# ' + task.title + '\n' + (task.artifact?.summary ?? '(no artifact)')).join('\n\n'),
    ...(files.length > 0 ? { files } : {}),
    ...(links.length > 0 ? { links } : {}),
    ...(evidence.length > 0 ? { evidence } : {}),
    ...(run.demo ? { demo: true } : {}),
  }
}

export function isActiveRun(run: Pick<Run, 'status'>): boolean {
  return isActiveStatus(run.status)
}