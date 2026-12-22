/** Guard violation redirect: instead of blocking a task, retry it with capable-subagent guidance and create/reuse a handoff task. */
import { buildGuardJevPayload, buildGuardRedirectContext, planGuardRedirect, routeGuardDecision, type GuardHandoff, type GuardHandoffInfo, type GuardRedirectDecision, type GuardRedirectPlan } from '../core/guard-redirect.ts'
import type { JevAnswers, JevRequestPayload, RoleConfig, Run, Task, TaskId } from '../core/types.ts'

export const MAX_GUARD_REDIRECTS_PER_TASK = 3
export const MAX_GUARD_REDIRECTS_PER_RUN = 6
const HANDOFF_MARKER = '[guard-handoff] target='

export interface GuardJevAdvisor {
  decidePayload(payload: JevRequestPayload): Promise<{ answers?: JevAnswers }>
}

export interface GuardRedirectDeps {
  run: Run
  task: Task
  reason: string
  roles: readonly RoleConfig[]
  now: string
  jev?: GuardJevAdvisor | undefined
  emit: (type: string, message: string, taskId?: TaskId, data?: Record<string, unknown>) => void
  persist: () => Promise<void>
}

function markerFor(target: string): string {
  return HANDOFF_MARKER + target + '\n'
}

function taskBudgetReason(task: Task): string | undefined {
  const count = task.guardRedirects ?? 0
  if (count < MAX_GUARD_REDIRECTS_PER_TASK) return undefined
  return 'Guard redirect loop protection: task ' + task.key + ' reached ' + String(count) + ' guard redirects (max ' + String(MAX_GUARD_REDIRECTS_PER_TASK) + '); stopping instead of retrying in a loop.'
}

function runBudgetReason(run: Run): string | undefined {
  const count = run.tasks.reduce((total, candidate) => total + (candidate.guardRedirects ?? 0), 0)
  if (count < MAX_GUARD_REDIRECTS_PER_RUN) return undefined
  return 'Guard redirect loop protection: run reached ' + String(count) + ' guard redirects (max ' + String(MAX_GUARD_REDIRECTS_PER_RUN) + '); stopping the redirect loop.'
}

function signatureReason(task: Task, signature: string): string | undefined {
  return (task.guardSignatures ?? []).includes(signature)
    ? 'Guard redirect loop protection: the same role boundary violation repeated after a redirect (' + signature + '); stopping the loop.'
    : undefined
}

function loopReason(deps: GuardRedirectDeps, signature: string): string | undefined {
  return taskBudgetReason(deps.task) ?? runBudgetReason(deps.run) ?? signatureReason(deps.task, signature)
}

async function blockLoop(deps: GuardRedirectDeps, reason: string): Promise<void> {
  deps.task.status = 'blocked'
  deps.task.blockedReason = reason
  deps.task.error = reason
  deps.task.updatedAt = deps.now
  deps.run.updatedAt = deps.now
  deps.emit('task.blocked', reason, deps.task.id, { guardLoop: true })
  await deps.persist()
}

function nextTaskId(run: Run): TaskId {
  let max = 0
  for (const task of run.tasks) {
    const match = /^t(\d+)$/.exec(task.id)
    if (match?.[1] !== undefined) max = Math.max(max, Number(match[1]))
  }
  return 't' + String(max + 1)
}

function handoffKey(run: Run, target: string): string {
  const base = target.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 26) || 'target'
  const taken = new Set(run.tasks.map(task => task.key))
  let key = 'handoff-' + base
  let suffix = 2
  while (taken.has(key)) {
    key = 'handoff-' + base + '-' + String(suffix)
    suffix += 1
  }
  return key.slice(0, 40).replace(/-+$/g, '')
}

function reviewFor(run: Run, stage: string): Task['review'] {
  const code = stage === 'implementation' || stage === 'fix' || stage === 'rootcause'
  const tests = stage === 'testing' || stage === 'regression' || stage === 'reproduce'
  const skillIds = code ? ['review-core', 'review-code'] : tests ? ['review-core', 'review-tests'] : ['review-core', 'review-architecture']
  return { required: true, depth: run.routing.reviewDepth ?? 'strict', reviewerRoleId: 'reviewer', skillIds, maxRevisions: run.limits.maxRevisionsPerTask }
}

function handoffTask(input: { run: Run; source: Task; handoff: GuardHandoff; message: string; now: string }): Task {
  const { run, source, handoff, message, now } = input
  const code = handoff.stage === 'implementation' || handoff.stage === 'fix'
  return {
    id: nextTaskId(run), runId: run.id, key: handoffKey(run, handoff.target),
    title: 'Guard handoff: ' + handoff.target,
    description: markerFor(handoff.target) + 'Automatic guard handoff from ' + source.key + ' (' + source.roleId + ' at ' + source.stage + '): ' + message.replace(/\s+/g, ' ').slice(0, 600) + '\n\nPerform the blocked action for ' + handoff.target + ' within your role and write scope; do not redo the source task. Report changed files and evidence.',
    roleId: handoff.roleId, stage: handoff.stage, status: 'backlog', dependsOn: [source.id],
    skillIds: [], acceptanceCriteria: [
      'Target ' + handoff.target + ' is created or updated by ' + handoff.roleId + ' within write scope ' + handoff.target,
      'Changes stay inside the handoff write scope and pass review',
      'Evidence lists the changed file(s) and checks run',
    ],
    writeScopes: [handoff.target], review: reviewFor(run, handoff.stage),
    ...(code ? { producesCode: true, verification: { commands: [], requireDiff: true } } : {}),
    attempts: 0, reviewRound: 0, reviews: [], createdAt: now, updatedAt: now,
  }
}

