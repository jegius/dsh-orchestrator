/** Pure action-footer state for the task inspector: pending flags and reason validation. */
import type { Run, Task } from '../core/types.ts'
import { canCancelRun, canManuallyAcceptTask, canRetryTask } from './model.ts'

export type PendingAction = 'retry' | 'manual' | null

export interface TaskActionsViewInput {
  task: Task
  run: Run
  pending: PendingAction
  actionError: string | null
  manualOpen: boolean
  reason: string
}

export interface TaskActionsView {
  pending: PendingAction
  actionError: string | null
  manualOpen: boolean
  reason: string
  reasonTooShort: boolean
  manualInvalid: boolean
  canSubmitManual: boolean
  canRetry: boolean
  canAcceptManual: boolean
  actionsAvailable: boolean
}

/** Action-footer visibility, pending flags and reason validation derived from form state. */
export function taskActionsView(input: TaskActionsViewInput): TaskActionsView {
  const { task, run, pending, actionError, manualOpen, reason } = input
  const trimmedLength = reason.trim().length
  const canRetry = canRetryTask(task)
  const canAcceptManual = canManuallyAcceptTask(task)
  return {
    pending,
    actionError,
    manualOpen,
    reason,
    reasonTooShort: trimmedLength > 0 && trimmedLength < 3,
    manualInvalid: actionError !== null && trimmedLength < 3,
    canSubmitManual: pending === null && trimmedLength >= 3,
    canRetry,
    canAcceptManual,
    actionsAvailable: canRetry || canAcceptManual || canCancelRun(run) || manualOpen || actionError !== null,
  }
}
