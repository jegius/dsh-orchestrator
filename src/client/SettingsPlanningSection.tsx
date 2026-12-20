/** Planning source card: template playbook vs teamlead LLM planning. */
import type { ReactElement } from 'react'
import { Icon } from './icons.tsx'
import type { SettingsDraft } from './settings-draft.ts'
import type { Translate } from './strings.ts'

export interface SettingsPlanningSectionProps {
  mode: SettingsDraft['planning']['mode']
  t: Translate
  onChange: (mode: SettingsDraft['planning']['mode']) => void
}

export function SettingsPlanningSection({ mode, t, onChange }: SettingsPlanningSectionProps): ReactElement {
  return (
    <section className="orch-settings-card" aria-labelledby="orch-settings-planning">
      <div className="orch-settings-head">
        <span className="orch-settings-icon"><Icon name="gitBranch" size={14} /></span>
        <div className="orch-settings-head-text">
          <h2 className="orch-settings-title" id="orch-settings-planning">{t('settings.planning.title')}</h2>
          <p className="orch-settings-desc">{t('settings.planning.desc')}</p>
        </div>
      </div>
      <div className="orch-settings-body">
        <label className="orch-field">
          <span className="orch-label">{t('settings.planning.mode')}</span>
          <select className="orch-select" value={mode} onChange={event => { onChange(event.target.value as 'template' | 'llm') }}>
            <option value="template">{t('settings.planning.template')}</option>
            <option value="llm">{t('settings.planning.llm')}</option>
          </select>
        </label>
      </div>
    </section>
  )
}
