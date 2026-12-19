/**
 * Teamlead role design: prompt for designing a new team member archetype,
 * strict draft parsing and run-result extraction. Pure core; the host starts a
 * role_design run and applies the validated draft as a new RoleConfig.
 */
import type { RoleConfig, Run, SkillRecord } from './types.ts'
import type { ModelCatalogResponse } from './protocol.ts'

export type RoleDesignLang = 'ru' | 'en'

export interface RoleDesignModel {
  provider: string
  model: string
}

export interface RoleDraft {
  title: string
  description: string
  systemPrompt: string
  kind: 'lead' | 'expert' | 'reviewer'
  canReview: boolean
  competencies: string[]
  skillIds: string[]
  reviewSkillIds: string[]
  model: RoleDesignModel
  fallbackModel?: RoleDesignModel
  accent: string
}

export interface RoleDesignStartRequest {
  description: string
  lang?: RoleDesignLang
}

export interface RoleDesignStartResponse {
  run: Run
  state: import('./types.ts').OrchestratorState
}

/** Manual creation request (also used internally for validated teamlead drafts). */
export interface RoleCreateRequest {
  title: string
  description: string
  systemPrompt: string
  kind: 'lead' | 'expert' | 'reviewer'
  canReview: boolean
  competencies?: string[]
  skillIds: string[]
  reviewSkillIds?: string[]
  model: RoleDesignModel
  fallbackModel?: RoleDesignModel
  accent?: string
  enabled?: boolean
  /** Internal: run that designed this role (set by the teamlead pipeline). */
  originRunId?: string
}

export interface RoleCreateResponse {
  role: RoleConfig
  state: import('./types.ts').OrchestratorState
}

export const ROLE_DESIGN_PLAYBOOK_ID = 'role_design'
export const ROLE_DESIGN_ROUTES = {
  createRole: '/api/orchestrator/roles/create',
  designRole: '/api/orchestrator/roles/design',
} as const
export const ROLE_ACCENTS: readonly string[] = ['violet', 'cyan', 'amber', 'rose', 'emerald', 'blue', 'orange', 'slate']
export const ROLE_KINDS: readonly RoleDraft['kind'][] = ['lead', 'expert', 'reviewer']

const MAX_PROMPT = 19_000
const MAX_SKILLS = 8
const MAX_REVIEW_SKILLS = 6
const MAX_COMPETENCIES = 10

function clip(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max - 1) + '…'
}

function clean(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function modelList(catalog: ModelCatalogResponse | undefined): RoleDesignModel[] {
  const out: RoleDesignModel[] = []
  for (const provider of catalog?.providers ?? []) {
    for (const model of provider.models) {
      out.push({ provider: provider.id, model: model.id })
      if (out.length >= 40) return out
    }
  }
  return out
}

function skillList(skills: readonly SkillRecord[]): { id: string; name: string; description: string; roles: string[]; tags: string[] }[] {
  return skills
    .filter(skill => skill.trust !== 'quarantined')
    .slice(0, 60)
    .map(skill => ({ id: skill.id, name: clip(skill.name, 80), description: clip(skill.description, 140), roles: skill.roles, tags: skill.tags.slice(0, 6) }))
}

/** Build the teamlead prompt for designing a new role archetype. */
export function roleDesignRequest(description: string, lang: RoleDesignLang, skills: readonly SkillRecord[], catalog: ModelCatalogResponse | undefined): string {
  const owner = clip(description.trim(), 3000)
  const language = lang === 'en' ? 'English' : 'Russian'
  const availableSkills = JSON.stringify(skillList(skills))
  const availableModels = JSON.stringify(modelList(catalog))
  const lines = [
    'Role design for a new team member: ' + clean(owner).slice(0, 160),
    '',
    'You are the Team Lead of an engineering team. Design ONE new team-member archetype (role) for the orchestrator based on the owner request below.',
    'Owner request / role description:',
    owner,
    '',
    'Constraints:',
    '- Design a role that complements the existing built-in archetypes (teamlead, solution-architect, system-analyst, researcher, frontend-dev, backend-dev, tester, reviewer); do not duplicate an existing role id or clone an existing role without a clear gap.',
    '- Select 2-6 skills for the role from AVAILABLE SKILLS (only those ids), and 0-4 review skills if the role should review others (only ids starting with review- or delivery). Never select a quarantined skill.',
    '- Select primary and (optionally) fallback models ONLY from AVAILABLE MODELS. Prefer strong reasoning models for lead/reviewer roles and fast working models for experts when available.',
    '- Define 3-7 concrete competencies (what the role must be able to do), a focused systemPrompt (behaviour, quality bar, evidence rules, boundaries) and a one-two sentence description.',
    '- Avoid unsafe/over-broad instructions, secrets, or asking the role to bypass independent review; every task still passes a mandatory review gate.',
    '- kind: "expert" for a working specialist, "lead" for a coordinating lead, "reviewer" for an independent reviewer (reviewer must have canReview true).',
    '- accent: one of ' + JSON.stringify(ROLE_ACCENTS) + '.',
    '- Write title, description and competencies in ' + language + ' (the owner language); write systemPrompt in English (the working language of the team).',
    '',
    'AVAILABLE SKILLS: ' + availableSkills,
    'AVAILABLE MODELS: ' + availableModels,
    '',
    'Return ONLY one JSON object (a fenced json block is allowed; no prose outside) with exactly these keys:',
    '{"title":"...","description":"...","systemPrompt":"...","kind":"expert|lead|reviewer","canReview":false,"competencies":["..."],"skillIds":["..."],"reviewSkillIds":["..."],"model":{"provider":"...","model":"..."},"fallbackModel":{"provider":"...","model":"..."},"accent":"..."}',
  ]
  return clip(lines.join('\n'), MAX_PROMPT)
}

/** Stable slug for a role title (used for role ids and collision checks). */
export function roleSlugId(title: string): string {
  const slug = title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return slug === '' ? 'custom-role' : slug.slice(0, 48)
}

type Parsed = Record<string, unknown>

function asRecord(value: unknown): Parsed | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Parsed) : undefined
}

