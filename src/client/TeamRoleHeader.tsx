/** Role card header: identity chips, kind, reviewer pill, enable/review toggles, protected-reviewer hint and conflict note. */
import type { ReactElement } from 'react'
import type { RoleConfig } from '../core/types.ts'
import { Icon } from './icons.tsx'
import type { RoleConflict } from './model.ts'
import { KIND_ICON, type RoleDraft } from './role-draft.ts'
import type { StringKey, Translate } from './strings.ts'

export interface TeamRoleHeaderProps {
  role: RoleConfig
  draft: RoleDraft
  protectedReviewer: boolean
  conflict: RoleConflict | undefined
  t: Translate
  onEdit: (patch: Partial<RoleDraft>) => void
}

export function TeamRoleHeader({ role, draft, protectedReviewer, conflict, t, onEdit }: TeamRoleHeaderProps): ReactElement {
  return (
    <>
      <div className="orch-role-head">
        <span className="orch-role-dot" aria-hidden="true" />
        <span className="orch-chip">
          <Icon name={KIND_ICON[role.kind]} size={10} />
          {t(`team.kind.${role.kind}` as StringKey)}
        </span>
        <span className="orch-role-id">{role.id}</span>
        {role.kind === 'reviewer' ? (
          <span className="orch-pill orch-pill-xs" data-tone="violet">
            <Icon name="shield" size={9} />
            {t('team.independent')}
          </span>
        ) : null}
        <span className="orch-role-head-spacer" />
        <div className="orch-role-toggles">
          <label className="orch-switch" title={protectedReviewer ? t('team.reviewerProtected') : t('team.disableHint')}>
            <input
              type="checkbox"
              checked={protectedReviewer ? true : draft.enabled}
              disabled={protectedReviewer}
              onChange={event => { onEdit({ enabled: event.target.checked }) }}
            />
            <span className="orch-switch-track"><span className="orch-switch-thumb" /></span>
            {t('team.enabled')}
          </label>
          <label className="orch-switch" title={protectedReviewer ? t('team.reviewerProtected') : undefined}>
            <input
              type="checkbox"
              checked={protectedReviewer ? true : draft.canReview}
              disabled={protectedReviewer}
              onChange={event => { onEdit({ canReview: event.target.checked }) }}
            />
            <span className="orch-switch-track"><span className="orch-switch-thumb" /></span>
            {t('team.canReview')}
          </label>
        </div>
      </div>

      {protectedReviewer ? <div className="orch-hint">{t('team.reviewerProtected')}</div> : null}

      {conflict !== undefined ? (
        <div className="orch-note orch-role-conflict" data-tone="warn" role="status">
          <Icon name="alert" size={13} />
          <span>
            <strong>{t('team.conflictTitle')}.</strong>{' '}
            {t('team.conflictBody', { roles: conflict.authors.map(author => author.title).join(', ') })}
          </span>
        </div>
      ) : null}
    </>
  )
}
