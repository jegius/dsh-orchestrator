/** Presentational toast stack. */
import type { ReactElement } from 'react'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'
import type { Toast } from './useAppToasts.ts'

export interface AppToastsProps {
  t: Translate
  toasts: Toast[]
  onDismiss: (id: number) => void
}

function toastIcon(kind: Toast['kind']): 'check' | 'alert' | 'info' {
  if (kind === 'success') return 'check'
  return kind === 'error' ? 'alert' : 'info'
}

export function AppToasts({ t, toasts, onDismiss }: AppToastsProps): ReactElement {
  return (
    <div className="orch-toasts" aria-live="polite">
      {toasts.map(toast => (
        <div key={toast.id} className="orch-toast" data-kind={toast.kind} role={toast.kind === 'error' ? 'alert' : 'status'}>
          <span className="orch-toast-icon"><Icon name={toastIcon(toast.kind)} size={14} /></span>
          <span className="orch-toast-text">{toast.text}</span>
          <button type="button" className="orch-toast-close" onClick={() => { onDismiss(toast.id); }} aria-label={t('toast.dismiss')}>
            <Icon name="x" size={12} />
          </button>
        </div>
      ))}
    </div>
  )
}
