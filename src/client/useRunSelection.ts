/** Run/task selection state and focus-safe inspector close (business logic for Board navigation). */
import { useCallback, useMemo, useState } from 'react'
import type { OrchestratorState, Run, RunId, Task, TaskId } from '../core/types.ts'

export interface AppSelection {
  selectedRun: Run | undefined
  selectedTask: Task | undefined
  setSelectedRunId: (runId: RunId | null) => void
  selectRun: (runId: string) => void
  selectTask: (taskId: TaskId | null) => void
  clearTask: () => void
  closeDetail: () => void
}

interface TaskAnchor {
  runId: RunId
  taskId: TaskId
}

function resolveSelectedRun(state: OrchestratorState | null, selectedRunId: RunId | null): Run | undefined {
  if (state === null) return undefined
  if (selectedRunId !== null) {
    const byId = state.runs.find(run => run.id === selectedRunId)
    if (byId !== undefined) return byId
  }
  const active = state.activeRunId !== undefined ? state.runs.find(run => run.id === state.activeRunId) : undefined
  return active ?? state.runs[0]
}

function focusCard(taskId: TaskId): void {
  window.requestAnimationFrame(() => {
    const element = document.querySelector('#orch-card-' + taskId)
    if (element instanceof HTMLElement) element.focus({ preventScroll: true })
  })
}

/**
 * Derives the selected run/task from the snapshot and owns the anchor state.
 * A task anchor is bound to its run id, so switching runs discards the inspector
 * without any state-syncing effect; closing restores focus to the card.
 */
export function useRunSelection(state: OrchestratorState | null): AppSelection {
  const [selectedRunId, setSelectedRunId] = useState<RunId | null>(null)
  const [anchor, setAnchor] = useState<TaskAnchor | null>(null)
  const selectedRun = useMemo(() => resolveSelectedRun(state, selectedRunId), [state, selectedRunId])
  const selectedTask = selectedRun === undefined || anchor?.runId !== selectedRun.id
    ? undefined
    : selectedRun.tasks.find(task => task.id === anchor.taskId)

  const selectRun = useCallback((runId: string): void => {
    setSelectedRunId(runId === '' ? null : runId)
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

  return { selectedRun, selectedTask, setSelectedRunId, selectRun, selectTask, clearTask, closeDetail }
}
