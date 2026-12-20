/** State, dialog focus and action flows for the task inspector. */
import { useEffect, useState, type RefObject } from 'react'
import type { OrchestratorState, Run, Task, TaskId } from '../core/types.ts'
import { useDialogFocus } from './dialog.ts'
import { taskActionsView, type PendingAction, type TaskActionsView } from './task-actions-model.ts'
import { buildTaskDetailView, type TaskDetailView } from './task-detail-model.ts'
import type { Lang, Translate } from './strings.ts'

export interface TaskDetailHookInput {
  state: OrchestratorState
  run: Run
  task: Task
  t: Translate
  lang: Lang
  panelRef: RefObject<HTMLElement>
  onRetry: (taskId: TaskId) => Promise<{ ok: boolean; error?: string }>
  onManualAccept: (taskId: TaskId, reason: string) => Promise<{ ok: boolean; error?: string }>
}

export interface TaskActionForm {
  actions: TaskActionsView
  onReasonChange: (value: string) => void
  onOpenManual: () => void
  onCloseManual: () => void
  onRetry: () => void
  onSubmitManual: () => void
}

export interface TaskDetailController extends TaskActionForm {
  view: TaskDetailView
  historyOpen: boolean
  contentExpanded: boolean
  traceOpen: boolean
  onToggleHistory: () => void
  onToggleContent: () => void
  onOpenTrace: () => void
  onCloseTrace: () => void
}

interface TaskActionFormInput {
  task: Task
  run: Run
  t: Translate
  onRetry: (taskId: TaskId) => Promise<{ ok: boolean; error?: string }>
  onManualAccept: (taskId: TaskId, reason: string) => Promise<{ ok: boolean; error?: string }>
}

function actionErrorText(t: Translate, error: string | undefined): string {
  return error ?? t('detail.actionError', { message: t('error.unknown') })
}

function useTaskActionForm(input: TaskActionFormInput): TaskActionForm {
  const { task, run, t, onRetry, onManualAccept } = input
  const [manualOpen, setManualOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState<PendingAction>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const actions = taskActionsView({ task, run, pending, actionError, manualOpen, reason })

  const runRetry = async (): Promise<void> => {
    if (pending !== null) return
    setPending('retry')
    setActionError(null)
    const result = await onRetry(task.id)
    if (!result.ok) setActionError(actionErrorText(t, result.error))
    setPending(null)
  }

  const submitManual = async (): Promise<void> => {
    if (pending !== null) return
    const trimmed = reason.trim()
    if (trimmed.length < 3) {
      setActionError(t('detail.manualAcceptRequired'))
      return
    }
    setPending('manual')
    setActionError(null)
    const result = await onManualAccept(task.id, trimmed)
    if (result.ok) {
      setManualOpen(false)
      setReason('')
    } else {
      setActionError(actionErrorText(t, result.error))
    }
    setPending(null)
  }

  const onReasonChange = (value: string): void => {
    setReason(value)
    if (actionError !== null) setActionError(null)
  }
  const onOpenManual = (): void => {
    setManualOpen(true)
    setActionError(null)
  }
  const onCloseManual = (): void => {
    setManualOpen(false)
    setReason('')
    setActionError(null)
  }
  const onRetryClick = (): void => { void runRetry() }
  const onSubmitManual = (): void => { void submitManual() }

  return { actions, onReasonChange, onOpenManual, onCloseManual, onRetry: onRetryClick, onSubmitManual }
}

/**
 * Inspector controller: focus trap + initial focus, history/content toggles,
 * derived view, and retry/manual-accept form state. Escape closes the drawer in
 * App (single global handler) and the backdrop lives in BoardView.
 */
export function useTaskDetail(input: TaskDetailHookInput): TaskDetailController {
  const { state, run, task, t, lang, panelRef, onRetry, onManualAccept } = input
  const [historyOpen, setHistoryOpen] = useState(false)
  const [contentExpanded, setContentExpanded] = useState(false)
  const [traceOpen, setTraceOpen] = useState(false)

  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true })
  }, [panelRef])
  // Trap Tab inside the inspector and restore focus to the task card on close.
  useDialogFocus(panelRef)

  const view = buildTaskDetailView({ state, run, task, t, lang, contentExpanded })
  const form = useTaskActionForm({ task, run, t, onRetry, onManualAccept })
  const onToggleHistory = (): void => { setHistoryOpen(value => !value) }
  const onToggleContent = (): void => { setContentExpanded(value => !value) }
  const onOpenTrace = (): void => { setTraceOpen(true) }
  const onCloseTrace = (): void => { setTraceOpen(false) }

  return { view, historyOpen, contentExpanded, traceOpen, onToggleHistory, onToggleContent, onOpenTrace, onCloseTrace, ...form }
}
