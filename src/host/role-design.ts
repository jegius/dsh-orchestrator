/**
 * Host role design: manual role validation/creation and the teamlead role_design
 * pipeline (start + idempotent apply of a completed, independently verified draft).
 */
import type {
  CreateRunRequest,
  CreateRunResponse,
  ModelCatalogResponse,
  OrchestratorState,
  RoleCreateRequest,
  RoleCreateResponse,
  RoleDesignStartRequest,
  RoleDesignStartResponse,
  RoleDraft,
  Run,
} from '../core/index.ts'
import {
  ROLE_ACCENTS,
  ROLE_DESIGN_PLAYBOOK_ID,
  ROLE_KINDS,
  roleDesignRequest,
  roleDraftFromRun,
  roleSlugId,
} from '../core/role-design.ts'
import { badRequest, conflict } from './errors.ts'

/** Narrow seam so tests can fake the service; OrchestratorService satisfies it. */
export interface RoleDesignService {
  getState(): OrchestratorState
  getRun(runId: string): Run | undefined
  listModels(force?: boolean): Promise<ModelCatalogResponse>
  createRun(input: CreateRunRequest): Promise<CreateRunResponse>
  createRole(input: RoleCreateRequest): Promise<RoleCreateResponse>
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw badRequest('Expected a JSON object.')
  return value as Record<string, unknown>
}

function readText(record: Record<string, unknown>, key: string, max: number): string {
  const raw = record[key]
  if (typeof raw !== 'string') throw badRequest(key + ' must be a non-empty string.')
  const value = raw.trim()
  if (value === '') throw badRequest(key + ' must be a non-empty string.')
  if (value.length > max) throw badRequest(key + ' must be at most ' + String(max) + ' characters.')
  return value
}

function readList(record: Record<string, unknown>, key: string, required: boolean, maxItems: number): string[] {
  const raw = record[key]
  if (raw === undefined && !required) return []
  if (!Array.isArray(raw) || raw.some(item => typeof item !== 'string')) throw badRequest(key + ' must be an array of strings.')
  const out = [...new Set(raw.map(item => (item as string).trim()).filter(value => value !== ''))]
  if (out.length > maxItems) throw badRequest(key + ' must contain at most ' + String(maxItems) + ' items.')
  if (required && out.length === 0) throw badRequest(key + ' must contain at least one item.')
  return out
}

interface Binding {
  provider: string
  model: string
}

function readBinding(record: Record<string, unknown>, key: string, required: boolean): Binding | undefined {
  const raw = record[key]
  if (raw === undefined || raw === null) {
    if (required) throw badRequest(key + ' must be {provider, model}.')
    return undefined
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) throw badRequest(key + ' must be {provider, model}.')
  const binding = raw as Record<string, unknown>
  const provider = typeof binding['provider'] === 'string' ? binding['provider'].trim() : ''
  const model = typeof binding['model'] === 'string' ? binding['model'].trim() : ''
  if (provider === '' || model === '') throw badRequest(key + ' must be {provider, model}.')
  return { provider, model }
}

function checkSkills(service: RoleDesignService, ids: readonly string[], key: string): void {
  const state = service.getState()
  for (const id of ids) {
    const skill = state.skills.find(item => item.id === id)
    if (!skill) throw badRequest('Unknown skill in ' + key + ': ' + id)
    if (skill.trust === 'quarantined') throw badRequest('Skill is quarantined and cannot be assigned: ' + id)
  }
}

function checkCatalog(catalog: ModelCatalogResponse | undefined, binding: Binding, key: string): void {
  const models = catalog?.providers.flatMap(provider => provider.models.map(model => provider.id + '/' + model.id)) ?? []
  if (models.length === 0) throw badRequest('Model catalog is unavailable; cannot validate ' + key + '.')
  if (!models.includes(binding.provider + '/' + binding.model)) throw badRequest('Unknown model in ' + key + ': ' + binding.provider + '/' + binding.model)
}

function checkUniqueTitle(service: RoleDesignService, title: string): void {
  const slug = roleSlugId(title)
  const existing = service.getState().roles.find(role => role.id === slug || role.title.trim().toLowerCase() === title.trim().toLowerCase())
  if (existing !== undefined) throw conflict('A built-in or existing role already uses this title (' + existing.id + '). Choose another title.')
}

interface NormalizeOptions {
  catalog?: ModelCatalogResponse | undefined
  requireCatalog: boolean
}

