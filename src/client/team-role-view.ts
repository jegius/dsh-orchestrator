/**
 * Pure view-model helpers for the Team tab: snapshot-to-draft sync, conflict
 * detection from unsaved drafts, and per-role card data.
 */
import type { DshModelOption, ModelCatalogResponse } from '../core/protocol.ts'
import type { RoleConfig, RoleId } from '../core/types.ts'
import { conflictForRole, findRoleConflicts, type ConflictRole, type RoleConflict } from './model.ts'
import { draftFromRole, isProtectedReviewer, modelFromDraft, type RoleDraft } from './role-draft.ts'

export type SkillField = 'skillIds' | 'reviewSkillIds'

export interface TeamRoleActions {
  edit: (roleId: RoleId, patch: Partial<RoleDraft>) => void
  toggleSkill: (roleId: RoleId, skillId: string, field: SkillField) => void
  changeProvider: (roleId: RoleId, providerId: string) => void
  reset: (role: RoleConfig) => void
  save: (role: RoleConfig) => Promise<void>
}

/** Merge fresh server roles into the local drafts without clobbering dirty/saving cards. */
export function syncRoleDrafts(
  prev: Record<RoleId, RoleDraft>,
  roles: readonly RoleConfig[],
  dirty: ReadonlySet<RoleId>,
  saving: ReadonlySet<RoleId>,
): Record<RoleId, RoleDraft> {
  let changed = false
  const next: Record<RoleId, RoleDraft> = {}
  for (const role of roles) {
    const existing = prev[role.id]
    if (dirty.has(role.id) || saving.has(role.id)) {
      if (existing !== undefined) next[role.id] = existing
      continue
    }
    const fresh = draftFromRole(role)
    if (existing === undefined || JSON.stringify(existing) !== JSON.stringify(fresh)) changed = true
    next[role.id] = fresh
  }
  for (const id of Object.keys(prev)) {
    if (!roles.some(role => role.id === id)) changed = true
  }
  return changed ? next : prev
}

/** Conflicts reflect unsaved drafts too, so the warning appears while editing. */
export function computeTeamConflicts(roles: readonly RoleConfig[], drafts: Record<RoleId, RoleDraft>): RoleConflict[] {
  const conflictRoles: ConflictRole[] = roles.map(role => {
    const draft = drafts[role.id] ?? draftFromRole(role)
    return {
      id: role.id,
      title: draft.title.trim() !== '' ? draft.title.trim() : role.title,
      kind: role.kind,
      canReview: draft.canReview,
      enabled: draft.enabled,
      model: modelFromDraft(draft),
    }
  })
  return findRoleConflicts(conflictRoles)
}

export interface TeamRoleView {
  role: RoleConfig
  draft: RoleDraft
  conflict: RoleConflict | undefined
  dirty: boolean
  saving: boolean
  error: string | undefined
  saved: boolean
  titleInvalid: boolean
  modelInvalid: boolean
  protectedReviewer: boolean
  providerModels: readonly DshModelOption[]
  providerChoices: ModelCatalogResponse['providers']
  providerInCatalog: boolean
  modelInCatalog: boolean
  showModelSelectors: boolean
  modelCount: number
  fallbackLabel: string | undefined
  modelAuto: boolean
  catalogLoading: boolean
}

export interface TeamRoleViewInput {
  roles: readonly RoleConfig[]
  drafts: Record<RoleId, RoleDraft>
  dirtyIds: ReadonlySet<RoleId>
  savingIds: ReadonlySet<RoleId>
  errors: Record<RoleId, string | undefined>
  savedAt: Record<RoleId, number>
  conflicts: readonly RoleConflict[]
  catalog: ModelCatalogResponse | null
  catalogLoading: boolean
}

function fallbackModelLabel(role: RoleConfig): string | undefined {
  const fallback = role.fallbackModel
  if (fallback === undefined) return undefined
  return fallback.kind === 'dsh' ? `${fallback.provider} / ${fallback.model}` : fallback.model
}

function providerModelsFor(draft: RoleDraft, catalog: ModelCatalogResponse | null): readonly DshModelOption[] {
  if (draft.modelKind !== 'dsh') return []
  return catalog?.providers.find(provider => provider.id === draft.provider)?.models ?? []
}

function modelInvalidFor(draft: RoleDraft): boolean {
  if (draft.modelKind === 'dsh') return draft.provider.trim() === '' || draft.model.trim() === ''
  return draft.baseUrl.trim() === '' || draft.model.trim() === ''
}

function buildRoleView(role: RoleConfig, draft: RoleDraft, input: TeamRoleViewInput): TeamRoleView {
  const providerModels = providerModelsFor(draft, input.catalog)
  const providerChoices = input.catalog?.providers ?? []
  const providerInCatalog = providerChoices.some(provider => provider.id === draft.provider)
  const modelInCatalog = providerModels.some(model => model.id === draft.model)
  const showModelSelectors = draft.modelKind === 'dsh' && input.catalog !== null && providerChoices.length > 0
  const modelCount = providerChoices.reduce((total, provider) => total + provider.models.length, 0)
  const titleInvalid = draft.title.trim() === ''
  const modelInvalid = modelInvalidFor(draft)
  return {
    role,
    draft,
    conflict: conflictForRole(input.conflicts, role.id),
    dirty: input.dirtyIds.has(role.id),
    saving: input.savingIds.has(role.id),
    error: input.errors[role.id],
    saved: input.savedAt[role.id] !== undefined,
    titleInvalid,
    modelInvalid,
    protectedReviewer: isProtectedReviewer(role),
    providerModels,
    providerChoices,
    providerInCatalog,
    modelInCatalog,
    showModelSelectors,
    modelCount,
    fallbackLabel: fallbackModelLabel(role),
    modelAuto: role.modelAuto === true,
    catalogLoading: input.catalogLoading,
  }
}

export function buildTeamRoleViews(input: TeamRoleViewInput): TeamRoleView[] {
  const views: TeamRoleView[] = []
  for (const role of input.roles) {
    const draft = input.drafts[role.id]
    if (draft === undefined) continue
    views.push(buildRoleView(role, draft, input))
  }
  return views
}
