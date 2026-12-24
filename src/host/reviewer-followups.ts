/** Apply reviewer-requested follow-up tasks: create dependency tasks, link the reviewed task/run, emit audit events. */
import { appendFollowUpTasks } from '../core/task-additions.ts'
import { dependencyIdsFor, planReviewerFollowUps } from '../core/reviewer-followups.ts'
import type { ReviewerFollowUp, RoleConfig, Run, Task, TaskId } from '../core/types.ts'

export interface ReviewerFollowUpDeps {
  run: Run
  roles: readonly RoleConfig[]
  reviewerRoleId: string
  requestedBy: 'reviewer' | 'final-gate'
  sourceTask?: Task | undefined
  now: string
  emit: (type: string, message: string, taskId?: TaskId, data?: Record<string, unknown>) => void
  persist: () => Promise<void>
}

export interface AppliedReviewerFollowUps {
  deferred: boolean
  keys: string[]
  ids: string[]
  created: Task[]
  errors: string[]
}

const EMPTY: AppliedReviewerFollowUps = { deferred: false, keys: [], ids: [], created: [], errors: [] }

export interface TaskReviewerFollowUpDeps {
  run: Run
  task: Task
  roles: readonly RoleConfig[]
  reviewerRoleId: string
  review: { followUpTasks?: ReviewerFollowUp[] | undefined }
  now: string
  emit: ReviewerFollowUpDeps['emit']
  persist: () => Promise<void>
}

function fromKey(deps: ReviewerFollowUpDeps): string {
  return deps.sourceTask?.key ?? 'final-gate'
}

function emitSkipped(deps: ReviewerFollowUpDeps, title: string, reason: string, extra?: Record<string, unknown>): void {
  deps.emit('task.followup_skipped', 'Reviewer follow-up skipped: ' + title + ' — ' + reason, deps.sourceTask?.id, {
    from: fromKey(deps), reviewerFollowup: true, skipped: true, title, reason, ...extra,
  })
}

function emitRejected(deps: ReviewerFollowUpDeps, errors: readonly string[]): void {
  deps.emit('task.add_rejected', 'Reviewer follow-up requests from ' + fromKey(deps) + ' rejected: ' + errors.slice(0, 4).join('; '), deps.sourceTask?.id, {
    from: fromKey(deps), reviewerFollowup: true, errors: [...errors],
  })
}

function announceCreated(deps: ReviewerFollowUpDeps, created: readonly Task[], kinds: ReadonlyMap<string, string>): void {
  for (const task of created) {
    deps.emit('task.added', 'Reviewer follow-up (' + deps.reviewerRoleId + '): ' + fromKey(deps) + ' depends on ' + task.roleId + ' task ' + task.key + ' (' + task.stage + '): ' + task.title, task.id, {
      followup: true, reviewerFollowup: true, from: fromKey(deps), requestedBy: deps.reviewerRoleId, reviewerRoleId: deps.reviewerRoleId,
      kind: kinds.get(task.key) ?? task.stage, roleId: task.roleId, stage: task.stage, dependsOn: task.dependsOn,
      dependencyOf: deps.sourceTask?.key ?? deps.run.id,
    })
  }
}

function emitPlanSkipped(deps: ReviewerFollowUpDeps, plan: ReturnType<typeof planReviewerFollowUps>): void {
  for (const skipped of plan.skipped) emitSkipped(deps, skipped.title, skipped.reason)
}

function downstreamKeys(run: Run, sourceId: string): Set<string> {
  const ids = new Set<string>([sourceId])
  let grew = true
  while (grew) {
    grew = false
    for (const candidate of run.tasks) {
      if (ids.has(candidate.id)) continue
      if (candidate.dependsOn.some(dep => ids.has(dep))) { ids.add(candidate.id); grew = true }
    }
  }
  return new Set(run.tasks.filter(task => ids.has(task.id) && task.id !== sourceId).map(task => task.key))
}

function appendPlanned(deps: ReviewerFollowUpDeps, plan: ReturnType<typeof planReviewerFollowUps>): { created: Task[]; errors: string[] } {
  if (plan.items.length === 0) return { created: [], errors: [] }
  const blocked = deps.sourceTask === undefined ? new Set<string>() : downstreamKeys(deps.run, deps.sourceTask.id)
  const items = plan.items.map(entry => ({ ...entry.item, dependsOn: entry.item.dependsOn.filter(key => !blocked.has(key)) }))
  const block = '```json\n' + JSON.stringify({ followUpTasks: items }) + '\n```'
  const outcome = appendFollowUpTasks(deps.run, deps.roles, block, { allowEmptyDependencies: true, now: deps.now })
  return { created: outcome.added, errors: outcome.errors }
}

