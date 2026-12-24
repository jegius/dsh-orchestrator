/** Apply expert follow-up requests (Jev routes create/skip + owner) and teamlead follow-up tasks after a task passes. */
import { appendFollowUpTasks } from '../core/task-additions.ts'
import { MAX_EXPERT_FOLLOWUPS_PER_RUN, planFollowUpRequests, type FollowUpProposal, type FollowUpTaskItem } from '../core/followup-requests.ts'
import { buildFollowUpTaskItem, duplicateForOwner } from '../core/followup-owners.ts'
import { buildFollowUpJevPayload, routeFollowUpAnswers, type FollowUpRouteResult } from '../core/followup-jev.ts'
import { applyLeadFollowUps, type LeadFollowUpDeps } from './lead-additions.ts'
import { isLeadTriageTask } from '../core/lead-triage.ts'
import { finalizeLeadTriage, sanitizeTriageFollowUps } from './lead-triage.ts'
import type { JevClient } from './jev-client.ts'
import type { Run, Task } from '../core/types.ts'

export interface TaskFollowUpDeps extends LeadFollowUpDeps {
  jev?: JevClient | undefined
}

const AUTHOR_STAGES = new Set(['analysis', 'architecture', 'implementation', 'fix', 'rootcause', 'testing', 'regression', 'reproduce'])

interface RoutedItems {
  items: { item: FollowUpTaskItem; routedBy: 'jev' | 'heuristic'; kind: string }[]
  changed: boolean
}

function addedFollowUps(run: Run): number {
  return run.events.filter(event => event.type === 'task.added' && event.data?.['followup'] === true).length
}

function emitSkipped(deps: TaskFollowUpDeps, title: string, kind: string, reason: string): void {
  deps.emit('task.followup_skipped', 'Follow-up skipped (' + kind + '): ' + title + ' — ' + reason, deps.task.id, {
    from: deps.task.key, followup: true, skipped: true, kind, title, reason,
  })
}

function emitRejected(deps: TaskFollowUpDeps, errors: readonly string[]): void {
  deps.emit('task.add_rejected', 'Follow-up requests from ' + deps.task.key + ' rejected: ' + errors.slice(0, 4).join('; '), deps.task.id, {
    from: deps.task.key, followup: true, errors: [...errors],
  })
}

async function routeProposals(deps: TaskFollowUpDeps, proposals: readonly FollowUpProposal[]): Promise<{ routed: FollowUpRouteResult; error?: string }> {
  if (deps.jev === undefined) return { routed: routeFollowUpAnswers(undefined, proposals) }
  const attempt = await deps.jev.decidePayload(buildFollowUpJevPayload(deps.run, deps.task, proposals))
  const routed = routeFollowUpAnswers(attempt.ok ? attempt.answers : undefined, proposals)
  return { routed, ...(attempt.ok ? {} : { error: attempt.error ?? 'jev-unavailable' }) }
}

function linkLeadReview(run: Run, added: readonly Task[]): void {
  const lead = run.tasks.find(task => task.key === 'lead-review' && (task.status === 'backlog' || task.status === 'ready'))
  if (lead === undefined) return
  for (const task of added) {
    if (task.id !== lead.id && !lead.dependsOn.includes(task.id)) lead.dependsOn.push(task.id)
  }
}

function collectItems(deps: TaskFollowUpDeps, proposals: readonly FollowUpProposal[], routed: FollowUpRouteResult): RoutedItems {
  const byIndex = new Map(proposals.map(proposal => [proposal.index, proposal]))
  const usedKeys = new Set(deps.run.tasks.map(task => task.key))
  const items: RoutedItems['items'] = []
  let changed = false
  for (const decision of routed.decisions) {
    const proposal = byIndex.get(decision.index)
    if (proposal === undefined) continue
    if (!decision.create) {
      emitSkipped(deps, proposal.request.title, proposal.request.kind, decision.reason ?? 'Jev chose skip')
      changed = true
      continue
    }
    const duplicate = duplicateForOwner(deps.run, proposal.request, decision.owner, deps.task.id)
    if (duplicate !== undefined) {
      emitSkipped(deps, proposal.request.title, proposal.request.kind, 'already covered by open task ' + duplicate)
      changed = true
      continue
    }
    const item = buildFollowUpTaskItem({ run: deps.run, sourceTask: deps.task, proposal, owner: decision.owner, routedBy: decision.routedBy, usedKeys })
    usedKeys.add(item.key)
    items.push({ item, routedBy: decision.routedBy, kind: proposal.request.kind })
    changed = true
  }
  return { items, changed }
}

