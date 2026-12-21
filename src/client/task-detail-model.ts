/**
 * Pure view derivations for the task inspector: rounds/budget, criteria trace,
 * activity timeline, identity/dependencies and the assembled detail view.
 */
import type { CriterionStatus, OrchestratorState, Review, Run, RunEvent, Task } from '../core/types.ts'
import type { IconName } from './icons.tsx'
import {
  criteriaTrace,
  criterionStatusKey,
  earlierReviews,
  eventTone,
  formatClock,
  formatDateTime,
  latestReview,
  modelLabel,
  roleView,
  skillName,
  taskDependencies,
  taskEvents,
  taskMaxAttempts,
  type RoleView,
} from './model.ts'
import { stageLabel, type Lang, type Translate } from './strings.ts'
import { artifactView, type ArtifactViewModel } from './task-artifact-model.ts'
import { criterionIcon } from './ui.tsx'

export interface CriterionRowModel {
  key: string
  criterion: string
  status: CriterionStatus | 'pending'
  icon: IconName
  tone: 'success' | 'danger' | 'warn' | 'neutral'
  statusLabel: string
  evidence: string | undefined
}

export interface EventRowModel {
  seq: number
  message: string
  time: string
  type: string
  tone: 'neutral' | 'info' | 'success' | 'warn' | 'danger'
  /** Historical failure/stall event that was later resolved by a passing retry. */
  resolved?: boolean
}

export interface TaskRounds {
  maxAttempts: number
  currentRound: number
  roundBudget: number
  inReview: boolean
}

export interface DependencyItem {
  id: string
  title: string
  icon: IconName
  text: string
}

export interface SkillItem {
  key: string
  name: string
}

export interface IdentityView {
  roleTitle: string
  model: string
  attempts: number
  maxAttempts: number
  currentRound: number
  roundBudget: number
  createdText: string
  startedText: string | undefined
  finishedText: string | undefined
  updatedText: string | undefined
  deps: DependencyItem[]
  skills: SkillItem[]
  writeScopes: readonly string[]
}

export interface TaskDetailView {
  role: RoleView
  stageText: string
  review: Review | undefined
  earlier: Review[]
  criteria: CriterionRowModel[]
  events: EventRowModel[]
  rounds: TaskRounds
  identity: IdentityView
  artifact: ArtifactViewModel | undefined
}

export interface TaskDetailViewInput {
  state: OrchestratorState
  run: Run
  task: Task
  t: Translate
  lang: Lang
  contentExpanded: boolean
}

function criterionTone(status: CriterionStatus | 'pending'): CriterionRowModel['tone'] {
  if (status === 'met') return 'success'
  if (status === 'not_met') return 'danger'
  if (status === 'unverified') return 'warn'
  return 'neutral'
}

function criterionIconFor(status: CriterionStatus | 'pending'): IconName {
  return status === 'pending' ? 'circle' : criterionIcon(status)
}

function criterionRows(task: Task, review: Review | undefined, t: Translate): CriterionRowModel[] {
  return criteriaTrace(task, review).map((entry, index) => ({
    key: `${entry.criterion}-${String(index)}`,
    criterion: entry.criterion,
    status: entry.status,
    icon: criterionIconFor(entry.status),
    tone: criterionTone(entry.status),
    statusLabel: t(criterionStatusKey(entry.status)),
    evidence: entry.evidence !== undefined && entry.evidence !== '' ? entry.evidence : undefined,
  }))
}

const RESOLVABLE_EVENTS = new Set(['task.blocked', 'task.stalled', 'task.add_rejected', 'task.followup_route_fallback'])

/** Build activity rows; when the task later passed, historical failure/stall events are marked resolved. */
export function eventRows(events: readonly RunEvent[], lang: Lang, taskPassed = false): EventRowModel[] {
  return events.map(event => {
    const resolved = taskPassed && RESOLVABLE_EVENTS.has(event.type)
    return {
      seq: event.seq,
      message: event.message,
      time: formatClock(event.at, lang, true),
      type: event.type,
      tone: resolved ? 'neutral' : eventTone(event.type),
      ...(resolved ? { resolved: true } : {}),
    }
  })
}

/** Attempts and review-round budgets shown in the header/identity sections. */
export function taskRounds(task: Task, run: Run): TaskRounds {
  const maxAttempts = taskMaxAttempts(task, run)
  const currentRound = Math.max(task.reviewRound, task.reviews.length + (task.status === 'in_review' ? 1 : 0), 1)
  const roundBudget = Math.max(maxAttempts, currentRound, task.reviews.length + 1)
  return { maxAttempts, currentRound, roundBudget, inReview: task.status === 'in_review' }
}

function depItems(run: Run, task: Task, t: Translate): DependencyItem[] {
  return taskDependencies(run, task).map(dep => ({
    id: dep.id,
    title: dep.title,
    icon: dep.done ? 'check' : 'clock',
    text: `${dep.key} · ${dep.done ? t('card.depDone') : t('card.depWaiting')}`,
  }))
}

function skillItems(state: OrchestratorState, task: Task): SkillItem[] {
  return task.skillIds.map(skillId => ({ key: skillId, name: skillName(state, skillId) }))
}

interface IdentityInput {
  state: OrchestratorState
  run: Run
  task: Task
  t: Translate
  lang: Lang
  role: RoleView
  rounds: TaskRounds
}

function identityView(input: IdentityInput): IdentityView {
  const { state, run, task, t, lang, role, rounds } = input
  return {
    roleTitle: role.title,
    model: modelLabel(role.model),
    attempts: task.attempts,
    maxAttempts: rounds.maxAttempts,
    currentRound: rounds.currentRound,
    roundBudget: rounds.roundBudget,
    createdText: formatDateTime(task.createdAt, lang),
    startedText: task.startedAt !== undefined ? formatDateTime(task.startedAt, lang) : undefined,
    finishedText: task.finishedAt !== undefined ? formatDateTime(task.finishedAt, lang) : undefined,
    updatedText: task.updatedAt !== undefined ? formatDateTime(task.updatedAt, lang) : undefined,
    deps: depItems(run, task, t),
    skills: skillItems(state, task),
    writeScopes: task.writeScopes,
  }
}

/** Build every derived value the inspector renders for one task. */
export function buildTaskDetailView(input: TaskDetailViewInput): TaskDetailView {
  const { state, run, task, t, lang, contentExpanded } = input
  const role = roleView(state, task.roleId)
  const review = latestReview(task)
  const rounds = taskRounds(task, run)
  return {
    role,
    stageText: stageLabel(t, task.stage),
    review,
    earlier: earlierReviews(task),
    criteria: criterionRows(task, review, t),
    events: eventRows(taskEvents(run, task.id), lang, task.status === 'done'),
    rounds,
    identity: identityView({ state, run, task, t, lang, role, rounds }),
    artifact: artifactView(task.artifact, contentExpanded, t),
  }
}
