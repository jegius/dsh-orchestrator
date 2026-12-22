/**
 * Teamlead follow-up tasks: parse the fenced JSON block emitted by the teamlead (plan / lead-review), validate it
 * against the chain (stage→role, write scopes, dependencies, budgets) and append the new tasks to the run.
 * Pure core logic; the host applies it after a teamlead task passes review.
 */
import { ADDABLE_STAGES, ROLE_COMPETENCIES, stageRoleAllowed } from './competencies.ts'
import { depsSatisfied } from './deps.ts'
import { validateTaskDag } from './playbooks.ts'
import { effectiveAllowedScopes, splitScopeInput } from './write-guard.ts'
import type { ReviewPolicy, RoleConfig, Run, Task, TaskSeed } from './types.ts'

export interface FollowUpParse {
  present: boolean
  tasks: unknown[]
  errors: string[]
}

export interface FollowUpOutcome {
  added: Task[]
  errors: string[]
}

export interface FollowUpTaskOptions {
  /** Reviewer follow-ups may have no upstream dependencies (the reviewed task depends on them). */
  allowEmptyDependencies?: boolean
  /** Clock override when options are passed instead of the now string. */
  now?: string
}

interface ValidationContext {
  run: Run
  roles: readonly RoleConfig[]
  hasQa: boolean
  keys: ReadonlySet<string>
  allowEmptyDependencies: boolean
}

interface ScopeContext {
  roleId: string
  stage: string
  hasQa: boolean
  key: string
  errors: string[]
}

const MAX_ADDITIONS = 8
const MAX_TITLE = 120
const MAX_DESCRIPTION = 4000
const MAX_CRITERIA = 8
const MAX_CRITERION_CHARS = 500
const KEY_RE = /^[a-z0-9][a-z0-9-]{1,39}$/

/** Find the last fenced JSON block containing followUpTasks; report invalid JSON only for blocks that look like it. */
export function parseFollowUpTasks(content: string | undefined): FollowUpParse {
  if (content === undefined || content === '') return { present: false, tasks: [], errors: [] }
  const blocks = [...content.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)]
  let present = false
  let tasks: unknown[] = []
  const errors: string[] = []
  for (const match of blocks) {
    const body = match[1] ?? ''
    if (!body.includes('followUpTasks')) continue
    try {
      const parsed = JSON.parse(body) as Record<string, unknown>
      if (Array.isArray(parsed['followUpTasks'])) { present = true; tasks = parsed['followUpTasks'] } else errors.push('followUpTasks must be an array')
    } catch (error) {
      errors.push('followUpTasks JSON is invalid: ' + (error instanceof Error ? error.message : String(error)))
    }
  }
  return { present, tasks, errors }
}

function text(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' || trimmed.length > max ? undefined : trimmed
}

function list(value: unknown, maxItems: number, maxChars: number): string[] | undefined {
  if (!Array.isArray(value) || value.length === 0 || value.length > maxItems) return undefined
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') return undefined
    const trimmed = item.trim()
    if (trimmed === '' || trimmed.length > maxChars) return undefined
    out.push(trimmed)
  }
  return out
}

function defaultsFor(roleId: string, stage: string, hasQa: boolean): string[] {
  return effectiveAllowedScopes({ roleId, stage, taskScopes: [], hasQa }) ?? []
}

function checkScope(scope: string, ctx: ScopeContext): string | undefined {
  const clean = scope.trim().replace(/\\/g, '/')
  if (clean === '' || clean.startsWith('/') || clean.split('/').includes('..')) return ctx.key + ': write scope "' + scope + '" must be relative and stay inside the workspace'
  const allowed = effectiveAllowedScopes({ roleId: ctx.roleId, stage: ctx.stage, taskScopes: [clean], hasQa: ctx.hasQa })
  if (allowed === undefined || allowed.length === 0) return ctx.key + ': write scope "' + clean + '" is outside the competence of ' + ctx.roleId + ' at stage ' + ctx.stage
  return undefined
}

