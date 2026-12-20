/** Role card skill pickers: default skills and, for reviewers, review skills. */
import type { ReactElement } from 'react'
import type { RoleConfig, SkillRecord } from '../core/types.ts'
import { Icon } from './icons.tsx'
import { isSkillSelectable } from './model.ts'
import type { RoleDraft } from './role-draft.ts'
import type { SkillField } from './team-role-view.ts'
import type { Translate } from './strings.ts'

interface SkillPickerProps {
  skills: readonly SkillRecord[]
  selected: readonly string[]
  field: SkillField
  t: Translate
  onToggle: (skillId: string, field: SkillField) => void
}

function SkillPicker({ skills, selected, field, t, onToggle }: SkillPickerProps): ReactElement {
  const label = field === 'skillIds' ? t('team.skills') : t('team.reviewSkills')
  return (
    <div className="orch-skill-picker" role="group" aria-label={label}>
      {skills.map(skill => {
        const selectable = isSkillSelectable(skill)
        const isSelected = selected.includes(skill.id)
        return (
          <button
            key={skill.id}
            type="button"
            className="orch-pick"
            data-trust={skill.trust}
            aria-pressed={isSelected}
            disabled={!selectable && !isSelected}
            title={!selectable ? `${skill.description} — ${t('skills.quarantinedCannotSelect')}` : skill.description}
            onClick={() => { onToggle(skill.id, field) }}
          >
            <span className="orch-pick-dot" aria-hidden="true" />
            {skill.name}
            {!selectable ? <Icon name="lock" size={9} /> : null}
          </button>
        )
      })}
    </div>
  )
}

export interface TeamRoleSkillPickersProps {
  role: RoleConfig
  draft: RoleDraft
  skills: readonly SkillRecord[]
  t: Translate
  onToggle: (skillId: string, field: SkillField) => void
}

export function TeamRoleSkillPickers({ role, draft, skills, t, onToggle }: TeamRoleSkillPickersProps): ReactElement {
  return (
    <>
      <div className="orch-field">
        <span className="orch-label">
          {t('team.skills')}
          <span className="orch-optional">{t('team.skillsSelected', { n: draft.skillIds.length })}</span>
        </span>
        {skills.length === 0 ? (
          <div className="orch-detail-empty">{t('team.noSkills')}</div>
        ) : (
          <SkillPicker skills={skills} selected={draft.skillIds} field="skillIds" t={t} onToggle={onToggle} />
        )}
        <span className="orch-hint">{t('team.skillsHint')}</span>
      </div>

      {draft.canReview || role.kind === 'reviewer' ? (
        <div className="orch-field">
          <span className="orch-label">
            {t('team.reviewSkills')}
            <span className="orch-optional">{t('team.skillsSelected', { n: draft.reviewSkillIds.length })}</span>
          </span>
          <SkillPicker skills={skills} selected={draft.reviewSkillIds} field="reviewSkillIds" t={t} onToggle={onToggle} />
        </div>
      ) : null}
    </>
  )
}
