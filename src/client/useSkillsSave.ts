/** Skills editor save action: validation, upsert call, snapshot/toast updates. */
import { useState } from 'react'
import type { OrchestratorState } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { describeError } from './model.ts'
import { buildUpsertPayload, draftError, draftFromSkill, type SkillsNotify } from './skills-draft.ts'
import type { Translate } from './strings.ts'
import type { SkillsDraftState } from './useSkillsDraft.ts'

export interface SkillsSaveInput {
  client: OrchestratorClient
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  notify: SkillsNotify
  session: SkillsDraftState
}

export interface SkillsSaveState {
  saving: boolean
  saveSkill: () => Promise<boolean>
}

export function useSkillsSave({ client, t, onSnapshot, notify, session }: SkillsSaveInput): SkillsSaveState {
  const [saving, setSaving] = useState(false)
  const { editing, draft, dirty, readOnly, setDraftFor, setError } = session

  const saveSkill = async (): Promise<boolean> => {
    if (saving || readOnly) return false
    // Materialize the effective draft/selection before validating or saving.
    setDraftFor(editing, draft, dirty)
    const validation = draftError(draft, t)
    if (validation !== null) {
      setError(validation)
      return false
    }
    setSaving(true)
    setError(null)
    try {
      const result = await client.upsertSkill(buildUpsertPayload(draft, editing))
      setDraftFor(result.skill.id, draftFromSkill(result.skill), false)
      onSnapshot(result.state)
      notify('success', t('skills.savedToast', { name: result.skill.name }))
      return true
    } catch (err: unknown) {
      const text = t('skills.saveError', { message: describeError(t, err) })
      setError(text)
      notify('error', text)
      return false
    } finally {
      setSaving(false)
    }
  }

  return { saving, saveSkill }
}
