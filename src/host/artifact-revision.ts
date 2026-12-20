/** Artifact revision workflow: validate pinpoint comments, plan, start a revision run and sync its status. */
import { randomUUID } from 'node:crypto'
import type {
  ArtifactComment,
  ArtifactRevision,
  OrchestratorSettings,
  Playbook,
  Run,
  RunMode,
  RoutingDecision,
  SkillId,
  TaskSeed,
} from '../core/types.ts'
import type { ArtifactCommentInput, ArtifactRevisionRequest } from '../core/protocol.ts'
import { createRun as createRunState, getPlaybook, type RouterCatalog } from '../core/index.ts'
import { OrchestratorError, badRequest, conflict, notFound } from './errors.ts'
import { clipText, errorMessage, isActive, nowIso } from './service-helpers.ts'
import { planRevisionOp, revisionTaskDescription } from './revision-plan.ts'
import type { RevisionPlan } from './service-helpers.ts'
import type { RunEventEmitter, RunPersister } from './ops-types.ts'
import type { ScoutLlm } from './scout.ts'
import type { StateStore } from './store.ts'

export interface ArtifactRevisionDeps extends RunEventEmitter, RunPersister {
  store: StateStore
  catalog: () => RouterCatalog
  catalogRevision: (catalog: RouterCatalog) => string
  defaultCwd: () => string | undefined
  analyst: () => Promise<ScoutLlm | undefined>
}

export interface ArtifactRevisionResult {
  revision: ArtifactRevision
  run: Run
  sourceRun: Run
}

interface RevisionRecordInput {
  revisionId: string
  source: Run
  run: Run
  comments: ArtifactComment[]
  note: string | undefined
  plan: RevisionPlan
  now: string
}

interface RevisionAttachInput {
  source: Run
  revision: ArtifactRevision
  comments: readonly ArtifactComment[]
  plan: RevisionPlan
  run: Run
  revisionId: string
}

interface RevisionAnnounceInput {
  run: Run
  routing: RoutingDecision
  playbook: Playbook
  plan: RevisionPlan
  source: Run
  revisionId: string
  mode: RunMode
}

interface RevisionRoutingInput {
  deps: ArtifactRevisionDeps
  source: Run
  plan: RevisionPlan
  playbook: Playbook
  catalog: RouterCatalog
}

interface RevisionTaskInput {
  source: Run
  comments: readonly ArtifactComment[]
  note: string | undefined
  plan: RevisionPlan
}

interface RevisionRunInput {
  runId: string
  source: Run
  mode: RunMode
  cwd: string | undefined
  playbook: Playbook
  routing: RoutingDecision
  task: TaskSeed
  limits: OrchestratorSettings['review']
  now: string
}

function requireRunId(input: ArtifactRevisionRequest): string {
  if (input === null || typeof input !== 'object') throw badRequest('Expected a JSON object.')
  if (typeof input.runId !== 'string' || input.runId.trim() === '') throw badRequest('runId is required.')
  return input.runId
}

function resolveRevisionSource(store: StateStore, input: ArtifactRevisionRequest): Run {
  const runId = requireRunId(input)
  const source = store.getRun(runId)
  if (!source) throw notFound('Unknown run: ' + runId)
  if (!source.artifact) throw badRequest('Run has no final artifact to revise.')
  if (isActive(source.status)) throw conflict('Run is still active; wait until the final artifact is ready.')
  if (source.status !== 'completed' && source.status !== 'needs_human') throw badRequest('Only a completed or escalated run can be sent for revision (current status: ' + source.status + ').')
  return source
}

function assertRevisionComments(input: ArtifactRevisionRequest): void {
  if (!Array.isArray(input.comments) || input.comments.length === 0) throw badRequest('At least one pinpoint comment is required.')
  if (input.comments.length > 12) throw badRequest('At most 12 comments can be sent in one revision request.')
}

function assertRevisionNote(note: unknown): void {
  if (note !== undefined && (typeof note !== 'string' || note.length > 4000)) throw badRequest('note must be a string up to 4000 characters.')
}

function parseCommentText(raw: ArtifactCommentInput, index: number): string {
  const text = typeof raw.text === 'string' ? raw.text.trim() : ''
  if (text.length === 0 || text.length > 2000) throw badRequest('comments[' + String(index) + '].text must be 1..2000 characters.')
  return text
}

