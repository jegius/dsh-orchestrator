/**
 * Small-PR delivery orchestration: baseline init, per-task PR creation and PR status transitions.
 * Git mechanics live in pr-git.ts; human-gate completion and approve/merge live in pr-merge.ts.
 */
import type { Run, Task } from '../core/types.ts'
import { humanGateCopy } from '../core/human-gate-text.ts'
import { prDocPath, prSummaryLines, SMALL_PR_LIMITS, splitPrFileChunks, validatePrFiles, type PullRequest, type PullRequestStatus, type GitBaseline, type RunDelivery } from '../core/delivery.ts'
import { captureGitBaseline, collectTaskChanges, createPrBranch, deletePrBranches, validateCollectedFiles, withRunLock } from './pr-git.ts'
import { pushBranchToOrigin } from './git-push.ts'
import { filterLimitErrors } from '../core/pr-limits.ts'

export type DeliveryEmit = (type: string, message: string, data?: Record<string, unknown>) => void

export interface DeliveryDeps {
  run: Run
  emit: DeliveryEmit
  persist: () => Promise<void>
}

const PR_PLAYBOOK_IDS: ReadonlySet<string> = new Set(['coding', 'fullstack', 'bugfix'])
const PR_AUTHOR_ROLES: ReadonlySet<string> = new Set(['backend-dev', 'frontend-dev', 'tester'])
const PR_AUTHOR_STAGES: ReadonlySet<string> = new Set(['implementation', 'fix', 'testing', 'regression', 'reproduce'])

export function ensureDelivery(run: Run): RunDelivery {
  run.delivery = run.delivery ?? { humanGate: false, prs: [] }
  return run.delivery
}

function nextPrNumber(run: Run): number {
  let max = 0
  for (const pr of run.delivery?.prs ?? []) {
    const value = Number.parseInt(pr.id.replace(/^PR-/, ''), 10)
    if (Number.isFinite(value) && value > max) max = value
  }
  return max + 1
}

/** Capture the git baseline before agents write; emits delivery.enabled / delivery.skipped for live PR playbooks. */
export async function initRunDelivery(deps: DeliveryDeps & { now: string }): Promise<void> {
  const { run, emit } = deps
  if (run.delivery?.git?.mode === 'none') return
  const delivery = ensureDelivery(run)
  if (delivery.baseline !== undefined) return
  if (run.mode !== 'live' || !PR_PLAYBOOK_IDS.has(run.playbookId)) return
  const baseline = await captureGitBaseline(run.cwd)
  delivery.baseline = baseline
  if (baseline.eligible) {
    emit('delivery.enabled', humanGateCopy().deliveryEnabled(delivery.humanGate, baseline.baseBranch, SMALL_PR_LIMITS.maxFilesPerPr, SMALL_PR_LIMITS.maxChangedLinesPerFile), { baseBranch: baseline.baseBranch, baseCommit: baseline.baseCommit, humanGate: delivery.humanGate })
  } else {
    emit('delivery.skipped', humanGateCopy().deliverySkipped(baseline.reason ?? 'not eligible'), { reason: baseline.reason ?? 'not eligible' })
  }
}

function prTitle(task: Task, part: number, parts: number): string {
  return task.title + (parts > 1 ? ' (part ' + String(part) + '/' + String(parts) + ')' : '')
}

function prRecord(input: { run: Run; task: Task; baseline: GitBaseline; files: readonly import('../core/delivery.ts').PullRequestFile[]; id: string; part: number; parts: number; now: string; created: { branch: string; commit: string; diff: string } }): PullRequest {
  const { run, task, baseline, files, id, part, parts, now, created } = input
  const changedLines = files.reduce((total, file) => total + file.changedLines, 0)
  return {
    id, runId: run.id, taskId: task.id, taskKey: task.key, roleId: task.roleId, stage: task.stage, part, parts,
    title: prTitle(task, part, parts), branch: created.branch, baseBranch: baseline.baseBranch, baseCommit: baseline.baseCommit,
    commit: created.commit, files: [...files], changedLines, diff: created.diff,
    summary: 'Small PR for ' + task.key + ': ' + String(files.length) + ' file(s), ' + String(changedLines) + ' changed line(s)',
    status: 'open', createdAt: now,
  }
}

interface PartContext {
  run: Run
  task: Task
  baseline: GitBaseline
  contents: ReadonlyMap<string, Buffer | undefined>
  chunks: readonly (readonly import('../core/delivery.ts').PullRequestFile[])[]
  emit: DeliveryEmit
  now: string
}

