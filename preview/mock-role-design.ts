/**
 * Preview-only role design and manual creation: simulates a completed
 * role_design run (teamlead draft + reviewer pass + final gate) and applies it,
 * or adds a manually described role. Mirrors host validation loosely so the
 * preview flow matches the real UI.
 */
import {
  BUILTIN_PLAYBOOKS,
  BUILTIN_ROLES,
  DEFAULT_SETTINGS,
  createRun,
  expandPlaybook,
  getPlaybook,
  heuristicRoute,
  parseRoleDraft,
  roleDesignRequest,
  roleSlugId,
  type RoleCreateRequest,
  type RoleCreateResponse,
  type RoleDesignStartRequest,
  type RoleDesignStartResponse,
  type RoleDraft,
  type RoleConfig,
  type Run,
} from '../src/core/index.ts'
import type { OrchestratorState, SkillRecord } from '../src/core/types.ts'
import { OrchestratorApiError } from '../src/client/api-errors.ts'
import { clone } from './mock-data.ts'

export interface MockRoleHost {
  state: OrchestratorState
  nextRunSeq: () => number
  snapshot: () => OrchestratorState
  touch: () => void
}

function availableSkills(state: OrchestratorState): SkillRecord[] {
  return state.skills.filter(skill => skill.trust !== 'quarantined' && !skill.id.startsWith('review-') && skill.id !== 'delivery')
}

function pickSkills(state: OrchestratorState, description: string): string[] {
  const text = description.toLowerCase()
  const pool = availableSkills(state)
  const matched = pool.filter(skill => {
    const haystack = (skill.id + ' ' + skill.name + ' ' + skill.description + ' ' + skill.tags.join(' ')).toLowerCase()
    return text.split(/[^a-zа-я0-9]+/i).some(word => word.length >= 4 && haystack.includes(word.toLowerCase()))
  })
  const chosen = [...matched, ...pool].filter((skill, index, arr) => arr.findIndex(item => item.id === skill.id) === index).slice(0, 3)
  return chosen.map(skill => skill.id)
}

function nextRoleId(state: OrchestratorState, title: string): string {
  const base = roleSlugId(title)
  const taken = new Set(state.roles.map(role => role.id))
  let id = base
  let suffix = 2
  while (taken.has(id)) {
    id = base + '-' + String(suffix)
    suffix += 1
  }
  return id
}

function buildRole(state: OrchestratorState, draft: RoleDraft, originRunId: string | undefined): RoleConfig {
  const role: RoleConfig = {
    id: nextRoleId(state, draft.title),
    title: draft.title,
    description: draft.description,
    kind: draft.kind,
    systemPrompt: draft.systemPrompt,
    model: { kind: 'dsh', provider: draft.model.provider, model: draft.model.model },
    ...(draft.fallbackModel !== undefined ? { fallbackModel: { kind: 'dsh', provider: draft.fallbackModel.provider, model: draft.fallbackModel.model } } : {}),
    skillIds: [...draft.skillIds],
    ...(draft.reviewSkillIds.length > 0 ? { reviewSkillIds: [...draft.reviewSkillIds] } : {}),
    canReview: draft.canReview,
    accent: draft.accent,
    competencies: [...draft.competencies],
    ...(originRunId !== undefined ? { originRunId } : {}),
    custom: true,
    enabled: true,
  }
  state.roles = [...state.roles, role]
  state.revision += 1
  state.generatedAt = new Date().toISOString()
  return role
}

function mockDraft(state: OrchestratorState, description: string): RoleDraft {
  const text = description.trim()
  const firstSentence = text.split(/[.!?\n]/)[0]?.trim() ?? text
  const short = firstSentence.replace(/^(нужен|нужна|нужно|need|add|hire|найми|добавь)\s+/i, '').split(/\s+(?:для|с|по|и|чтобы|который)\s+/i)[0]?.trim() ?? ''
  const title = short.slice(0, 56) || 'Новый специалист'
  const isReviewer = /ревью|review|проверя|аудит|audit/i.test(text)
  const picked = pickSkills(state, text)
  const skillIds = isReviewer ? [...new Set(['review-core', ...picked])].slice(0, 4) : picked.length > 0 ? picked : ['review-core']
  const kind: RoleDraft['kind'] = isReviewer ? 'reviewer' : 'expert'
  return {
    title: title.charAt(0).toUpperCase() + title.slice(1),
    description: text.slice(0, 600),
    systemPrompt: 'You are ' + title + '. Focus on the requested competencies: ' + text.slice(0, 400) + '. Produce evidence-backed results; state assumptions and open risks explicitly.',
    kind,
    canReview: isReviewer,
    competencies: [...picked.map(id => 'Уверенное применение практик: ' + id), 'Проверяемые результаты и работа с рисками'].slice(0, 5),
    skillIds,
    reviewSkillIds: [],
    model: { provider: 'qwen-tailscale', model: 'Qwen3.8-Flash-Next-MLX-Serve-iQ-MLX-4.7bpw' },
    fallbackModel: { provider: 'deepseek-account', model: 'deepseek-flash' },
    accent: 'cyan',
  }
}

