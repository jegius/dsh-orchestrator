/** Skills controller: composes the focused hooks and clears import notes on selection changes. */
import type { OrchestratorState, SkillRecord } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import type { SkillsNotify } from './skills-draft.ts'
import type { Translate } from './strings.ts'
import { useSkillsEditor, type SkillsEditorState } from './useSkillsEditor.ts'
import { useSkillsImport, type SkillsImportState } from './useSkillsImport.ts'
import { useSkillsLibrary, type SkillsLibraryState } from './useSkillsLibrary.ts'
import { useSkillsScout, type SkillsScoutState } from './useSkillsScout.ts'

export interface SkillsControllerInput {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  notify: SkillsNotify
}

export interface SkillsController {
  library: SkillsLibraryState
  editor: SkillsEditorState
  importer: SkillsImportState
  scout: SkillsScoutState
  startNew: () => void
  selectSkill: (skill: SkillRecord) => void
  clearDeletedSelection: (deletedId: string) => void
  openScoutedSkill: (skillId: string) => void
}

export function useSkillsController(input: SkillsControllerInput): SkillsController {
  const { state, client, t, onSnapshot, notify } = input
  const library = useSkillsLibrary(state)
  const rawEditor = useSkillsEditor({ state, client, t, onSnapshot, notify })
  const importer = useSkillsImport({ client, t, onSnapshot, notify, onImported: rawEditor.applyImportedSkill })
  const scout = useSkillsScout({ client, t, onSnapshot, notify })
  const clearImportResult = importer.clearImportResult

  // Editor selection/reset actions dismiss the previous import result note;
  // a successful save does too. Scouting and wizard results stay as before.
  const selectSkill = (skill: SkillRecord): void => {
    rawEditor.selectSkill(skill)
    clearImportResult()
  }
  const startNew = (): void => {
    rawEditor.startNew()
    clearImportResult()
  }
  const duplicateSkill = (): void => {
    rawEditor.duplicateSkill()
    clearImportResult()
  }
  const resetDraft = (): void => {
    rawEditor.resetDraft()
    clearImportResult()
  }
  const clearDeletedSelection = (deletedId: string): void => {
    rawEditor.clearDeletedSelection(deletedId)
    clearImportResult()
  }
  const saveSkill = async (): Promise<boolean> => {
    const saved = await rawEditor.saveSkill()
    if (saved) clearImportResult()
    return saved
  }
  const openScoutedSkill = (skillId: string): void => {
    const skill = state.skills.find(entry => entry.id === skillId)
    if (skill !== undefined) selectSkill(skill)
  }

  const editor: SkillsEditorState = { ...rawEditor, selectSkill, startNew, duplicateSkill, resetDraft, saveSkill, clearDeletedSelection }
  return { library, editor, importer, scout, startNew, selectSkill, clearDeletedSelection, openScoutedSkill }
}