function ensureHandoff(deps: GuardRedirectDeps, handoff: GuardHandoff | undefined, message: string): GuardHandoffInfo | undefined {
  if (handoff === undefined) return undefined
  const marker = markerFor(handoff.target)
  const existing = deps.run.tasks.find(task => task.id !== deps.task.id && task.description.includes(marker) && task.status !== 'failed' && task.status !== 'cancelled')
  if (existing !== undefined) return { key: existing.key, roleId: existing.roleId, stage: existing.stage, target: handoff.target, reused: true }
  if (deps.task.description.includes(marker)) return undefined
  if (handoff.roleId === deps.task.roleId && handoff.stage === deps.task.stage) return undefined
  if (deps.run.tasks.length >= deps.run.limits.maxTasksPerRun) return undefined
  const created = handoffTask({ run: deps.run, source: deps.task, handoff, message, now: deps.now })
  deps.run.tasks.push(created)
  deps.run.updatedAt = deps.now
  deps.emit('task.added', 'Guard redirect: ' + deps.task.key + ' (' + deps.task.roleId + ') could not write ' + handoff.target + '; handoff task ' + created.key + ' assigned to ' + handoff.roleId + ' (' + handoff.stage + ')', created.id, {
    guardHandoff: true, from: deps.task.key, roleId: handoff.roleId, stage: handoff.stage, target: handoff.target, dependsOn: created.dependsOn,
  })
  return { key: created.key, roleId: created.roleId, stage: created.stage, target: handoff.target, reused: false }
}

async function decideWithJev(deps: GuardRedirectDeps, plan: GuardRedirectPlan): Promise<GuardRedirectDecision> {
  if (deps.jev === undefined || plan.capable.length === 0) return routeGuardDecision(undefined, plan)
  try {
    const attempt = await deps.jev.decidePayload(buildGuardJevPayload(deps.run, deps.task, plan))
    return routeGuardDecision(attempt.answers, plan)
  } catch {
    return routeGuardDecision(undefined, plan)
  }
}

function effectivePlan(plan: GuardRedirectPlan, decision: GuardRedirectDecision): GuardRedirectPlan {
  const next: GuardRedirectPlan = { ...plan, capable: decision.capable, ...(decision.action === 'handoff' && decision.handoff !== undefined ? { handoff: decision.handoff } : {}) }
  if (decision.action !== 'handoff') delete next.handoff
  return next
}

function targetNote(handoff: GuardHandoffInfo | undefined): string {
  return handoff !== undefined ? 'handoff task ' + handoff.key + ' → ' + handoff.roleId + ' (' + handoff.stage + ')' : 'retrying with capable-subagent guidance'
}

function applyRedirectState(deps: GuardRedirectDeps, message: string, plan: GuardRedirectPlan, handoff: GuardHandoffInfo | undefined): void {
  deps.task.guardRedirects = (deps.task.guardRedirects ?? 0) + 1
  deps.task.guardSignatures = [...(deps.task.guardSignatures ?? []), plan.signature]
  deps.task.status = 'ready'
  deps.task.blockedReason = undefined
  deps.task.error = undefined
  deps.task.retryContext = buildGuardRedirectContext({ message, plan, ...(handoff !== undefined ? { handoff } : {}) })
  deps.task.updatedAt = deps.now
  deps.run.updatedAt = deps.now
}

function redirectEvent(deps: GuardRedirectDeps, plan: GuardRedirectPlan, decision: GuardRedirectDecision, handoff: GuardHandoffInfo | undefined): { message: string; data: Record<string, unknown> } {
  return {
    message: 'Guard redirect: ' + deps.task.roleId + ' at ' + deps.task.stage + ' cannot ' + plan.action + ' — ' + targetNote(handoff) + ' (' + decision.routedBy + '); task retried',
    data: {
      roleId: deps.task.roleId, stage: deps.task.stage, target: plan.target ?? null, action: plan.action, capable: plan.capable,
      ...(handoff !== undefined ? { handoff } : {}), routedBy: decision.routedBy, ...(decision.reason !== undefined ? { reason: decision.reason } : {}), redirects: deps.task.guardRedirects,
    },
  }
}

async function handleRedirect(deps: GuardRedirectDeps, message: string, plan: GuardRedirectPlan): Promise<true> {
  const decision = await decideWithJev(deps, plan)
  const nextPlan = effectivePlan(plan, decision)
  const handoff = ensureHandoff(deps, decision.action === 'handoff' ? decision.handoff : undefined, message)
  applyRedirectState(deps, message, nextPlan, handoff)
  const event = redirectEvent(deps, nextPlan, decision, handoff)
  deps.emit('task.guard_redirect', event.message, deps.task.id, event.data)
  await deps.persist()
  return true
}

/** Handle a role-boundary violation without blocking: retry the task with feedback + capable subagents, and hand off file targets. */
export async function redirectGuardViolation(deps: GuardRedirectDeps): Promise<boolean> {
  if (!deps.reason.includes('role boundary violation')) return false
  if (deps.run.status !== 'running' && deps.run.status !== 'planning') return false
  const message = deps.reason.replace(/^Execution failed:\s*/, '')
  const plan = planGuardRedirect({ message, ...(deps.run.cwd !== undefined ? { cwd: deps.run.cwd } : {}), roles: deps.roles, run: deps.run, task: deps.task })
  const loop = loopReason(deps, plan.signature)
  if (loop !== undefined) { await blockLoop(deps, loop); return true }
  return await handleRedirect(deps, message, plan)
}
