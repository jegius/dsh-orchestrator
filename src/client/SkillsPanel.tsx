/**
 * Skills tab: searchable library, SKILL.md editor, new-user-skill flow, and
 * URL import into quarantine. Built-ins are read-only; saving a quarantined
 * imported skill is the explicit human confirmation that activates it.
 *
 * Thin composition: state, API calls and derived data live in
 * useSkillsController and its focused hooks; sections are presentational.
 */
import type { ReactElement } from 'react'
import type { OrchestratorState } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { SkillsAuditNote, SkillsImportNotes } from './SkillsNotes.tsx'
import { SkillsEditorCard } from './SkillsEditorCard.tsx'
import { SkillsLibrary } from './SkillsLibrary.tsx'
import { SkillsScoutCard } from './SkillsScoutCard.tsx'
import { SkillsToolbar } from './SkillsToolbar.tsx'
import type { Translate } from './strings.ts'
import { useSkillsController } from './useSkillsController.ts'

export interface SkillsPanelProps {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
}

export function SkillsPanel({ state, client, t, onSnapshot, notify }: SkillsPanelProps): ReactElement {
  const { library, editor, importer, scout, startNew, selectSkill, openScoutedSkill } = useSkillsController({ state, client, t, onSnapshot, notify })
  return (
    <div className="orch-skills">
      <SkillsToolbar
        t={t}
        shown={library.filtered.length}
        total={state.skills.length}
        importUrl={importer.importUrl}
        importTags={importer.importTags}
        importing={importer.importing}
        importError={importer.importError}
        onNew={startNew}
        onImportUrl={importer.changeImportUrl}
        onImportTags={importer.changeImportTags}
        onImport={importer.submitImport}
      />
      <SkillsImportNotes t={t} error={importer.importError} result={importer.importResult} />
      <SkillsScoutCard t={t} roles={state.roles} scout={scout} onOpenSkill={openScoutedSkill} />
      <SkillsAuditNote t={t} />
      <div className="orch-skills-layout">
        <SkillsLibrary
          state={state}
          filtered={library.filtered}
          counts={library.counts}
          query={library.query}
          trust={library.trust}
          editing={editor.editing}
          t={t}
          onQuery={library.setQuery}
          onTrust={library.setTrust}
          onSelect={selectSkill}
        />
        <SkillsEditorCard state={state} client={client} t={t} onSnapshot={onSnapshot} notify={notify} editor={editor} />
      </div>
    </div>
  )
}
