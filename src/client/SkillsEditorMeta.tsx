/** Skills editor metadata: role picker, tags and license fields. */
import type { ReactElement } from 'react'
import type { RoleConfig } from '../core/types.ts'
import type { SkillDraft } from './skills-draft.ts'
import type { Translate } from './strings.ts'

export interface SkillsEditorMetaProps {
  t: Translate
  roles: readonly RoleConfig[]
  draft: SkillDraft
  readOnly: boolean
  onDraft: (patch: Partial<SkillDraft>) => void
  onToggleRole: (roleId: string) => void
}

export function SkillsEditorMeta({ t, roles, draft, readOnly, onDraft, onToggleRole }: SkillsEditorMetaProps): ReactElement {
  return (
    <>
      <div className="orch-field">
        <span className="orch-label">{t('skills.roles')}</span>
        <div className="orch-role-picker" role="group" aria-label={t('skills.roles')}>
          {roles.map(role => (
            <button
              key={role.id}
              type="button"
              className="orch-pick"
              aria-pressed={draft.roles.includes(role.id)}
              disabled={readOnly}
              title={role.description}
              onClick={() => { onToggleRole(role.id) }}
            >
              {role.title}
            </button>
          ))}
        </div>
      </div>

      <div className="orch-form-grid-2">
        <label className="orch-field">
          <span className="orch-label">{t('skills.tags')}</span>
          <input
            className="orch-input"
            value={draft.tags}
            onChange={event => { onDraft({ tags: event.target.value }) }}
            placeholder={t('skills.tagsPlaceholder')}
            readOnly={readOnly}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <label className="orch-field">
          <span className="orch-label">
            {t('skills.license')}
            <span className="orch-optional">{t('common.optional')}</span>
          </span>
          <input
            className="orch-input"
            value={draft.license}
            onChange={event => { onDraft({ license: event.target.value }) }}
            placeholder="MIT"
            readOnly={readOnly}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
      </div>
    </>
  )
}