function linkDependencies(deps: ReviewerFollowUpDeps, plan: ReturnType<typeof planReviewerFollowUps>, created: readonly Task[]): { ids: string[]; keys: string[] } {
  const idByKey = new Map(created.map(task => [task.key, task.id]))
  const sourceId = deps.sourceTask?.id
  const downstream = new Set(sourceId === undefined ? [] : deps.run.tasks.filter(task => task.id !== sourceId && task.dependsOn.includes(sourceId)).map(task => task.id))
  const ids = dependencyIdsFor(plan, idByKey, deps.run).filter(id => !downstream.has(id))
  if (deps.sourceTask !== undefined) {
    for (const id of ids) if (!deps.sourceTask.dependsOn.includes(id)) deps.sourceTask.dependsOn.push(id)
  }
  return { ids, keys: plan.dependencies }
}

function announceExisting(deps: ReviewerFollowUpDeps, plan: ReturnType<typeof planReviewerFollowUps>): void {
  for (const existing of plan.existing) emitSkipped(deps, existing.title, 'already covered by open task ' + existing.key + '; linked as dependency', { linkedExisting: existing.key })
}

/** Core applier: planner → append dependency tasks → link reviewed task → audit events. */
export async function applyReviewerFollowUps(deps: ReviewerFollowUpDeps, requests: readonly ReviewerFollowUp[]): Promise<AppliedReviewerFollowUps> {
  if (requests.length === 0) return EMPTY
  const plan = planReviewerFollowUps({ run: deps.run, roles: deps.roles, requests, sourceTask: deps.sourceTask, reviewerRoleId: deps.reviewerRoleId, requestedBy: deps.requestedBy })
  emitPlanSkipped(deps, plan)
  if (plan.errors.length > 0) {
    emitRejected(deps, plan.errors)
    await deps.persist()
    return { ...EMPTY, errors: plan.errors }
  }
  if (plan.items.length === 0 && plan.existing.length === 0) {
    if (plan.skipped.length > 0) await deps.persist()
    return EMPTY
  }
  const appended = appendPlanned(deps, plan)
  if (appended.errors.length > 0) {
    emitRejected(deps, appended.errors)
    await deps.persist()
    return { ...EMPTY, errors: appended.errors }
  }
  const linked = linkDependencies(deps, plan, appended.created)
  announceCreated(deps, appended.created, new Map(plan.items.map(entry => [entry.item.key, entry.kind])))
  announceExisting(deps, plan)
  await deps.persist()
  return { deferred: linked.ids.length > 0, keys: linked.keys, ids: linked.ids, created: appended.created, errors: [] }
}

/** Task-review entry point: reviewer follow-up tasks become dependencies of the reviewed task. */
export async function applyReviewerFollowUpsForTask(deps: TaskReviewerFollowUpDeps): Promise<AppliedReviewerFollowUps> {
  const requests = deps.review.followUpTasks ?? []
  if (requests.length === 0) return EMPTY
  return await applyReviewerFollowUps({ run: deps.run, roles: deps.roles, reviewerRoleId: deps.reviewerRoleId, requestedBy: 'reviewer', sourceTask: deps.task, now: deps.now, emit: deps.emit, persist: deps.persist }, requests)
}

/** Final-gate entry point: reviewer follow-ups reopen the run; the final gate reruns after they complete. */
export async function deferFinalForReviewerFollowUps(deps: {
  run: Run
  roles: readonly RoleConfig[]
  reviewerRoleId: string
  review: { followUpTasks?: ReviewerFollowUp[] | undefined }
  now: string
  emit: ReviewerFollowUpDeps['emit']
  persist: () => Promise<void>
}): Promise<boolean> {
  const requests = deps.review.followUpTasks ?? []
  if (requests.length === 0) return false
  const outcome = await applyReviewerFollowUps({
    run: deps.run, roles: deps.roles, reviewerRoleId: deps.reviewerRoleId, requestedBy: 'final-gate', now: deps.now, emit: deps.emit, persist: deps.persist,
  }, requests)
  if (!outcome.deferred) return false
  delete deps.run.finalReviewRecord
  delete deps.run.finalReviewDecision
  deps.run.status = 'running'
  deps.run.statusReason = undefined
  deps.run.finishedAt = undefined
  deps.emit('run.final_review_deferred', 'Final gate deferred: reviewer requested follow-up task(s) ' + outcome.keys.join(', ') + '; the run reopens and the final gate reruns after they complete', undefined, {
    keys: outcome.keys, reviewerRoleId: deps.reviewerRoleId, created: outcome.created.map(task => task.key),
  })
  await deps.persist()
  return true
}
