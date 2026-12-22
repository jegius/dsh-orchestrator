/** Follow-up owner heuristics, dedupe, scopes and task-item construction for expert follow-up requests. */
import { stageRoleAllowed } from './competencies.ts'
import { effectiveAllowedScopes, splitScopeInput } from './write-guard.ts'
import type { Run, Task } from './types.ts'
import type { FollowUpKind, FollowUpOwner, FollowUpProposal, FollowUpRequest, FollowUpTaskInput, FollowUpTaskItem } from './followup-requests.ts'

const OPEN_STATUSES = new Set(['backlog', 'ready', 'in_progress', 'in_review', 'changes_requested'])
const CODE_STAGES = new Set(['implementation', 'fix', 'rootcause', 'testing', 'regression', 'reproduce'])
const MAX_TITLE = 120
const MAX_DESCRIPTION = 3000
const KEY_RE = /^[a-z0-9][a-z0-9-]{1,39}$/

export function hasDoneTester(run: Run): boolean {
  return run.tasks.some(task => task.roleId === 'tester' && task.status === 'done')
}

function devHint(sourceTask: Task, request: FollowUpRequest): string {
  const text = (request.targetRoleId ?? '') + ' ' + (request.scope ?? '') + ' ' + request.title + ' ' + request.description + ' ' + sourceTask.roleId + ' ' + sourceTask.writeScopes.join(' ')
  return /frontend|front-end|client|ui\b|web\b|react|css|browser|page|component/i.test(text) ? 'frontend-dev' : 'backend-dev'
}

function devOptions(kind: FollowUpKind, request: FollowUpRequest, sourceTask: Task): FollowUpOwner[] {
  const first = devHint(sourceTask, request)
  const second = first === 'backend-dev' ? 'frontend-dev' : 'backend-dev'
  return [{ roleId: first, stage: kind }, { roleId: second, stage: kind }]
}

function testerOptions(kind: FollowUpKind, run: Run): FollowUpOwner[] {
  if (kind === 'reproduce') return [{ roleId: 'tester', stage: 'reproduce' }, { roleId: 'tester', stage: 'testing' }]
  if (kind === 'regression') return [{ roleId: 'tester', stage: 'regression' }, { roleId: 'tester', stage: 'testing' }]
  return hasDoneTester(run) ? [{ roleId: 'tester', stage: 'regression' }, { roleId: 'tester', stage: 'testing' }] : [{ roleId: 'tester', stage: 'testing' }, { roleId: 'tester', stage: 'regression' }]
}

function rawOptions(kind: FollowUpKind, request: FollowUpRequest, run: Run, sourceTask: Task): FollowUpOwner[] {
  if (kind === 'fix' || kind === 'implementation' || kind === 'rootcause') return devOptions(kind, request, sourceTask)
  if (kind === 'architecture') return [{ roleId: 'solution-architect', stage: 'architecture' }, { roleId: 'system-analyst', stage: 'analysis' }]
  if (kind === 'analysis') return [{ roleId: 'system-analyst', stage: 'analysis' }, { roleId: 'solution-architect', stage: 'architecture' }]
  return testerOptions(kind, run)
}

/** Eligible role:stage options for a request (heuristic first, max 4, enabled roles only). */
export function ownerOptionsFor(kind: FollowUpKind, request: FollowUpRequest, run: Run, sourceTask: Task): FollowUpOwner[] {
  return rawOptions(kind, request, run, sourceTask).filter(option => stageRoleAllowed(option.roleId, option.stage)).slice(0, 4)
}

export function heuristicOwnerFor(request: FollowUpRequest, options: readonly FollowUpOwner[], fallbackRoleId: string): FollowUpOwner {
  const target = request.targetRoleId === undefined ? undefined : options.find(option => option.roleId === request.targetRoleId)
  if (target !== undefined) return { ...target }
  return { ...(options[0] ?? { roleId: fallbackRoleId, stage: request.kind }) }
}

function titleTokens(title: string): Set<string> {
  return new Set(title.toLowerCase().split(/[^a-z0-9а-яё]+/i).filter(token => token.length >= 3))
}

export function titlesSimilar(left: string, right: string): boolean {
  const a = titleTokens(left)
  const b = titleTokens(right)
  if (a.size === 0 || b.size === 0) return left.trim().toLowerCase() === right.trim().toLowerCase()
  let shared = 0
  for (const token of a) if (b.has(token)) shared += 1
  return shared / Math.max(1, Math.min(a.size, b.size)) >= 0.6
}

/** An open QA task already covers any new testing/regression request; similar titles cover same-role tasks. */
export function duplicateForOwner(run: Run, request: FollowUpRequest, owner: FollowUpOwner, includeTaskId?: string): string | undefined {
  const open = run.tasks.filter(task => OPEN_STATUSES.has(task.status) && task.id !== includeTaskId)
  if (owner.roleId === 'tester' || request.kind === 'testing' || request.kind === 'regression' || request.kind === 'reproduce') {
    const qa = open.find(task => task.roleId === 'tester' && ['testing', 'regression', 'reproduce', 'integration'].includes(task.stage))
    if (qa !== undefined) return qa.key
  }
  const similar = open.find(task => task.roleId === owner.roleId && titlesSimilar(task.title, request.title))
  return similar?.key
}