function scopesFor(raw: unknown, ctx: ScopeContext): string[] {
  if (raw === undefined) return defaultsFor(ctx.roleId, ctx.stage, ctx.hasQa)
  if (!Array.isArray(raw)) { ctx.errors.push(ctx.key + ': writeScopes must be an array of strings'); return [] }
  const scopes: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') { ctx.errors.push(ctx.key + ': writeScopes must contain non-empty strings'); return [] }
    for (const clean of splitScopeInput([item])) {
      const problem = checkScope(clean, ctx)
      if (problem !== undefined) { ctx.errors.push(problem); return [] }
      scopes.push(clean)
    }
  }
  return scopes.length > 0 ? [...new Set(scopes)] : defaultsFor(ctx.roleId, ctx.stage, ctx.hasQa)
}

function reviewFor(run: Run, stage: string): ReviewPolicy {
  const code = stage === 'implementation' || stage === 'fix' || stage === 'rootcause'
  const tests = stage === 'testing' || stage === 'regression' || stage === 'reproduce'
  const skills = code ? ['review-core', 'review-code'] : tests ? ['review-core', 'review-tests'] : ['review-core', 'review-architecture']
  return { required: true, depth: run.routing.reviewDepth ?? 'strict', reviewerRoleId: 'reviewer', skillIds: skills, maxRevisions: run.limits.maxRevisionsPerTask }
}

interface Basics { key: string; title: string; description: string }

function validateBasics(item: Record<string, unknown>, keys: ReadonlySet<string>): { basics?: Basics; errors: string[] } {
  const errors: string[] = []
  const key = text(item['key'], 40)
  if (key === undefined || !KEY_RE.test(key)) { errors.push('follow-up task needs a slug key (a-z, 0-9, dash, 2..40 chars)'); return { errors } }
  if (keys.has(key)) errors.push(key + ': duplicate task key')
  const title = text(item['title'], MAX_TITLE)
  if (title === undefined) errors.push(key + ': title is required (1..120 chars)')
  const description = text(item['description'], MAX_DESCRIPTION)
  if (description === undefined) errors.push(key + ': description is required (1..4000 chars)')
  if (title === undefined || description === undefined) return { errors }
  return { basics: { key, title, description }, errors }
}

function roleError(roleId: string | undefined, roles: readonly RoleConfig[]): string | undefined {
  if (roleId === undefined) return 'follow-up task needs roleId'
  if (roles.find(candidate => candidate.id === roleId)?.enabled !== true) return 'unknown or disabled roleId ' + roleId
  return undefined
}

function stageError(stage: string | undefined, roleId: string | undefined): string | undefined {
  if (stage === undefined || !ADDABLE_STAGES.has(stage)) return 'follow-up task needs stage: ' + [...ADDABLE_STAGES].join(', ')
  if (roleId !== undefined && !stageRoleAllowed(roleId, stage)) {
    return 'role ' + roleId + ' cannot own stage ' + stage + ' (' + (ROLE_COMPETENCIES[roleId]?.title ?? roleId) + ' competence)'
  }
  return undefined
}

function validateAssignment(item: Record<string, unknown>, roles: readonly RoleConfig[]): { roleId?: string; stage?: string; errors: string[] } {
  const errors: string[] = []
  const roleId = text(item['roleId'], 60)
  const stage = text(item['stage'], 40)
  const roleProblem = roleError(roleId, roles)
  if (roleProblem !== undefined) errors.push(roleProblem)
  const stageProblem = stageError(stage, roleId)
  if (stageProblem !== undefined) errors.push(stageProblem)
  if (errors.length > 0 || roleId === undefined || stage === undefined) return { errors }
  return { roleId, stage, errors }
}

function emptyDepsAllowed(item: Record<string, unknown>, allowEmpty: boolean): string[] | undefined {
  const rawDeps = item['dependsOn']
  return allowEmpty && Array.isArray(rawDeps) && rawDeps.length === 0 ? [] : list(rawDeps, 8, 60)
}