function blockReason(problems: readonly string[]): string {
  return 'Small PR limit: ' + problems.join(' ')
}

async function pushPrBranch(context: PartContext, branch: string): Promise<{ pushedAt?: string; pushError?: string; remote?: string; block?: string }> {
  const push = await pushBranchToOrigin(context.baseline.root, branch, { force: true })
  const data = { taskKey: context.task.key, branch, remote: push.remote }
  if (push.pushed) {
    context.emit('git.pushed', 'Git pushed PR branch ' + branch + ' → origin (task ' + context.task.key + ')', data)
    return { pushedAt: context.now, ...(push.remote ? { remote: 'origin' } : {}) }
  }
  if (!push.remote) {
    context.emit('git.push_skipped', 'Git push skipped for PR branch ' + branch + ': no origin remote configured', data)
    return {}
  }
  const error = push.error ?? 'git push failed'
  context.emit('git.push_failed', 'Git push failed for PR branch ' + branch + ': ' + error, { ...data, error })
  return { pushError: error, remote: 'origin', block: 'Git push failed for ' + branch + ': ' + error + '. Fix the remote/auth and Retry; PR branch remains local.' }
}

async function createPart(context: PartContext, index: number, number: number): Promise<string | undefined> {
  const files = context.chunks[index]
  if (files === undefined) return undefined
  const problems = filterLimitErrors(files, validatePrFiles(files))
  if (problems.length > 0) {
    const reason = blockReason(problems)
    context.emit('pr.blocked', reason, { taskKey: context.task.key, errors: problems })
    return reason
  }
  const part = index + 1
  const created = await createPrBranch({ cwd: context.baseline.root, baseline: context.baseline, runId: context.run.id, task: context.task, part, parts: context.chunks.length, files, contents: context.contents })
  const pushed = await pushPrBranch(context, created.branch)
  const id = 'PR-' + String(number).padStart(2, '0')
  const pr = prRecord({ run: context.run, task: context.task, baseline: context.baseline, files, id, part, parts: context.chunks.length, now: context.now, created })
  if (pushed.pushedAt !== undefined) pr.pushedAt = pushed.pushedAt
  if (pushed.pushError !== undefined) pr.pushError = pushed.pushError
  if (pushed.remote !== undefined) pr.remote = pushed.remote
  ensureDelivery(context.run).prs.push(pr)
  context.emit('pr.created', id + ' created: ' + pr.title + ' — branch ' + pr.branch + ' → ' + pr.baseBranch + ', ' + String(files.length) + ' file(s), ' + String(pr.changedLines) + ' changed line(s)' + (context.chunks.length > 1 ? ' (part ' + String(part) + '/' + String(context.chunks.length) + ')' : ''), {
    prId: pr.id, taskKey: context.task.key, branch: pr.branch, baseBranch: pr.baseBranch, files: files.map(file => file.path), changedLines: pr.changedLines, part, parts: context.chunks.length, docPath: prDocPath(pr), pushed: pr.pushedAt !== undefined, ...(pr.pushError !== undefined ? { pushError: pr.pushError } : {}),
  })
  if (pushed.block !== undefined) return pushed.block
  return await createPart(context, index + 1, number + 1)
}

async function priorPrsCleanup(run: Run, task: Task, baseline: GitBaseline): Promise<void> {
  const prior = (run.delivery?.prs ?? []).filter(pr => pr.taskId === task.id)
  if (prior.length === 0) return
  await deletePrBranches(baseline.root, prior.map(pr => pr.branch))
  run.delivery = { ...ensureDelivery(run), prs: (run.delivery?.prs ?? []).filter(pr => pr.taskId !== task.id) }
}

function eligibleBaseline(run: Run, task: Task): GitBaseline | undefined {
  const baseline = run.delivery?.baseline
  if (run.mode !== 'live' || !PR_PLAYBOOK_IDS.has(run.playbookId) || !baseline?.eligible) return undefined
  return PR_AUTHOR_ROLES.has(task.roleId) && PR_AUTHOR_STAGES.has(task.stage) ? baseline : undefined
}

async function createTaskPrs(context: { run: Run; task: Task; baseline: GitBaseline; emit: DeliveryEmit; now: string }): Promise<string | undefined> {
  const { run, task, baseline, emit, now } = context
  const collected = await collectTaskChanges({ cwd: baseline.root, baseline, scopes: task.writeScopes })
  const limitErrors = filterLimitErrors(collected.files, validateCollectedFiles(collected.files))
  if (limitErrors.length > 0) {
    const reason = blockReason(limitErrors)
    emit('pr.blocked', reason, { taskKey: task.key, errors: limitErrors })
    return reason
  }
  if (collected.files.length === 0) {
    emit('pr.none', 'No code/test changes found for ' + task.key + ' inside its write scope; no PR created.', { taskKey: task.key })
    return undefined
  }
  await priorPrsCleanup(run, task, baseline)
  const contextParts: PartContext = { run, task, baseline, contents: collected.contents, chunks: splitPrFileChunks(collected.files), emit, now }
  return await createPart(contextParts, 0, nextPrNumber(run))
}

