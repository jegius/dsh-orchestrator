/** Lead triage host flow: create a teamlead decomposition task for a stuck task; apply retry/supersede when it passes. */
import { buildTriageDescription, buildTriageRetryContext, isLeadTriageTask, LEAD_VERIFY_MARKER, triageAction, triageDependencyPolicy, triageGuidance, triageRoundsOf, triageSourceId, type TriageMode } from '../core/lead-triage.ts'
import { promoteReadyTasks } from '../core/run.ts'
import type { Run, Task, TaskId } from '../core/types.ts'
import { deleteRemoteBranches } from './git-push.ts'
import { deletePrBranches } from './pr-git.ts'
import { backupBranch, snapshotWorkingTree } from './wip-snapshot.ts'

export interface LeadTriageDeps {
  run: Run
  now: string
  emit: (type: string, message: string, taskId?: TaskId, data?: Record<string, unknown>) => void
  persist: () => Promise<void>
}

function uniqueIds(ids: readonly string[]): TaskId[] {
  return [...new Set(ids)] as TaskId[]
}

function nextTaskId(run: Run): TaskId {
  let max = 0
  for (const task of run.tasks) {
    const match = /^t(\d+)$/.exec(task.id)
    if (match?.[1] !== undefined) max = Math.max(max, Number(match[1]))
  }
  return 't' + String(max + 1)
}

function newTriageKey(run: Run, sourceKey: string): string {
  const base = ('triage-' + sourceKey).replace(/[^a-z0-9-]/gi, '-').slice(0, 32)
  const taken = new Set(run.tasks.map(task => task.key))
  let key = base
  let suffix = 2
  while (taken.has(key)) { key = base + '-' + String(suffix); suffix += 1 }
  return key.slice(0, 40)
}

function buildTriageTask(input: { run: Run; source: Task; reason: string; now: string }): Task {
  const { run, source, reason, now } = input
  return {
    id: nextTaskId(run), runId: run.id, key: newTriageKey(run, source.key), title: 'Lead triage: ' + source.title,
    description: buildTriageDescription({ run, source, reason }), roleId: 'teamlead', stage: 'lead_review', status: 'backlog', dependsOn: [],
    skillIds: [], acceptanceCriteria: [
      'Triage artifact states TRIAGE_ACTION (supersede or retry), explains the stuck task and either contains one valid followUpTasks block or explicitly states no follow-up tasks are needed',
      'Follow-up tasks (if any) fit the role/stage competences, have dependencies/write scopes/acceptance criteria, and do not depend on the stuck source task or its dependents',
      'No code, tests, architecture or analysis is implemented by this triage task',
    ],
    writeScopes: [], review: { required: true, depth: run.routing.reviewDepth ?? 'strict', reviewerRoleId: 'reviewer', skillIds: ['review-core', 'review-architecture'], maxRevisions: run.limits.maxRevisionsPerTask },
    attempts: 0, reviewRound: 0, reviews: [], createdAt: now, updatedAt: now,
  }
}


const JSON_FENCE = /(```json\s*)([\s\S]*?)(\s*```)/i

interface TriageFollowUp {
  key?: unknown
  dependsOn?: unknown
  roleId?: unknown
  stage?: unknown
  writeScopes?: unknown
}

interface TriageBlock {
  followUpTasks?: TriageFollowUp[]
}

function scopeWithin(outer: string, inner: string): boolean {
  const a = outer.replace(/\\/g, '/').replace(/^\.?\/+/, '').replace(/\/+$/, '')
  const b = inner.replace(/\\/g, '/').replace(/^\.?\/+/, '').replace(/\/+$/, '')
  return b === a || b.startsWith(a + '/')
}

function duplicatesOpenTask(run: Run, triageTask: Task, source: Task, item: TriageFollowUp): boolean {
  const key = typeof item.key === 'string' ? item.key : ''
  if (run.tasks.some(task => task.id !== triageTask.id && task.key === key)) return true
  const scopes = Array.isArray(item.writeScopes) ? item.writeScopes.filter((scope): scope is string => typeof scope === 'string') : []
  if (scopes.length === 0) return false
  if (item.stage === 'implementation' || item.stage === 'fix') return false
  return run.tasks.some(task => task.id !== triageTask.id && task.id !== source.id && !isLeadTriageTask(task) && task.status !== 'done' && task.status !== 'cancelled'
    && task.roleId === item.roleId && task.stage === item.stage && task.writeScopes.length > 0 && task.writeScopes.every(scope => scopes.some(outer => scopeWithin(outer, scope))))
}

