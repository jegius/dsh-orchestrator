/**
 * Board surface composition: run banner, final gate, six-column Kanban, the
 * empty/onboarding state and the task inspector slot. Rendering lives in the
 * Board* presentational components; derived data in board-* helpers/useBoardView.
 */
import type { ReactElement, ReactNode } from 'react'
import type { OrchestratorState, Run, TaskId } from '../core/types.ts'
import { BoardArchive } from './BoardArchive.tsx'
import { BoardColumn } from './BoardColumn.tsx'
import { BoardFinalGate } from './BoardFinalGate.tsx'
import { RunBanner } from './BoardRunBanner.tsx'
import { Icon } from './icons.tsx'
import type { Lang, Translate } from './strings.ts'
import type { FinalGateActions } from './useFinalGateActions.ts'
import { useBoardView } from './useBoardView.ts'

export { EmptyState, type EmptyStateProps } from './BoardEmptyState.tsx'
export { RunBanner, type RunBannerProps } from './BoardRunBanner.tsx'

export interface BoardViewProps {
  state: OrchestratorState
  run: Run
  t: Translate
  lang: Lang
  nowMs: number
  selectedTaskId: TaskId | null
  onSelectTask: (taskId: TaskId) => void
  onCancelRun: () => Promise<boolean>
  finalGate: FinalGateActions
  onOpenArtifacts: () => void
  detailOpen: boolean
  onCloseDetail: () => void
  inspector?: ReactNode
}

export function BoardView({
  state,
  run,
  t,
  lang,
  nowMs,
  selectedTaskId,
  onSelectTask,
  onCancelRun,
  finalGate,
  onOpenArtifacts,
  detailOpen,
  onCloseDetail,
  inspector,
}: BoardViewProps): ReactElement {
  const { columns, archived } = useBoardView({ state, run, t, detailOpen, selectedTaskId })
  const hasActiveTasks = run.tasks.some(task => task.status !== 'cancelled')
  return (
    <div className="orch-board-view">
      <RunBanner state={state} run={run} t={t} lang={lang} nowMs={nowMs} onCancelRun={onCancelRun} onOpenArtifacts={onOpenArtifacts} />
      <BoardFinalGate state={state} run={run} t={t} lang={lang} actions={finalGate} onCancelRun={onCancelRun} />
      {run.tasks.length === 0 ? (
        <div className="orch-board-empty" role="status">
          <Icon name="layers" size={22} />
          <div className="orch-board-empty-title">{t('board.emptyRun')}</div>
          <div className="orch-board-empty-sub">{t('board.emptyRunHint')}</div>
        </div>
      ) : (
        <div className="orch-board-region" data-detail={detailOpen ? 'true' : undefined}>
          <div className="orch-board-scroll">
            {hasActiveTasks ? (
              <div className="orch-board" role="group" aria-label={t('board.aria')}>
                {columns.map(column => (
                  <BoardColumn
                    key={column.id}
                    column={column}
                    t={t}
                    selectedTaskId={selectedTaskId}
                    onSelectTask={onSelectTask}
                  />
                ))}
              </div>
            ) : null}
            <BoardArchive cards={archived} allCancelled={!hasActiveTasks} selectedTaskId={selectedTaskId} onSelectTask={onSelectTask} t={t} />
          </div>
          {detailOpen ? (
            <button
              type="button"
              className="orch-inspector-backdrop"
              aria-label={t('detail.close')}
              tabIndex={-1}
              onClick={onCloseDetail}
            />
          ) : null}
          {inspector}
        </div>
      )}
    </div>
  )
}
