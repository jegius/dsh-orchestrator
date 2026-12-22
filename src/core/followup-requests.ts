/**
 * Expert-initiated follow-up requests: author-stage agents append a fenced {"followUpRequests":[...]} block
 * to their artifact; the host routes each request (Jev decides create/skip + owner role:stage) and appends
 * validated tasks to the backlog. Pure parsing/validation/planning; owner logic in followup-owners.ts,
 * Jev payload/mapping in followup-jev.ts, application in host/task-followups.ts.
 */
import { batchDuplicate, duplicateForOwner, heuristicOwnerFor, ownerOptionsFor } from './followup-owners.ts'
import { splitScopeInput } from './write-guard.ts'
import type { RoleConfig, Run, Task } from './types.ts'

export type FollowUpKind = 'fix' | 'implementation' | 'rootcause' | 'testing' | 'regression' | 'reproduce' | 'architecture' | 'analysis'

export interface FollowUpOwner {
  roleId: string
  stage: string
}

export interface FollowUpRequest {
  kind: FollowUpKind
  title: string
  description: string
  reason?: string | undefined
  targetRoleId?: string | undefined
  scope?: string | undefined
  acceptanceCriteria?: string[] | undefined
  dependsOn?: string[] | undefined
}

export interface FollowUpProposal {
  index: number
  request: FollowUpRequest
  heuristic: FollowUpOwner
  options: FollowUpOwner[]
  dependsOn: string[]
}

export interface FollowUpDuplicate {
  title: string
  kind: FollowUpKind
  duplicateOf: string
}

export interface FollowUpPlan {
  present: boolean
  proposals: FollowUpProposal[]
  duplicates: FollowUpDuplicate[]
  errors: string[]
}

export interface FollowUpTaskInput {
  run: Run
  sourceTask: Task
  proposal: FollowUpProposal
  owner: FollowUpOwner
  routedBy: 'jev' | 'heuristic'
  usedKeys: ReadonlySet<string>
  /** Optional provenance text overriding the default 'Requested by <task> via followUpRequests'. */
  provenance?: string | undefined
}

export interface FollowUpTaskItem {
  key: string
  title: string
  description: string
  roleId: string
  stage: string
  dependsOn: string[]
  writeScopes: string[]
  acceptanceCriteria: string[]
  producesCode: boolean
}

export const MAX_EXPERT_FOLLOWUPS_PER_TASK = 4
export const MAX_EXPERT_FOLLOWUPS_PER_RUN = 12
const MAX_TITLE = 120
const MAX_DESCRIPTION = 3000
const MAX_REASON = 1000
const MAX_CRITERIA = 6
const MAX_CRITERION_CHARS = 500
const MAX_DEPS = 6
const KIND_ALIASES: Record<string, FollowUpKind> = {
  fix: 'fix', bug: 'fix', bugfix: 'fix', implementation: 'implementation', implement: 'implementation',
  rootcause: 'rootcause', root_cause: 'rootcause', 'root-cause': 'rootcause', testing: 'testing', test: 'testing', tests: 'testing',
  regression: 'regression', reproduce: 'reproduce', reproduction: 'reproduce', architecture: 'architecture', design: 'architecture', analysis: 'analysis',
}

export function normalizeFollowUpKind(value: unknown): FollowUpKind | undefined {
  if (typeof value !== 'string') return undefined
  return KIND_ALIASES[value.trim().toLowerCase()]
}

function textValue(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' || trimmed.length > max ? undefined : trimmed
}

function stringList(value: unknown, maxItems: number, maxChars: number): string[] | undefined {
  if (!Array.isArray(value) || value.length === 0 || value.length > maxItems) return undefined
  const out: string[] = []
  for (const item of value) {
    const clean = textValue(item, maxChars)
    if (clean === undefined) return undefined
    out.push(clean)
  }
  return out
}

