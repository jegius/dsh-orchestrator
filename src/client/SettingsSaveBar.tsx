/** Settings save bar: dirty/saved status and Reset / Save actions. */
import type { ReactElement } from 'react'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'

export interface SettingsSaveBarProps {
  dirty: boolean
  savedAt: number | null
  saving: boolean
  t: Translate
  onReset: () => void
  onSave: () => void
}

export function SettingsSaveBar({ dirty, savedAt, saving, t, onReset, onSave }: SettingsSaveBarProps): ReactElement {
  return (
    <div className="orch-savebar">
      {dirty ? (
        <span className="orch-dirty">{t('settings.unsaved')}</span>
      ) : savedAt !== null ? (
        <span className="orch-saved"><Icon name="check" size={12} />{t('settings.saved')}</span>
      ) : (
        <span className="orch-hint">{t('settings.subtitle')}</span>
      )}
      <span className="orch-savebar-spacer" />
      <button type="button" className="orch-btn orch-btn-ghost" onClick={onReset} disabled={!dirty || saving}>
        <Icon name="rotate" size={13} />
        {t('settings.reset')}
      </button>
      <button type="button" className="orch-btn orch-btn-primary" onClick={onSave} disabled={saving || !dirty}>
        <Icon name={saving ? 'rotate' : 'save'} size={13} className={saving ? 'orch-spin' : undefined} />
        {saving ? t('settings.saving') : t('settings.save')}
      </button>
    </div>
  )
}
