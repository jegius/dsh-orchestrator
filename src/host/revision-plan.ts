/** Artifact revision planning: deterministic matching plus optional teamlead LLM selection. */
import type { ArtifactComment, RoleConfig, Run, SkillId, SkillRecord } from '../core/types.ts'
import type { RouterCatalog } from '../core/index.ts'
import { OrchestratorError } from './errors.ts'
import { clipText, extractJsonObject, type RevisionPlan } from './service-helpers.ts'
import type { ScoutLlm } from './scout.ts'
import type { StateStore } from './store.ts'
import { prReviewLines, reviewedPrs } from './pr-review-context.ts'

export interface RevisionPlanner {
  store: StateStore
  catalog: RouterCatalog
  analyst: () => Promise<ScoutLlm | undefined>
}

export interface RevisionPlanRequest {
  source: Run
  comments: readonly ArtifactComment[]
  note: string | undefined
}

interface PlanContext {
  tokens: readonly string[]
  selectable: readonly SkillRecord[]
  sourceAuthorRoles: ReadonlySet<string>
  source: Run
}

interface RoleScore {
  role: RoleConfig
  score: number
}

interface SkillScore {
  skill: SkillRecord
  score: number
}

interface PlannerRequest {
  planner: RevisionPlanner
  source: Run
  comments: readonly ArtifactComment[]
  note: string | undefined
  roles: readonly RoleConfig[]
  selectable: readonly SkillRecord[]
  heuristic: RevisionPlan
  heuristicSkills: SkillId[]
}

const BASE_CRITERIA = [
  'All revision comments are addressed or explicitly explained in the updated artifact',
  'Updated artifact stays consistent with the original request',
]

const PLAYBOOK_ROLE_BONUS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  coding: { 'backend-dev': 0.5, 'frontend-dev': 0.5, tester: 0.5 },
  fullstack: { 'backend-dev': 0.5, 'frontend-dev': 0.5, tester: 0.5 },
  bugfix: { 'backend-dev': 0.5, 'frontend-dev': 0.5, tester: 0.5 },
  research: { researcher: 0.8 },
  design: { 'solution-architect': 0.8 },
}

function playbookRoleBonus(playbookId: string, roleId: string): number {
  return PLAYBOOK_ROLE_BONUS[playbookId]?.[roleId] ?? 0
}

function artifactExcerptLines(source: Run): string[] {
  const content = (source.artifact?.content ?? '').trim()
  if (content === '') return []
  return ['', 'Previous final artifact content (excerpt):', clipText(content, 4000)]
}

function commentLocation(comment: ArtifactComment): string {
  return [comment.file, comment.line !== undefined ? 'line ' + String(comment.line) : undefined].filter(Boolean).join(': ')
}

function commentLines(comment: ArtifactComment, index: number): string[] {
  const where = commentLocation(comment)
  const lines = [String(index + 1) + '. ' + (where !== '' ? '[' + where + '] ' : '') + comment.text]
  if (comment.quote !== undefined && comment.quote.trim() !== '') lines.push('   Quoted text: "' + clipText(comment.quote.trim(), 600) + '"')
  return lines
}

/** Build the task description shown to the revision author (original request + pinpoint comments). */
export function revisionTaskDescription(source: Run, comments: readonly ArtifactComment[], note: string | undefined, plan: RevisionPlan): string {
  const lines: string[] = []
  lines.push('You are revising the final artifact and/or pull request changes of run ' + source.id + ' according to pinpoint owner comments.')
  lines.push('')
  lines.push('Original request:')
  lines.push(source.request)
  lines.push('')
  lines.push('Previous final artifact summary:')
  lines.push(source.artifact?.summary ?? '(none)')
  lines.push(...artifactExcerptLines(source))
  lines.push(...prReviewLines(source, comments))
  lines.push('')
  lines.push('Owner comments to address:')
  comments.forEach((comment, index) => {
    lines.push(...commentLines(comment, index))
  })
  if (note !== undefined && note.trim() !== '') {
    lines.push('')
    lines.push('Owner note: ' + clipText(note.trim(), 1500))
  }
  lines.push('')
  lines.push('Teamlead plan: role ' + plan.roleId + '; skills ' + (plan.skillIds.length > 0 ? plan.skillIds.join(', ') : '(role defaults)') + '. ' + plan.rationale)
  lines.push('')
  lines.push('Apply every comment to the artifact and/or PR code, keep the accepted parts intact, and report what changed with evidence. Address each numbered comment explicitly (for PR doc comments, apply the fix to the referenced file/line); if a comment is rejected, explain why.')
  return lines.join('\n')
}