function textField(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new OrchestratorApiError('bad_request', label + ' must be a non-empty string.', 400)
  return value.trim()
}

function checkMockSkills(state: OrchestratorState, ids: readonly string[]): void {
  if (ids.length === 0) throw new OrchestratorApiError('bad_request', 'skillIds must contain at least one item.', 400)
  for (const id of ids) {
    const skill = state.skills.find(item => item.id === id)
    if (!skill) throw new OrchestratorApiError('bad_request', 'Unknown skill: ' + id, 400)
    if (skill.trust === 'quarantined') throw new OrchestratorApiError('bad_request', 'Skill is quarantined and cannot be assigned: ' + id, 400)
  }
}

function assertMockTitleFree(state: OrchestratorState, title: string): void {
  const slug = roleSlugId(title)
  if (state.roles.some(role => role.id === slug || role.title.trim().toLowerCase() === title.trim().toLowerCase())) {
    throw new OrchestratorApiError('conflict', 'A built-in or existing role already uses this title. Choose another title.', 409)
  }
}

export function createMockRole(host: MockRoleHost, input: RoleCreateRequest): RoleCreateResponse {
  const title = textField(input.title, 'title')
  const description = textField(input.description, 'description')
  const systemPrompt = textField(input.systemPrompt, 'systemPrompt')
  assertMockTitleFree(host.state, title)
  const skills = Array.isArray(input.skillIds) ? input.skillIds : []
  checkMockSkills(host.state, skills)
  const role: RoleConfig = {
    id: nextRoleId(host.state, title),
    title,
    description,
    kind: input.kind,
    systemPrompt,
    model: { kind: 'dsh', provider: input.model.provider, model: input.model.model },
    ...(input.fallbackModel !== undefined ? { fallbackModel: { kind: 'dsh', provider: input.fallbackModel.provider, model: input.fallbackModel.model } } : {}),
    skillIds: [...skills],
    ...(input.reviewSkillIds !== undefined ? { reviewSkillIds: [...input.reviewSkillIds] } : {}),
    canReview: input.kind === 'reviewer' ? true : input.canReview,
    ...(input.accent !== undefined ? { accent: input.accent } : {}),
    ...(input.competencies !== undefined && input.competencies.length > 0 ? { competencies: [...input.competencies] } : {}),
    custom: true,
    enabled: input.enabled ?? true,
  }
  host.state.roles = [...host.state.roles, role]
  host.touch()
  return { role: clone(role), state: host.snapshot() }
}

function buildRoleDesignRun(host: MockRoleHost, draft: RoleDraft, request: string): Run {
  const catalog = { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills: host.state.skills }
  const route = heuristicRoute(request, catalog, { playbookId: 'role_design', roleIds: ['teamlead', 'reviewer'], expertRoleId: 'teamlead' })
  const playbook = getPlaybook('role_design')
  if (!playbook) throw new OrchestratorApiError('internal_error', 'role_design playbook is missing.', 500)
  const tasks = expandPlaybook(playbook, route, request)
  const now = new Date().toISOString()
  const run = createRun({ id: 'run-role-design-' + String(host.nextRunSeq()), request, mode: 'live', demo: true, playbook, routing: route, tasks, limits: DEFAULT_SETTINGS.review, now })
  const content = JSON.stringify(draft)
  for (const task of run.tasks) {
    task.status = 'done'
    task.artifact = { summary: task.key === 'analyze' ? 'Team lead role draft' : 'Role draft verified', content: task.key === 'analyze' ? content : 'Verified: skills/models available, competencies covered.' }
    task.startedAt = now
    task.finishedAt = now
  }
  run.status = 'completed'
  run.finishedAt = now
  run.finalReviewRecord = { id: 'rev-final-' + run.id, taskId: run.id, round: 1, reviewerRoleId: 'teamlead', verdict: 'pass', summary: 'Role design passed the final gate.', findings: [], checks: [], criteria: [], source: 'demo', createdAt: now }
  run.artifact = { summary: 'Team lead role draft', content, demo: true }
  return run
}

export function designMockRole(host: MockRoleHost, input: RoleDesignStartRequest): RoleDesignStartResponse {
  const raw = typeof input.description === 'string' ? input.description.trim() : ''
  if (raw.length < 10) throw new OrchestratorApiError('bad_request', 'description must be at least 10 characters.', 400)
  const draft = mockDraft(host.state, raw)
  const request = roleDesignRequest(raw, input.lang === 'en' ? 'en' : 'ru', host.state.skills, undefined)
  const run = buildRoleDesignRun(host, draft, request)
  const parsed = parseRoleDraft(JSON.stringify(draft))
  if (parsed) buildRole(host.state, parsed, run.id)
  host.state.runs = [run, ...host.state.runs]
  host.state.activeRunId = run.id
  host.touch()
  return { run: clone(run), state: host.snapshot() }
}
