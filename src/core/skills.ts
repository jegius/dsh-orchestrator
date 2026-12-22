/** Skill selection, context budgeting and prompt rendering. */
import type { ReviewPolicy, RoleConfig, SkillRecord, Task } from './types.ts'

export const MAX_SKILLS_PER_TASK = 4
export const MAX_SKILL_CHARS = 108_000

function isUsable(skill: SkillRecord | undefined): skill is SkillRecord {
  return skill !== undefined && skill.trust !== 'quarantined' && skill.content.trim().length > 0
}

/**
 * Select skills for a task in a stable order: task-specific skills first, then
 * the role defaults. Unknown/quarantined skills are skipped; the result is
 * capped so prompt budget stays bounded.
 */
export function selectSkillsForTask(
  task: Pick<Task, 'skillIds'> & Partial<Pick<Task, 'roleId'>>,
  catalog: readonly SkillRecord[],
  role?: Pick<RoleConfig, 'skillIds'> | readonly RoleConfig[],
  maxSkills: number = MAX_SKILLS_PER_TASK,
): SkillRecord[] {
  const byId = new Map(catalog.map(skill => [skill.id, skill]))
  const ids: string[] = [...(task.skillIds ?? [])]
  if (Array.isArray(role)) {
    const roles = role as readonly RoleConfig[]
    const matching = roles.filter(candidate => candidate.id === task.roleId)
    for (const candidate of matching) ids.push(...candidate.skillIds)
  } else if (role) {
    ids.push(...(role as Pick<RoleConfig, 'skillIds'>).skillIds)
  }
  const out: SkillRecord[] = []
  const seen = new Set<string>()
  for (const id of ids) {
    if (seen.has(id)) continue
    seen.add(id)
    const skill = byId.get(id)
    if (!isUsable(skill)) continue
    out.push(skill)
    if (out.length >= Math.max(0, maxSkills)) break
  }
  return out
}

/**
 * Render the selected skills into one prompt block. The total size is capped;
 * later skills are truncated first, with an explicit marker.
 */
export function renderSkillBlock(skills: readonly SkillRecord[], maxChars: number = MAX_SKILL_CHARS): string {
  if (skills.length === 0) return ''
  const header = 'The following curated skills apply to this task. Follow them where they do not conflict with the task, acceptance criteria or system rules (system rules win).\n'
  let remaining = Math.max(0, maxChars - header.length)
  const parts: string[] = [header]
  for (const skill of skills) {
    if (remaining <= 0) break
    const title = '\n### Skill: ' + skill.name + ' (' + skill.id + '@' + skill.version + ')\n'
    const body = skill.content.trim()
    const budget = Math.max(0, remaining - title.length)
    if (budget < 120) break
    const text = body.length <= budget ? body : body.slice(0, Math.max(0, budget - 40)) + '\n[skill truncated to fit the prompt budget]'
    parts.push(title + text + '\n')
    remaining -= title.length + text.length + 2
  }
  return parts.join('').trim()
}

/** Skills referenced by a review policy that exist in the catalog and are usable. */
export function skillsForReview(policy: Pick<ReviewPolicy, 'skillIds'>, catalog: readonly SkillRecord[], maxSkills: number = MAX_SKILLS_PER_TASK): SkillRecord[] {
  const byId = new Map(catalog.map(skill => [skill.id, skill]))
  const out: SkillRecord[] = []
  for (const id of policy.skillIds) {
    const skill = byId.get(id)
    if (isUsable(skill) && !out.some(existing => existing.id === skill.id)) out.push(skill)
    if (out.length >= maxSkills) break
  }
  return out
}