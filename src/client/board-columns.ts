/** Pure board column projection: core buildBoard grouping plus task-card models. */
import { buildBoard } from '../core/board.ts'
import type { OrchestratorState, Run } from '../core/types.ts'
import type { IconName } from './icons.tsx'
import { COLUMN_DEFS, columnLabelKey, type ColumnId } from './model.ts'
import type { Translate } from './strings.ts'
import { taskCardView, type TaskCardModel } from './board-task-model.ts'

export interface BoardColumnModel {
  id: ColumnId
  label: string
  icon: IconName
  tasks: TaskCardModel[]
}

function columnIcon(column: ColumnId): IconName {
  return COLUMN_DEFS.find(entry => entry.id === column)?.icon ?? 'layers'
}

/** Cancelled tasks are archived outside the six columns, but remain inspectable. */
export function archivedTaskCards(state: OrchestratorState, run: Run, t: Translate): TaskCardModel[] {
  return run.tasks.filter(task => task.status === 'cancelled').map(task => taskCardView({ task, run, state, t }))
}

/** Project a run into the six board columns with prepared task-card views. */
export function boardColumns(state: OrchestratorState, run: Run, t: Translate): BoardColumnModel[] {
  return buildBoard(run).columns.map(column => ({
    id: column.id,
    label: t(columnLabelKey(column.id)),
    icon: columnIcon(column.id),
    tasks: column.tasks.map(task => taskCardView({ task, run, state, t })),
  }))
}
