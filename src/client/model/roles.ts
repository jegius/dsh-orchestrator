/**
 * Role accents, views, model labels, and reviewer conflict detection.
 *
 * Split from src/client/model.ts; re-exported by that barrel.
 */
import type { StringKey } from '../strings.ts'
import type { ModelBinding, OrchestratorState, RoleId, RoleKind } from '../../core/types.ts'

// ---------------------------------------------------------------------------
// Roles / models
// ---------------------------------------------------------------------------

export interface AccentDef {
  id: string
  color: string
}

export const ACCENTS: readonly AccentDef[] = [
  { id: 'violet', color: '#7c6cf5' },
  { id: 'cyan', color: '#0e9aa7' },
  { id: 'amber', color: '#d97706' },
  { id: 'rose', color: '#e5484d' },
  { id: 'emerald', color: '#0f9d6e' },
  { id: 'blue', color: '#3b82f6' },
  { id: 'orange', color: '#e8730c' },
  { id: 'slate', color: '#64748b' },
]

export function accentColor(accent: string | undefined): string {
  if (accent !== undefined && /^#[0-9a-fA-F]{3,8}$/.test(accent)) return accent
  return ACCENTS.find(entry => entry.id === accent)?.color ?? '#64748b'
}

export function accentId(accent: string | undefined): string {
  if (accent !== undefined && ACCENTS.some(entry => entry.id === accent)) return accent
  return ACCENTS.find(entry => entry.color.toLowerCase() === (accent ?? '').toLowerCase())?.id ?? 'slate'
}

export function accentNameKey(accent: string): StringKey {
  const known = ACCENTS.find(entry => entry.id === accent)
  return known ? (`team.accent.${known.id}` as StringKey) : 'team.accent.slate'
}

export interface RoleView {
  id: RoleId
  title: string
  accent: string
  accentId: string
  kind: RoleKind
  canReview: boolean
  enabled: boolean
  model?: ModelBinding
}

export function roleView(state: OrchestratorState, roleId: RoleId): RoleView {
  const role = state.roles.find(entry => entry.id === roleId)
  if (role) {
    return {
      id: role.id,
      title: role.title,
      accent: accentColor(role.accent),
      accentId: accentId(role.accent),
      kind: role.kind,
      canReview: role.canReview,
      enabled: role.enabled,
      model: role.model,
    }
  }
  return { id: roleId, title: roleId, accent: accentColor('slate'), accentId: 'slate', kind: 'expert', canReview: false, enabled: true }
}

export function roleTitle(state: OrchestratorState, roleId: RoleId): string {
  return state.roles.find(role => role.id === roleId)?.title ?? roleId
}

export function skillName(state: OrchestratorState, skillId: string): string {
  return state.skills.find(skill => skill.id === skillId)?.name ?? skillId
}

export function modelHost(baseUrl: string): string {
  try {
    return new URL(baseUrl).host
  } catch {
    return baseUrl.replace(/^https?:\/\//, '').replace(/\/.*$/, '') || baseUrl
  }
}

export function modelLabel(model: ModelBinding | undefined): string {
  if (!model) return '—'
  if (model.kind === 'dsh') return `${model.provider} / ${model.model}`
  return `${model.model} @ ${modelHost(model.baseUrl)}`
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '').toLowerCase()
}

/** Comparable identity of a model route (ignores capacity knobs and env names). */
export function modelSignature(model: ModelBinding): string {
  if (model.kind === 'dsh') return `dsh|${model.provider.trim().toLowerCase()}|${model.model.trim().toLowerCase()}`
  return `openai|${normalizeBaseUrl(model.baseUrl)}|${model.model.trim().toLowerCase()}`
}

export interface ConflictRole {
  id: RoleId
  title: string
  kind: RoleKind
  canReview: boolean
  enabled: boolean
  model: ModelBinding
}

export interface RoleConflict {
  reviewerId: RoleId
  reviewerTitle: string
  authors: { id: RoleId; title: string }[]
}

/**
 * Find reviewer-capable roles that share a model route with an enabled
 * authoring role (lead/expert). Reviewer independence is weaker in that case.
 */
export function findRoleConflicts(roles: readonly ConflictRole[]): RoleConflict[] {
  const enabled = roles.filter(role => role.enabled)
  const reviewers = enabled.filter(role => role.canReview || role.kind === 'reviewer')
  const authors = enabled.filter(role => role.kind !== 'reviewer')
  const conflicts: RoleConflict[] = []
  for (const reviewer of reviewers) {
    const signature = modelSignature(reviewer.model)
    const matches = authors.filter(author => author.id !== reviewer.id && modelSignature(author.model) === signature)
    if (matches.length > 0) {
      conflicts.push({
        reviewerId: reviewer.id,
        reviewerTitle: reviewer.title,
        authors: matches.map(author => ({ id: author.id, title: author.title })),
      })
    }
  }
  return conflicts
}

export function conflictForRole(conflicts: readonly RoleConflict[], roleId: RoleId): RoleConflict | undefined {
  return conflicts.find(conflict => conflict.reviewerId === roleId)
}