function dropDuplicateFollowUps(run: Run, triageTask: Task, source: Task, parsed: TriageBlock): boolean {
  if (!Array.isArray(parsed.followUpTasks)) return false
  const kept: NonNullable<TriageBlock['followUpTasks']> = []
  const dropped = new Set<string>()
  for (const item of parsed.followUpTasks) {
    if (duplicatesOpenTask(run, triageTask, source, item)) { if (typeof item.key === 'string') dropped.add(item.key); continue }
    kept.push(item)
  }
  if (kept.length === parsed.followUpTasks.length) return false
  for (const item of kept) {
    if (Array.isArray(item.dependsOn)) item.dependsOn = item.dependsOn.filter(dep => !(typeof dep === 'string' && dropped.has(dep)))
  }
  parsed.followUpTasks = kept
  return true
}

function stripUnsafeDeps(parsed: TriageBlock, existingSafe: ReadonlySet<string>): boolean {
  if (!Array.isArray(parsed.followUpTasks)) return false
  const newKeys = new Set(parsed.followUpTasks.map(item => (typeof item.key === 'string' ? item.key : '')).filter(key => key !== ''))
  const safe = new Set([...existingSafe, ...newKeys])
  let changed = false
  for (const item of parsed.followUpTasks) {
    if (!Array.isArray(item.dependsOn)) continue
    const filtered = item.dependsOn.filter(dep => typeof dep === 'string' && dep !== item.key && safe.has(dep))
    if (filtered.length === item.dependsOn.length) continue
    item.dependsOn = filtered
    changed = true
  }
  return changed
}

function sanitizeBlock(input: { run: Run; triageTask: Task; source: Task; content: string; match: RegExpExecArray }): boolean {
  const { run, triageTask, source, content, match } = input
  try {
    const parsed = JSON.parse(match[2] ?? '') as TriageBlock
    const deduped = dropDuplicateFollowUps(run, triageTask, source, parsed)
    const stripped = stripUnsafeDeps(parsed, new Set(triageDependencyPolicy(run, source).safe))
    if (!deduped && !stripped) return false
    const serialized = JSON.stringify(parsed)
    const artifact = triageTask.artifact
    if (artifact === undefined) return false
    triageTask.artifact = { ...artifact, content: content.slice(0, match.index) + (match[1] ?? '') + serialized + (match[3] ?? '') + content.slice(match.index + match[0].length) }
    return true
  } catch {
    return false
  }
}

/** Strip unsafe dependsOn keys from a triage followUpTasks block before the lead-gate validation (cycles with source/dependents). */
export function sanitizeTriageFollowUps(run: Run, triageTask: Task): boolean {
  if (!isLeadTriageTask(triageTask) || triageTask.artifact === undefined) return false
  const source = sourceOfTriage(run, triageTask)
  const content = triageTask.artifact.content ?? ''
  const match = source === undefined ? null : JSON_FENCE.exec(content)
  if (source === undefined || match === null) return false
  return sanitizeBlock({ run, triageTask, source, content, match })
}

