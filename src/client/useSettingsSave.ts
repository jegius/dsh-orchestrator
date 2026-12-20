/** Settings save action: validate the draft, guard against double saves and commit the patch. */
import { useState } from 'react'
import type { OrchestratorState } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { describeError } from './model.ts'
import { buildPatch, draftFromSettings } from './settings-draft.ts'
import type { SettingsDraftState } from './useSettingsDraft.ts'
import type { Translate } from './strings.ts'

type Notify = (kind: 'success' | 'error' | 'info', message: string) => void

export interface SettingsSaveInput {
  form: SettingsDraftState
  client: OrchestratorClient
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  notify: Notify
}

export interface SettingsSaveState {
  saving: boolean
  save: () => Promise<void>
}

export function useSettingsSave({ form, client, t, onSnapshot, notify }: SettingsSaveInput): SettingsSaveState {
  const [saving, setSaving] = useState(false)
  const { draft, dirtyRef, savingRef, setDraft, setDirty, setSavedAt, setErrors, setSaveError } = form

  const releaseSaving = (): void => {
    savingRef.current = false
    setSaving(false)
  }

  const save = async (): Promise<void> => {
    if (savingRef.current) return
    const { patch, errors: nextErrors } = buildPatch(draft, t)
    if (patch === null) {
      setErrors(nextErrors)
      setSaveError(t('settings.invalid'))
      return
    }
    setErrors({})
    setSaveError(null)
    savingRef.current = true
    setSaving(true)
    try {
      const result = await client.updateSettings(patch)
      dirtyRef.current = false
      setDirty(false)
      setSavedAt(Date.now())
      setDraft(draftFromSettings(result.state.settings))
      onSnapshot(result.state)
      notify('success', t('settings.savedToast'))
    } catch (error: unknown) {
      const text = t('settings.saveError', { message: describeError(t, error) })
      setSaveError(text)
      notify('error', text)
    } finally {
      releaseSaving()
    }
  }

  return { saving, save }
}
