/** Skills editor card: empty state, or header + review/banners + fields + footer. */
import type { ReactElement } from 'react'
import type { OrchestratorState } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { Icon } from './icons.tsx'
import { SkillReviewPanel } from './SkillReviewPanel.tsx'
import { SkillsEditorContent } from './SkillsEditorContent.tsx'
import { SkillsEditorFields } from './SkillsEditorFields.tsx'
import { SkillsEditorFooter } from './SkillsEditorFooter.tsx'
import { SkillsEditorHead } from './SkillsEditorHead.tsx'
import { SkillsEditorMeta } from './SkillsEditorMeta.tsx'
import type { SkillsNotify } from './skills-draft.ts'
import type { Translate } from './strings.ts'
import type { SkillsEditorState } from './useSkillsEditor.ts'

export interface SkillsEditorCardProps {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  notify: SkillsNotify
  editor: SkillsEditorState
}

export function SkillsEditorCard({ state, client, t, onSnapshot, notify, editor }: SkillsEditorCardProps): ReactElement {
  const { editing, selectedSkill } = editor
  const onReviewDeleted = (): void => {
    if (selectedSkill !== undefined) editor.clearDeletedSelection(selectedSkill.id)
  }
  return (
    <section className="orch-card-panel orch-editor-card" aria-label={t('skills.editorAria')}>
      {editing === null ? (
        <div className="orch-editor-empty">{t('skills.editorEmpty')}</div>
      ) : (
        <>
          <SkillsEditorHead t={t} editor={editor} />
          <div className="orch-editor-body">
            {editor.readOnly ? (
              <div className="orch-note" data-tone="info">
                <Icon name="lock" size={13} />
                <span>{t('skills.readOnly')}</span>
              </div>
            ) : null}
            {editor.quarantined ? (
              <div className="orch-quarantine-banner" role="status">
                <Icon name="lock" size={14} />
                <div>
                  <strong>{t('skills.quarantineBanner')}</strong>
                  {t('skills.quarantineHint')}
                </div>
              </div>
            ) : null}
            {selectedSkill !== undefined && selectedSkill.source !== 'builtin' ? (
              <SkillReviewPanel
                key={selectedSkill.id}
                state={state}
                client={client}
                skill={selectedSkill}
                t={t}
                onSnapshot={onSnapshot}
                notify={notify}
                onDeleted={onReviewDeleted}
              />
            ) : null}
            <SkillsEditorFields t={t} draft={editor.draft} readOnly={editor.readOnly} nameInvalid={editor.nameInvalid} onDraft={editor.updateDraft} />
            <SkillsEditorMeta t={t} roles={state.roles} draft={editor.draft} readOnly={editor.readOnly} onDraft={editor.updateDraft} onToggleRole={editor.toggleRole} />
            <SkillsEditorContent t={t} draft={editor.draft} readOnly={editor.readOnly} contentInvalid={editor.contentInvalid} onDraft={editor.updateDraft} />
            {editor.error !== null ? (
              <div className="orch-error-text" role="alert">
                <Icon name="alert" size={13} />
                <span>{editor.error}</span>
              </div>
            ) : null}
          </div>
          <SkillsEditorFooter t={t} editor={editor} />
        </>
      )}
    </section>
  )
}