function emitAdded(deps: TaskFollowUpDeps, added: readonly Task[], routedBy: ReadonlyMap<string, 'jev' | 'heuristic'>, kindByKey: ReadonlyMap<string, string>): void {
  for (const task of added) {
    const routed = routedBy.get(task.key) ?? 'heuristic'
    const kind = kindByKey.get(task.key) ?? task.stage
    const mode = routed === 'jev' ? 'Jev' : 'heuristic'
    deps.emit('task.added', 'Follow-up (' + mode + '): ' + deps.task.key + ' (' + deps.task.roleId + ') requested ' + kind + ' → ' + task.roleId + ' task ' + task.key + ' (' + task.stage + '): ' + task.title, task.id, {
      from: deps.task.key, followup: true, requestedBy: deps.task.key, requestedRoleId: deps.task.roleId, kind, roleId: task.roleId, stage: task.stage, routedBy: routed, dependsOn: task.dependsOn,
    })
  }
}

function prepareProposals(deps: TaskFollowUpDeps, planned: ReturnType<typeof planFollowUpRequests>): { proposals: FollowUpProposal[]; changed: boolean } {
  let changed = planned.duplicates.length > 0
  for (const duplicate of planned.duplicates) emitSkipped(deps, duplicate.title, duplicate.kind, 'already covered by open task ' + duplicate.duplicateOf)
  const remaining = Math.max(0, MAX_EXPERT_FOLLOWUPS_PER_RUN - addedFollowUps(deps.run))
  const proposals = planned.proposals.slice(0, remaining)
  for (const excess of planned.proposals.slice(remaining)) {
    emitSkipped(deps, excess.request.title, excess.request.kind, 'follow-up limit ' + String(MAX_EXPERT_FOLLOWUPS_PER_RUN) + ' per run reached')
    changed = true
  }
  return { proposals, changed }
}

async function finishItems(deps: TaskFollowUpDeps, collected: RoutedItems): Promise<boolean> {
  if (collected.items.length === 0) {
    if (collected.changed) await deps.persist()
    return collected.changed
  }
  const block = '```json\n' + JSON.stringify({ followUpTasks: collected.items.map(entry => entry.item) }) + '\n```'
  const outcome = appendFollowUpTasks(deps.run, deps.roles, block, deps.now)
  if (outcome.errors.length > 0) { emitRejected(deps, outcome.errors); await deps.persist(); return true }
  linkLeadReview(deps.run, outcome.added)
  const routedBy = new Map(collected.items.map(entry => [entry.item.key, entry.routedBy]))
  const kindByKey = new Map(collected.items.map(entry => [entry.item.key, entry.kind]))
  emitAdded(deps, outcome.added, routedBy, kindByKey)
  await deps.persist()
  return true
}

function emitRouteFallback(deps: TaskFollowUpDeps, error: string): void {
  deps.emit('task.followup_route_fallback', 'Jev follow-up routing unavailable (' + error + '); heuristic routing used for ' + deps.task.key, deps.task.id, { from: deps.task.key, error })
}

async function applyPlannedFollowUps(deps: TaskFollowUpDeps, planned: ReturnType<typeof planFollowUpRequests>): Promise<boolean> {
  const prepared = prepareProposals(deps, planned)
  if (prepared.proposals.length === 0) {
    if (prepared.changed) await deps.persist()
    return prepared.changed
  }
  const routed = await routeProposals(deps, prepared.proposals)
  const fallback = routed.error !== undefined && routed.error !== 'jev-disabled'
  if (fallback) emitRouteFallback(deps, routed.error ?? 'jev-unavailable')
  const collected = collectItems(deps, prepared.proposals, routed.routed)
  collected.changed = collected.changed || prepared.changed || fallback
  const applied = await finishItems(deps, collected)
  return applied || collected.changed
}

async function applyExpertFollowUps(deps: TaskFollowUpDeps): Promise<boolean> {
  if (deps.task.roleId === 'teamlead' || !AUTHOR_STAGES.has(deps.task.stage)) return false
  const content = deps.task.artifact?.content ?? ''
  if (content === '') return false
  const planned = planFollowUpRequests(deps.run, deps.roles, content, deps.task)
  if (!planned.present) return false
  if (planned.errors.length > 0) { emitRejected(deps, planned.errors); await deps.persist(); return true }
  return applyPlannedFollowUps(deps, planned)
}

/** Apply follow-ups after a task passes review: teamlead followUpTasks or expert followUpRequests (Jev/heuristic). */
export async function applyTaskFollowUps(deps: TaskFollowUpDeps): Promise<boolean> {
  if (deps.task.status !== 'done') return false
  const before = new Set(deps.run.tasks.map(task => task.id))
  if (isLeadTriageTask(deps.task) && sanitizeTriageFollowUps(deps.run, deps.task)) deps.emit('task.triage_sanitized', 'Triage follow-up dependencies on the source/dependents were stripped before validation', deps.task.id)
  const applied = deps.task.roleId === 'teamlead'
    ? (deps.task.stage === 'planning' || deps.task.stage === 'lead_review' ? await applyLeadFollowUps(deps) : false)
    : await applyExpertFollowUps(deps)
  if (!isLeadTriageTask(deps.task)) return applied
  const added = deps.run.tasks.filter(task => !before.has(task.id))
  const finalized = await finalizeLeadTriage({ run: deps.run, triageTask: deps.task, added, now: deps.now, emit: deps.emit, persist: deps.persist })
  return applied || finalized
}
