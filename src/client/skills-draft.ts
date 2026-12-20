/**
 * Pure Skills editor helpers: draft shape, selection resolution, validation,
 * save payloads and fallback rules. No React, no network.
 */
import type { SkillRecord } from '../core/types.ts'
import type { UpsertSkillRequest } from '../core/protocol.ts'
import { joinTags, parseTags } from './model.ts'
import type { Translate } from './strings.ts'

export { filterSkills, trustCounts } from './model.ts'
export type { TrustFilter } from './model.ts'

export type SkillsNotify = (kind: 'success' | 'error' | 'info', message: string) => void

/** Editor target sentinel: 'new' creates a skill; any other value edits a skill by id. */
export const NEW_SKILL = 'new'

export interface SkillDraft {
  name: string
  description: string
  content: string
  roles: string[]
  tags: string
  version: string
  license: string
}

export interface EditorResolution {
  /** Effective editor target after reconciling with fresh snapshots. */
  editing: string | null
  selectedSkill: SkillRecord | undefined
  draft: SkillDraft
  dirty: boolean
  /** True when the raw target vanished from the snapshot and fell back. */
  missing: boolean
}

export function emptyDraft(): SkillDraft {
  return { name: '', description: '', content: '', roles: [], tags: '', version: '1.0.0', license: '' }
}

export function draftFromSkill(skill: SkillRecord | undefined): SkillDraft {
  if (!skill) return emptyDraft()
  return {
    name: skill.name,
    description: skill.description,
    content: skill.content,
    roles: [...skill.roles],
    tags: joinTags(skill.tags),
    version: skill.version,
    license: skill.license ?? '',
  }
}

export function duplicateDraft(skill: SkillRecord, copyName: string): SkillDraft {
  return { ...draftFromSkill(skill), name: copyName }
}

/** First non-builtin skill, falling back to the first skill of any source. */
export function fallbackSkill(skills: readonly SkillRecord[], excludeId?: string): SkillRecord | undefined {
  const candidates = excludeId === undefined ? skills : skills.filter(skill => skill.id !== excludeId)
  return candidates.find(skill => skill.source !== 'builtin') ?? candidates[0]
}

/**
 * Reconciles raw editor state with the latest snapshot in one pure pass,
 * replacing the previous state-syncing effect:
 *  - a deleted selection falls back to the next non-builtin skill (or 'new');
 *  - clean drafts follow the server snapshot, dirty drafts are never overwritten;
 *  - a new draft and the empty-selection state stay untouched.
 */
export function resolveEditor(
  skills: readonly SkillRecord[],
  editing: string | null,
  draft: SkillDraft,
  dirty: boolean,
): EditorResolution {
  if (editing === null || editing === NEW_SKILL) {
    return { editing, selectedSkill: undefined, draft, dirty, missing: false }
  }
  const found = skills.find(skill => skill.id === editing)
  if (found !== undefined) {
    return { editing, selectedSkill: found, draft: dirty ? draft : draftFromSkill(found), dirty, missing: false }
  }
  const fallback = fallbackSkill(skills)
  return {
    editing: fallback?.id ?? NEW_SKILL,
    selectedSkill: fallback,
    draft: draftFromSkill(fallback),
    dirty: false,
    missing: true,
  }
}

export function isReadOnlySkill(editing: string | null, skill: SkillRecord | undefined): boolean {
  return editing !== NEW_SKILL && skill !== undefined && (skill.builtin === true || skill.source === 'builtin')
}

export function isQuarantinedSkill(editing: string | null, skill: SkillRecord | undefined): boolean {
  return editing !== NEW_SKILL && skill?.trust === 'quarantined'
}

export function draftError(draft: SkillDraft, t: Translate): string | null {
  if (draft.name.trim() === '') return t('skills.nameRequired')
  if (draft.content.trim() === '') return t('skills.contentRequired')
  return null
}

export function buildUpsertPayload(draft: SkillDraft, editing: string | null): UpsertSkillRequest {
  const tags = parseTags(draft.tags)
  const version = draft.version.trim()
  const license = draft.license.trim()
  return {
    ...(editing !== null && editing !== NEW_SKILL ? { id: editing } : {}),
    name: draft.name.trim(),
    description: draft.description.trim(),
    content: draft.content.trim(),
    roles: draft.roles,
    tags,
    ...(version !== '' ? { version } : {}),
    ...(license !== '' ? { license } : {}),
  }
}

export function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value)
}
