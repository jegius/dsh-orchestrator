/** Team role save action: validate the draft, persist it and commit the server snapshot. */
import type { OrchestratorState, RoleConfig } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { describeError } from './model.ts'
import { draftFromRole, isProtectedReviewer, modelFromDraft, validateDraft } from './role-draft.ts'
import type { TeamDraftsState } from './useTeamDrafts.ts'
import type { Translate } from './strings.ts'

type Notify = (kind: 'success' | 'error' | 'info', message: string) => void

export interface TeamSaveInput {
  team: TeamDraftsState
  client: OrchestratorClient
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  notify: Notify
}

export interface TeamSaveState {
  saveRole: (role: RoleConfig) => Promise<void>
}

export function useTeamSave({ team, client, t, onSnapshot, notify }: TeamSaveInput): TeamSaveState {
  const { drafts, dirtyRef, savingRef, setDrafts, setDirtyIds, setSavingIds, setErrors, setSavedAt } = team

  const saveRole = async (role: RoleConfig): Promise<void> => {
    const draft = drafts[role.id]
    if (draft === undefined || savingRef.current.has(role.id)) return
    const protectedReviewer = isProtectedReviewer(role)
    const validation = validateDraft(draft, t, protectedReviewer)
    if (validation !== undefined) {
      setErrors(prev => ({ ...prev, [role.id]: validation }))
      return
    }
    savingRef.current.add(role.id)
    setSavingIds(new Set(savingRef.current))
    setErrors(prev => ({ ...prev, [role.id]: undefined }))
    try {
      const result = await client.updateRole(role.id, {
        title: draft.title.trim(),
        description: draft.description.trim(),
        systemPrompt: draft.systemPrompt,
        model: modelFromDraft(draft),
        skillIds: draft.skillIds,
        reviewSkillIds: draft.reviewSkillIds,
        // The host rejects disabling the reviewer or removing its review rights.
        canReview: protectedReviewer ? true : draft.canReview,
        accent: draft.accent,
        enabled: protectedReviewer ? true : draft.enabled,
      })
      dirtyRef.current.delete(role.id)
      setDirtyIds(new Set(dirtyRef.current))
      setDrafts(prev => ({ ...prev, [role.id]: draftFromRole(result.role) }))
      setSavedAt(prev => ({ ...prev, [role.id]: Date.now() }))
      onSnapshot(result.state)
      notify('success', t('team.savedToast', { title: result.role.title }))
    } catch (error: unknown) {
      const message = describeError(t, error)
      const text = t('team.saveError', { message })
      setErrors(prev => ({ ...prev, [role.id]: text }))
      notify('error', text)
    } finally {
      savingRef.current.delete(role.id)
      setSavingIds(new Set(savingRef.current))
    }
  }

  return { saveRole }
}
