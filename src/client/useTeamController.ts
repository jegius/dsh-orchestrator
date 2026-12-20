/** Team tab controller: catalog, editable drafts, conflicts, derived role cards and add-member modal state. */
import { useMemo, useState } from 'react'
import type { ModelCatalogResponse } from '../core/protocol.ts'
import type { OrchestratorState, RoleId } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import type { RoleConflict } from './model.ts'
import { buildTeamRoleViews, computeTeamConflicts, type TeamRoleActions, type TeamRoleView } from './team-role-view.ts'
import { useTeamCatalog } from './useTeamCatalog.ts'
import { useTeamDrafts } from './useTeamDrafts.ts'
import { useTeamSave } from './useTeamSave.ts'
import type { Translate } from './strings.ts'

type Notify = (kind: 'success' | 'error' | 'info', message: string) => void

export interface TeamControllerInput {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  notify: Notify
}

export interface TeamController {
  catalog: ModelCatalogResponse | null
  loading: boolean
  error: string | null
  reload: () => Promise<void>
  roles: TeamRoleView[]
  conflicts: RoleConflict[]
  addOpen: boolean
  openAdd: () => void
  closeAdd: () => void
  actions: TeamRoleActions
}

export function useTeamController({ state, client, t, onSnapshot, notify }: TeamControllerInput): TeamController {
  const catalog = useTeamCatalog(client, t)
  const team = useTeamDrafts({ state, t })
  const { saveRole } = useTeamSave({ team, client, t, onSnapshot, notify })
  const [addOpen, setAddOpen] = useState(false)

  const conflicts = useMemo(() => computeTeamConflicts(state.roles, team.drafts), [state.roles, team.drafts])
  const roles = useMemo(() => buildTeamRoleViews({
    roles: state.roles,
    drafts: team.drafts,
    dirtyIds: team.dirtyIds,
    savingIds: team.savingIds,
    errors: team.errors,
    savedAt: team.savedAt,
    conflicts,
    catalog: catalog.catalog,
    catalogLoading: catalog.loading,
  }), [state.roles, team.drafts, team.dirtyIds, team.savingIds, team.errors, team.savedAt, conflicts, catalog.catalog, catalog.loading])

  const changeProvider = (roleId: RoleId, providerId: string): void => {
    const current = team.drafts[roleId]
    if (current === undefined) return
    const models = catalog.catalog?.providers.find(provider => provider.id === providerId)?.models ?? []
    const nextModel = models.some(model => model.id === current.model) ? current.model : (models[0]?.id ?? '')
    team.editDraft(roleId, { provider: providerId, model: nextModel })
  }

  const actions: TeamRoleActions = {
    edit: team.editDraft,
    toggleSkill: team.toggleSkill,
    changeProvider,
    reset: team.resetRole,
    save: saveRole,
  }

  return {
    catalog: catalog.catalog,
    loading: catalog.loading,
    error: catalog.error,
    reload: catalog.reload,
    roles,
    conflicts,
    addOpen,
    openAdd: (): void => { setAddOpen(true) },
    closeAdd: (): void => { setAddOpen(false) },
    actions,
  }
}
