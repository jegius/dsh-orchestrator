/**
 * Pure view derivation for a Kanban task card: review, finding counts, fix
 * preview, note text, skills, dependencies and footer indicators.
 */
import type { OrchestratorState, Review, Run, Task, TaskId, TaskStatus } from '../core/types.ts'
import {
  clip,
  countFindings,
  latestReview,
  roleView,
  skillName,
  summarizeChecks,
  taskDependencies,
  taskHintKey,
  taskStatusKey,
  type FindingCounts,
  type RoleView,
} from './model.ts'
import { stageLabel, type Translate } from './strings.ts'

export interface TaskCardNote {
  text: string
  tone: 'warn' | 'danger'
  isFix: boolean
}

export interface TaskCardSkillChip {
  key: string
  label: string
}

export interface TaskCardSkills {
  show: boolean
  title: string | undefined
  chips: TaskCardSkillChip[]
  more: string | undefined
}

export interface TaskCardDepItem {
  id: string
  label: string
  title: string
  waiting: boolean
}

export interface TaskCardDeps {
  label: string | undefined
  items: TaskCardDepItem[]
}

export interface TaskCardChecks {
  text: string
  tone: 'danger' | undefined
  title: string | undefined
}

export interface TaskCardAttempts {
  text: string
  title: string
}

export interface TaskCardModel {
  id: TaskId
  status: TaskStatus
  keyTitle: string
  keyText: string
  role: RoleView
  stageText: string
  stageTitle: string
  title: string
  review: Review | undefined
  reviewTitle: string
  showRound: boolean
  roundText: string
  roundTitle: string
  showBlocker: boolean
  blockerText: string
  showMajor: boolean
  majorText: string
  showMinor: boolean
  minorText: string
  note: TaskCardNote | undefined
  skills: TaskCardSkills
  deps: TaskCardDeps
  checks: TaskCardChecks | undefined
  attempts: TaskCardAttempts | undefined
  manualAccepted: string | undefined
  artifactChip: string | undefined
  traceChip: string | undefined
  openTitle: string
  srText: string
}

export interface TaskCardInput {
  task: Task
  run: Run
  state: OrchestratorState
  t: Translate
}

/** First required fix, else first finding title, else the review summary. */
export function taskFixPreview(review: Review | undefined): string | undefined {
  if (review === undefined) return undefined
  const withFix = review.findings.find(finding => finding.requiredFix !== undefined && finding.requiredFix !== '')
  if (withFix?.requiredFix !== undefined) return withFix.requiredFix
  const first = review.findings[0]
  if (first !== undefined) return first.title
  return review.summary
}

/** Blocked/failed reason or the changes-requested fix preview; undefined otherwise. */
export function taskNoteText(task: Task, fixPreview: string | undefined, t: Translate): string | undefined {
  if (task.status === 'blocked' || task.status === 'failed') {
    return task.blockedReason ?? task.error ?? t('card.blockedNoReason')
  }
  if (task.status === 'changes_requested' && fixPreview !== undefined && fixPreview !== '') return fixPreview
  return undefined
}

function taskCardNote(task: Task, review: Review | undefined, t: Translate): TaskCardNote | undefined {
  const text = taskNoteText(task, taskFixPreview(review), t)
  if (text === undefined || text === '') return undefined
  const isFix = task.status === 'changes_requested'
  return { text: clip(text, 128), tone: isFix ? 'warn' : 'danger', isFix }
}

/** Review-round / severity title shown on the round and finding pills. */
export function taskReviewTitle(task: Task, review: Review | undefined, counts: FindingCounts, t: Translate): string {
  const pieces: string[] = []
  if (review !== undefined) {
    pieces.push(t('card.reviewRound', { n: review.round }))
    pieces.push(t('detail.severitySummary', { blocker: counts.blocker, major: counts.major, minor: counts.minor, nit: counts.nit }))
  }
  if (task.status === 'in_review') pieces.unshift(t('card.reviewInProgress', { n: task.reviewRound > 0 ? task.reviewRound : 1 }))
  return pieces.join(' · ')
}

function taskReviewRound(task: Task, review: Review | undefined): number {
  return review !== undefined ? review.round : Math.max(1, task.reviewRound)
}