function validateRequirements(item: Record<string, unknown>, allowEmpty = false): { dependsOn?: string[]; criteria?: string[]; errors: string[] } {
  const dependsOn = emptyDepsAllowed(item, allowEmpty)
  const criteria = list(item['acceptanceCriteria'], MAX_CRITERIA, MAX_CRITERION_CHARS)
  const errors: string[] = []
  if (dependsOn === undefined || (!allowEmpty && dependsOn.length === 0)) errors.push('dependsOn is required (non-empty array of task keys)')
  if (criteria === undefined) errors.push('acceptanceCriteria is required (1..' + String(MAX_CRITERIA) + ' non-empty strings)')
  return dependsOn === undefined || criteria === undefined ? { errors } : { dependsOn, criteria, errors }
}

function buildSeed(input: { item: Record<string, unknown>; basics: Basics; roleId: string; stage: string; dependsOn: string[]; criteria: string[]; context: ValidationContext }): { seed?: TaskSeed; errors: string[] } {
  const { item, basics, roleId, stage, dependsOn, criteria, context } = input
  const errors: string[] = []
  const writeScopes = scopesFor(item['writeScopes'], { roleId, stage, hasQa: context.hasQa, key: basics.key, errors })
  if (errors.length > 0) return { errors }
  const codeStages = ['implementation', 'fix', 'testing', 'regression', 'reproduce']
  const producesCode = codeStages.includes(stage) && (typeof item['producesCode'] === 'boolean' ? item['producesCode'] : true)
  return {
    seed: {
      key: basics.key, title: basics.title, description: basics.description, roleId, stage, dependsOnKeys: dependsOn, skillIds: [], acceptanceCriteria: criteria, writeScopes,
      review: reviewFor(context.run, stage),
      ...(producesCode ? { producesCode: true, verification: { commands: [], requireDiff: true } } : {}),
    },
    errors,
  }
}

function validateOne(raw: unknown, context: ValidationContext): { seed?: TaskSeed; errors: string[] } {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { errors: ['follow-up task must be a JSON object'] }
  const item = raw as Record<string, unknown>
  const basics = validateBasics(item, context.keys)
  const assignment = validateAssignment(item, context.roles)
  const requirements = validateRequirements(item, context.allowEmptyDependencies)
  const errors = [...basics.errors, ...assignment.errors, ...requirements.errors]
  const values = basics.basics
  const { roleId, stage } = assignment
  if (values === undefined || roleId === undefined || stage === undefined || requirements.dependsOn === undefined || requirements.criteria === undefined) return { errors }
  if (errors.length > 0) return { errors }
  return buildSeed({ item, basics: values, roleId, stage, dependsOn: requirements.dependsOn, criteria: requirements.criteria, context })
}

function existingSeeds(run: Run): TaskSeed[] {
  const keyById = new Map(run.tasks.map(task => [task.id, task.key]))
  return run.tasks.map(task => ({
    key: task.key, title: task.title, description: task.description, roleId: task.roleId, stage: task.stage,
    dependsOnKeys: task.dependsOn.map(id => keyById.get(id) ?? id), skillIds: [...task.skillIds],
    acceptanceCriteria: [...task.acceptanceCriteria], writeScopes: [...task.writeScopes], review: task.review,
    ...(task.verification !== undefined ? { verification: task.verification } : {}),
    ...(task.producesCode !== undefined ? { producesCode: task.producesCode } : {}),
  }))
}

function batchHasQa(run: Run, tasks: readonly unknown[]): boolean {
  if (run.tasks.some(task => task.roleId === 'tester')) return true
  return tasks.some(raw => raw !== null && typeof raw === 'object' && !Array.isArray(raw) && (raw as Record<string, unknown>)['roleId'] === 'tester')
}

