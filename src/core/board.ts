/** Kanban projection and progress computed from a run. Pure helpers shared by UI/tests. */
import type { Run, Task, TaskStatus } from './types.ts'

export type BoardColumnId = 'backlog' | 'in_progress' | 'in_review' | 'changes_requested' | 'blocked' | 'done'

export interface BoardColumnDefinition {
  id: BoardColumnId
  title: string
  statuses: TaskStatus[]
}

export const BOARD_COLUMNS: BoardColumnDefinition[] = [
  { id: 'backlog', title: 'Backlog', statuses: ['backlog', 'ready'] },
  { id: 'in_progress', title: 'In Progress', statuses: ['in_progress'] },
  { id: 'in_review', title: 'In Review', statuses: ['in_review'] },
  { id: 'changes_requested', title: 'Changes Requested', statuses: ['changes_requested'] },
  { id: 'blocked', title: 'Blocked', statuses: ['blocked', 'failed'] },
  { id: 'done', title: 'Done', statuses: ['done'] },
]

export interface BoardColumnView {
  id: BoardColumnId
  title: string
  tasks: Task[]
}

export interface RunProgress {
  total: number
  done: number
  inProgress: number
  inReview: number
  changesRequested: number
  blocked: number
  failed: number
  cancelled: number
  ready: number
  backlog: number
  percent: number
}

export interface BoardView {
  runId: string
  columns: BoardColumnView[]
  progress: RunProgress
}

export function columnOfTask(task: Pick<Task, 'status'>): BoardColumnId | undefined {
  switch (task.status) {
    case 'backlog':
    case 'ready':
      return 'backlog'
    case 'in_progress':
      return 'in_progress'
    case 'in_review':
      return 'in_review'
    case 'changes_requested':
      return 'changes_requested'
    case 'blocked':
    case 'failed':
      return 'blocked'
    case 'cancelled':
      return undefined
    case 'done':
      return 'done'
    default:
      return 'blocked'
  }
}

export function runProgress(run: Pick<Run, 'tasks'>): RunProgress {
  const tasks = run.tasks
  const count = (status: TaskStatus): number => tasks.filter(task => task.status === status).length
  const total = tasks.length
  const done = count('done')
  return {
    total,
    done,
    inProgress: count('in_progress'),
    inReview: count('in_review'),
    changesRequested: count('changes_requested'),
    blocked: count('blocked'),
    failed: count('failed'),
    cancelled: count('cancelled'),
    ready: count('ready'),
    backlog: count('backlog'),
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
  }
}

/** Project tasks into board columns without mutating the run. */
export function buildBoard(run: Pick<Run, 'id' | 'tasks'>): BoardView {
  const columns: BoardColumnView[] = BOARD_COLUMNS.map(column => ({
    id: column.id,
    title: column.title,
    tasks: run.tasks.filter(task => columnOfTask(task) === column.id),
  }))
  return { runId: run.id, columns, progress: runProgress(run) }
}