/** Create a teamlead triage task and pause the stuck source behind it; the source becomes runnable after triage (+ follow-ups). */
export async function applyLeadTriage(deps: LeadTriageDeps, source: Task, reason: string): Promise<Task> {
  const triage = buildTriageTask({ run: deps.run, source, reason, now: deps.now })
  deps.run.tasks.push(triage)
  const round = triageRoundsOf(source) + 1
  Object.assign(source, {
    triageRounds: round, status: 'backlog', error: undefined, blockedReason: undefined, finishedAt: undefined,
    retryContext: '[lead-triage] Teamlead triage ' + triage.key + ' requested; task is paused until triage and its follow-ups complete.\nBlock reason: ' + reason.slice(0, 900),
    autoRetries: 0, revisionsUsed: 0, guardRedirects: 0, guardSignatures: [], artifactRejects: 0,
    dependsOn: uniqueIds([...source.dependsOn, triage.id]), updatedAt: deps.now,
  })
  Object.assign(deps.run, { updatedAt: deps.now })
  deps.emit('task.added', 'Lead triage ' + triage.key + ' requested for stuck ' + source.key + ' (' + source.roleId + '/' + source.stage + ') → teamlead lead_review', triage.id, { leadTriage: true, from: source.key, sourceTaskId: source.id, roleId: 'teamlead', stage: 'lead_review', dependsOn: [] })
  deps.emit('task.lead_triage', 'Lead triage requested for ' + source.key + ' (stuck: ' + reason.replace(/\s+/g, ' ').slice(0, 180) + ') → ' + triage.key, source.id, { taskKey: source.key, triageTaskId: triage.id, triageKey: triage.key, round, reason: reason.slice(0, 600) })
  await deps.persist()
  return triage
}

function descendantsOfSource(run: Run, sourceId: TaskId): Set<string> {
  const out = new Set<string>()
  let grew = true
  while (grew) {
    grew = false
    for (const task of run.tasks) {
      if (task.id === sourceId || out.has(task.id)) continue
      if (task.dependsOn.some(dep => dep === sourceId || out.has(dep))) { out.add(task.id); grew = true }
    }
  }
  return out
}

async function removeStaleSourcePrs(deps: LeadTriageDeps, source: Task): Promise<void> {
  const delivery = deps.run.delivery
  if (delivery === undefined) return
  const stale = (delivery.prs ?? []).filter(pr => pr.taskId === source.id)
  if (stale.length === 0) return
  deps.run.delivery = { ...delivery, prs: (delivery.prs ?? []).filter(pr => pr.taskId !== source.id) }
  for (const pr of stale) deps.emit('pr.superseded', 'Stale PR ' + pr.id + ' removed after lead triage superseded ' + source.key + ' (' + pr.branch + ')', source.id, { prId: pr.id, taskKey: source.key, branch: pr.branch })
  const root = delivery.baseline?.root
  if (root === undefined) return
  await Promise.all(stale.map(async pr => {
    const backup = await backupBranch(root, pr.branch, { runId: deps.run.id, label: 'pr-supersede-' + pr.id, now: deps.now })
    if (backup !== undefined) deps.emit('git.branch_backup', 'Backed up PR branch ' + pr.branch + ' before deletion: ' + backup.commit.slice(0, 8) + ' @ ' + backup.ref, source.id, { ...backup, prId: pr.id, branch: pr.branch })
  }))
  const branches = stale.map(pr => pr.branch)
  await deletePrBranches(root, branches)
  await deleteRemoteBranches(root, branches)
}

function verifyReview(run: Run): Task['review'] {
  return { required: true, depth: run.routing.reviewDepth ?? 'strict', reviewerRoleId: 'reviewer', skillIds: ['review-core', 'review-tests'], maxRevisions: run.limits.maxRevisionsPerTask }
}

function stripAddedDeps(run: Run, source: Task, triageTask: Task, added: readonly Task[]): void {
  const descendants = descendantsOfSource(run, source.id)
  for (const task of added) task.dependsOn = task.dependsOn.filter(id => id !== source.id && !descendants.has(id) && id !== triageTask.id)
}

function verifyFields(triageKey: string, sourceKey: string, followUpKeys: readonly string[]): Pick<Task, 'title' | 'description' | 'writeScopes' | 'acceptanceCriteria'> {
  return {
    title: 'Verify lead triage: ' + sourceKey, writeScopes: ['test-results/'],
    description: LEAD_VERIFY_MARKER + 'Original ' + sourceKey + ' was decomposed by lead triage ' + triageKey + ' into: ' + (followUpKeys.join(', ') || 'follow-ups') + '. Do NOT redo the original scope; verify the follow-up results and regression evidence, report concise evidence, and make no code changes outside integration fixes.',
    acceptanceCriteria: [
      'Follow-up tasks from lead triage ' + triageKey + ' are complete and their results are integrated',
      'Verification evidence (commands/artifacts/diff inspection) covers the follow-up deliverables and regressions',
      'No code changes outside integration fixes; remaining gaps are reported as follow-ups',
    ],
  }
}

