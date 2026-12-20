/** Skills editor draft state: raw selection/draft, derived view and field edits. */
import { useRef, useState } from 'react'
import type { SkillRecord } from '../core/types.ts'
import {
  NEW_SKILL,
  draftFromSkill,
  fallbackSkill,
  isQuarantinedSkill,
  isReadOnlySkill,
  resolveEditor,
  type SkillDraft,
} from './skills-draft.ts'

export interface SkillsDraftState {
  editing: string | null
  selectedSkill: SkillRecord | undefined
  draft: SkillDraft
  dirty: boolean
  error: string | null
  readOnly: boolean
  quarantined: boolean
  updateDraft: (patch: Partial<SkillDraft>) => void
  toggleRole: (roleId: string) => void
  setDraftFor: (editing: string | null, draft: SkillDraft, dirty: boolean) => void
  setError: (message: string | null) => void
  clearError: () => void
}

export function useSkillsDraft(skills: readonly SkillRecord[]): SkillsDraftState {
  const initialSkill = fallbackSkill(skills)
  const [rawEditing, setRawEditing] = useState<string | null>(() => initialSkill?.id ?? NEW_SKILL)
  const [rawDraft, setRawDraft] = useState<SkillDraft>(() => draftFromSkill(initialSkill))
  const [rawDirty, setRawDirty] = useState(false)
  const [error, setErrorState] = useState<string | null>(null)
  // Synchronous mirror of dirty for guards; reconciliation is derived below,
  // so no state-syncing effect is needed.
  const dirtyRef = useRef(false)

  const resolved = resolveEditor(skills, rawEditing, rawDraft, rawDirty)
  const { editing, selectedSkill, draft, dirty } = resolved
  const readOnly = isReadOnlySkill(editing, selectedSkill)
  const quarantined = isQuarantinedSkill(editing, selectedSkill)
  // A vanished selection clears the editor error, matching the old reconcile effect.
  const visibleError = resolved.missing ? null : error

  const markDirty = (): void => {
    dirtyRef.current = true
    setRawDirty(true)
    setErrorState(null)
  }

  const updateDraft = (patch: Partial<SkillDraft>): void => {
    // Base the patch on the effective draft: clean drafts may be refreshed by a snapshot.
    setRawEditing(editing)
    setRawDraft({ ...draft, ...patch })
    markDirty()
  }

  const toggleRole = (roleId: string): void => {
    if (readOnly) return
    const next = draft.roles.includes(roleId) ? draft.roles.filter(id => id !== roleId) : [...draft.roles, roleId]
    updateDraft({ roles: next })
  }

  const setDraftFor = (target: string | null, nextDraft: SkillDraft, nextDirty: boolean): void => {
    dirtyRef.current = nextDirty
    setRawEditing(target)
    setRawDraft(nextDraft)
    setRawDirty(nextDirty)
  }

  const setError = (message: string | null): void => {
    setErrorState(message)
  }

  const clearError = (): void => {
    setErrorState(null)
  }

  return {
    editing,
    selectedSkill,
    draft,
    dirty,
    error: visibleError,
    readOnly,
    quarantined,
    updateDraft,
    toggleRole,
    setDraftFor,
    setError,
    clearError,
  }
}
