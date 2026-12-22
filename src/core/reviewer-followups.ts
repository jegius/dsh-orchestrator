/**
 * Reviewer-requested follow-up tasks: a reviewer (any reviewer role, or the final gate) can append
 * followUpTasks to the review payload when a gap belongs to another role/stage or needs its own deliverable.
 * The new tasks become DEPENDENCIES of the reviewed task (or of the final gate); the reviewed task is requeued
 * and re-run after they complete. Pure parsing/validation/planning; application in host/reviewer-followups.ts.
 */
import { batchDuplicate, buildFollowUpTaskItem, duplicateForOwner, heuristicOwnerFor, ownerOptionsFor, titlesSimilar } from './followup-owners.ts'
import { normalizeFollowUpKind, type FollowUpKind, type FollowUpProposal, type FollowUpTaskItem } from './followup-requests.ts'
import { splitScopeInput } from './write-guard.ts'
import type { ReviewerFollowUp, RoleConfig, Run, Task } from './types.ts'

export const MAX_REVIEWER_FOLLOWUPS_PER_REVIEW = 3
export const MAX_REVIEWER_FOLLOWUPS_PER_RUN = 8
const MAX_TITLE = 120
const MAX_DESCRIPTION = 3000
const MAX_REASON = 1000
const MAX_CRITERIA = 6
const MAX_CRITERION_CHARS = 500
const MAX_DEPS = 6
const OPEN_STATUSES = new Set(['backlog', 'ready', 'in_progress', 'in_review', 'changes_requested'])

export interface ReviewerFollowUpParse {
  present: boolean
  requests: ReviewerFollowUp[]
  errors: string[]
}
export interface ReviewerFollowUpPlanItem {
  item: FollowUpTaskItem
  kind: FollowUpKind
  title: string
  owner: { roleId: string; stage: string }
}
export interface ReviewerFollowUpExisting {
  id: string
  key: string
  title: string
}
export interface ReviewerFollowUpSkipped {
  title: string
  reason: string
}
export interface ReviewerFollowUpPlan {
  errors: string[]
  items: ReviewerFollowUpPlanItem[]
  existing: ReviewerFollowUpExisting[]
  skipped: ReviewerFollowUpSkipped[]
  /** Task keys (new + existing open) that the reviewed task/run must wait for. */
  dependencies: string[]
}
export interface ReviewerFollowUpPlanInput {
  run: Run
  roles: readonly RoleConfig[]
  requests: readonly ReviewerFollowUp[]
  sourceTask?: Task | undefined
  reviewerRoleId: string
  /** 'reviewer' for task review, 'final-gate' for the final delivery gate. */
  requestedBy: 'reviewer' | 'final-gate'
}
function text(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' || trimmed.length > max ? undefined : trimmed
}

function textList(value: unknown, maxItems: number, maxChars: number): string[] | undefined {
  if (!Array.isArray(value) || value.length === 0 || value.length > maxItems) return undefined
  const out: string[] = []
  for (const item of value) {
    const clean = text(item, maxChars)
    if (clean === undefined) return undefined
    out.push(clean)
  }
  return out
}

interface FieldCtx { label: string; errors: string[] }

function optionalText(item: Record<string, unknown>, ctx: FieldCtx, key: string, max: number): string | undefined {
  if (item[key] === undefined) return undefined
  const value = text(item[key], max)
  if (value === undefined) ctx.errors.push(ctx.label + ': ' + key + ' must be a non-empty string (1..' + String(max) + ' chars)')
  return value
}

function optionalScope(item: Record<string, unknown>, ctx: FieldCtx): string | undefined {
  if (item['scope'] === undefined) return undefined
  const scope = text(item['scope'], 200)
  const parts = scope === undefined ? [] : splitScopeInput([scope])
  if (scope === undefined || parts.length === 0 || parts.some(part => part.startsWith('/') || part.includes('..'))) { ctx.errors.push(ctx.label + ': scope must be a relative path inside the workspace'); return undefined }
  return scope
}

function optionalList(item: Record<string, unknown>, ctx: FieldCtx, key: string, limits: { maxItems: number; maxChars: number }): string[] | undefined {
  if (item[key] === undefined) return undefined
  const list = textList(item[key], limits.maxItems, limits.maxChars)
  if (list === undefined) ctx.errors.push(ctx.label + ': ' + key + ' must be 1..' + String(limits.maxItems) + ' non-empty strings')
  return list
}

