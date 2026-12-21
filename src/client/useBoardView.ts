/** Board view state: memoized column/card views and scroll-to-selected-card effect. */
import { useEffect, useMemo } from 'react'
import type { OrchestratorState, Run, TaskId } from '../core/types.ts'
import { archivedTaskCards, boardColumns, type BoardColumnModel } from './board-columns.ts'
import type { TaskCardModel } from './board-task-model.ts'
import type { Translate } from './strings.ts'

export interface BoardViewHookInput {
  state: OrchestratorState
  run: Run
  t: Translate
  detailOpen: boolean
  selectedTaskId: TaskId | null
}

export interface BoardViewState {
  columns: BoardColumnModel[]
  /** Cancelled tasks: archived outside the six columns, still selectable for inspection. */
  archived: TaskCardModel[]
}

export function useBoardView(input: BoardViewHookInput): BoardViewState {
  const { state, run, t, detailOpen, selectedTaskId } = input
  const columns = useMemo(() => boardColumns(state, run, t), [state, run, t])
  const archived = useMemo(() => archivedTaskCards(state, run, t), [state, run, t])
  // When the inspector opens on a desktop-width board, the scroll region shrinks
  // (see .orch-board-region[data-detail] CSS) and the selected card is brought
  // into view, so the card and its neighbours stay usable beside the inspector.
  useEffect(() => {
    if (!detailOpen || selectedTaskId === null) return
    const frame = window.requestAnimationFrame(() => {
      const card = document.querySelector<HTMLElement>(`#orch-card-${CSS.escape(selectedTaskId)}`)
      if (card === null) return
      const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      card.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
    })
    return () => { window.cancelAnimationFrame(frame) }
  }, [detailOpen, selectedTaskId])
  return { columns, archived }
}
