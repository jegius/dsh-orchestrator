/** Settings tab controller: composes draft state, save and Jev test actions. */
import type { JevStatus, OrchestratorState } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import type { FieldErrors, FieldKey, SettingsDraft } from './settings-draft.ts'
import { useSettingsDraft } from './useSettingsDraft.ts'
import { useSettingsJevTest } from './useSettingsJevTest.ts'
import { useSettingsSave } from './useSettingsSave.ts'
import type { Translate } from './strings.ts'

type Notify = (kind: 'success' | 'error' | 'info', message: string) => void

export interface SettingsControllerInput {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  notify: Notify
}

export interface SettingsController {
  draft: SettingsDraft
  dirty: boolean
  saving: boolean
  savedAt: number | null
  errors: FieldErrors
  saveError: string | null
  testing: boolean
  testResult: JevStatus | null
  testError: string | null
  jevDisabled: boolean
  liveUnavailable: boolean
  editJev: (patch: Partial<SettingsDraft['jev']>, errorKey?: FieldKey) => void
  editExecution: (patch: Partial<SettingsDraft['execution']>, errorKey?: FieldKey) => void
  editReview: (patch: Partial<SettingsDraft['review']>, errorKey?: FieldKey) => void
  editPlanning: (patch: Partial<SettingsDraft['planning']>) => void
  editEditor: (defaultEditor: SettingsDraft['editor']['default']) => void
  reset: () => void
  save: () => Promise<void>
  runJevTest: () => Promise<void>
}

export function useSettingsController({ state, client, t, onSnapshot, notify }: SettingsControllerInput): SettingsController {
  const form = useSettingsDraft(state.settings)
  const { saving, save } = useSettingsSave({ form, client, t, onSnapshot, notify })
  const { testing, testResult, testError, runJevTest } = useSettingsJevTest({ jev: form.draft.jev, client, t, onSnapshot })
  const jevDisabled = !form.draft.jev.enabled || form.draft.jev.mode === 'heuristic'
  const liveUnavailable = !state.capabilities.liveExecution
  return {
    draft: form.draft,
    dirty: form.dirty,
    saving,
    savedAt: form.savedAt,
    errors: form.errors,
    saveError: form.saveError,
    testing,
    testResult,
    testError,
    jevDisabled,
    liveUnavailable,
    editJev: form.editJev,
    editExecution: form.editExecution,
    editReview: form.editReview,
    editPlanning: form.editPlanning,
    editEditor: form.editEditor,
    reset: form.reset,
    save,
    runJevTest,
  }
}