function extractObject(text: string): Parsed | undefined {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end <= start) return undefined
  const slice = cleaned.slice(start, end + 1)
  try {
    return asRecord(JSON.parse(slice))
  } catch {
    try {
      return asRecord(JSON.parse(slice.replace(/,\s*([}\]])/g, '$1')))
    } catch {
      return undefined
    }
  }
}

function readString(record: Parsed, key: string, max: number, required: boolean): string | undefined {
  const raw = record[key]
  if (typeof raw !== 'string') return required ? undefined : ''
  const value = clip(raw.trim(), max)
  return required && value === '' ? undefined : value
}

function readStrings(record: Parsed, key: string, maxItems: number, maxLen: number): string[] | undefined {
  const raw = record[key]
  if (raw === undefined) return []
  if (!Array.isArray(raw)) return undefined
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') return undefined
    const value = clip(item.trim(), maxLen)
    if (value !== '' && !out.includes(value)) out.push(value)
    if (out.length >= maxItems) break
  }
  return out
}

function readModel(record: Parsed, key: string): RoleDesignModel | undefined | null {
  const raw = record[key]
  if (raw === undefined || raw === null) return undefined
  const model = asRecord(raw)
  if (!model) return null
  const provider = typeof model['provider'] === 'string' ? model['provider'].trim() : ''
  const id = typeof model['model'] === 'string' ? model['model'].trim() : ''
  return provider !== '' && id !== '' ? { provider, model: id } : null
}

interface CoreFields {
  title: string
  description: string
  systemPrompt: string
  kind: RoleDraft['kind']
  canReview: boolean
}

function readCore(record: Parsed): CoreFields | undefined {
  const title = readString(record, 'title', 100, true)
  const description = readString(record, 'description', 600, true)
  const systemPrompt = readString(record, 'systemPrompt', 4000, true)
  const kindRaw = record['kind']
  if (title === undefined || description === undefined || systemPrompt === undefined) return undefined
  if (typeof kindRaw !== 'string' || !ROLE_KINDS.includes(kindRaw as RoleDraft['kind'])) return undefined
  const kind = kindRaw as RoleDraft['kind']
  return { title, description, systemPrompt, kind, canReview: kind === 'reviewer' ? true : record['canReview'] === true }
}

interface ListsAndModels {
  competencies: string[]
  skillIds: string[]
  reviewSkillIds: string[]
  model: RoleDesignModel
  fallbackModel?: RoleDesignModel
}

function readListsAndModels(record: Parsed): ListsAndModels | undefined {
  const competencies = readStrings(record, 'competencies', MAX_COMPETENCIES, 220)
  const skillIds = readStrings(record, 'skillIds', MAX_SKILLS, 80)
  const reviewSkillIds = readStrings(record, 'reviewSkillIds', MAX_REVIEW_SKILLS, 80)
  const model = readModel(record, 'model')
  const fallback = readModel(record, 'fallbackModel')
  if (competencies === undefined || skillIds === undefined || reviewSkillIds === undefined) return undefined
  if (model === undefined || model === null || fallback === null || skillIds.length === 0) return undefined
  return { competencies, skillIds, reviewSkillIds, model, ...(fallback !== undefined ? { fallbackModel: fallback } : {}) }
}

/** Parse and validate the teamlead role draft; undefined when malformed. */
export function parseRoleDraft(text: string): RoleDraft | undefined {
  const record = extractObject(text)
  if (record === undefined) return undefined
  const core = readCore(record)
  const lists = readListsAndModels(record)
  if (core === undefined || lists === undefined) return undefined
  const accentRaw = record['accent']
  const accent = typeof accentRaw === 'string' && ROLE_ACCENTS.includes(accentRaw) ? accentRaw : 'violet'
  return { ...core, ...lists, accent }
}

function firstText(values: (string | undefined)[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return ''
}

export function roleDraftFromRun(run: Run): { draft?: RoleDraft; raw: string } {
  const analyze = run.tasks.find(task => task.key === 'analyze')
  const raw = firstText([analyze?.artifact?.content, analyze?.artifact?.summary, run.artifact?.content, run.artifact?.summary])
  const draft = parseRoleDraft(raw)
  return { ...(draft !== undefined ? { draft } : {}), raw }
}
