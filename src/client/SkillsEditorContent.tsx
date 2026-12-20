/** Skills editor body: SKILL.md textarea and hint. */
import type { ReactElement } from 'react'
import type { SkillDraft } from './skills-draft.ts'
import type { Translate } from './strings.ts'

export interface SkillsEditorContentProps {
  t: Translate
  draft: SkillDraft
  readOnly: boolean
  contentInvalid: boolean
  onDraft: (patch: Partial<SkillDraft>) => void
}

export function SkillsEditorContent({ t, draft, readOnly, contentInvalid, onDraft }: SkillsEditorContentProps): ReactElement {
  return (
    <label className="orch-field">
      <span className="orch-label">{t('skills.content')}</span>
      <textarea
        className="orch-textarea orch-code-input"
        rows={12}
        value={draft.content}
        onChange={event => { onDraft({ content: event.target.value }) }}
        placeholder={t('skills.contentPlaceholder')}
        readOnly={readOnly}
        aria-invalid={contentInvalid ? 'true' : undefined}
        spellCheck={false}
      />
      <span className="orch-hint">{t('skills.contentHint')}</span>
    </label>
  )
}