/** Create small PR(s) for one coder/QA task attempt; returns a block reason when a file exceeds the limit. */
export async function prepareTaskPullRequests(deps: DeliveryDeps & { task: Task; now: string }): Promise<string | undefined> {
  const { run, task, emit, now } = deps
  const baseline = eligibleBaseline(run, task)
  if (baseline === undefined) return undefined
  return await withRunLock(run.id, async () => await createTaskPrs({ run, task, baseline, emit, now }))
}

function markPrs(prs: readonly PullRequest[], status: PullRequestStatus, now: string, field: 'reviewedAt' | 'testedAt' | 'readyAt' | 'mergedAt'): PullRequest[] {
  const changed: PullRequest[] = []
  for (const pr of prs) {
    if (pr.status === 'merged' || pr.status === 'merge_failed') continue
    if (pr.status === 'ready_for_merge' && status !== 'tested' && status !== 'reviewed') continue
    pr.status = status
    pr[field] = now
    if (status === 'tested' && pr.reviewedAt === undefined) pr.reviewedAt = now
    changed.push(pr)
  }
  return changed
}

interface Transition {
  status: PullRequestStatus
  field: 'reviewedAt' | 'testedAt' | 'readyAt'
  event: string
  describe: (pr: PullRequest, task: Task) => string
}

function transitionFor(task: Task): Transition | undefined {
  if ((task.roleId === 'backend-dev' || task.roleId === 'frontend-dev') && (task.stage === 'implementation' || task.stage === 'fix')) {
    return { status: 'reviewed', field: 'reviewedAt', event: 'pr.reviewed', describe: (pr, t) => pr.id + ' reviewed: ' + pr.title + ' by ' + t.key + ' independent review' }
  }
  if (task.roleId === 'tester' && ['testing', 'regression', 'reproduce'].includes(task.stage)) {
    return { status: 'tested', field: 'testedAt', event: 'pr.tested', describe: (pr, t) => pr.id + ' tested: ' + pr.title + ' — QA evidence recorded in ' + t.key }
  }
  if (task.roleId === 'teamlead' && task.stage === 'lead_review') {
    return { status: 'ready_for_merge', field: 'readyAt', event: 'pr.ready', describe: pr => pr.id + ' ready for merge: ' + pr.title + ' — reviewed, tested and prepared into ' + pr.baseBranch }
  }
  return undefined
}

/** Update PR statuses when a task passes review: coder -> reviewed, QA -> tested, lead review -> ready_for_merge. */
export function onTaskPassed(deps: DeliveryDeps & { task: Task; now: string }): void {
  const { run, task, emit, now } = deps
  if (task.status !== 'done') return
  const delivery = run.delivery
  if (delivery === undefined || delivery.prs.length === 0) return
  const transition = transitionFor(task)
  if (transition === undefined) return
  const targets = transition.status === 'reviewed' ? delivery.prs.filter(pr => pr.taskId === task.id) : delivery.prs
  for (const pr of markPrs(targets, transition.status, now, transition.field)) {
    emit(transition.event, transition.describe(pr, task), { prId: pr.id, taskKey: task.key })
  }
}

export function appendPrsToArtifact(run: Run, note?: string): void {
  const block = prSummaryLines(run).join('\n')
  if (block === '') return
  if (run.artifact === undefined) {
    run.artifact = { summary: note ?? 'Small PR delivery', content: block }
    return
  }
  const existing = run.artifact.content ?? ''
  if (!existing.includes('## Small pull requests')) run.artifact = { ...run.artifact, content: (existing === '' ? run.artifact.summary : existing) + '\n\n' + block }
  if (note !== undefined && note !== '' && !run.artifact.summary.includes(note)) run.artifact = { ...run.artifact, summary: run.artifact.summary + '\n\n' + note }
}

export function markReady(run: Run, now: string): void {
  const delivery = ensureDelivery(run)
  for (const pr of delivery.prs) {
    if (pr.status === 'merged' || pr.status === 'ready_for_merge') continue
    pr.status = 'ready_for_merge'
    pr.readyAt = pr.readyAt ?? now
  }
}
