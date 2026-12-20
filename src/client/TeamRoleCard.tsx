/** One role card: identity, model route, skills, prompt, accent, validation error and save/reset controls. */
import type { ReactElement } from 'react'
import type { RoleConfig, SkillRecord } from '../core/types.ts'
import { Icon } from './icons.tsx'
import { accentColor } from './model.ts'
import { detectMemberLang, memberCopy } from './member-strings.ts'
import type { RoleDraft } from './role-draft.ts'
import { TeamRoleFooter } from './TeamRoleFooter.tsx'
import { TeamRoleHeader } from './TeamRoleHeader.tsx'
import { TeamRoleModelFields } from './TeamRoleModelFields.tsx'
import { TeamRolePromptAccent } from './TeamRolePromptAccent.tsx'
import { TeamRoleSkillPickers } from './TeamRoleSkillPickers.tsx'
import type { SkillField, TeamRoleActions, TeamRoleView } from './team-role-view.ts'
import { roleAccentStyle } from './ui.tsx'
import type { Translate } from './strings.ts'

interface RoleIdentityFieldsProps {
  role: RoleConfig
  draft: RoleDraft
  titleInvalid: boolean
  t: Translate
  onEdit: (patch: Partial<RoleDraft>) => void
}

function RoleIdentityFields({ role, draft, titleInvalid, t, onEdit }: RoleIdentityFieldsProps): ReactElement {
  return (
    <>
      <div className="orch-form-grid-2">
        <label className="orch-field">
          <span className="orch-label">{t('team.titleField')}</span>
          <input
            className="orch-input"
            value={draft.title}
            onChange={event => { onEdit({ title: event.target.value }) }}
            aria-invalid={titleInvalid ? 'true' : undefined}
            autoComplete="off"
          />
        </label>
        <label className="orch-field">
          <span className="orch-label">{t('team.description')}</span>
          <input
            className="orch-input"
            value={draft.description}
            onChange={event => { onEdit({ description: event.target.value }) }}
            autoComplete="off"
          />
        </label>
      </div>

      {role.competencies !== undefined && role.competencies.length > 0 ? (
        <div className="orch-field">
          <span className="orch-label">{memberCopy(detectMemberLang(t)).competencies}</span>
          <div className="orch-skill-tags">
            {role.competencies.map(item => <span className="orch-tag" key={item}>{item}</span>)}
          </div>
        </div>
      ) : null}
    </>
  )
}

export interface TeamRoleCardProps {
  view: TeamRoleView
  skills: readonly SkillRecord[]
  actions: TeamRoleActions
  t: Translate
}

export function TeamRoleCard({ view, skills, actions, t }: TeamRoleCardProps): ReactElement {
  const { role, draft } = view
  const accent = accentColor(draft.accent)
  const edit = (patch: Partial<RoleDraft>): void => { actions.edit(role.id, patch) }
  const toggleSkill = (skillId: string, field: SkillField): void => { actions.toggleSkill(role.id, skillId, field) }
  const changeProvider = (providerId: string): void => { actions.changeProvider(role.id, providerId) }
  return (
    <article
      className="orch-role-card"
      data-disabled={draft.enabled ? undefined : 'true'}
      style={roleAccentStyle(accent)}
      aria-label={t('team.roleAria', { title: draft.title !== '' ? draft.title : role.title })}
    >
      <TeamRoleHeader role={role} draft={draft} protectedReviewer={view.protectedReviewer} conflict={view.conflict} t={t} onEdit={edit} />
      <RoleIdentityFields role={role} draft={draft} titleInvalid={view.titleInvalid} t={t} onEdit={edit} />
      <TeamRoleModelFields view={view} t={t} onEdit={edit} onChangeProvider={changeProvider} />
      <TeamRoleSkillPickers role={role} draft={draft} skills={skills} t={t} onToggle={toggleSkill} />
      <TeamRolePromptAccent draft={draft} t={t} onEdit={edit} />
      {view.error !== undefined ? (
        <div className="orch-error-text" role="alert">
          <Icon name="alert" size={12} />
          <span>{view.error}</span>
        </div>
      ) : null}
      <TeamRoleFooter
        dirty={view.dirty}
        saving={view.saving}
        saved={view.saved}
        t={t}
        onReset={() => { actions.reset(role) }}
        onSave={() => { void actions.save(role) }}
      />
    </article>
  )
}
