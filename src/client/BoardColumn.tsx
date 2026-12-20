/** Presentational Kanban column: header, count, empty hint and task cards. */
import type { ReactElement } from 'react'
import type { TaskId } from '../core/types.ts'
import type { BoardColumnModel } from './board-columns.ts'
import { TaskCard } from './BoardTaskCard.tsx'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'

export interface BoardColumnProps {
  column: BoardColumnModel
  t: Translate
  selectedTaskId: TaskId | null
  onSelectTask: (taskId: TaskId) => void
}

export function BoardColumn({ column, t, selectedTaskId, onSelectTask }: BoardColumnProps): ReactElement {
  return (
    <section
      className="orch-col"
      data-col={column.id}
      aria-label={t('col.aria', { column: column.label, count: column.tasks.length })}
    >
      <header className="orch-col-head">
        <span className="orch-col-icon"><Icon name={column.icon} size={13} /></span>
        <span className="orch-col-title">{column.label}</span>
        <span className="orch-col-count" aria-hidden="true">{column.tasks.length}</span>
      </header>
      <div className="orch-col-body">
        {column.tasks.length === 0 ? (
          <div className="orch-col-empty">{t('col.empty')}</div>
        ) : (
          column.tasks.map(card => (
            <TaskCard
              key={`${card.id}:${card.status}`}
              view={card}
              selected={card.id === selectedTaskId}
              onSelect={onSelectTask}
              t={t}
            />
          ))
        )}
      </div>
    </section>
  )
}
