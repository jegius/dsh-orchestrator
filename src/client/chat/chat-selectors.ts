/** Pure view-model derivation for the teamlead chat: the active thread belongs to one run (or is a draft). */
import { hasPendingInputRequest, latestPendingInputRequest, visibleInputRequests, type InputRequest } from '../../core/input-requests.ts'
import type { ArtifactRevision, ChatTurn, OrchestratorState, Run, Task } from '../../core/types.ts'
import { isActiveRunStatus, playbookFor, runStats } from '../model.ts'
import type { Lang, StringKey } from '../strings.ts'

export const CHAT_SUGGESTIONS: readonly StringKey[] = ['chat.suggestion.1', 'chat.suggestion.2', 'chat.suggestion.3', 'chat.suggestion.4']

export interface ChatOverview {
  /** Run bound to the active chat thread (undefined for a draft new chat). */
  run: Run | undefined
  draft: boolean
  turns: ChatTurn[]
  request: ChatTurn | undefined
  comments: ChatTurn[]
  /** ask_lead questions shown in the thread (answered + actively pending). */
  requests: InputRequest[]
  waitingInput: boolean
  pendingQuestion: string | undefined
  leadTitle: string
  existingRun: Run | undefined
  busy: boolean
  lastProgress: string
}

export interface ChatLeadView {
  run: Run
  playbookTitle: string
  roles: string
  revisions: ArtifactRevision[]
  latestRevision: ArtifactRevision | undefined
  isRevisionView: boolean
  artifactRun: Run | undefined
  stats: { done: number; total: number }
  currentTask: Task | undefined
  running: boolean
  waitingInput: boolean
  comments: string[]
}

export function leadTitleFor(state: OrchestratorState, lang: Lang): string {
  if (lang === 'ru') return 'Тимлид'
  return state.roles.find(role => role.id === 'teamlead')?.title ?? 'Team Lead'
}

export function roleNameFor(state: OrchestratorState, roleId: string, leadTitle: string): string {
  if (roleId === 'teamlead') return leadTitle
  return state.roles.find(role => role.id === roleId)?.title ?? roleId
}

/** Every run aggregates the entire current team: all enabled roles, lead first. */
export function teamRoleIds(state: OrchestratorState): string[] {
  const enabled = state.roles.filter(role => role.enabled)
  const lead = enabled.find(role => role.id === 'teamlead')
  const rest = enabled.filter(role => role.id !== 'teamlead')
  return [...(lead !== undefined ? [lead.id] : []), ...rest.map(role => role.id)]
}

export function teamRoleNames(state: OrchestratorState, leadTitle: string): string {
  const names = teamRoleIds(state).map(roleId => roleNameFor(state, roleId, leadTitle))
  return names.length > 0 ? names.join(' · ') : leadTitle
}

function findRun(state: OrchestratorState, runId: string | undefined): Run | undefined {
  return runId === undefined ? undefined : state.runs.find(run => run.id === runId)
}

function activeSessionRunId(state: OrchestratorState): string | undefined {
  const session = (state.chatSessions ?? []).find(item => item.id === state.activeChatSessionId)
  return session?.runId
}

function currentTaskOf(run: Run): Task | undefined {
  return run.tasks.find(task => task.status === 'in_progress' || task.status === 'in_review')
}

function isChatRunning(run: Run): boolean {
  return isActiveRunStatus(run.status) || hasPendingInputRequest(run)
}

function progressKey(run: Run | undefined): string {
  if (run === undefined) return ''
  return run.tasks.map(task => task.status).join(',') + ':' + run.status
}

export function deriveChatOverview(state: OrchestratorState, lang: Lang): ChatOverview {
  const run = findRun(state, activeSessionRunId(state))
  const turns = state.chat ?? []
  const comments = turns.filter(turn => turn.kind === 'comment')
  const request = turns.find(turn => turn.kind !== 'comment')
  const existingRun = run === undefined ? (findRun(state, state.activeRunId) ?? state.runs[0]) : undefined
  const pending = run === undefined ? undefined : latestPendingInputRequest(run)
  const waitingInput = run !== undefined && hasPendingInputRequest(run)
  return {
    run,
    draft: run === undefined,
    turns,
    request,
    comments,
    requests: run === undefined ? [] : visibleInputRequests(run),
    waitingInput,
    pendingQuestion: pending?.question,
    leadTitle: leadTitleFor(state, lang),
    existingRun,
    busy: run !== undefined && isChatRunning(run),
    lastProgress: progressKey(run),
  }
}

/** Derive the lead bubble for the run bound to the active thread (comments are shown inside it). */
export function deriveChatLeadView(state: OrchestratorState, run: Run, leadTitle: string, comments: readonly string[] = []): ChatLeadView {
  const revisionOf = run.revisionOf
  const source = revisionOf === undefined ? undefined : findRun(state, revisionOf)
  const isRevisionView = revisionOf !== undefined
  const revisions = isRevisionView ? (source?.artifactRevisions ?? []) : (run.artifactRevisions ?? [])
  const matched = isRevisionView ? revisions.find(item => item.revisionRunId === run.id) : undefined
  const latestRevision = matched ?? revisions[revisions.length - 1]
  return {
    run,
    playbookTitle: playbookFor(state, run).title,
    roles: teamRoleNames(state, leadTitle),
    revisions,
    latestRevision,
    isRevisionView,
    artifactRun: run.artifact !== undefined ? run : undefined,
    stats: runStats(run),
    currentTask: currentTaskOf(run),
    running: isChatRunning(run),
    waitingInput: hasPendingInputRequest(run),
    comments: [...comments],
  }
}
