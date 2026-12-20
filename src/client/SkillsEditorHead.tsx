/** Skills editor header: title, source/trust badges, dirty marker and duplicate action. */
import type { ReactElement } from 'react'
import { Icon } from './icons.tsx'
import { SourceBadge, TrustBadge } from './SkillLibraryList.tsx'
import { NEW_SKILL } from './skills-draft.ts'
import type { Translate } from './strings.ts'
import type { SkillsEditorState } from './useSkillsEditor.ts'

export interface SkillsEditorHeadProps {
  t: Translate
  editor: SkillsEditorState
}

export function SkillsEditorHead({ t, editor }: SkillsEditorHeadProps): ReactElement {
  const { editing, selectedSkill, dirty, readOnly } = editor
  const isNew = editing === NEW_SKILL
  return (
    <div className="orch-card-panel-head">
      <span className="orch-card-panel-title">
        <Icon name={isNew ? 'plus' : 'edit'} size={13} />
        {isNew ? t('skills.editorTitleNew') : t('skills.editorTitle')}
      </span>
      {selectedSkill ? (
        <>
          <span className="orch-role-id">{selectedSkill.id}</span>
          <TrustBadge trust={selectedSkill.trust} t={t} />
          <SourceBadge source={selectedSkill.source} t={t} />
        </>
      ) : null}
      {dirty ? <span className="orch-dirty">{t('team.unsaved')}</span> : null}
      <span className="orch-role-head-spacer" />
      {readOnly ? (
        <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={editor.duplicateSkill}>
          <Icon name="copy" size={12} />
          {t('skills.duplicate')}
        </button>
      ) : null}
    </div>
  )
}