function revisionTokens(source: Run, comments: readonly ArtifactComment[], note: string | undefined): string[] {
  const text = [
    source.request,
    source.artifact?.summary ?? '',
    clipText(source.artifact?.content ?? '', 4000),
    note ?? '',
    ...comments.map(comment => [comment.file ?? '', comment.line !== undefined ? String(comment.line) : '', comment.quote ?? '', comment.text].join(' ')),
    ...reviewedPrs(source, comments).flatMap(pr => [pr.id, pr.title, pr.taskKey, pr.branch, ...pr.files.map(file => file.path), pr.diff]),
  ].join('\n').toLowerCase()
  return [...new Set(text.match(/[a-zа-яё0-9]+/gi) ?? [])].filter(token => token.length >= 3)
}

function scoreText(tokens: readonly string[], haystack: string, weight: number): number {
  const lower = haystack.toLowerCase()
  let score = 0
  for (const token of tokens) {
    if (lower.includes(token)) score += weight
  }
  return score
}

function roleScore(context: PlanContext, role: RoleConfig): number {
  let score = scoreText(context.tokens, role.title + ' ' + role.description, 1)
  for (const skillId of role.skillIds) {
    const skill = context.selectable.find(item => item.id === skillId)
    if (skill) score += scoreText(context.tokens, skill.name + ' ' + skill.description + ' ' + skill.tags.join(' '), 0.5)
  }
  if (context.sourceAuthorRoles.has(role.id)) score += 1.2
  score += playbookRoleBonus(context.source.playbookId, role.id)
  return score
}

function rankRoles(context: PlanContext, roles: readonly RoleConfig[]): RoleScore[] {
  return roles.map(role => ({ role, score: roleScore(context, role) }))
    .sort((a, b) => b.score - a.score || a.role.id.localeCompare(b.role.id))
}

function pickChosenRole(store: StateStore, ranked: readonly RoleScore[], roles: readonly RoleConfig[]): RoleConfig {
  const chosen = ranked[0]?.role ?? roles[0] ?? store.getRole('backend-dev') ?? store.getRoles()[0]
  if (chosen === undefined) throw new OrchestratorError('internal', 'No roles are configured to plan an artifact revision.', 500)
  return chosen
}

function skillScore(context: PlanContext, chosenRole: RoleConfig, skill: SkillRecord): number {
  let score = scoreText(context.tokens, skill.name + ' ' + skill.description + ' ' + skill.tags.join(' '), 1)
  if (chosenRole.skillIds.includes(skill.id)) score += 1.5
  if (context.source.tasks.some(task => task.skillIds.includes(skill.id))) score += 0.5
  if (skill.roles.includes(chosenRole.id)) score += 0.5
  return score
}

function rankSkills(context: PlanContext, chosenRole: RoleConfig, selectable: readonly SkillRecord[]): SkillScore[] {
  return selectable.map(skill => ({ skill, score: skillScore(context, chosenRole, skill) }))
    .sort((a, b) => b.score - a.score || a.skill.id.localeCompare(b.skill.id))
}

function heuristicSkillsFor(chosenRole: RoleConfig, selectable: readonly SkillRecord[], skillScores: readonly SkillScore[]): SkillId[] {
  const roleSkills = chosenRole.skillIds.filter(id => selectable.some(skill => skill.id === id))
  const matched = skillScores.filter(item => item.score > 1).slice(0, 3).map(item => item.skill.id)
  return [...new Set([...roleSkills, ...matched])].slice(0, 4)
}

function heuristicPlan(source: Run, comments: readonly ArtifactComment[], chosenRole: RoleConfig, heuristicSkills: SkillId[]): RevisionPlan {
  const commentCriteria = comments.map((comment, index) => 'Revision comment ' + String(index + 1) + ' addressed: ' + clipText(comment.text, 110))
  return {
    roleId: chosenRole.id,
    skillIds: heuristicSkills,
    title: 'Revise final artifact: ' + clipText(source.request, 56),
    acceptanceCriteria: [...new Set([...commentCriteria, ...BASE_CRITERIA])].slice(0, 16),
    rationale: 'Selected ' + chosenRole.id + ' with ' + (heuristicSkills.length > 0 ? heuristicSkills.join(', ') : 'role defaults') + ' by matching the comments and the source playbook (' + source.playbookId + ').',
    source: 'heuristic',
  }
}

function revisionPlannerPrompt(input: PlannerRequest): string {
  const { source, comments, note, roles, selectable } = input
  return [
    'You are the team lead of an engineering team. The owner reviewed the final artifact and left pinpoint comments.',
    'Pick exactly ONE expert subagent role and 1-4 skills that best fit the revision. Do not choose teamlead or reviewer.',
    'Return ONLY valid JSON: {"roleId":"...","skillIds":["..."],"title":"short task title","acceptanceCriteria":["criterion 1","criterion 2"],"rationale":"why this role and these skills"}.',
    '',
    'Original request: ' + clipText(source.request, 1200),
    'Source playbook: ' + source.playbookId,
    'Artifact summary: ' + clipText(source.artifact?.summary ?? '', 600),
    'Artifact content excerpt: ' + clipText(source.artifact?.content ?? '', 1600),
    ...(prReviewLines(source, comments).length > 0 ? ['PR review context: ' + clipText(prReviewLines(source, comments).join(' '), 2000)] : []),
    'Comments:',
    ...comments.map((comment, index) => String(index + 1) + '. ' + (comment.quote !== undefined ? '"' + clipText(comment.quote, 240) + '" — ' : '') + comment.text),
    ...(note !== undefined && note.trim() !== '' ? ['Owner note: ' + clipText(note.trim(), 800)] : []),
    '',
    'Available roles: ' + JSON.stringify(roles.map(role => ({ id: role.id, title: role.title, description: clipText(role.description, 140) }))),
    'Available skills: ' + JSON.stringify(selectable.slice(0, 40).map(skill => ({ id: skill.id, name: skill.name, description: clipText(skill.description, 120), roles: skill.roles, tags: skill.tags.slice(0, 6) }))),
  ].join('\n')
}

