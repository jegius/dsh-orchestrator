/** Shared presentational fields for the settings sections (label, input, error, hint). */
import type { ReactElement } from 'react'
import { Icon } from './icons.tsx'
import type { StringKey, Translate } from './strings.ts'

export function SettingsFieldError({ message }: { message: string | undefined }): ReactElement | null {
  if (message === undefined) return null
  return (
    <span className="orch-error-text" role="alert"><Icon name="alert" size={11} /><span>{message}</span></span>
  )
}

export interface SettingsNumberFieldProps {
  labelKey: StringKey
  value: string
  min: number
  max: number
  step: number
  error: string | undefined
  hintKey?: StringKey
  t: Translate
  onChange: (value: string) => void
}

export function SettingsNumberField({ labelKey, value, min, max, step, error, hintKey, t, onChange }: SettingsNumberFieldProps): ReactElement {
  return (
    <label className="orch-field">
      <span className="orch-label">{t(labelKey)}</span>
      <input
        className="orch-input"
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={event => { onChange(event.target.value) }}
        aria-invalid={error !== undefined ? 'true' : undefined}
      />
      <SettingsFieldError message={error} />
      {hintKey !== undefined ? <span className="orch-hint">{t(hintKey)}</span> : null}
    </label>
  )
}

export interface SettingsTextFieldProps {
  labelKey: StringKey
  value: string
  placeholder: string
  error: string | undefined
  hintKey: StringKey
  t: Translate
  onChange: (value: string) => void
}

export function SettingsTextField({ labelKey, value, placeholder, error, hintKey, t, onChange }: SettingsTextFieldProps): ReactElement {
  return (
    <label className="orch-field">
      <span className="orch-label">{t(labelKey)}</span>
      <input
        className="orch-input"
        value={value}
        onChange={event => { onChange(event.target.value) }}
        placeholder={placeholder}
        aria-invalid={error !== undefined ? 'true' : undefined}
        autoComplete="off"
        spellCheck={false}
      />
      <SettingsFieldError message={error} />
      <span className="orch-hint">{t(hintKey)}</span>
    </label>
  )
}
