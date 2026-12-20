/** Board tab: chat-linked board context, run board + task inspector or the empty state. */
import type { ReactElement } from 'react'
import type { OrchestratorState, Run, Task, TaskId } from '../core/types.ts'
import { BoardView, EmptyState } from './Board.tsx'
import { BoardChatLink } from './BoardChatLink.tsx'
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
  onOpenChat: () => void
  onFollowChatRun: () => void
}

export function BoardTab(props: BoardTabProps): ReactElement {
  const { state, run, selectedTask, t, lang, nowMs, starting, startError, onSelectTask, onCloseDetail, onCancelRun, finalGate, onRetry, onManualAccept, onStartDemo, onNewRun, onOpenChat, onFollowChatRun } = props
  return (
    <div className="orch-board-tab">
      <BoardChatLink state={state} run={run} t={t} lang={lang} onFollowChatRun={onFollowChatRun} onOpenChat={onOpenChat} />
      {run === undefined ? (
        <EmptyState t={t} starting={starting} error={startError ?? undefined} onStartDemo={onStartDemo} onNewRun={onNewRun} />
      ) : (
        <BoardView
          state={state}
          run={run}
          t={t}
          lang={lang}
          nowMs={nowMs}
          selectedTaskId={selectedTask?.id ?? null}
          onSelectTask={taskId => { onSelectTask(taskId) }}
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
      )}
    </div>
  )
}
