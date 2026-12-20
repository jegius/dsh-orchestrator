/** Presentational inspector footer: error note, manual-accept form and action buttons. */
import type { ReactElement } from 'react'
import type { Run } from '../core/types.ts'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'
import type { TaskActionsView } from './task-actions-model.ts'
import { CancelRunButton } from './ui.tsx'

export interface TaskActionsProps {
  run: Run
  t: Translate
  actions: TaskActionsView
  onReasonChange: (value: string) => void
  onOpenManual: () => void
  onCloseManual: () => void
  onRetry: () => void
  onSubmitManual: () => void
  onCancelRun: () => Promise<boolean>
}

interface ManualAcceptFormProps {
  t: Translate
  actions: TaskActionsView
  onReasonChange: (value: string) => void
  onCloseManual: () => void
  onSubmitManual: () => void
}

function ManualAcceptForm({ t, actions, onReasonChange, onCloseManual, onSubmitManual }: ManualAcceptFormProps): ReactElement {
  const pending = actions.pending === 'manual'
  return (
    <div className="orch-manual">
      <div className="orch-manual-head">
        <Icon name="edit" size={13} />
        <div>
          <strong>{t('detail.manualAcceptTitle')}.</strong> {t('detail.manualAcceptHint')}
        </div>
      </div>
      <textarea
        className="orch-textarea"
        value={actions.reason}
        onChange={event => { onReasonChange(event.target.value) }}
        placeholder={t('detail.manualAcceptPlaceholder')}
        aria-label={t('detail.manualAcceptPlaceholder')}
        aria-invalid={actions.manualInvalid ? 'true' : undefined}
        rows={3}
        disabled={pending}
        autoFocus
      />
      <div className="orch-manual-actions">
        <button
          type="button"
          className="orch-btn orch-btn-ghost orch-btn-sm"
          onClick={onCloseManual}
          disabled={pending}
        >
          {t('detail.manualAcceptCancel')}
        </button>
        <button
          type="button"
          className="orch-btn orch-btn-primary orch-btn-sm"
          onClick={onSubmitManual}
          disabled={!actions.canSubmitManual}
        >
          <Icon name={pending ? 'rotate' : 'check'} size={12} className={pending ? 'orch-spin' : undefined} />
          {t('detail.manualAcceptConfirm')}
        </button>
      </div>
      {actions.reasonTooShort ? <div className="orch-manual-error">{t('detail.manualAcceptRequired')}</div> : null}
    </div>
  )
}

export function TaskActions(props: TaskActionsProps): ReactElement {
  const { run, t, actions, onReasonChange, onOpenManual, onCloseManual, onRetry, onSubmitManual, onCancelRun } = props
  return (
    <div className="orch-insp-foot">
      <div className="orch-insp-foot-title"><Icon name="zap" size={11} />{t('detail.actions')}</div>
      {actions.actionError !== null ? (
        <div className="orch-action-error" role="alert">
          <Icon name="alert" size={12} />
          <span>{actions.actionError}</span>
        </div>
      ) : null}
      {actions.manualOpen ? (
        <ManualAcceptForm
          t={t}
          actions={actions}
          onReasonChange={onReasonChange}
          onCloseManual={onCloseManual}
          onSubmitManual={onSubmitManual}
        />
      ) : null}
      <div className="orch-action-row">
        {actions.canRetry ? (
          <button
            type="button"
            className="orch-btn orch-btn-secondary orch-btn-sm"
            onClick={onRetry}
            disabled={actions.pending !== null}
            title={t('detail.retryHint')}
          >
            <Icon name="rotate" size={12} className={actions.pending === 'retry' ? 'orch-spin' : undefined} />
            {actions.pending === 'retry' ? t('detail.retrying') : t('detail.retry')}
          </button>
        ) : null}
        {actions.canAcceptManual && !actions.manualOpen ? (
          <button
            type="button"
            className="orch-btn orch-btn-primary orch-btn-sm"
            onClick={onOpenManual}
            disabled={actions.pending !== null}
            title={t('detail.manualAcceptHintShort')}
          >
            <Icon name="edit" size={12} />
            {t('detail.manualAccept')}
          </button>
        ) : null}
        <span className="orch-action-row-spacer" />
        <CancelRunButton run={run} t={t} onCancel={onCancelRun} variant="default" />
      </div>
    </div>
  )
}
