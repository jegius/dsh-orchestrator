/** Run/task selection state and focus-safe inspector close (business logic for Board navigation). */
import { useCallback, useMemo, useState } from 'react'
import type { OrchestratorState, Run, RunId, Task, TaskId } from '../core/types.ts'

export interface AppSelection {
  selectedRun: Run | undefined
  selectedTask: Task | undefined
  /** The active chat thread is a draft with no run yet. */
  draft: boolean
  setSelectedRunId: (runId: RunId | null) => void
  selectRun: (runId: string) => void
  /** Chat thread selection: runId of its bound run, or undefined for a draft new chat. */
  selectChatRun: (runId: string | undefined) => void
  selectTask: (taskId: TaskId | null) => void
  clearTask: () => void
  closeDetail: () => void
}

interface TaskAnchor {
  runId: RunId
  taskId: TaskId
}

function activeSessionRunId(state: OrchestratorState): string | undefined {
  return (state.chatSessions ?? []).find(session => session.id === state.activeChatSessionId)?.runId
}

function resolveSelectedRun(state: OrchestratorState | null, selectedRunId: RunId | null, draftOverride: boolean | null): Run | undefined {
  if (state === null) return undefined
  if (draftOverride === true) return undefined
  if (selectedRunId !== null) {
    const byId = state.runs.find(run => run.id === selectedRunId)
    if (byId !== undefined) return byId
  }
  const chatRunId = activeSessionRunId(state)
  if (chatRunId === undefined) return undefined
  return state.runs.find(run => run.id === chatRunId) ?? (state.activeRunId !== undefined ? state.runs.find(run => run.id === state.activeRunId) : undefined) ?? state.runs[0]
}

function focusCard(taskId: TaskId): void {
  window.requestAnimationFrame(() => {
    const element = document.querySelector('#orch-card-' + taskId)
    if (element instanceof HTMLElement) element.focus({ preventScroll: true })
  })
}

/**
 * Derives the selected run/task from the snapshot and owns the anchor state.
 * One selection drives chat thread, board, artifacts and inspector: a draft chat has no run.
 */
export function useRunSelection(state: OrchestratorState | null): AppSelection {
  const [selectedRunId, setSelectedRunId] = useState<RunId | null>(null)
  const [anchor, setAnchor] = useState<TaskAnchor | null>(null)
  const [draftOverride, setDraftOverride] = useState<boolean | null>(null)
  const selectedRun = useMemo(() => resolveSelectedRun(state, selectedRunId, draftOverride), [state, selectedRunId, draftOverride])
  const selectedTask = selectedRun === undefined || anchor?.runId !== selectedRun.id
    ? undefined
    : selectedRun.tasks.find(task => task.id === anchor.taskId)
  const draft = selectedRun === undefined && state !== null && (draftOverride === true || selectedRunId !== null || state.runs.length > 0)

  const selectRun = useCallback((runId: string): void => {
    setSelectedRunId(runId === '' ? null : runId)
    setDraftOverride(runId === '' ? true : false)
    setAnchor(null)
  }, [])
  const selectChatRun = useCallback((runId: string | undefined): void => {
    setSelectedRunId(runId ?? null)
    setDraftOverride(runId === undefined)
    setAnchor(null)
  }, [])
  const selectTask = useCallback((taskId: TaskId | null): void => {
    setAnchor(prev => {
      if (taskId === null) return null
      const runId = selectedRun?.id ?? prev?.runId ?? null
      return runId === null ? null : { runId, taskId }
    })
  }, [selectedRun?.id])
  const clearTask = useCallback((): void => { setAnchor(null) }, [])
  const closeDetail = useCallback((): void => {
    const id = anchor?.taskId ?? null
    setAnchor(null)
    if (id !== null) focusCard(id)
  }, [anchor?.taskId])

  return { selectedRun, selectedTask, draft, setSelectedRunId, selectRun, selectChatRun, selectTask, clearTask, closeDetail }
}
