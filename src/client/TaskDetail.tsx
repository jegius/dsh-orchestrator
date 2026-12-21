/**
 * Task inspector composition: header, notes, criteria, usage, artifact, reviews,
 * identity, activity and the action footer. State and action flows live in
 * useTaskDetail/task-detail-model; each section is a presentational component.
 */
import { useRef, type ReactElement } from 'react'
import type { OrchestratorState, Run, Task, TaskId } from '../core/types.ts'
import { AgentTraceModal } from './AgentTraceModal.tsx'
import { agentTraceCopy } from './agent-trace-strings.ts'
import type { Lang, Translate } from './strings.ts'
import { TaskActions } from './TaskActions.tsx'
import { TaskArtifactSection } from './TaskArtifactSection.tsx'
import { TaskCriteriaSection } from './TaskCriteriaSection.tsx'
import { TaskDetailHeader } from './TaskDetailHeader.tsx'
import { TaskDetailIntro } from './TaskDetailIntro.tsx'
import { TaskEventsSection } from './TaskEventsSection.tsx'
import { TaskIdentitySection } from './TaskIdentitySection.tsx'
import { TaskLatestReviewSection, TaskReviewHistorySection } from './TaskReviewSections.tsx'
import { TaskTraceSection } from './TaskTraceSection.tsx'
import { TaskUsagePanel } from './TaskUsagePanel.tsx'
import { useTaskDetail } from './useTaskDetail.ts'

export interface TaskActionHandlers {
  onRetry: (taskId: TaskId) => Promise<{ ok: boolean; error?: string }>
  onManualAccept: (taskId: TaskId, reason: string) => Promise<{ ok: boolean; error?: string }>
  onCancelRun: () => Promise<boolean>
}

export interface TaskDetailProps extends TaskActionHandlers {
  state: OrchestratorState
  run: Run
  task: Task
  t: Translate
  lang: Lang
  onClose: () => void
  onViewArtifact?: (taskId: TaskId) => void
}

export function TaskDetail({ state, run, task, t, lang, onClose, onRetry, onManualAccept, onCancelRun, onViewArtifact }: TaskDetailProps): ReactElement {
  const panelRef = useRef<HTMLElement>(null)
  const detail = useTaskDetail({ state, run, task, t, lang, panelRef, onRetry, onManualAccept })
  const { view, actions } = detail
  const traceCopy = agentTraceCopy(lang)
  return (
    <>
    <aside
      className="orch-inspector"
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={t('detail.aria')}
      data-task-id={task.id}
    >
      <TaskDetailHeader task={task} view={view} t={t} onClose={onClose} />
      <div className="orch-insp-scroll">
        <TaskDetailIntro task={task} t={t} />
        {view.criteria.length > 0 ? <TaskCriteriaSection rows={view.criteria} hasReview={view.review !== undefined} t={t} /> : null}
        <TaskUsagePanel task={task} run={run} t={t} lang={lang} />
        <TaskTraceSection trace={task.agentTrace} copy={traceCopy} onOpen={detail.onOpenTrace} />
        <TaskArtifactSection
          artifact={view.artifact}
          onToggleContent={detail.onToggleContent}
          t={t}
          lang={lang}
          {...(onViewArtifact !== undefined ? { onOpenFull: () => { onViewArtifact(task.id) } } : {})}
        />
        <TaskLatestReviewSection view={view} state={state} t={t} lang={lang} />
        <TaskReviewHistorySection
          task={task}
          view={view}
          state={state}
          t={t}
          lang={lang}
          historyOpen={detail.historyOpen}
          onToggleHistory={detail.onToggleHistory}
        />
        <TaskIdentitySection identity={view.identity} t={t} />
        <TaskEventsSection events={view.events} t={t} />
      </div>
      {actions.actionsAvailable ? (
        <TaskActions
          run={run}
          t={t}
          actions={actions}
          onReasonChange={detail.onReasonChange}
          onOpenManual={detail.onOpenManual}
          onCloseManual={detail.onCloseManual}
          onRetry={detail.onRetry}
          onSubmitManual={detail.onSubmitManual}
          onCancelRun={onCancelRun}
        />
      ) : null}
    </aside>
    {detail.traceOpen ? <AgentTraceModal task={task} trace={task.agentTrace} copy={traceCopy} onClose={detail.onCloseTrace} /> : null}
    </>
  )
}