interface OptionalFields { reason?: string; targetRoleId?: string; scope?: string; acceptanceCriteria?: string[]; dependsOn?: string[] }

function parseOptional(item: Record<string, unknown>, ctx: FieldCtx): OptionalFields {
  const reason = optionalText(item, ctx, 'reason', MAX_REASON)
  const targetRoleId = optionalText(item, ctx, 'targetRoleId', 60)
  const scope = optionalScope(item, ctx)
  const acceptanceCriteria = optionalList(item, ctx, 'acceptanceCriteria', { maxItems: MAX_CRITERIA, maxChars: MAX_CRITERION_CHARS })
  const dependsOn = optionalList(item, ctx, 'dependsOn', { maxItems: MAX_DEPS, maxChars: 60 })
  return {
    ...(reason !== undefined ? { reason } : {}),
    ...(targetRoleId !== undefined ? { targetRoleId } : {}),
    ...(scope !== undefined ? { scope } : {}),
    ...(acceptanceCriteria !== undefined ? { acceptanceCriteria } : {}),
    ...(dependsOn !== undefined ? { dependsOn } : {}),
  }
}

function parseFields(raw: unknown, index: number, errors: string[]): ReviewerFollowUp | undefined {
  const ctx: FieldCtx = { label: 'followUpTasks[' + String(index) + ']', errors }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) { errors.push(ctx.label + ' must be a JSON object'); return undefined }
  const item = raw as Record<string, unknown>
  const kind = normalizeFollowUpKind(item['kind'])
  if (kind === undefined) errors.push(ctx.label + ': kind must be one of analysis, architecture, implementation, fix, rootcause, testing, regression, reproduce')
  const title = text(item['title'], MAX_TITLE)
  if (title === undefined) errors.push(ctx.label + ': title is required (1..' + String(MAX_TITLE) + ' chars)')
  const description = text(item['description'], MAX_DESCRIPTION)
  if (description === undefined) errors.push(ctx.label + ': description is required (1..' + String(MAX_DESCRIPTION) + ' chars)')
  const optional = parseOptional(item, ctx)
  if (kind === undefined || title === undefined || description === undefined) return undefined
  return { kind, title, description, ...optional }
}

/** Validate the optional review-payload followUpTasks list (shape only; owner/deps/cycles are checked by the planner). */
export function parseReviewerFollowUps(raw: unknown): ReviewerFollowUpParse {
  if (raw === undefined) return { present: false, requests: [], errors: [] }
  if (!Array.isArray(raw)) return { present: true, requests: [], errors: ['followUpTasks must be an array'] }
  const errors: string[] = []
  if (raw.length > MAX_REVIEWER_FOLLOWUPS_PER_REVIEW) errors.push('too many follow-up tasks: ' + String(raw.length) + ' (max ' + String(MAX_REVIEWER_FOLLOWUPS_PER_REVIEW) + ' per review)')
  const requests: ReviewerFollowUp[] = []
  raw.slice(0, MAX_REVIEWER_FOLLOWUPS_PER_REVIEW).forEach((item, index) => {
    const parsed = parseFields(item, index, errors)
    if (parsed !== undefined) requests.push(parsed)
  })
  return { present: true, requests, errors }
}

/** Count reviewer-requested follow-up tasks already added to this run. */
export function countReviewerFollowUps(run: Pick<Run, 'events'>): number {
  return run.events.filter(event => event.type === 'task.added' && event.data?.['reviewerFollowup'] === true).length
}

function dependentIds(run: Run, taskId: string): Set<string> {
  const found = new Set<string>()
  let grew = true
  while (grew) {
    grew = false
    for (const task of run.tasks) {
      if (found.has(task.id)) continue
      if (task.dependsOn.some(depId => depId === taskId || found.has(depId))) { found.add(task.id); grew = true }
    }
  }
  return found
}

const FINAL_SOURCE_KEY = 'final-gate'

