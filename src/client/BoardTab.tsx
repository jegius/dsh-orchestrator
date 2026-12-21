/** Board tab: chat-linked board context, run board + task inspector, artifacts browser or the empty state. */
import type { ReactElement } from 'react'
import type { OrchestratorState, Run, Task, TaskId } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { BoardArtifactsModal } from './BoardArtifactsModal.tsx'
import { BoardChatLink } from './BoardChatLink.tsx'
import { BoardView, EmptyState } from './Board.tsx'
import type { Lang, Translate } from './strings.ts'
import { TaskDetail } from './TaskDetail.tsx'
import { useBoardArtifacts } from './useBoardArtifacts.ts'
import type { FinalGateActions } from './useFinalGateActions.ts'

export interface BoardTabProps {
  state: OrchestratorState
  client: OrchestratorClient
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
  onOpenArtifact: (runId: string) => void
  onRetry: (taskId: TaskId) => Promise<{ ok: boolean; error?: string }>
  onManualAccept: (taskId: TaskId, reason?: string) => Promise<{ ok: boolean; error?: string }>
  onStartDemo: () => void
  onNewRun: () => void
  onOpenChat: () => void
  onFollowChatRun: () => void
  draft: boolean
}

export function BoardTab(props: BoardTabProps): ReactElement {
  const { state, client, run, selectedTask, t, lang, nowMs, starting, startError, onSelectTask, onCloseDetail, onCancelRun, finalGate, onOpenArtifact, onRetry, onManualAccept, onStartDemo, onNewRun, onOpenChat, onFollowChatRun, draft } = props
  const artifacts = useBoardArtifacts(run)
  return (
    <div className="orch-board-tab">
      <BoardChatLink state={state} run={run} t={t} lang={lang} onFollowChatRun={onFollowChatRun} onOpenChat={onOpenChat} />
      {run === undefined ? (
        <EmptyState t={t} starting={starting} error={startError ?? undefined} onStartDemo={onStartDemo} onNewRun={onNewRun} onOpenChat={onOpenChat} draft={draft} />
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
          onOpenArtifacts={artifacts.openAll}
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
              onViewArtifact={taskId => { artifacts.openTask(taskId) }}
            />
          ) : undefined}
        />
      )}
      {run !== undefined && artifacts.open ? (
        <BoardArtifactsModal
          run={run}
          entries={artifacts.entries}
          selectedKey={artifacts.selectedKey}
          selected={artifacts.selected}
          t={t}
          lang={lang}
          client={client}
          onSelect={artifacts.select}
          onClose={artifacts.close}
          onOpenFinal={runId => { artifacts.close(); onOpenArtifact(runId) }}
          onOpenTask={taskId => { artifacts.close(); onSelectTask(taskId) }}
        />
      ) : null}
    </div>
  )
}