/** Parse the last fenced JSON block containing followUpRequests; invalid JSON is reported only for such blocks. */
export function parseFollowUpRequests(content: string | undefined): { present: boolean; raw: unknown[]; errors: string[] } {
  if (content === undefined || content === '') return { present: false, raw: [], errors: [] }
  const blocks = [...content.matchAll(/\u0060{3}(?:json)?[ \t]*\r?\n([\s\S]*?)\u0060{3}/gi)]
  let present = false
  let raw: unknown[] = []
  const errors: string[] = []
  for (const match of blocks) {
    const body = match[1] ?? ''
    if (!body.includes('followUpRequests')) continue
    present = true
    try {
      const parsed = JSON.parse(body) as Record<string, unknown>
      if (Array.isArray(parsed['followUpRequests'])) { raw = parsed['followUpRequests'] } else errors.push('followUpRequests must be an array')
    } catch (error) {
      errors.push('followUpRequests JSON is invalid: ' + (error instanceof Error ? error.message : String(error)))
    }
  }
  if (raw.length > MAX_EXPERT_FOLLOWUPS_PER_TASK) errors.push('too many follow-up requests: ' + String(raw.length) + ' (max ' + String(MAX_EXPERT_FOLLOWUPS_PER_TASK) + ' per task)')
  return { present, raw, errors }
}

interface CheckedRequest {
  request?: FollowUpRequest
  errors: string[]
}

function validateKindTitle(item: Record<string, unknown>, index: number, errors: string[]): { kind?: FollowUpKind; title?: string; description?: string } {
  const kind = normalizeFollowUpKind(item['kind'])
  if (kind === undefined) errors.push('followUpRequests[' + String(index) + ']: kind must be one of fix, implementation, rootcause, testing, regression, reproduce, architecture, analysis')
  const title = textValue(item['title'], MAX_TITLE)
  if (title === undefined) errors.push('followUpRequests[' + String(index) + ']: title is required (1..' + String(MAX_TITLE) + ' chars)')
  const description = textValue(item['description'], MAX_DESCRIPTION)
  if (description === undefined) errors.push('followUpRequests[' + String(index) + ']: description is required (1..' + String(MAX_DESCRIPTION) + ' chars)')
  return { ...(kind !== undefined ? { kind } : {}), ...(title !== undefined ? { title } : {}), ...(description !== undefined ? { description } : {}) }
}

interface FieldContext {
  label: string
  errors: string[]
}

function optionalString(item: Record<string, unknown>, key: string, max: number, ctx: FieldContext): string | undefined {
  if (item[key] === undefined) return undefined
  const value = textValue(item[key], max)
  if (value === undefined) ctx.errors.push(ctx.label + ': ' + key + ' must be a non-empty string (1..' + String(max) + ' chars)')
  return value
}

function optionalStringList(item: Record<string, unknown>, key: string, limits: { maxItems: number; maxChars: number }, ctx: FieldContext): string[] | undefined {
  if (item[key] === undefined) return undefined
  const value = stringList(item[key], limits.maxItems, limits.maxChars)
  if (value === undefined) ctx.errors.push(ctx.label + ': ' + key + ' must be 1..' + String(limits.maxItems) + ' non-empty strings')
  return value
}

function validateTextHints(item: Record<string, unknown>, index: number, errors: string[]): Pick<FollowUpRequest, 'reason' | 'targetRoleId' | 'scope'> {
  const ctx: FieldContext = { label: 'followUpRequests[' + String(index) + ']', errors }
  const reason = optionalString(item, 'reason', MAX_REASON, ctx)
  const targetRoleId = optionalString(item, 'targetRoleId', 60, ctx)
  const scope = optionalString(item, 'scope', 200, ctx)
  if (item['scope'] !== undefined && scope !== undefined) {
    const parts = splitScopeInput([scope])
    if (parts.length === 0 || parts.some(part => part.startsWith('/') || part.includes('..'))) errors.push(ctx.label + ': scope must be a relative path inside the workspace')
  }
  return { ...(reason !== undefined ? { reason } : {}), ...(targetRoleId !== undefined ? { targetRoleId } : {}), ...(scope !== undefined ? { scope } : {}) }
}

function validateListHints(item: Record<string, unknown>, index: number, errors: string[], runKeys: ReadonlySet<string>): Pick<FollowUpRequest, 'acceptanceCriteria' | 'dependsOn'> {
  const ctx: FieldContext = { label: 'followUpRequests[' + String(index) + ']', errors }
  const acceptanceCriteria = optionalStringList(item, 'acceptanceCriteria', { maxItems: MAX_CRITERIA, maxChars: MAX_CRITERION_CHARS }, ctx)
  const dependsOn = optionalStringList(item, 'dependsOn', { maxItems: MAX_DEPS, maxChars: 60 }, ctx)
  for (const key of dependsOn ?? []) if (!runKeys.has(key)) errors.push(ctx.label + ': dependsOn key "' + key + '" is not an existing task')
  return { ...(acceptanceCriteria !== undefined ? { acceptanceCriteria } : {}), ...(dependsOn !== undefined ? { dependsOn } : {}) }
}