function finalSource(run: Run): Task {
  return {
    id: FINAL_SOURCE_KEY, runId: run.id, key: FINAL_SOURCE_KEY, title: 'Final delivery gate', description: '', roleId: 'teamlead', stage: 'lead_review',
    status: 'in_progress', dependsOn: [], skillIds: [], acceptanceCriteria: [], writeScopes: [],
    review: { required: false, depth: 'strict', reviewerRoleId: 'teamlead', skillIds: [] },
    attempts: 1, reviewRound: 0, reviews: [], createdAt: run.updatedAt, updatedAt: run.updatedAt,
  }
}

function provenanceFor(input: ReviewerFollowUpPlanInput, source: Task, owner: { roleId: string; stage: string }): string {
  const who = input.requestedBy === 'final-gate'
    ? 'reviewer ' + input.reviewerRoleId + ' at the final delivery gate'
    : 'reviewer ' + input.reviewerRoleId + ' while reviewing ' + source.key + ' (' + source.roleId + ', ' + source.stage + ')'
  return 'Requested by ' + who + ' via reviewer followUpTasks; routed by heuristic to ' + owner.roleId + ':' + owner.stage + '.'
}

interface BuildContext {
  input: ReviewerFollowUpPlanInput
  source: Task
  forbidden: ReadonlySet<string>
  usedKeys: Set<string>
  proposals: FollowUpProposal[]
  existing: ReviewerFollowUpExisting[]
  skipped: ReviewerFollowUpSkipped[]
  dependencies: string[]
  errors: string[]
}

function existingDependency(ctx: BuildContext, duplicateKey: string): void {
  const match = ctx.input.run.tasks.find(task => task.key === duplicateKey)
  if (match === undefined) { ctx.skipped.push({ title: duplicateKey, reason: 'duplicate reference missing' }); return }
  if (match.status === 'done') {
    ctx.skipped.push({ title: match.title, reason: 'already covered by done task ' + match.key })
    return
  }
  if (!OPEN_STATUSES.has(match.status)) {
    ctx.skipped.push({ title: match.title, reason: 'duplicate task ' + match.key + ' is ' + match.status + '; not linked' })
    return
  }
  if (!ctx.existing.some(item => item.id === match.id)) ctx.existing.push({ id: match.id, key: match.key, title: match.title })
  if (!ctx.dependencies.includes(match.key)) ctx.dependencies.push(match.key)
  ctx.skipped.push({ title: match.title, reason: 'already covered by open task ' + match.key + '; linked as dependency' })
}

function requestDeps(ctx: BuildContext, label: string, request: ReviewerFollowUp): string[] | undefined {
  const keys: string[] = []
  for (const key of request.dependsOn ?? []) {
    const dep = ctx.input.run.tasks.find(task => task.key === key)
    if (dep === undefined) { ctx.errors.push(label + ': dependsOn key "' + key + '" is not an existing task'); return undefined }
    if (ctx.forbidden.has(dep.id)) { ctx.errors.push(label + ': dependsOn key "' + key + '" would create a dependency cycle with the reviewed task'); return undefined }
    keys.push(key)
  }
  return keys
}

function upstreamKeys(ctx: BuildContext): string[] {
  if (ctx.input.sourceTask === undefined) return []
  return ctx.input.sourceTask.dependsOn
    .filter(depId => !ctx.forbidden.has(depId))
    .map(depId => ctx.input.run.tasks.find(task => task.id === depId)?.key)
    .filter((key): key is string => key !== undefined)
}

function ownerFor(ctx: BuildContext, label: string, request: ReviewerFollowUp): { roleId: string; stage: string } | undefined {
  const options = ownerOptionsFor(request.kind, request, ctx.input.run, ctx.source).filter(option => ctx.input.roles.some(role => role.id === option.roleId && role.enabled))
  if (options.length === 0) { ctx.errors.push(label + ': no enabled role can own a ' + request.kind + ' task'); return undefined }
  if (request.targetRoleId !== undefined && !options.some(option => option.roleId === request.targetRoleId)) {
    ctx.errors.push(label + ': targetRoleId ' + request.targetRoleId + ' cannot own a ' + request.kind + ' task'); return undefined
  }
  return heuristicOwnerFor(request, options, ctx.source.roleId === FINAL_SOURCE_KEY ? 'teamlead' : ctx.source.roleId)
}

