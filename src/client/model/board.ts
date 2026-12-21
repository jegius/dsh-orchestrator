/**
 * Board columns, run/task state, and task dependency/event helpers.
 *
 * Split from src/client/model.ts; re-exported by that barrel.
 */
import type { IconName } from '../icons.tsx'
import type { StringKey } from '../strings.ts'
import type { Run, RunEvent, RunStatus, Task, TaskId, TaskStatus } from '../../core/types.ts'

// ---------------------------------------------------------------------------
// Columns
// ---------------------------------------------------------------------------

export type ColumnId = 'backlog' | 'in_progress' | 'in_review' | 'changes_requested' | 'blocked' | 'done'

export interface ColumnDef {
  id: ColumnId
  statuses: readonly TaskStatus[]
  icon: IconName
}

/** Six board columns; `cancelled` tasks are archived outside the board. */
export const COLUMN_DEFS: readonly ColumnDef[] = [
  { id: 'backlog', statuses: ['backlog', 'ready'], icon: 'layers' },
  { id: 'in_progress', statuses: ['in_progress'], icon: 'play' },
  { id: 'in_review', statuses: ['in_review'], icon: 'eye' },
  { id: 'changes_requested', statuses: ['changes_requested'], icon: 'rotate' },
  { id: 'blocked', statuses: ['blocked', 'failed'], icon: 'block' },
  { id: 'done', statuses: ['done'], icon: 'check' },
]

const COLUMN_OF_STATUS: Record<TaskStatus, ColumnId | null> = {
  backlog: 'backlog',
  ready: 'backlog',
  in_progress: 'in_progress',
  in_review: 'in_review',
  changes_requested: 'changes_requested',
  blocked: 'blocked',
  failed: 'blocked',
  done: 'done',
  cancelled: null,
}

export function columnOfTask(status: TaskStatus): ColumnId | null {
  return COLUMN_OF_STATUS[status]
}

export function tasksInColumn(tasks: readonly Task[], column: ColumnId): Task[] {
  const def = COLUMN_DEFS.find(entry => entry.id === column)
  if (!def) return []
  return tasks.filter(task => def.statuses.includes(task.status))
}

export function columnLabelKey(column: ColumnId): StringKey {
  return `col.${column}` as StringKey
}


// ---------------------------------------------------------------------------
// Run / task state
// ---------------------------------------------------------------------------

const RUN_STATUS_MARK: Record<RunStatus, string> = {
  planning: '…', running: '…', needs_human: '!', completed: '✓', failed: '✕', cancelled: '⊘',
}

/** Compact run picker label: request + done/total + status mark so closed runs and tasks are visible at a glance. */
export function runPickerLabel(run: Run): string {
  const done = run.tasks.filter(task => task.status === 'done').length
  const request = run.request.length > 40 ? run.request.slice(0, 39) + '…' : run.request
  return request + ' · ' + String(done) + '/' + String(run.tasks.length) + ' ' + RUN_STATUS_MARK[run.status]
}

export function isActiveRunStatus(status: RunStatus): boolean {
  return status === 'planning' || status === 'running'
}

export function isActiveRun(run: Run | undefined): boolean {
  return run !== undefined && isActiveRunStatus(run.status)
}

export function isTerminalRunStatus(status: RunStatus): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled'
}

export function runStatusKey(status: RunStatus): StringKey {
  return `run.status.${status}` as StringKey
}

export function taskStatusKey(status: TaskStatus): StringKey {
  return `status.${status}` as StringKey
}

export function taskStatusTone(status: TaskStatus): 'neutral' | 'info' | 'accent' | 'warn' | 'danger' | 'success' {
  switch (status) {
    case 'backlog': return 'neutral'
    case 'ready': return 'info'
    case 'in_progress': return 'accent'
    case 'in_review': return 'info'
    case 'changes_requested': return 'warn'
    case 'blocked':
    case 'failed': return 'danger'
    case 'done': return 'success'
    case 'cancelled': return 'neutral'
  }
}

export function taskHintKey(status: TaskStatus): StringKey {
  switch (status) {
    case 'backlog': return 'card.queuedHint'
    case 'ready': return 'card.readyHint'
    case 'in_progress': return 'card.working'
    case 'in_review': return 'card.inReviewHint'
    case 'changes_requested': return 'card.changesHint'
    case 'blocked': return 'card.blockedNoReason'
    case 'failed': return 'card.failedHint'
    case 'done': return 'card.doneHint'
    case 'cancelled': return 'card.cancelledHint'
  }
}

export function taskMaxAttempts(task: Task, run: Run): number {
  const maxRevisions = task.review.maxRevisions ?? run.limits.maxRevisionsPerTask
  return Math.max(1, maxRevisions + 1)
}

export function taskMaxReviewRounds(task: Task, run: Run): number {
  return Math.max(taskMaxAttempts(task, run), task.reviewRound, task.reviews.length)
}

export function canRetryTask(task: Task): boolean {
  return task.status === 'blocked' || task.status === 'failed'
}

/** Host gate: manual acceptance is only accepted for blocked and changes-requested tasks. */
export function canManuallyAcceptTask(task: Task): boolean {
  return task.status === 'blocked' || task.status === 'changes_requested'
}

/** Host gate: planning, running, and needs_human runs can be cancelled; terminal runs cannot. */
export function canCancelRun(run: Run): boolean {
  return run.status === 'planning' || run.status === 'running' || run.status === 'needs_human'
}


// ---------------------------------------------------------------------------
// Task dependencies / events
// ---------------------------------------------------------------------------

export interface DependencyInfo {
  id: TaskId
  key: string
  title: string
  done: boolean
}

export function taskDependencies(run: Run, task: Task): DependencyInfo[] {
  return task.dependsOn.map(depId => {
    const dep = run.tasks.find(candidate => candidate.id === depId)
    if (!dep) return { id: depId, key: depId, title: depId, done: false }
    return { id: dep.id, key: dep.key, title: dep.title, done: dep.status === 'done' }
  })
}

export function dependencyKeys(run: Run, task: Task): string[] {
  return taskDependencies(run, task).map(dep => dep.key)
}

export function taskEvents(run: Run, taskId: TaskId): RunEvent[] {
  return run.events.filter(event => event.taskId === taskId).sort((a, b) => a.seq - b.seq)
}

