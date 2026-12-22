/** Guard redirect planning: when a role-boundary violation happens, tell the agent it cannot do it and pick capable subagents (handoff). */
import { ROLE_COMPETENCIES, STAGE_ROLES, stageRoleAllowed } from './competencies.ts'
import { effectiveAllowedScopes, isWriteAllowed } from './write-guard.ts'
import type { JevAnswers, JevRequestPayload, RoleConfig, Run, Task } from './types.ts'

export interface GuardCapableRole {
  roleId: string
  title: string
  stage: string
  can: string
}

export interface GuardHandoff {
  roleId: string
  stage: string
  target: string
}

export interface GuardHandoffInfo {
  key: string
  roleId: string
  stage: string
  target: string
  reused: boolean
}

export interface GuardRedirectPlan {
  target?: string
  action: string
  capable: GuardCapableRole[]
  handoff?: GuardHandoff
  signature: string
}

const TARGET_PATTERNS: readonly RegExp[] = [
  /modified "([^"]+)"/,
  /(?:cp|mv|rm|sed -i|mkdir|touch) target "([^"]+)"/,
  /writes outside the allowed write scopes: ([^\s(]+)/,
  /outside (?:its|the) allowed (?:write )?scope[^"]*"([^"]+)"/,
  /target "([^"]+)"/,
  /file "([^"]+)"/,
]

const ROOT_DOCS = /^(?:README\.md|LICENSE|ROADMAP\.md|CONTRIBUTING\.md|CHANGELOG\.md|SECURITY\.md)$/
const DOC_DIRS = /^(?:docs|notes|research)\//
const ROOT_CONFIG = /^(?:package\.json|package-lock\.json|pnpm-lock\.yaml|\.gitignore|scripts\/|spikes\/|\.github\/)/
const TEST_DIRS = /^(?:test|tests|e2e|__tests__|test-results)\//
const DOC_STAGES: readonly string[] = ['documentation']
const CODE_STAGES: readonly string[] = ['implementation', 'fix']
const TEST_STAGES: readonly string[] = ['testing', 'regression']
const TEST_COMMAND = /(?:^|[^a-z])(?:test|tests|verify|typecheck|lint|arch|build|vitest|jest|playwright|pytest)(?:[^a-z]|$)|pnpm (?:test|verify|build|lint|arch)/i
const GIT_WRITE_COMMAND = /git (?:commit|push|merge|rebase|reset|checkout|switch|restore|add|rm|mv|tag|branch -[dDmM]|stash (?:push|pop|apply|drop))|mutating git|git write/i

function clip(value: string, max: number): string {
  return value.length <= max ? value : value.slice(0, max - 1) + '…'
}

