/** Board tab: run board + task inspector or the empty state. */
import type { ReactElement } from 'react'
import type { OrchestratorState, Run, Task, TaskId } from '../core/types.ts'
import { BoardView, EmptyState } from './Board.tsx'
import type { Lang, Translate } from './strings.ts'
import { TaskDetail } from './TaskDetail.tsx'
import type { FinalGateActions } from './useFinalGateActions.ts'

export interface BoardTabProps {
  state: OrchestratorState
  run: Run | undefined
  selectedTask: Task | undefined
  t: Translate
  lang: Lang
  nowMs: number
  starting: boolean
  startError: string | null
  onSelectTask: (taskId: TaskId | null) => void
  onCloseDetail: () => void
  onCancelRun: () => Promise<boolean>
  finalGate: FinalGateActions
  onRetry: (taskId: TaskId) => Promise<{ ok: boolean; error?: string }>
  onManualAccept: (taskId: TaskId, reason?: string) => Promise<{ ok: boolean; error?: string }>
  onStartDemo: () => void
  onNewRun: () => void
}

export function BoardTab(props: BoardTabProps): ReactElement {
  const { state, run, selectedTask, t, lang, nowMs, starting, startError, onSelectTask, onCloseDetail, onCancelRun, finalGate, onRetry, onManualAccept, onStartDemo, onNewRun } = props
  if (run === undefined) {
    return <EmptyState t={t} starting={starting} error={startError ?? undefined} onStartDemo={onStartDemo} onNewRun={onNewRun} />
  }
  return (
    <BoardView
      state={state}
      run={run}
      t={t}
      lang={lang}
      nowMs={nowMs}
      selectedTaskId={selectedTask?.id ?? null}
      onSelectTask={taskId => { onSelectTask(taskId); }}
      onCancelRun={onCancelRun}
      finalGate={finalGate}
      detailOpen={selectedTask !== undefined}
      onCloseDetail={onCloseDetail}
      inspector={selectedTask !== undefined ? (
        <TaskDetail
          key={selectedTask.id}
          state={state}
          run={run}
          task={selectedTask}
          t={t}
          lang={lang}
          onClose={onCloseDetail}
          onRetry={onRetry}
          onManualAccept={onManualAccept}
          onCancelRun={onCancelRun}
        />
      ) : undefined}
    />
  )
}