function parseCommentQuote(raw: ArtifactCommentInput, index: number): string | undefined {
  const quote = typeof raw.quote === 'string' ? raw.quote.trim() : ''
  if (quote.length > 1000) throw badRequest('comments[' + String(index) + '].quote is too long (max 1000 characters).')
  return quote === '' ? undefined : quote
}

function parseCommentLine(line: unknown, index: number): number | undefined {
  if (line === undefined) return undefined
  if (typeof line !== 'number' || !Number.isInteger(line) || line < 1 || line > 1_000_000) throw badRequest('comments[' + String(index) + '].line must be a positive integer.')
  return line
}

function parseCommentFile(file: unknown): string | undefined {
  return typeof file === 'string' && file.trim() !== '' ? clipText(file.trim(), 300) : undefined
}

function parseRevisionComment(raw: ArtifactCommentInput, index: number, now: string): ArtifactComment {
  if (raw === null || typeof raw !== 'object') throw badRequest('comments[' + String(index) + '] must be an object.')
  const text = parseCommentText(raw, index)
  const quote = parseCommentQuote(raw, index)
  const line = parseCommentLine(raw.line, index)
  const file = parseCommentFile(raw.file)
  return {
    id: 'c-' + randomUUID().slice(0, 8),
    text,
    ...(quote !== undefined ? { quote } : {}),
    ...(line !== undefined ? { line } : {}),
    ...(file !== undefined ? { file } : {}),
    createdAt: now,
  }
}

function resolveRevisionPlaybook(source: Run): Playbook {
  const playbook = getPlaybook(source.playbookId) ?? getPlaybook('coding')
  if (playbook === undefined) throw new OrchestratorError('internal', 'No playbook is available to build a revision run.', 500)
  return playbook
}

function buildRevisionPlaybook(sourcePlaybook: Playbook): Playbook {
  const reviewSkills = [...new Set([...sourcePlaybook.finalReview.skillIds, 'review-core', 'review-final', 'delivery'])] as SkillId[]
  return {
    ...sourcePlaybook,
    finalReview: { ...sourcePlaybook.finalReview, required: true, reviewerRoleId: 'teamlead', skillIds: reviewSkills },
  }
}

function buildRevisionRouting(input: RevisionRoutingInput): RoutingDecision {
  const { deps, plan, playbook, catalog } = input
  return {
    source: 'user',
    playbookId: playbook.id,
    roleIds: [plan.roleId, 'reviewer'],
    expertRoleId: plan.roleId,
    skillIds: plan.skillIds,
    reviewDepth: 'strict',
    confidence: 1,
    fallbackReason: 'revision-request',
    catalogRevision: deps.catalogRevision(catalog),
    rationale: 'Owner revision request; teamlead selected ' + plan.roleId + ' with ' + (plan.skillIds.length > 0 ? plan.skillIds.join(', ') : 'role defaults') + ' (' + plan.source + ')',
  }
}

function buildRevisionTask(input: RevisionTaskInput): TaskSeed {
  return {
    key: 'revision',
    title: input.plan.title,
    description: revisionTaskDescription(input.source, input.comments, input.note, input.plan),
    roleId: input.plan.roleId,
    // A revision task is a text/artifact edit, not a code-diff task; 'revision'
    // keeps the code-evidence gate from misfiring on prose-only artifacts while
    // review + final gate still apply.
    stage: 'revision',
    dependsOnKeys: [],
    skillIds: input.plan.skillIds,
    acceptanceCriteria: input.plan.acceptanceCriteria,
    writeScopes: input.source.artifact?.files ?? [],
    review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: ['review-core', 'review-code'] as SkillId[] },
    producesCode: false,
  }
}

function createRevisionRun(input: RevisionRunInput): Run {
  try {
    const run = createRunState({
      id: input.runId,
      request: input.source.request,
      ...(input.cwd !== undefined ? { cwd: input.cwd } : {}),
      mode: input.mode,
      demo: input.mode === 'demo',
      playbook: input.playbook,
      routing: input.routing,
      tasks: [input.task],
      limits: input.limits,
      now: input.now,
    })
    run.status = 'running'
    run.startedAt = input.now
    run.revisionOf = input.source.id
    return run
  } catch (error) {
    throw new OrchestratorError('internal', 'Could not create revision run: ' + errorMessage(error), 500)
  }
}