function normalizeTarget(raw: string, cwd: string | undefined): string | undefined {
  const clean = raw.trim().replace(/^['"]|['"]$/g, '').replace(/^\.\//, '')
  if (clean === '' || clean === '.') return undefined
  const root = cwd?.replace(/\/+$/, '')
  if (root !== undefined && root !== '' && (clean === root || clean.startsWith(root + '/'))) {
    const relative = clean.slice(root.length + 1)
    return relative === '' ? undefined : relative
  }
  return clean
}

/** Extract the file target from a guard violation message (absolute paths under cwd are made workspace-relative). */
export function guardViolationTarget(message: string, cwd?: string): string | undefined {
  for (const pattern of TARGET_PATTERNS) {
    const match = pattern.exec(message)
    if (match?.[1] !== undefined) return normalizeTarget(match[1], cwd)
  }
  return undefined
}

function isWorkspaceTarget(target: string | undefined): target is string {
  return target !== undefined && !target.startsWith('/') && !target.split('/').includes('..')
}

function stagesForTarget(target: string): readonly string[] {
  if (ROOT_DOCS.test(target) || DOC_DIRS.test(target)) return DOC_STAGES
  if (ROOT_CONFIG.test(target)) return CODE_STAGES
  if (TEST_DIRS.test(target)) return TEST_STAGES
  return CODE_STAGES
}

function activeRole(roles: readonly RoleConfig[], roleId: string): boolean {
  const role = roles.find(candidate => candidate.id === roleId)
  return role !== undefined && role.enabled && !ROLE_COMPETENCIES[roleId]?.readOnly
}

function roleTitle(roles: readonly RoleConfig[], roleId: string): string {
  return roles.find(candidate => candidate.id === roleId)?.title ?? ROLE_COMPETENCIES[roleId]?.title ?? roleId
}

function targetCapable(target: string, roles: readonly RoleConfig[], hasQa: boolean): GuardCapableRole[] {
  const out: GuardCapableRole[] = []
  for (const stage of stagesForTarget(target)) {
    for (const roleId of STAGE_ROLES[stage] ?? []) {
      if (!activeRole(roles, roleId) || !stageRoleAllowed(roleId, stage)) continue
      const allowed = effectiveAllowedScopes({ roleId, stage, taskScopes: [target], hasQa })
      if (allowed !== undefined && isWriteAllowed(target, allowed)) {
        out.push({ roleId, title: roleTitle(roles, roleId), stage, can: 'write ' + target })
      }
    }
  }
  return out
}

function commandText(message: string): string {
  const index = message.lastIndexOf('): ')
  return (index === -1 ? message : message.slice(index + 3)).replace(/\s+/g, ' ').trim()
}

function commandSnippet(message: string): string {
  return clip(commandText(message), 160)
}

function commandCapable(message: string, roles: readonly RoleConfig[]): GuardCapableRole[] {
  const command = commandText(message)
  if (GIT_WRITE_COMMAND.test(message) || GIT_WRITE_COMMAND.test(command)) return []
  const wanted: readonly [string, string][] = TEST_COMMAND.test(command) || TEST_COMMAND.test(message)
    ? [['tester', 'testing'], ['backend-dev', 'implementation'], ['frontend-dev', 'implementation']]
    : [['backend-dev', 'implementation'], ['frontend-dev', 'implementation'], ['tester', 'testing']]
  const can = TEST_COMMAND.test(command) || TEST_COMMAND.test(message) ? 'run requested tests/build checks and report evidence' : 'run project code/tests'
  return wanted.filter(([roleId]) => activeRole(roles, roleId)).map(([roleId, stage]) => ({ roleId, title: roleTitle(roles, roleId), stage, can }))
}

function redirectCapable(input: { message: string; target: string | undefined; workspace: boolean; roles: readonly RoleConfig[]; hasQa: boolean }): GuardCapableRole[] {
  if (input.target === undefined) return commandCapable(input.message, input.roles)
  return input.workspace ? targetCapable(input.target, input.roles, input.hasQa) : []
}

function redirectHandoff(workspace: boolean, target: string | undefined, capable: readonly GuardCapableRole[], task: Task): GuardHandoff | undefined {
  const first = capable[0]
  if (!workspace || target === undefined || first === undefined || (first.roleId === task.roleId && first.stage === task.stage)) return undefined
  return { roleId: first.roleId, stage: first.stage, target }
}

function redirectAction(target: string | undefined, message: string): string {
  return target !== undefined ? 'write ' + target : 'run blocked command: ' + commandSnippet(message)
}

function redirectSignature(task: Task, target: string | undefined, message: string): string {
  return [task.roleId, task.stage, target ?? 'command', target === undefined ? commandSnippet(message) : ''].join('|')
}

/** Plan the redirect: target, capable subagents, handoff owner and a stable signature for loop detection. */
export function planGuardRedirect(input: { message: string; cwd?: string | undefined; roles: readonly RoleConfig[]; run: Run; task: Task }): GuardRedirectPlan {
  const { message, roles, run, task } = input
  const target = guardViolationTarget(message, input.cwd)
  const workspace = isWorkspaceTarget(target)
  const capable = redirectCapable({ message, target, workspace, roles, hasQa: run.tasks.some(candidate => candidate.roleId === 'tester') }).filter(role => role.roleId !== task.roleId)
  const handoff = redirectHandoff(workspace, target, capable, task)
  return {
    ...(target !== undefined ? { target } : {}), action: redirectAction(target, message), capable,
    ...(handoff !== undefined ? { handoff } : {}), signature: redirectSignature(task, target, message),
  }
}

function capableContextLines(plan: GuardRedirectPlan, handoff: GuardHandoffInfo | undefined): string[] {
  const lines = ['Subagents in this run that can perform this action:']
  if (plan.capable.length === 0) return [...lines, '- none — no active subagent can perform this action; do not attempt it again, record the gap/handoff in your artifact instead.']
  for (const role of plan.capable) {
    const handoffNote = handoff?.roleId === role.roleId && handoff?.stage === role.stage ? '; handoff task ' + handoff.key : ''
    lines.push('- ' + role.roleId + ' (' + role.title + ') — stage ' + role.stage + ': ' + role.can + handoffNote)
  }
  return lines
}

function handoffContextLine(handoff: GuardHandoffInfo): string {
  return 'Handoff: task ' + handoff.key + ' is assigned to ' + handoff.roleId + ' (' + handoff.stage + ') and will perform the blocked action after this task completes' + (handoff.reused ? ' (existing handoff task reused).' : '.')
}

/** Prompt context for the retried agent: it is told it cannot do this, which subagents can, and where the handoff went. */
export function buildGuardRedirectContext(input: { message: string; plan: GuardRedirectPlan; handoff?: GuardHandoffInfo | undefined }): string {
  const { message, plan, handoff } = input
  const lines = [
    '[guard-redirect] Role boundary violation — you CANNOT perform this action at your role/stage. Do NOT retry it; the task is retried, not failed.',
    'Violation: ' + clip(message, 700),
    'Blocked action: ' + plan.action,
  ]
  if (plan.target !== undefined) lines.push('Target: ' + plan.target)
  lines.push(...capableContextLines(plan, handoff))
  if (handoff !== undefined) lines.push(handoffContextLine(handoff))
  if (plan.target === undefined) lines.push('This is a command execution block, not a file write: do not run python/node/deno/tsx interpreters, scripts, builds or tests at this stage; inspect/edit JSON and docs with read/jq/grep/sed or write/edit inside your scopes. If the deliverable needs code or verification, create/keep a follow-up task for the responsible subagent (or record the gap in your artifact).')
  lines.push('Continue your own deliverable, stay inside your allowed write scopes and do not run blocked commands. Repeating the same violation is stopped by loop protection.')
  return lines.join('\n')
}

export interface GuardRedirectDecision {
  action: 'handoff' | 'retry'
  capable: GuardCapableRole[]
  handoff?: GuardHandoff
  routedBy: 'jev' | 'heuristic'
  reason?: string
}

/** Jev /decide payload: choose the best capable subagent for the handoff (or retry without handoff). */
export function buildGuardJevPayload(run: Run, task: Task, plan: GuardRedirectPlan): JevRequestPayload {
  const prefix = plan.handoff !== undefined ? 'handoff:' : 'recommend:'
  const choices = plan.capable.map(role => prefix + role.roleId + ':' + role.stage)
  if (plan.handoff !== undefined || choices.length === 0) choices.push('retry')
  return {
    state: {
      request: clip(run.request, 120),
      heuristicHint: { roleId: task.roleId, stage: task.stage, target: plan.target ?? null, action: plan.action },
      context: 'Guard redirect: choose how to route a blocked role-boundary action — hand off to the best capable subagent, or retry with feedback.',
    },
    questions: [{ id: 'guard_action', type: 'choice', prompt: 'Blocked ' + clip(plan.action, 80) + ' by ' + task.roleId + ' at ' + task.stage + '; choose the redirect action', choices }],
  }
}

function heuristicDecision(plan: GuardRedirectPlan): GuardRedirectDecision {
  return { action: plan.handoff !== undefined ? 'handoff' : 'retry', capable: plan.capable, ...(plan.handoff !== undefined ? { handoff: plan.handoff } : {}), routedBy: 'heuristic' }
}

function choiceDecision(choice: string, plan: GuardRedirectPlan): GuardRedirectDecision | undefined {
  if (choice === 'retry') return { action: 'retry', capable: plan.capable, routedBy: 'jev' }
  const match = /^(?:handoff|recommend):([^:]+):(.+)$/.exec(choice)
  if (match === null) return undefined
  const role = plan.capable.find(candidate => candidate.roleId === match[1] && candidate.stage === match[2])
  if (role === undefined) return undefined
  const capable = [role, ...plan.capable.filter(candidate => candidate !== role)]
  if (plan.handoff !== undefined && plan.target !== undefined) {
    return { action: 'handoff', capable, handoff: { roleId: role.roleId, stage: role.stage, target: plan.target }, routedBy: 'jev' }
  }
  return { action: 'retry', capable, routedBy: 'jev' }
}

/** Map Jev answers to a redirect decision; invalid/low-confidence/missing answers fall back to the deterministic plan. */
export function routeGuardDecision(answers: JevAnswers | undefined, plan: GuardRedirectPlan): GuardRedirectDecision {
  const fallback = heuristicDecision(plan)
  const answer = answers?.['guard_action']
  if (answer?.choice === undefined) return fallback
  if (answer.confidence !== undefined && Number.isFinite(answer.confidence) && answer.confidence < 0.5) return { ...fallback, reason: 'Jev answer confidence below 0.5; heuristic redirect' }
  const parsed = choiceDecision(answer.choice, plan)
  return parsed ?? { ...fallback, reason: 'Jev answer did not match a capable subagent; heuristic redirect' }
}
