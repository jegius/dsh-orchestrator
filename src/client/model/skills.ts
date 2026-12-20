/**
 * Skill trust filters, search, tags, and role titles.
 *
 * Split from src/client/model.ts; re-exported by that barrel.
 */
import type { StringKey } from '../strings.ts'
import type { OrchestratorState, SkillRecord, SkillSource, SkillTrust } from '../../core/types.ts'
import { roleTitle } from './roles.ts'

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

export type TrustFilter = SkillTrust | 'all'

export const TRUST_FILTERS: readonly TrustFilter[] = ['all', 'curated', 'community', 'unverified', 'quarantined']

export function trustKey(trust: SkillTrust): StringKey {
  return `skills.trust.${trust}` as StringKey
}

export function skillSourceKey(source: SkillSource): StringKey {
  return `skills.source.${source}` as StringKey
}

export function filterSkills(skills: readonly SkillRecord[], query: string, trust: TrustFilter): SkillRecord[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return skills.filter(skill => {
    if (trust !== 'all' && skill.trust !== trust) return false
    if (tokens.length === 0) return true
    const haystack = [skill.id, skill.name, skill.description, skill.source, skill.trust, ...skill.tags, ...skill.roles].join(' ').toLowerCase()
    return tokens.every(token => haystack.includes(token))
  })
}

export function trustCounts(skills: readonly SkillRecord[]): Record<TrustFilter, number> {
  const counts: Record<TrustFilter, number> = { all: skills.length, curated: 0, community: 0, unverified: 0, quarantined: 0 }
  for (const skill of skills) counts[skill.trust] += 1
  return counts
}

export function parseTags(raw: string): string[] {
  const seen = new Set<string>()
  const tags: string[] = []
  for (const part of raw.split(/[,;\n]+/)) {
    const tag = part.trim().replace(/^#/, '')
    if (tag.length === 0) continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    tags.push(tag.slice(0, 40))
    if (tags.length >= 24) break
  }
  return tags
}

export function joinTags(tags: readonly string[]): string {
  return tags.join(', ')
}

export function skillRoleTitles(state: OrchestratorState, skill: SkillRecord): string[] {
  return skill.roles.map(roleId => roleTitle(state, roleId))
}

export function isSkillSelectable(skill: SkillRecord): boolean {
  return skill.trust !== 'quarantined'
}