function doneCoverage(run: Run, request: ReviewerFollowUp, owner: { roleId: string; stage: string }): Task | undefined {
  return run.tasks.find(task => task.status === 'done' && task.roleId === owner.roleId && titlesSimilar(task.title, request.title))
}

function handledAsExisting(ctx: PlanBuild, label: string, request: ReviewerFollowUp, owner: { roleId: string; stage: string }): boolean {
  const done = doneCoverage(ctx.input.run, request, owner)
  if (done !== undefined) { ctx.skipped.push({ title: request.title, reason: 'already covered by done task ' + done.key }); return true }
  const duplicate = duplicateForOwner(ctx.input.run, request, owner, ctx.input.sourceTask?.id)
  if (duplicate !== undefined) { existingDependency(ctx, duplicate); return true }
  const batch = batchDuplicate(ctx.proposals, request, owner)
  if (batch !== undefined) { ctx.skipped.push({ title: request.title, reason: 'duplicate of another requested follow-up: ' + batch.request.title }); return true }
  const explicit = requestDeps(ctx, label, request)
  if (explicit === undefined) return true
  const dependsOn = [...new Set([...upstreamKeys(ctx), ...explicit])]
  const proposal: FollowUpProposal = { index: ctx.proposals.length, request, heuristic: owner, options: [], dependsOn }
  ctx.proposals.push(proposal)
  const item = buildFollowUpTaskItem({
    run: ctx.input.run, sourceTask: ctx.source, proposal, owner, routedBy: 'heuristic', usedKeys: ctx.usedKeys,
    provenance: provenanceFor(ctx.input, ctx.source, owner),
  })
  ctx.usedKeys.add(item.key)
  ctx.items.push({ item, kind: request.kind, title: request.title, owner })
  if (!ctx.dependencies.includes(item.key)) ctx.dependencies.push(item.key)
  return true
}

function planOne(ctx: PlanBuild, request: ReviewerFollowUp, index: number): void {
  const label = 'followUpTasks[' + String(index) + ']'
  const owner = ownerFor(ctx, label, request)
  if (owner === undefined) return
  handledAsExisting(ctx, label, request, owner)
}

interface PlanBuild extends BuildContext {
  items: ReviewerFollowUpPlanItem[]
}

/** Validate requests against the run/roles, choose owners, dedupe, prevent cycles and build dependency tasks. */
export function planReviewerFollowUps(input: ReviewerFollowUpPlanInput): ReviewerFollowUpPlan {
  const empty: ReviewerFollowUpPlan = { errors: [], items: [], existing: [], skipped: [], dependencies: [] }
  if (input.requests.length === 0) return empty
  const source = input.sourceTask ?? finalSource(input.run)
  const forbidden = input.sourceTask === undefined ? new Set<string>() : new Set<string>([input.sourceTask.id, ...dependentIds(input.run, input.sourceTask.id)])
  const remaining = Math.max(0, MAX_REVIEWER_FOLLOWUPS_PER_RUN - countReviewerFollowUps(input.run))
  const skipped: ReviewerFollowUpSkipped[] = input.requests.slice(remaining).map(request => ({ title: request.title, reason: 'reviewer follow-up limit ' + String(MAX_REVIEWER_FOLLOWUPS_PER_RUN) + ' per run reached' }))
  const ctx: PlanBuild = {
    input, source, forbidden, usedKeys: new Set(input.run.tasks.map(task => task.key)), proposals: [], items: [],
    existing: [], skipped, dependencies: [], errors: [],
  }
  input.requests.slice(0, remaining).forEach((request, index) => { planOne(ctx, request, index) })
  if (ctx.errors.length > 0) return { ...empty, errors: ctx.errors }
  return { errors: [], items: ctx.items, existing: ctx.existing, skipped: ctx.skipped, dependencies: ctx.dependencies }
}

/** Existing open task keys + planned new task keys → dependency IDs for the reviewed task. */
export function dependencyIdsFor(plan: ReviewerFollowUpPlan, newTaskIds: ReadonlyMap<string, string>, run: Run): string[] {
  const ids: string[] = []
  for (const key of plan.dependencies) {
    const id = newTaskIds.get(key) ?? run.tasks.find(task => task.key === key)?.id
    if (id !== undefined && !ids.includes(id)) ids.push(id)
  }
  return ids
}