function prepareSource(source: Task, input: { triage: Task; mode: TriageMode; guidance: string; followUpKeys: readonly string[]; addedIds: readonly TaskId[]; now: string }): void {
  delete source.latestReviewId
  delete source.producesCode
  delete source.verification
  Object.assign(source, {
    status: 'backlog', error: undefined, blockedReason: undefined, finishedAt: undefined,
    retryContext: buildTriageRetryContext({ triageKey: input.triage.key, mode: input.mode, guidance: input.guidance, followUpKeys: input.followUpKeys }),
    dependsOn: uniqueIds([...source.dependsOn, input.triage.id, ...input.addedIds]),
    autoRetries: 0, revisionsUsed: 0, guardRedirects: 0, guardSignatures: [], artifactRejects: 0,
    revisionFeedback: undefined, reviews: [], reviewRound: 0, updatedAt: input.now,
  })
}

async function applySupersede(deps: LeadTriageDeps, source: Task, triageTask: Task, followUpKeys: readonly string[]): Promise<void> {
  await removeStaleSourcePrs(deps, source)
  Object.assign(source, verifyFields(triageTask.key, source.key, followUpKeys), { roleId: 'tester', stage: 'testing', skillIds: [], review: verifyReview(deps.run) })
  deps.emit('task.superseded', 'Lead triage superseded ' + source.key + ': source converted to tester verification after follow-ups [' + followUpKeys.join(', ') + ']', source.id, { taskKey: source.key, triageKey: triageTask.key, followUpKeys, mode: 'supersede' })
}

function emitRetryTriage(deps: LeadTriageDeps, source: Task, triageTask: Task, followUpKeys: readonly string[]): void {
  deps.emit('task.triage_completed', 'Lead triage ' + triageTask.key + ' → retry ' + source.key + ' with guidance' + (followUpKeys.length > 0 ? ' after follow-ups [' + followUpKeys.join(', ') + ']' : ''), source.id, { taskKey: source.key, triageKey: triageTask.key, followUpKeys, mode: 'retry' })
}

function sourceOfTriage(run: Run, triageTask: Task): Task | undefined {
  const sourceId = triageSourceId(triageTask)
  return sourceId === undefined ? undefined : run.tasks.find(task => task.id === sourceId)
}

function triageMode(content: string, added: readonly Task[]): TriageMode {
  return triageAction(content) === 'supersede' && added.length > 0 ? 'supersede' : 'retry'
}

/** After the triage task passes: retry the source with fresh budgets or convert it into verification of the follow-ups. */
export async function finalizeLeadTriage(deps: LeadTriageDeps & { triageTask: Task; added: readonly Task[] }): Promise<boolean> {
  const { run, triageTask, added, now } = deps
  if (!isLeadTriageTask(triageTask)) return false
  const source = sourceOfTriage(run, triageTask)
  if (source === undefined) return false
  stripAddedDeps(run, source, triageTask, added)
  const addedIds = added.map(task => task.id)
  const followUpKeys = added.map(task => task.key)
  const content = triageTask.artifact?.content ?? triageTask.artifact?.summary ?? ''
  const mode = triageMode(content, added)
  prepareSource(source, { triage: triageTask, mode, guidance: triageGuidance(content), followUpKeys, addedIds, now })
  if (mode === 'supersede') {
    const snapshot = await snapshotWorkingTree(deps.run.cwd, { runId: deps.run.id, label: 'before-supersede-' + source.key, now: deps.now })
    if (snapshot !== undefined) deps.emit('git.wip_snapshot', 'WIP snapshot before superseding ' + source.key + ': ' + snapshot.commit.slice(0, 8) + ' @ ' + snapshot.ref, source.id, { ...snapshot, reason: 'supersede' })
    await applySupersede(deps, source, triageTask, followUpKeys)
  } else emitRetryTriage(deps, source, triageTask, followUpKeys)
  promoteReadyTasks(run, now)
  Object.assign(run, { updatedAt: now })
  await deps.persist()
  return true
}
