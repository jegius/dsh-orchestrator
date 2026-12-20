/** Skills editor basics: name, version and description fields. */
import type { ReactElement } from 'react'
import type { SkillDraft } from './skills-draft.ts'
import type { Translate } from './strings.ts'

export interface SkillsEditorFieldsProps {
  t: Translate
  draft: SkillDraft
  readOnly: boolean
  nameInvalid: boolean
  onDraft: (patch: Partial<SkillDraft>) => void
}

export function SkillsEditorFields({ t, draft, readOnly, nameInvalid, onDraft }: SkillsEditorFieldsProps): ReactElement {
  return (
    <div className="orch-form-grid-2">
      <label className="orch-field">
        <span className="orch-label">{t('skills.name')}</span>
        <input
          className="orch-input"
          value={draft.name}
          onChange={event => { onDraft({ name: event.target.value }) }}
          readOnly={readOnly}
          aria-invalid={nameInvalid ? 'true' : undefined}
          autoComplete="off"
        />
      </label>
      <label className="orch-field">
        <span className="orch-label">{t('skills.version')}</span>
        <input
          className="orch-input"
          value={draft.version}
          onChange={event => { onDraft({ version: event.target.value }) }}
          readOnly={readOnly}
          placeholder="1.0.0"
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <label className="orch-field orch-span-2">
        <span className="orch-label">{t('skills.description')}</span>
        <input
          className="orch-input"
          value={draft.description}
          onChange={event => { onDraft({ description: event.target.value }) }}
          readOnly={readOnly}
          autoComplete="off"
        />
      </label>
    </div>
  )
}
