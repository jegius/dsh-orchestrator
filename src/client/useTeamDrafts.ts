/** Team role drafts: editable state, dirty/saving markers, snapshot sync and reset/toggle actions. */
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { OrchestratorState, RoleConfig, RoleId } from '../core/types.ts'
import { draftFromRole, isProtectedReviewer, type RoleDraft } from './role-draft.ts'
import { syncRoleDrafts, type SkillField } from './team-role-view.ts'
import type { Translate } from './strings.ts'

export interface TeamDraftsInput {
  state: OrchestratorState
  t: Translate
}

export interface TeamDraftsState {
  drafts: Record<RoleId, RoleDraft>
  dirtyIds: Set<RoleId>
  savingIds: Set<RoleId>
  errors: Record<RoleId, string | undefined>
  savedAt: Record<RoleId, number>
  dirtyRef: { current: Set<RoleId> }
  savingRef: { current: Set<RoleId> }
  setDrafts: Dispatch<SetStateAction<Record<RoleId, RoleDraft>>>
  setDirtyIds: Dispatch<SetStateAction<Set<RoleId>>>
  setSavingIds: Dispatch<SetStateAction<Set<RoleId>>>
  setErrors: Dispatch<SetStateAction<Record<RoleId, string | undefined>>>
  setSavedAt: Dispatch<SetStateAction<Record<RoleId, number>>>
  editDraft: (roleId: RoleId, patch: Partial<RoleDraft>) => void
  toggleSkill: (roleId: RoleId, skillId: string, field: SkillField) => void
  resetRole: (role: RoleConfig) => void
}

function initialDrafts(roles: readonly RoleConfig[]): Record<RoleId, RoleDraft> {
  const initial: Record<RoleId, RoleDraft> = {}
  for (const role of roles) initial[role.id] = draftFromRole(role)
  return initial
}

function withoutSavedAt(prev: Record<RoleId, number>, roleId: RoleId): Record<RoleId, number> {
  if (!(roleId in prev)) return prev
  const next: Record<RoleId, number> = {}
  for (const key of Object.keys(prev)) {
    const value = prev[key]
    if (key !== roleId && value !== undefined) next[key] = value
  }
  return next
}

export function useTeamDrafts({ state, t }: TeamDraftsInput): TeamDraftsState {
  const [drafts, setDrafts] = useState<Record<RoleId, RoleDraft>>(() => initialDrafts(state.roles))
  const dirtyRef = useRef<Set<RoleId>>(new Set())
  const savingRef = useRef<Set<RoleId>>(new Set())
  const [dirtyIds, setDirtyIds] = useState<Set<RoleId>>(new Set())
  const [savingIds, setSavingIds] = useState<Set<RoleId>>(new Set())
  const [errors, setErrors] = useState<Record<RoleId, string | undefined>>({})
  const [savedAt, setSavedAt] = useState<Record<RoleId, number>>({})

  // Keep non-dirty drafts in sync with server snapshots (other tab, poll, save).
  useEffect(() => {
    setDrafts(prev => syncRoleDrafts(prev, state.roles, dirtyRef.current, savingRef.current))
  }, [state.roles])

  const editDraft = (roleId: RoleId, patch: Partial<RoleDraft>): void => {
    setDrafts(prev => {
      const current = prev[roleId]
      if (current === undefined) return prev
      return { ...prev, [roleId]: { ...current, ...patch } }
    })
    dirtyRef.current.add(roleId)
    setDirtyIds(new Set(dirtyRef.current))
    setErrors(prev => (prev[roleId] === undefined ? prev : { ...prev, [roleId]: undefined }))
    setSavedAt(prev => withoutSavedAt(prev, roleId))
  }

  const toggleSkill = (roleId: RoleId, skillId: string, field: SkillField): void => {
    const current = drafts[roleId]
    if (current === undefined) return
    const role = state.roles.find(entry => entry.id === roleId)
    const list = current[field]
    const next = list.includes(skillId) ? list.filter(id => id !== skillId) : [...list, skillId]
    // Keep the protected reviewer review-capable: never allow zero review skills.
    if (field === 'reviewSkillIds' && role !== undefined && isProtectedReviewer(role) && next.length === 0) {
      setErrors(prev => ({ ...prev, [roleId]: t('team.reviewSkillsRequired') }))
      return
    }
    editDraft(roleId, { [field]: next })
  }

  const resetRole = (role: RoleConfig): void => {
    dirtyRef.current.delete(role.id)
    setDirtyIds(new Set(dirtyRef.current))
    setErrors(prev => ({ ...prev, [role.id]: undefined }))
    setDrafts(prev => ({ ...prev, [role.id]: draftFromRole(role) }))
    setSavedAt(prev => withoutSavedAt(prev, role.id))
  }

  return {
    drafts,
    dirtyIds,
    savingIds,
    errors,
    savedAt,
    dirtyRef,
    savingRef,
    setDrafts,
    setDirtyIds,
    setSavingIds,
    setErrors,
    setSavedAt,
    editDraft,
    toggleSkill,
    resetRole,
  }
}
