/** Skills editor: composes draft session, selection transitions and the save action. */
import type { OrchestratorState, SkillRecord } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { NEW_SKILL, type SkillDraft, type SkillsNotify } from './skills-draft.ts'
import type { Translate } from './strings.ts'
import { useSkillsDraft } from './useSkillsDraft.ts'
import { useSkillsSave } from './useSkillsSave.ts'
import { useSkillsSelection } from './useSkillsSelection.ts'

export interface SkillsEditorInput {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  notify: SkillsNotify
}

export interface SkillsEditorState {
  editing: string | null
  selectedSkill: SkillRecord | undefined
  draft: SkillDraft
  dirty: boolean
  error: string | null
  saving: boolean
  readOnly: boolean
  quarantined: boolean
  canSave: boolean
  nameInvalid: boolean
  contentInvalid: boolean
  selectSkill: (skill: SkillRecord) => void
  startNew: () => void
  duplicateSkill: () => void
  resetDraft: () => void
  updateDraft: (patch: Partial<SkillDraft>) => void
  toggleRole: (roleId: string) => void
  clearDeletedSelection: (deletedId: string) => void
  applyImportedSkill: (skill: SkillRecord) => void
  saveSkill: () => Promise<boolean>
}

export function useSkillsEditor({ state, client, t, onSnapshot, notify }: SkillsEditorInput): SkillsEditorState {
  const session = useSkillsDraft(state.skills)
  const selection = useSkillsSelection({ state, t, session })
  const save = useSkillsSave({ client, t, onSnapshot, notify, session })
  const { editing, selectedSkill, draft, dirty, readOnly, quarantined, error } = session
  const canSave = !save.saving && !readOnly && (dirty || editing === NEW_SKILL || quarantined)
  const nameInvalid = error !== null && draft.name.trim() === ''
  const contentInvalid = error !== null && draft.content.trim() === ''

  return {
    editing,
    selectedSkill,
    draft,
    dirty,
    error,
    saving: save.saving,
    readOnly,
    quarantined,
    canSave,
    nameInvalid,
    contentInvalid,
    selectSkill: selection.selectSkill,
    startNew: selection.startNew,
    duplicateSkill: selection.duplicateSkill,
    resetDraft: selection.resetDraft,
    updateDraft: session.updateDraft,
    toggleRole: session.toggleRole,
    clearDeletedSelection: selection.clearDeletedSelection,
    applyImportedSkill: selection.applyImportedSkill,
    saveSkill: save.saveSkill,
  }
}
