/** Team role draft helpers shared by TeamPanel, the add-member modal and role cards. */
import type { ModelBinding, RoleConfig } from '../core/types.ts'
import type { IconName } from './icons.tsx'
import { accentId } from './model.ts'
import type { Translate } from './strings.ts'

export interface RoleDraft {
  title: string
  description: string
  systemPrompt: string
  modelKind: 'dsh' | 'openai'
  provider: string
  model: string
  baseUrl: string
  apiKeyEnv: string
  reasoningEffort: string
  skillIds: string[]
  reviewSkillIds: string[]
  canReview: boolean
  enabled: boolean
  accent: string
}

export function draftFromRole(role: RoleConfig): RoleDraft {
  const model = role.model
  return {
    title: role.title,
    description: role.description,
    systemPrompt: role.systemPrompt,
    modelKind: model.kind,
    provider: model.kind === 'dsh' ? model.provider : '',
    model: model.model,
    baseUrl: model.kind === 'openai' ? model.baseUrl : '',
    apiKeyEnv: model.kind === 'openai' ? (model.apiKeyEnv ?? '') : '',
    reasoningEffort: model.kind === 'dsh' ? (model.reasoningEffort ?? '') : '',
    skillIds: [...role.skillIds],
    reviewSkillIds: [...(role.reviewSkillIds ?? [])],
    canReview: role.canReview,
    enabled: role.enabled,
    accent: accentId(role.accent),
  }
}

export function modelFromDraft(draft: RoleDraft): ModelBinding {
  if (draft.modelKind === 'openai') {
    return {
      kind: 'openai',
      baseUrl: draft.baseUrl.trim(),
      model: draft.model.trim(),
      ...(draft.apiKeyEnv.trim() !== '' ? { apiKeyEnv: draft.apiKeyEnv.trim() } : {}),
    }
  }
  return {
    kind: 'dsh',
    provider: draft.provider.trim(),
    model: draft.model.trim(),
    ...(draft.reasoningEffort.trim() !== '' ? { reasoningEffort: draft.reasoningEffort.trim() } : {}),
  }
}

export function isProtectedReviewer(role: RoleConfig): boolean {
  return role.kind === 'reviewer' || role.id === 'reviewer'
}

function modelDraftError(draft: RoleDraft, t: Translate): string | undefined {
  if (draft.modelKind === 'dsh') {
    return draft.provider.trim() === '' || draft.model.trim() === '' ? t('team.modelEmpty') : undefined
  }
  if (draft.baseUrl.trim() === '' || draft.model.trim() === '') return t('team.baseUrlEmpty')
  return /^https?:\/\//i.test(draft.baseUrl.trim()) ? undefined : t('team.baseUrlInvalid')
}

export function validateDraft(draft: RoleDraft, t: Translate, protectedReviewer = false): string | undefined {
  if (draft.title.trim() === '') return t('team.nameEmpty')
  // The review gate requires an independent reviewer with at least one review skill.
  if (protectedReviewer && draft.reviewSkillIds.length === 0) return t('team.reviewSkillsRequired')
  return modelDraftError(draft, t)
}

export const KIND_ICON: Record<RoleConfig['kind'], IconName> = { lead: 'briefcase', expert: 'users', reviewer: 'shield' }
