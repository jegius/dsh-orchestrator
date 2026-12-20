/**
 * Team tab: editable role archetypes.
 *
 * Each card is an independent draft with its own Save/Reset. Edits are local
 * until saved; polling never overwrites a dirty card. A reviewer model that
 * matches an author's model is surfaced as an independence warning. State,
 * catalog loading, validation and persistence live in hooks; this component
 * composes the intro, notices, role cards and the add-member modal.
 */
import type { ReactElement } from 'react'
import type { OrchestratorState } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { Icon } from './icons.tsx'
import { AddMemberModal } from './AddMemberModal.tsx'
import { detectMemberLang, memberCopy } from './member-strings.ts'
import { TeamRoleCard } from './TeamRoleCard.tsx'
import { useTeamController } from './useTeamController.ts'
import type { Translate } from './strings.ts'

export interface TeamPanelProps {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
}

export function TeamPanel({ state, client, t, onSnapshot, notify }: TeamPanelProps): ReactElement {
  const team = useTeamController({ state, client, t, onSnapshot, notify })
  return (
    <div className="orch-team">
      <div className="orch-panel-intro">
        <div>
          <h1 className="orch-h1">{t('team.title')}</h1>
          <p className="orch-sub">{t('team.subtitle')}</p>
        </div>
        <div className="orch-panel-intro-actions">
          <span className="orch-chip"><Icon name="users" size={11} />{t('team.count', { n: state.roles.length })}</span>
          <button type="button" className="orch-btn orch-btn-primary orch-btn-sm" onClick={team.openAdd}>
            <Icon name="plus" size={12} />
            {memberCopy(detectMemberLang(t)).addMember}
          </button>
          <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={() => { void team.reload() }} disabled={team.loading}>
            <Icon name={team.loading ? 'rotate' : 'cpu'} size={12} className={team.loading ? 'orch-spin' : undefined} />
            {t('team.modelsRefresh')}
          </button>
        </div>
      </div>

      {team.error !== null ? (
        <div className="orch-note" data-tone="warn" role="status">
          <Icon name="alert" size={14} />
          <span><strong>{t('team.modelsErrorTitle')}:</strong> {team.error}</span>
        </div>
      ) : null}

      {team.conflicts.length > 0 ? (
        <div className="orch-note" data-tone="warn" role="status">
          <Icon name="alert" size={14} />
          <span><strong>{t('team.conflictTitle')}.</strong> {t('team.conflictBanner', { count: team.conflicts.length })}</span>
        </div>
      ) : null}

      <div className="orch-role-grid">
        {team.roles.map(view => (
          <TeamRoleCard key={view.role.id} view={view} skills={state.skills} actions={team.actions} t={t} />
        ))}
      </div>
      {team.addOpen ? (
        <AddMemberModal
          state={state}
          client={client}
          t={t}
          onClose={team.closeAdd}
          onSnapshot={onSnapshot}
          notify={notify}
        />
      ) : null}
    </div>
  )
}
