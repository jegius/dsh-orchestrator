/** Skills editor selection transitions: pick, new, duplicate, reset, delete fallback, import apply. */
import type { OrchestratorState, SkillRecord } from '../core/types.ts'
import { NEW_SKILL, draftFromSkill, duplicateDraft, emptyDraft, fallbackSkill } from './skills-draft.ts'
import type { Translate } from './strings.ts'
import type { SkillsDraftState } from './useSkillsDraft.ts'

export interface SkillsSelectionInput {
  state: OrchestratorState
  t: Translate
  session: SkillsDraftState
}

export interface SkillsSelectionActions {
  selectSkill: (skill: SkillRecord) => void
  startNew: () => void
  duplicateSkill: () => void
  resetDraft: () => void
  clearDeletedSelection: (deletedId: string) => void
  applyImportedSkill: (skill: SkillRecord) => void
}

export function useSkillsSelection({ state, t, session }: SkillsSelectionInput): SkillsSelectionActions {
  const selectSkill = (skill: SkillRecord): void => {
    session.setDraftFor(skill.id, draftFromSkill(skill), false)
    session.clearError()
  }

  const startNew = (): void => {
    session.setDraftFor(NEW_SKILL, emptyDraft(), false)
    session.clearError()
  }

  const duplicateSkill = (): void => {
    const { selectedSkill } = session
    if (!selectedSkill) return
    session.setDraftFor(NEW_SKILL, duplicateDraft(selectedSkill, t('skills.copyName', { name: selectedSkill.name })), true)
    session.clearError()
  }

  const resetDraft = (): void => {
    const { editing, selectedSkill } = session
    session.setDraftFor(editing, editing === NEW_SKILL ? emptyDraft() : draftFromSkill(selectedSkill), false)
    session.clearError()
  }

  const clearDeletedSelection = (deletedId: string): void => {
    const fallback = fallbackSkill(state.skills, deletedId)
    session.setDraftFor(fallback?.id ?? NEW_SKILL, draftFromSkill(fallback), false)
    session.clearError()
  }

  const applyImportedSkill = (skill: SkillRecord): void => {
    // Import keeps any previous save error visible, like the original flow.
    session.setDraftFor(skill.id, draftFromSkill(skill), false)
  }

  return { selectSkill, startNew, duplicateSkill, resetDraft, clearDeletedSelection, applyImportedSkill }
}
