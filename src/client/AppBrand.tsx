/** Brand block in the top bar. */
import type { ReactElement } from 'react'
import { BrandMark, Icon } from './icons.tsx'
import type { Translate } from './strings.ts'

export interface AppBrandProps {
  t: Translate
  preview: boolean
}

export function AppBrand({ t, preview }: AppBrandProps): ReactElement {
  return (
    <div className="orch-brand">
      <BrandMark size={36} />
      <div className="orch-brand-text">
        <span className="orch-eyebrow">{t('app.eyebrow')}</span>
        <div className="orch-title-row">
          <h1 className="orch-title">{t('app.title')}</h1>
          {preview ? (
            <span className="orch-preview-badge">
              <Icon name="info" size={10} />
              {t('app.preview')}
            </span>
          ) : null}
        </div>
        <span className="orch-subtitle">{t('app.subtitle')}</span>
      </div>
    </div>
  )
}