function planSeeds(run: Run, roles: readonly RoleConfig[], parsed: FollowUpParse, options: FollowUpTaskOptions = {}): { seeds: TaskSeed[]; errors: string[] } {
  const errors = [...parsed.errors]
  if (parsed.tasks.length === 0) return { seeds: [], errors }
  if (parsed.tasks.length > MAX_ADDITIONS) errors.push('too many follow-up tasks: ' + String(parsed.tasks.length) + ' (max ' + String(MAX_ADDITIONS) + ' per teamlead task)')
  if (run.tasks.length + parsed.tasks.length > run.limits.maxTasksPerRun) errors.push('follow-up tasks exceed maxTasksPerRun=' + String(run.limits.maxTasksPerRun))
  const context: ValidationContext = { run, roles, hasQa: batchHasQa(run, parsed.tasks), keys: new Set(run.tasks.map(task => task.key)), allowEmptyDependencies: options.allowEmptyDependencies === true }
  const keys = new Set(context.keys)
  const seeds: TaskSeed[] = []
  for (const raw of parsed.tasks) {
    const checked = validateOne(raw, context)
    errors.push(...checked.errors)
    if (checked.seed === undefined) continue
    seeds.push(checked.seed)
    keys.add(checked.seed.key)
  }
  if (errors.length > 0) return { seeds: [], errors }
  const dagErrors = validateTaskDag([...existingSeeds(run), ...seeds])
  return dagErrors.length > 0 ? { seeds: [], errors: dagErrors.map(error => 'follow-up DAG: ' + error) } : { seeds, errors: [] }
}

/** Validate follow-up tasks from a teamlead artifact; returns new seeds or validation errors (all-or-nothing). */
export function planFollowUpTasks(run: Run, roles: readonly RoleConfig[], content: string | undefined, options: FollowUpTaskOptions = {}): { seeds: TaskSeed[]; errors: string[] } {
  return planSeeds(run, roles, parseFollowUpTasks(content), options)
}

function buildAddedTasks(run: Run, seeds: readonly TaskSeed[], now: string): Task[] {
  const keyToId = new Map(run.tasks.map(task => [task.key, task.id]))
  const added: Task[] = []
  let nextId = run.tasks.length
  for (const seed of seeds) {
    nextId += 1
    const id = 't' + String(nextId)
    keyToId.set(seed.key, id)
    added.push({
      id, runId: run.id, key: seed.key, title: seed.title, description: seed.description, roleId: seed.roleId, stage: seed.stage,
      status: 'backlog', dependsOn: [], skillIds: [...seed.skillIds], acceptanceCriteria: [...seed.acceptanceCriteria], writeScopes: [...seed.writeScopes],
      review: { ...seed.review, required: true, skillIds: [...seed.review.skillIds] },
      ...(seed.verification !== undefined ? { verification: seed.verification } : {}),
      ...(seed.producesCode !== undefined ? { producesCode: seed.producesCode } : {}),
      attempts: 0, reviewRound: 0, reviews: [], createdAt: now, updatedAt: now,
    })
  }
  const depKeys = new Map(seeds.map(seed => [seed.key, seed.dependsOnKeys]))
  for (const task of added) {
    task.dependsOn = (depKeys.get(task.key) ?? []).map(key => keyToId.get(key)).filter((id): id is string => id !== undefined)
  }
  return added
}

/** Append validated follow-up tasks from a teamlead artifact to the run; returns the added tasks or errors. */
export function appendFollowUpTasks(run: Run, roles: readonly RoleConfig[], content: string | undefined, nowOrOptions: string | FollowUpTaskOptions = new Date().toISOString()): FollowUpOutcome {
  const options = typeof nowOrOptions === 'string' ? {} : nowOrOptions
  const now = typeof nowOrOptions === 'string' ? nowOrOptions : (nowOrOptions.now ?? new Date().toISOString())
  const planned = planFollowUpTasks(run, roles, content, options)
  if (planned.errors.length > 0 || planned.seeds.length === 0) return { added: [], errors: planned.errors }
  const added = buildAddedTasks(run, planned.seeds, now)
  run.tasks.push(...added)
  for (const task of added) task.status = depsSatisfied(run, task) ? 'ready' : 'backlog'
  run.counters.tasksTotal = run.tasks.length
  run.updatedAt = now
  run.revision = (run.revision ?? 0) + 1
  return { added, errors: [] }
}
