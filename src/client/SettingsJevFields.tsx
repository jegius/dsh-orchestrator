/** Jev routing form fields: connection target and runtime limits. */
import type { ReactElement } from 'react'
import type { JevMode } from '../core/types.ts'
import type { FieldErrors, FieldKey, SettingsDraft } from './settings-draft.ts'
import { SettingsNumberField, SettingsTextField } from './settings-fields.tsx'
import type { Translate } from './strings.ts'

export interface SettingsJevFieldsProps {
  draft: SettingsDraft['jev']
  errors: FieldErrors
  t: Translate
  onEditJev: (patch: Partial<SettingsDraft['jev']>, errorKey?: FieldKey) => void
}

function JevConnectionFields({ draft, errors, t, onEditJev }: SettingsJevFieldsProps): ReactElement {
  return (
    <>
      <div className="orch-field">
        <span className="orch-label">{t('settings.jev.enabled')}</span>
        <label className="orch-switch">
          <input type="checkbox" checked={draft.enabled} onChange={event => { onEditJev({ enabled: event.target.checked }) }} />
          <span className="orch-switch-track"><span className="orch-switch-thumb" /></span>
          {draft.enabled ? t('team.enabled') : t('common.none')}
        </label>
        <span className="orch-hint">{draft.enabled ? t('jev.connectedHint', { mode: draft.mode }) : t('settings.jev.enabledOff')}</span>
      </div>
      <label className="orch-field">
        <span className="orch-label">{t('settings.jev.mode')}</span>
        <select className="orch-select" value={draft.mode} onChange={event => { onEditJev({ mode: event.target.value as JevMode }) }}>
          <option value="auto">{t('settings.jev.mode.auto')}</option>
          <option value="systemone">{t('settings.jev.mode.systemone')}</option>
          <option value="decide">{t('settings.jev.mode.decide')}</option>
          <option value="openai">{t('settings.jev.mode.openai')}</option>
          <option value="heuristic">{t('settings.jev.mode.heuristic')}</option>
        </select>
      </label>
      <SettingsTextField
        labelKey="settings.jev.baseUrl"
        value={draft.baseUrl}
        placeholder={t('settings.jev.baseUrlPlaceholder')}
        error={errors['jev.baseUrl']}
        hintKey="settings.jev.testHint"
        t={t}
        onChange={value => { onEditJev({ baseUrl: value }, 'jev.baseUrl') }}
      />
      {draft.mode === 'systemone' && (
        <label className="orch-field">
          <span className="orch-label">{t('settings.jev.systemOnePath')}</span>
          <input
            className="orch-input"
            value={draft.systemOnePath}
            onChange={event => { onEditJev({ systemOnePath: event.target.value }) }}
            placeholder={t('settings.jev.systemOnePathPlaceholder')}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
      )}
      <label className="orch-field">
        <span className="orch-label">{t('settings.jev.model')}</span>
        <input
          className="orch-input"
          value={draft.model}
          onChange={event => { onEditJev({ model: event.target.value }) }}
          placeholder={t('settings.jev.modelPlaceholder')}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <SettingsTextField
        labelKey="settings.jev.apiKeyEnv"
        value={draft.apiKeyEnv}
        placeholder="JEV_API_KEY"
        error={errors['jev.apiKeyEnv']}
        hintKey="settings.jev.apiKeyEnvHint"
        t={t}
        onChange={value => { onEditJev({ apiKeyEnv: value }, 'jev.apiKeyEnv') }}
      />
    </>
  )
}

function JevRuntimeFields({ draft, errors, t, onEditJev }: SettingsJevFieldsProps): ReactElement {
  return (
    <>
      <SettingsNumberField
        labelKey="settings.jev.timeout"
        value={draft.timeoutMs}
        min={100}
        max={120000}
        step={100}
        error={errors['jev.timeoutMs']}
        t={t}
        onChange={value => { onEditJev({ timeoutMs: value }, 'jev.timeoutMs') }}
      />
      <SettingsNumberField
        labelKey="settings.jev.threshold"
        value={draft.confidenceThreshold}
        min={0}
        max={1}
        step={0.01}
        error={errors['jev.confidenceThreshold']}
        hintKey="settings.jev.thresholdHint"
        t={t}
        onChange={value => { onEditJev({ confidenceThreshold: value }, 'jev.confidenceThreshold') }}
      />
    </>
  )
}

export function SettingsJevFields(props: SettingsJevFieldsProps): ReactElement {
  return (
    <>
      <JevConnectionFields {...props} />
      <JevRuntimeFields {...props} />
    </>
  )
}
