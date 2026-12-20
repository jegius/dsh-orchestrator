/** Initial loading / offline fatal screen for the App shell. */
import type { ReactElement } from 'react'
import { BrandMark, Icon } from './icons.tsx'
import type { Translate } from './strings.ts'

export interface AppBootProps {
  t: Translate
  errorText: string | null
  onRetry: () => void
}

export function AppBoot({ t, errorText, onRetry }: AppBootProps): ReactElement {
  return (
    <div className="orch-root">
      {errorText !== null ? (
        <div className="orch-fatal" role="alert">
          <div className="orch-fatal-card">
            <span className="orch-fatal-icon"><Icon name="wifiOff" size={20} /></span>
            <h1 className="orch-fatal-title">{t('app.loadErrorTitle')}</h1>
            <p className="orch-fatal-body">{t('app.loadErrorBody')}</p>
            <div className="orch-fatal-detail">{errorText}</div>
            <button type="button" className="orch-btn orch-btn-primary" onClick={onRetry}>
              <Icon name="refresh" size={14} />
              {t('app.retry')}
            </button>
          </div>
        </div>
      ) : (
        <div className="orch-boot" role="status" aria-live="polite">
          <BrandMark size={46} />
          <div className="orch-boot-title">{t('app.loading')}</div>
          <div className="orch-boot-bar" aria-hidden="true" />
        </div>
      )}
    </div>
  )
}