function taskCardSkills(state: OrchestratorState, task: Task, t: Translate): TaskCardSkills {
  const names = task.skillIds.map(skillId => skillName(state, skillId))
  const shown = names.slice(0, 3)
  const extra = names.length - shown.length
  return {
    show: shown.length > 0,
    title: names.length > 0 ? t('card.skillsAria', { names: names.join(', ') }) : undefined,
    chips: shown.map(name => ({ key: name, label: clip(name, 22) })),
    more: extra > 0 ? t('card.skillsMore', { n: extra }) : undefined,
  }
}

function taskCardDeps(run: Run, task: Task, t: Translate): TaskCardDeps {
  const deps = taskDependencies(run, task)
  const items = deps.map((dep, index) => ({
    id: dep.id,
    label: dep.key + (index < deps.length - 1 ? ',' : ''),
    title: `${dep.key}: ${t(dep.done ? 'card.depDone' : 'card.depWaiting')}`,
    waiting: !dep.done,
  }))
  return {
    label: deps.length > 0 ? t('card.depsAria', { keys: deps.map(dep => dep.key).join(', ') }) : undefined,
    items,
  }
}

function taskCardChecks(review: Review | undefined, t: Translate): TaskCardChecks | undefined {
  const checks = summarizeChecks(review)
  if (checks.total === 0) return undefined
  return {
    text: t('card.checks', { passed: checks.passed, total: checks.total }),
    tone: checks.failed > 0 ? 'danger' : undefined,
    title: checks.failed > 0 ? t('card.checksFailed', { failed: checks.failed }) : undefined,
  }
}

function taskCardTraceChip(task: Task, t: Translate): string | undefined {
  const trace = task.agentTrace
  if (trace === undefined) return undefined
  return trace.entries.length > 0 ? t('card.traceChip') : undefined
}

function taskCardAttempts(task: Task, t: Translate): TaskCardAttempts | undefined {
  const show = task.attempts > 1 || task.status === 'in_review' || task.status === 'in_progress'
  if (!show) return undefined
  return { text: t('card.attempts', { n: task.attempts }), title: t('detail.attempts') }
}

/** Build the complete presentational model for one task card. */
export function taskCardView(input: TaskCardInput): TaskCardModel {
  const { task, run, state, t } = input
  const review = latestReview(task)
  const counts = countFindings(review)
  const inReview = task.status === 'in_review'
  const reviewTitle = taskReviewTitle(task, review, counts, t)
  const stageText = stageLabel(t, task.stage)
  return {
    id: task.id,
    status: task.status,
    keyTitle: task.key,
    keyText: clip(task.key, 18),
    role: roleView(state, task.roleId),
    stageText,
    stageTitle: t('card.stage', { stage: stageText }),
    title: task.title,
    review,
    reviewTitle,
    showRound: review !== undefined || inReview,
    roundText: t('card.roundShort', { n: taskReviewRound(task, review) }),
    roundTitle: reviewTitle || t('card.reviewRound', { n: task.reviewRound > 0 ? task.reviewRound : 1 }),
    showBlocker: counts.blocker > 0,
    blockerText: `${String(counts.blocker)} ${t('severity.blocker')}`,
    showMajor: counts.major > 0,
    majorText: `${String(counts.major)} ${t('severity.major')}`,
    showMinor: counts.minor > 0 && counts.blocker === 0 && counts.major === 0,
    minorText: `${String(counts.minor)} ${t('severity.minor')}`,
    note: taskCardNote(task, review, t),
    skills: taskCardSkills(state, task, t),
    deps: taskCardDeps(run, task, t),
    checks: taskCardChecks(review, t),
    attempts: taskCardAttempts(task, t),
    manualAccepted: task.status === 'done' && review?.source === 'manual' ? t('card.manualAccepted') : undefined,
    artifactChip: task.artifact !== undefined ? t('board.artifacts.cardChip') : undefined,
    traceChip: taskCardTraceChip(task, t),
    openTitle: t('card.open'),
    srText: `${t(taskStatusKey(task.status))}. ${t(taskHintKey(task.status))}`,
  }
}