function stringField(parsed: Record<string, unknown> | undefined, key: string): string {
  const value = parsed?.[key]
  return typeof value === 'string' ? value : ''
}

function filteredSkillIds(parsed: Record<string, unknown> | undefined, selectable: readonly SkillRecord[]): string[] {
  const raw = parsed?.['skillIds']
  if (!Array.isArray(raw)) return []
  return (raw as unknown[]).filter((id): id is string => typeof id === 'string' && selectable.some(skill => skill.id === id)).slice(0, 4)
}

function llmCriteriaFor(parsed: Record<string, unknown> | undefined): string[] {
  const raw = parsed?.['acceptanceCriteria']
  if (!Array.isArray(raw)) return []
  return (raw as unknown[]).filter((item): item is string => typeof item === 'string' && item.trim() !== '').map(item => clipText(item.trim(), 140)).slice(0, 3)
}

function llmTitle(parsed: Record<string, unknown> | undefined, fallback: string): string {
  const title = stringField(parsed, 'title').trim()
  return title !== '' ? clipText(title, 120) : fallback
}

function llmRationale(parsed: Record<string, unknown> | undefined, llm: ScoutLlm): string {
  const rationale = stringField(parsed, 'rationale').trim()
  const prefix = rationale !== '' ? clipText(rationale, 360) + ' ' : ''
  return prefix + '(teamlead planner: ' + llm.provider + '/' + llm.model + ')'
}

function applyPlannerAnswer(input: PlannerRequest, answer: string, llm: ScoutLlm): RevisionPlan {
  const parsed = extractJsonObject(answer)
  const roleId = stringField(parsed, 'roleId')
  const roleOk = input.roles.find(role => role.id === roleId)
  const rawSkillIds = parsed?.['skillIds']
  const skillIds = filteredSkillIds(parsed, input.selectable)
  if (!roleOk || (skillIds.length === 0 && !Array.isArray(rawSkillIds))) return input.heuristic
  const commentCriteria = input.comments.map((comment, index) => 'Revision comment ' + String(index + 1) + ' addressed: ' + clipText(comment.text, 110))
  return {
    roleId: roleOk.id,
    skillIds: skillIds.length > 0 ? skillIds : input.heuristicSkills,
    title: llmTitle(parsed, input.heuristic.title),
    acceptanceCriteria: [...new Set([...commentCriteria, ...BASE_CRITERIA, ...llmCriteriaFor(parsed)])].slice(0, 16),
    rationale: llmRationale(parsed, llm),
    source: 'teamlead-llm',
  }
}

async function askTeamleadPlanner(input: PlannerRequest): Promise<RevisionPlan> {
  const llm = await input.planner.analyst().catch(() => undefined)
  if (llm === undefined) return input.heuristic
  const prompt = revisionPlannerPrompt(input)
  try {
    const answer = await llm.complete(prompt)
    return applyPlannerAnswer(input, answer, llm)
  } catch {
    return input.heuristic
  }
}

/** Pick one expert role and skills for an artifact revision (heuristic, refined by the teamlead LLM when live). */
export async function planRevisionOp(planner: RevisionPlanner, request: RevisionPlanRequest): Promise<RevisionPlan> {
  const { source, comments, note } = request
  const roles = planner.store.getRoles().filter(role => role.enabled && role.kind !== 'reviewer' && role.id !== 'teamlead')
  const selectable = planner.catalog.skills.filter(skill => skill.trust !== 'quarantined' && !skill.id.startsWith('review-'))
  const sourceAuthorRoles = new Set(source.tasks.map(task => task.roleId))
  const tokens = revisionTokens(source, comments, note)
  const context: PlanContext = { tokens, selectable, sourceAuthorRoles, source }
  const rankedRoles = rankRoles(context, roles)
  const chosenRole = pickChosenRole(planner.store, rankedRoles, roles)
  const heuristicSkills = heuristicSkillsFor(chosenRole, selectable, rankSkills(context, chosenRole, selectable))
  const heuristic = heuristicPlan(source, comments, chosenRole, heuristicSkills)
  if (source.mode !== 'live') return heuristic
  return askTeamleadPlanner({ planner, source, comments, note, roles, selectable, heuristic, heuristicSkills })
}
