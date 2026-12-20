/** Jev routing settings card: fields, enable note, test action, test result and live snapshot. */
import type { ReactElement } from 'react'
import type { JevStatus } from '../core/types.ts'
import { Icon } from './icons.tsx'
import type { FieldErrors, FieldKey, SettingsDraft } from './settings-draft.ts'
import { SettingsJevFields } from './SettingsJevFields.tsx'
import { SettingsJevCurrent, SettingsJevTestOutcome } from './SettingsJevStatus.tsx'
import type { Lang, Translate } from './strings.ts'

export interface SettingsJevSectionProps {
  draft: SettingsDraft['jev']
  errors: FieldErrors
  jev: JevStatus
  lang: Lang
  jevDisabled: boolean
  testing: boolean
  testResult: JevStatus | null
  testError: string | null
  t: Translate
  onEditJev: (patch: Partial<SettingsDraft['jev']>, errorKey?: FieldKey) => void
  onTest: () => void
}

export function SettingsJevSection(props: SettingsJevSectionProps): ReactElement {
  const { draft, errors, jev, lang, jevDisabled, testing, testResult, testError, t, onEditJev, onTest } = props
  return (
    <section className="orch-settings-card" data-span="2" aria-labelledby="orch-settings-jev">
      <div className="orch-settings-head">
        <span className="orch-settings-icon"><Icon name="zap" size={14} /></span>
        <div className="orch-settings-head-text">
          <h2 className="orch-settings-title" id="orch-settings-jev">{t('settings.jev.title')}</h2>
          <p className="orch-settings-desc">{t('settings.jev.desc')}</p>
        </div>
      </div>
      <div className="orch-settings-body">
        <div className="orch-form-grid orch-form-grid-4">
          <SettingsJevFields draft={draft} errors={errors} t={t} onEditJev={onEditJev} />
        </div>
        {jevDisabled ? (
          <div className="orch-note" data-tone="info">
            <Icon name="info" size={13} />
            <span>{t('settings.jev.enabledOff')}</span>
          </div>
        ) : null}
        <div className="orch-jev-actions">
          <button type="button" className="orch-btn orch-btn-secondary" onClick={onTest} disabled={testing}>
            <Icon name={testing ? 'rotate' : 'activity'} size={13} className={testing ? 'orch-spin' : undefined} />
            {testing ? t('settings.jev.testing') : t('settings.jev.test')}
          </button>
          <span className="orch-hint">{t('settings.jev.testHint')}</span>
        </div>
        <SettingsJevTestOutcome testError={testError} result={testResult} lang={lang} t={t} />
        <SettingsJevCurrent jev={jev} lang={lang} t={t} />
      </div>
    </section>
  )
}
