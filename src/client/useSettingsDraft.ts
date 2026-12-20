/** Settings draft state: polling-safe sync, field edits, dirty/saved markers and validation errors. */
import { useEffect, useRef, useState } from 'react'
import type { OrchestratorSettings } from '../core/types.ts'
import { draftFromSettings, withoutFieldError, type FieldErrors, type FieldKey, type SettingsDraft } from './settings-draft.ts'

export interface SettingsDraftState {
  draft: SettingsDraft
  dirty: boolean
  savedAt: number | null
  errors: FieldErrors
  saveError: string | null
  dirtyRef: { current: boolean }
  savingRef: { current: boolean }
  setDraft: (draft: SettingsDraft) => void
  setDirty: (dirty: boolean) => void
  setSavedAt: (savedAt: number | null) => void
  setErrors: (errors: FieldErrors) => void
  setSaveError: (error: string | null) => void
  editJev: (patch: Partial<SettingsDraft['jev']>, errorKey?: FieldKey) => void
  editExecution: (patch: Partial<SettingsDraft['execution']>, errorKey?: FieldKey) => void
  editReview: (patch: Partial<SettingsDraft['review']>, errorKey?: FieldKey) => void
  editPlanning: (patch: Partial<SettingsDraft['planning']>) => void
  editEditor: (defaultEditor: SettingsDraft['editor']['default']) => void
  reset: () => void
}

/** Local form draft; server snapshots refresh it only while no edit/save is in flight. */
export function useSettingsDraft(settings: OrchestratorSettings): SettingsDraftState {
  const [draft, setDraft] = useState<SettingsDraft>(() => draftFromSettings(settings))
  const [dirty, setDirty] = useState(false)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const dirtyRef = useRef(false)
  const savingRef = useRef(false)

  // Polling must not overwrite unsaved edits.
  useEffect(() => {
    if (dirtyRef.current || savingRef.current) return
    setDraft(prev => {
      const fresh = draftFromSettings(settings)
      return JSON.stringify(fresh) === JSON.stringify(prev) ? prev : fresh
    })
  }, [settings])

  const markDirty = (errorKey?: FieldKey): void => {
    dirtyRef.current = true
    setDirty(true)
    setSavedAt(null)
    setSaveError(null)
    if (errorKey !== undefined) {
      setErrors(prev => (errorKey in prev ? withoutFieldError(prev, errorKey) : prev))
    }
  }

  const editJev = (patch: Partial<SettingsDraft['jev']>, errorKey?: FieldKey): void => {
    setDraft(prev => ({ ...prev, jev: { ...prev.jev, ...patch } }))
    markDirty(errorKey)
  }
  const editExecution = (patch: Partial<SettingsDraft['execution']>, errorKey?: FieldKey): void => {
    setDraft(prev => ({ ...prev, execution: { ...prev.execution, ...patch } }))
    markDirty(errorKey)
  }
  const editReview = (patch: Partial<SettingsDraft['review']>, errorKey?: FieldKey): void => {
    setDraft(prev => ({ ...prev, review: { ...prev.review, ...patch } }))
    markDirty(errorKey)
  }
  const editPlanning = (patch: Partial<SettingsDraft['planning']>): void => {
    setDraft(prev => ({ ...prev, planning: { ...prev.planning, ...patch } }))
    markDirty()
  }
  const editEditor = (defaultEditor: SettingsDraft['editor']['default']): void => {
    setDraft(prev => ({ ...prev, editor: { default: defaultEditor } }))
    markDirty()
  }

  const reset = (): void => {
    dirtyRef.current = false
    setDirty(false)
    setSavedAt(null)
    setErrors({})
    setSaveError(null)
    setDraft(draftFromSettings(settings))
  }

  return {
    draft,
    dirty,
    savedAt,
    errors,
    saveError,
    dirtyRef,
    savingRef,
    setDraft,
    setDirty,
    setSavedAt,
    setErrors,
    setSaveError,
    editJev,
    editExecution,
    editReview,
    editPlanning,
    editEditor,
    reset,
  }
}
