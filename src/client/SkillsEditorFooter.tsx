/** Skills editor footer: draft hint/identity, discard and save actions. */
import type { ReactElement } from 'react'
import { Icon } from './icons.tsx'
import { NEW_SKILL } from './skills-draft.ts'
import type { Translate } from './strings.ts'
import type { SkillsEditorState } from './useSkillsEditor.ts'

interface FooterProps {
  t: Translate
  editor: SkillsEditorState
}

function EditorFootHint({ t, editor }: FooterProps): ReactElement {
  const { dirty, selectedSkill } = editor
  const hash = selectedSkill?.hash
  if (dirty) return <span className="orch-dirty">{t('team.unsaved')}</span>
  if (selectedSkill) {
    return (
      <span className="orch-hint">
        {t('skills.idLabel')}: {selectedSkill.id}
        {hash !== undefined && hash !== '' ? ' · ' + t('skills.hash') + ' ' + hash.slice(0, 10) : ''}
      </span>
    )
  }
  return <span className="orch-hint">{t('skills.newDraftHint')}</span>
}

function EditorFootActions({ t, editor }: FooterProps): ReactElement {
  const { editing, dirty, saving, canSave, quarantined, resetDraft, saveSkill } = editor
  const showDiscard = editing === NEW_SKILL || dirty
  const confirmHint = quarantined && !dirty
  return (
    <>
      {showDiscard ? (
        <button type="button" className="orch-btn orch-btn-ghost orch-btn-sm" onClick={resetDraft} disabled={saving}>
          <Icon name="rotate" size={12} />
          {t('skills.discard')}
        </button>
      ) : null}
      <button
        type="button"
        className="orch-btn orch-btn-primary orch-btn-sm"
        onClick={() => { void saveSkill() }}
        disabled={!canSave}
        title={confirmHint ? t('skills.confirmHint') : undefined}
      >
        <Icon name={saving ? 'rotate' : 'save'} size={12} className={saving ? 'orch-spin' : undefined} />
        {saving ? t('skills.saving') : t('skills.save')}
      </button>
    </>
  )
}

export function SkillsEditorFooter({ t, editor }: FooterProps): ReactElement {
  return (
    <div className="orch-editor-foot">
      <EditorFootHint t={t} editor={editor} />
      <span className="orch-editor-foot-spacer" />
      <EditorFootActions t={t} editor={editor} />
    </div>
  )
}
