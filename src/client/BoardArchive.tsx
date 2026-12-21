/** Archived cancelled tasks: shown under the board so a cancelled run is never a blank board. */
import type { ReactElement } from 'react'
import type { TaskId } from '../core/types.ts'
import type { TaskCardModel } from './board-task-model.ts'
import { TaskCard } from './BoardTaskCard.tsx'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'

export interface BoardArchiveProps {
  cards: readonly TaskCardModel[]
  allCancelled: boolean
  selectedTaskId: TaskId | null
  onSelectTask: (taskId: TaskId) => void
  t: Translate
}

export function BoardArchive({ cards, allCancelled, selectedTaskId, onSelectTask, t }: BoardArchiveProps): ReactElement | null {
  if (cards.length === 0) return null
  return (
    <section className="orch-board-archive" aria-label={t('board.archivedAria')}>
      {allCancelled ? <div className="orch-board-archive-note" role="status">{t('board.allCancelled')}</div> : null}
      <div className="orch-board-archive-head">
        <span className="orch-board-archive-title"><Icon name="block" size={12} />{t('board.archivedTitle', { n: cards.length })}</span>
        <span className="orch-hint">{t('board.archivedHint')}</span>
      </div>
      <div className="orch-board-archive-list">
        {cards.map(card => (
          <TaskCard key={card.id + ':' + card.status} view={card} selected={card.id === selectedTaskId} onSelect={onSelectTask} t={t} />
        ))}
      </div>
    </section>
  )
}