function buildRevisionRecord(input: RevisionRecordInput): ArtifactRevision {
  return {
    id: input.revisionId,
    sourceRunId: input.source.id,
    revisionRunId: input.run.id,
    comments: input.comments,
    ...(input.note !== undefined ? { note: input.note } : {}),
    createdAt: input.now,
    status: 'running',
    planSource: input.plan.source,
    plannedRoleId: input.plan.roleId,
    plannedSkillIds: input.plan.skillIds,
    planRationale: input.plan.rationale,
    taskTitle: input.plan.title,
  }
}

async function attachRevisionToSource(deps: ArtifactRevisionDeps, input: RevisionAttachInput): Promise<void> {
  const { source, revision, comments, plan, run, revisionId } = input
  source.artifactRevisions = [...(source.artifactRevisions ?? []), revision]
  deps.emit(source, 'artifact.revision_requested', 'Revision ' + revisionId + ' requested: ' + String(comments.length) + ' comment(s); teamlead selected ' + plan.roleId + ' (' + plan.source + ') → ' + run.id, undefined, {
    revisionId,
    revisionRunId: run.id,
    comments: comments.length,
    roleId: plan.roleId,
    skillIds: plan.skillIds,
    planSource: plan.source,
  })
  await deps.persist(source)
}

async function announceRevisionRun(deps: ArtifactRevisionDeps, input: RevisionAnnounceInput): Promise<void> {
  const { run, routing, playbook, plan, source, revisionId, mode } = input
  deps.emit(run, 'route.decided', 'Revision: teamlead selected ' + plan.roleId + ' with ' + (plan.skillIds.length > 0 ? plan.skillIds.join(', ') : 'role defaults') + ' (' + plan.source + ')', undefined, {
    source: plan.source,
    playbookId: playbook.id,
    roleIds: routing.roleIds,
    skillIds: plan.skillIds,
    revisionOf: source.id,
    revisionId,
  })
  deps.emit(run, 'run.started', 'Revision run started in ' + mode + ' mode', undefined, { mode, revisionOf: source.id, revisionId })
  await deps.persist(run)
}

/** Send pinpoint artifact comments back to the teamlead, who picks a subagent + skills and starts a revision run. */
export async function requestArtifactRevisionOp(deps: ArtifactRevisionDeps, input: ArtifactRevisionRequest): Promise<ArtifactRevisionResult> {
  const source = resolveRevisionSource(deps.store, input)
  assertRevisionComments(input)
  assertRevisionNote(input.note)
  const now = nowIso()
  const comments = input.comments.map((raw, index) => parseRevisionComment(raw, index, now))
  const note = typeof input.note === 'string' && input.note.trim() !== '' ? input.note.trim() : undefined
  const catalog = deps.catalog()
  const plan = await planRevisionOp({ store: deps.store, catalog, analyst: deps.analyst }, { source, comments, note })
  const settings = deps.store.getSettings()
  const basePlaybook = buildRevisionPlaybook(resolveRevisionPlaybook(source))
  const revisionId = 'rev-' + randomUUID().slice(0, 8)
  const runId = 'run-' + randomUUID().slice(0, 8)
  const mode = source.mode
  const cwd = source.cwd ?? (mode === 'live' ? deps.defaultCwd() : undefined)
  if (mode === 'live' && cwd === undefined) throw badRequest('No working directory is available for a live revision run.')
  const routing = buildRevisionRouting({ deps, source, plan, playbook: basePlaybook, catalog })
  const taskSeed = buildRevisionTask({ source, comments, note, plan })
  const run = createRevisionRun({ runId, source, mode, cwd, playbook: basePlaybook, routing, task: taskSeed, limits: { ...settings.review }, now })
  const revision = buildRevisionRecord({ revisionId, source, run, comments, note, plan, now })
  await attachRevisionToSource(deps, { source, revision, comments, plan, run, revisionId })
  await announceRevisionRun(deps, { run, routing, playbook: basePlaybook, plan, source, revisionId, mode })
  return { revision, run, sourceRun: source }
}
