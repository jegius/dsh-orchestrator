/** Pure view-model derivation for the teamlead chat (no React, no I/O). */
import type { ArtifactRevision, ChatTurn, OrchestratorState, Run, Task } from '../../core/types.ts'
import { isActiveRunStatus, playbookFor, runStats } from '../model.ts'
import type { Lang, StringKey } from '../strings.ts'

export const CHAT_SUGGESTIONS: readonly StringKey[] = ['chat.suggestion.1', 'chat.suggestion.2', 'chat.suggestion.3', 'chat.suggestion.4']

export interface ChatOverview {
  turns: ChatTurn[]
  leadTitle: string
  existingRun: Run | undefined
  busy: boolean
  lastRevision: ArtifactRevision | undefined
  lastViewRun: Run | undefined
  lastProgress: string
}

export interface ChatLeadView {
  run: Run | undefined
  viewRun: Run | undefined
  playbookTitle: string
  roles: string
  revisions: ArtifactRevision[]
  latestRevision: ArtifactRevision | undefined
  isRevisionView: boolean
  artifactRun: Run | undefined
  stats: { done: number; total: number }
  currentTask: Task | undefined
  running: boolean
}

export function leadTitleFor(state: OrchestratorState, lang: Lang): string {
  if (lang === 'ru') return 'Тимлид'
  return state.roles.find(role => role.id === 'teamlead')?.title ?? 'Team Lead'
}

export function roleNameFor(state: OrchestratorState, roleId: string, leadTitle: string): string {
  if (roleId === 'teamlead') return leadTitle
  return state.roles.find(role => role.id === roleId)?.title ?? roleId
}

function findRun(state: OrchestratorState, runId: string | undefined): Run | undefined {
  return runId === undefined ? undefined : state.runs.find(run => run.id === runId)
}

function currentTaskOf(run: Run): Task | undefined {
  return run.tasks.find(task => task.status === 'in_progress' || task.status === 'in_review')
}

function lastTurnView(state: OrchestratorState, lastTurn: ChatTurn | undefined): { lastRevision: ArtifactRevision | undefined; lastViewRun: Run | undefined; lastProgress: string } {
  const lastRun = lastTurn === undefined ? undefined : findRun(state, lastTurn.runId)
  const revisions = lastRun?.artifactRevisions ?? []
  const lastRevision = revisions[revisions.length - 1]
  const lastViewRun = findRun(state, lastRevision?.revisionRunId) ?? lastRun
  if (lastViewRun === undefined) return { lastRevision, lastViewRun, lastProgress: '' }
  const statuses = lastViewRun.tasks.map(task => task.status).join(',')
  return { lastRevision, lastViewRun, lastProgress: statuses + ':' + lastViewRun.status + ':' + (lastRevision?.status ?? '') }
}

function existingRunFor(state: OrchestratorState): Run | undefined {
  if ((state.chatSessions?.length ?? 0) > 1) return undefined
  return findRun(state, state.activeRunId) ?? state.runs[0]
}

export function deriveChatOverview(state: OrchestratorState, lang: Lang): ChatOverview {
  const turns = state.chat ?? []
  const lastTurn = turns[turns.length - 1]
  const view = lastTurnView(state, lastTurn)
  return {
    turns,
    leadTitle: leadTitleFor(state, lang),
    existingRun: existingRunFor(state),
    busy: view.lastViewRun !== undefined && isActiveRunStatus(view.lastViewRun.status),
    lastRevision: view.lastRevision,
    lastViewRun: view.lastViewRun,
    lastProgress: view.lastProgress,
  }
}

function roleNames(state: OrchestratorState, run: Run, leadTitle: string): string {
  return run.routing.roleIds.map(roleId => roleNameFor(state, roleId, leadTitle)).join(' · ')
}

/** Derive the lead bubble view for one user turn (revision runs override the view run). */
export function deriveChatLeadView(state: OrchestratorState, turn: ChatTurn, leadTitle: string): ChatLeadView {
  const run = findRun(state, turn.runId)
  if (run === undefined) {
    return { run: undefined, viewRun: undefined, playbookTitle: '', roles: '', revisions: [], latestRevision: undefined, isRevisionView: false, artifactRun: undefined, stats: { done: 0, total: 0 }, currentTask: undefined, running: false }
  }
  const revisions = run.artifactRevisions ?? []
  const latestRevision = revisions[revisions.length - 1]
  const revisionRun = findRun(state, latestRevision?.revisionRunId)
  const viewRun = revisionRun ?? run
  return {
    run,
    viewRun,
    playbookTitle: playbookFor(state, run).title,
    roles: roleNames(state, run, leadTitle),
    revisions,
    latestRevision,
    isRevisionView: revisionRun !== undefined,
    artifactRun: viewRun.artifact !== undefined ? viewRun : undefined,
    stats: runStats(viewRun),
    currentTask: currentTaskOf(viewRun),
    running: isActiveRunStatus(viewRun.status),
  }
}