function readKind(record: Record<string, unknown>): { kind: RoleDraft['kind']; canReview: boolean } {
  const kindRaw = record['kind']
  if (typeof kindRaw !== 'string' || !ROLE_KINDS.includes(kindRaw as RoleDraft['kind'])) throw badRequest('kind must be lead, expert or reviewer.')
  const kind = kindRaw as RoleDraft['kind']
  if (kind === 'reviewer' && record['canReview'] !== true) throw badRequest('kind "reviewer" requires canReview=true.')
  return { kind, canReview: record['canReview'] === true }
}

function resolveAccent(record: Record<string, unknown>): string {
  const accentRaw = record['accent']
  return typeof accentRaw === 'string' && ROLE_ACCENTS.includes(accentRaw) ? accentRaw : 'violet'
}

function normalize(service: RoleDesignService, raw: Record<string, unknown>, options: NormalizeOptions): RoleCreateRequest {
  const title = readText(raw, 'title', 100)
  const description = readText(raw, 'description', 600)
  const systemPrompt = readText(raw, 'systemPrompt', 4000)
  const { kind, canReview } = readKind(raw)
  const competencies = readList(raw, 'competencies', false, 10)
  const skillIds = readList(raw, 'skillIds', true, 8)
  const reviewSkillIds = readList(raw, 'reviewSkillIds', false, 6)
  const model = readBinding(raw, 'model', true)
  const fallbackModel = readBinding(raw, 'fallbackModel', false)
  if (model === undefined) throw badRequest('model must be {provider, model}.')
  checkSkills(service, skillIds, 'skillIds')
  checkSkills(service, reviewSkillIds, 'reviewSkillIds')
  checkUniqueTitle(service, title)
  const accent = resolveAccent(raw)
  if (options.requireCatalog) {
    checkCatalog(options.catalog, model, 'model')
    if (fallbackModel !== undefined) checkCatalog(options.catalog, fallbackModel, 'fallbackModel')
  }
  return {
    title,
    description,
    systemPrompt,
    kind,
    canReview,
    competencies,
    skillIds,
    reviewSkillIds,
    model,
    ...(fallbackModel !== undefined ? { fallbackModel } : {}),
    accent,
  }
}

/** Validate and create a role from the manual form. */
export async function createCustomRole(service: RoleDesignService, rawInput: RoleCreateRequest): Promise<RoleCreateResponse> {
  const input = normalize(service, asRecord(rawInput), { requireCatalog: false })
  return service.createRole(input)
}

/** Start a role_design run through the teamlead pipeline. */
export async function startRoleDesign(service: RoleDesignService, rawInput: RoleDesignStartRequest): Promise<RoleDesignStartResponse> {
  const record = asRecord(rawInput)
  const descriptionRaw = record['description']
  if (typeof descriptionRaw !== 'string') throw badRequest('description must be a non-empty string.')
  const description = descriptionRaw.trim()
  if (description.length < 10) throw badRequest('description must be at least 10 characters.')
  if (description.length > 2000) throw badRequest('description must be at most 2000 characters.')
  const lang = record['lang'] === 'en' ? 'en' : 'ru'
  const catalog = await service.listModels().catch(() => undefined)
  const request = roleDesignRequest(description, lang, service.getState().skills, catalog)
  const created = await service.createRun({
    request,
    playbookId: ROLE_DESIGN_PLAYBOOK_ID,
    mode: 'live',
    overrides: { roleIds: ['teamlead', 'reviewer'], expertRoleId: 'teamlead' },
  })
  if (created.run.playbookId !== ROLE_DESIGN_PLAYBOOK_ID) throw badRequest('Host did not start a role_design run.')
  return { run: created.run, state: created.state }
}

/**
 * Apply a completed role_design run: requires final gate pass, a parseable
 * draft, available non-quarantined skills and catalogue models. Idempotent per
 * run (originRunId); returns undefined when nothing was applied.
 */
export async function applyRoleDesignRun(service: RoleDesignService, runId: string): Promise<RoleCreateResponse | undefined> {
  const run = service.getRun(runId)
  if (run === undefined) return undefined
  if (run.playbookId !== ROLE_DESIGN_PLAYBOOK_ID || run.status !== 'completed') return undefined
  if (run.finalReviewRecord?.verdict !== 'pass') return undefined
  if (service.getState().roles.some(role => role.originRunId === run.id)) return undefined
  const { draft } = roleDraftFromRun(run)
  if (!draft) return undefined
  try {
    const catalog = await service.listModels().catch(() => undefined)
    const record = asRecord(draft)
    const input = normalize(service, record, { catalog, requireCatalog: true })
    return await service.createRole({ ...input, originRunId: run.id })
  } catch {
    return undefined
  }
}
