/** Cancel-run control with inline confirmation (used in the run banner and task inspector). */
import { useState, type ReactElement } from 'react'
import type { Run } from '../core/types.ts'
import { Icon } from './icons.tsx'
import { canCancelRun } from './model.ts'
import type { Translate } from './strings.ts'

/**
 * Inline confirmation step (no blocking browser confirm dialog).
 */
export function CancelRunButton({ run, t, onCancel, variant = 'sm' }: { run: Run; t: Translate; onCancel: () => Promise<boolean>; variant?: 'sm' | 'default' }): ReactElement | null {
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  if (!canCancelRun(run)) return null
  if (pending) {
    return (
      <button type="button" className="orch-btn orch-btn-danger orch-btn-sm" disabled>
        <Icon name="rotate" size={12} className="orch-spin" />
        {t('run.cancelling')}
      </button>
    )
  }
  if (confirming) {
    return (
      <span className="orch-cancel-confirm" role="group" aria-label={t('run.cancel')}>
        <span>{t('run.cancelConfirmShort')}</span>
        <button
          type="button"
          className="orch-btn orch-btn-danger orch-btn-sm"
          onClick={() => {
            setPending(true)
            void onCancel().finally(() => { setPending(false) })
          }}
        >
          {t('run.cancelYes')}
        </button>
        <button type="button" className="orch-btn orch-btn-ghost orch-btn-sm" onClick={() => { setConfirming(false) }}>
          {t('run.cancelNo')}
        </button>
      </span>
    )
  }
  return (
    <button type="button" className={'orch-btn orch-btn-ghost ' + (variant === 'sm' ? 'orch-btn-sm' : '')} title={t('run.cancelConfirm')} onClick={() => { setConfirming(true) }}>
      <Icon name="block" size={13} />
      {t('run.cancel')}
    </button>
  )
}