function validateOptional(item: Record<string, unknown>, index: number, errors: string[], runKeys: ReadonlySet<string>): Pick<FollowUpRequest, 'reason' | 'targetRoleId' | 'scope' | 'acceptanceCriteria' | 'dependsOn'> {
  return { ...validateTextHints(item, index, errors), ...validateListHints(item, index, errors, runKeys) }
}

function checkRequest(raw: unknown, index: number, runKeys: ReadonlySet<string>): CheckedRequest {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { errors: ['followUpRequests[' + String(index) + '] must be a JSON object'] }
  const item = raw as Record<string, unknown>
  const errors: string[] = []
  const core = validateKindTitle(item, index, errors)
  const optional = validateOptional(item, index, errors, runKeys)
  if (errors.length > 0 || core.kind === undefined || core.title === undefined || core.description === undefined) return { errors }
  return { request: { kind: core.kind, title: core.title, description: core.description, ...optional }, errors }
}

interface PlanContext {
  run: Run
  sourceTask: Task
  enabled: ReadonlySet<string>
}

function propose(ctx: PlanContext, request: FollowUpRequest, index: number, proposals: FollowUpProposal[]): { proposal?: FollowUpProposal; duplicate?: FollowUpDuplicate; error?: string } {
  const options = ownerOptionsFor(request.kind, request, ctx.run, ctx.sourceTask).filter(option => ctx.enabled.has(option.roleId))
  if (options.length === 0) return { error: 'followUpRequests[' + String(index) + ']: no enabled role can own a ' + request.kind + ' task' }
  const heuristic = heuristicOwnerFor(request, options, ctx.sourceTask.roleId)
  const existing = duplicateForOwner(ctx.run, request, heuristic, ctx.sourceTask.id)
  if (existing !== undefined) return { duplicate: { title: request.title, kind: request.kind, duplicateOf: existing } }
  const batch = batchDuplicate(proposals, request, heuristic)
  if (batch !== undefined) return { duplicate: { title: request.title, kind: request.kind, duplicateOf: 'batch:' + batch.request.title } }
  return { proposal: { index, request, heuristic, options, dependsOn: request.dependsOn !== undefined && request.dependsOn.length > 0 ? [...request.dependsOn] : [ctx.sourceTask.key] } }
}

function planBatch(ctx: PlanContext, checks: readonly CheckedRequest[]): FollowUpPlan {
  const errors: string[] = []
  const proposals: FollowUpProposal[] = []
  const duplicates: FollowUpDuplicate[] = []
  for (const [index, checked] of checks.entries()) {
    if (checked.request === undefined) continue
    const result = propose(ctx, checked.request, index, proposals)
    if (result.error !== undefined) errors.push(result.error)
    if (result.duplicate !== undefined) duplicates.push(result.duplicate)
    if (result.proposal !== undefined) proposals.push(result.proposal)
  }
  return errors.length > 0 ? { present: true, proposals: [], duplicates: [], errors } : { present: true, proposals, duplicates, errors }
}

/** Parse + validate requests, compute owner options and drop duplicates of open tasks or the same batch. */
export function planFollowUpRequests(run: Run, roles: readonly RoleConfig[], content: string | undefined, sourceTask: Task): FollowUpPlan {
  const parsed = parseFollowUpRequests(content)
  if (!parsed.present) return { present: false, proposals: [], duplicates: [], errors: [] }
  const errors = [...parsed.errors]
  const runKeys = new Set(run.tasks.map(task => task.key))
  const checks = parsed.raw.map((raw, index) => checkRequest(raw, index, runKeys))
  for (const checked of checks) errors.push(...checked.errors)
  if (errors.length > 0) return { present: true, proposals: [], duplicates: [], errors }
  const ctx: PlanContext = { run, sourceTask, enabled: new Set(roles.filter(role => role.enabled).map(role => role.id)) }
  return planBatch(ctx, checks)
}