function scopeCandidates(request: FollowUpRequest, run: Run, sourceTask: Task): string[] {
  const out: string[] = request.scope === undefined ? [] : [request.scope]
  out.push(...sourceTask.writeScopes)
  for (const depId of sourceTask.dependsOn) {
    const dep = run.tasks.find(task => task.id === depId)
    if (dep !== undefined) out.push(...dep.writeScopes)
  }
  return out
}

function allowedScopesFor(owner: FollowUpOwner, request: FollowUpRequest, run: Run, sourceTask: Task): string[] {
  const hasQa = run.tasks.some(task => task.roleId === 'tester')
  const allowed: string[] = []
  for (const candidate of scopeCandidates(request, run, sourceTask)) {
    for (const clean of splitScopeInput([candidate])) {
      if (clean.startsWith('/') || clean.includes('..') || allowed.includes(clean)) continue
      const scopes = effectiveAllowedScopes({ roleId: owner.roleId, stage: owner.stage, taskScopes: [clean], hasQa })
      if (scopes !== undefined && scopes.length > 0) allowed.push(clean)
    }
  }
  return allowed.length > 0 ? allowed : (effectiveAllowedScopes({ roleId: owner.roleId, stage: owner.stage, taskScopes: [], hasQa }) ?? [])
}

function defaultCriteria(kind: FollowUpKind, title: string, scopes: readonly string[]): string[] {
  const scopeLabel = scopes.length > 0 ? scopes.join(', ') : 'the allowed write scope'
  if (kind === 'fix' || kind === 'implementation') return ['The issue "' + title + '" is resolved in ' + scopeLabel + '; the failing scenario now behaves as required.', 'Relevant checks (tests/typecheck/lint) pass and are reported; no unrelated behavior regressed.']
  if (kind === 'rootcause') return ['Root cause for "' + title + '" is identified with file/line evidence and minimal fix options.', 'Blast radius and handoff to the implementing developer are documented.']
  if (kind === 'architecture' || kind === 'analysis') return ['A concrete, justified decision for "' + title + '" is documented in ' + scopeLabel + ' with trade-offs, risks and impact.', 'The developer/QA can act on it without open blocking questions.']
  return ['Tests/checks for "' + title + '" are added and run in ' + scopeLabel + '; commands and results are recorded.', 'The scenario fails without the change and passes after it (where applicable); no unrelated regressions; defects are reported honestly.']
}

function slugify(value: string): string {
  return value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24)
}

function uniqueKey(kind: FollowUpKind, owner: FollowUpOwner, title: string, used: ReadonlySet<string>): string {
  const role = owner.roleId.replace(/-dev$/, '').replace(/[^a-z0-9]+/g, '')
  const base = ('fu-' + kind.slice(0, 6) + '-' + role.slice(0, 7) + '-' + (slugify(title) || 'task')).replace(/-+$/g, '').slice(0, 34)
  let key = base
  let suffix = 2
  while (used.has(key) || !KEY_RE.test(key)) { key = (base.slice(0, 36) + '-' + String(suffix)).slice(0, 40); suffix += 1 }
  return key
}

/** Build the follow-upTasks item for a routed proposal (validated/appended by task-additions). */
export function buildFollowUpTaskItem(input: FollowUpTaskInput): FollowUpTaskItem {
  const { run, sourceTask, proposal, owner, routedBy, usedKeys } = input
  const request = proposal.request
  const writeScopes = allowedScopesFor(owner, request, run, sourceTask)
  const acceptance = request.acceptanceCriteria ?? defaultCriteria(request.kind, request.title, writeScopes)
  const provenance = input.provenance ?? ('Requested by ' + sourceTask.key + ' (' + sourceTask.roleId + ', ' + sourceTask.stage + ') via followUpRequests; routed by ' + routedBy + ' to ' + owner.roleId + ':' + owner.stage + '.')
  const reason = request.reason === undefined ? '' : '\n\nWhy: ' + request.reason
  return {
    key: uniqueKey(request.kind, owner, request.title, usedKeys), title: request.title,
    description: (request.description + reason + '\n\n' + provenance).slice(0, MAX_DESCRIPTION + 500),
    roleId: owner.roleId, stage: owner.stage, dependsOn: [...proposal.dependsOn], writeScopes, acceptanceCriteria: acceptance,
    producesCode: CODE_STAGES.has(owner.stage),
  }
}

export function followUpOwnerLabel(owner: FollowUpOwner): string {
  return owner.roleId + ':' + owner.stage
}

/** True when a proposal for the same kind/owner/title is already in the current batch. */
export function batchDuplicate(proposals: readonly FollowUpProposal[], request: FollowUpRequest, owner: FollowUpOwner): FollowUpProposal | undefined {
  return proposals.find(proposal => proposal.request.kind === request.kind && proposal.heuristic.roleId === owner.roleId && titlesSimilar(proposal.request.title, request.title))
}

export { MAX_TITLE as FOLLOWUP_MAX_TITLE }
