/** Deterministic routing, Jev question building, answer mapping and guardrails. */
import type {
  JevAnswer,
  JevAnswers,
  JevQuestion,
  JevRequestPayload,
  Playbook,
  PlaybookId,
  ReviewDepth,
  RoleConfig,
  RoutingDecision,
  RoutingOverrides,
  RoutingSource,
  SkillRecord,
} from './types.ts'
import { BUILTIN_PLAYBOOKS,  getPlaybook } from './playbooks.ts'

export interface RouterCatalog {
  playbooks: readonly Playbook[]
  roles: readonly RoleConfig[]
  skills: readonly SkillRecord[]
}

export interface JevRouteMeta {
  mode?: string | undefined
  endpoint?: string | undefined
  model?: string | undefined
  latencyMs?: number | undefined
  confidenceThreshold?: number | undefined
  catalogRevision?: string | undefined
  source?: RoutingSource | undefined
}

const SKILL_QUESTION_PREFIX = 'skill__'
const ROLE_QUESTION_PREFIX = 'role__'
const JEV_ROLE_CANDIDATES = ['researcher', 'system-analyst', 'solution-architect', 'frontend-dev', 'backend-dev', 'tester']
const CODE_PLAYBOOKS = new Set<PlaybookId>(['bugfix', 'coding', 'fullstack'])
const UI_WORDS = /(?:\b(?:ui|frontend|front-end|react|vue|svelte|component|button|page|form|css|tailwind|layout|modal|accessib)\b|вёрстк|верстк|интерфейс|кнопк|страниц|форм|фронт|компонент)/i
const BACKEND_WORDS = /(?:\b(?:api|endpoint|backend|back-end|server|database|db|sql|prisma|express|nest|graphql|rest|auth|migration)\b|эндпоинт|сервер|бд|база данных|бэкенд|бекенд|миграц)/i
const IMPLEMENT_WORDS = /(?:\b(?:implement|add|create|build|write|develop|refactor|migrate|wire|integrate|make)\b|реализ|добав|сделай|напиши|создай|разработ|внедр|интегрир|сделать)/i
const FIX_WORDS = /(?:\b(?:fix|bug|bugfix|hotfix|broken|crash|crashing|crash(es|ed)?|regression|stack trace|fails?|failure)\b|не работает|ошибк|падает|исправ|почини|баг)/i
const FIX_ACTION = /(?:\b(?:fix|bugfix|hotfix|patch|resolve)\b|исправ|почини)/i
const RESEARCH_WORDS = /(?:\b(?:research|investigate|compare|comparison|benchmark|market|sources?|fact[- ]?check|state of|survey|landscape)\b|исслед|сравн|обзор|источник|анализ рынка|фактчек)/i
const DEEP_EXPLANATION_WORDS = /(?:\b(?:deep[- ]dive|deep\s+explanation|detailed\s+(?:article|explanation|guide|write[- ]?up|breakdown)|thorough\s+(?:explanation|article|guide|write[- ]?up)|in[- ]depth\s+(?:article|explanation|guide|dive)|explain\s+(?:in\s+simple\s+terms|in\s+plain\s+(?:language|terms|english)|simply|thoroughly|in\s+detail|step[- ]by[- ]step|like\s+i'?m\s+five)|in\s+(?:simple|plain)\s+(?:terms|language|english)|plain[- ]language|step[- ]by[- ]step\s+(?:guide|explanation|article|tutorial)|eli5)\b|подробн[а-яё]*\s+стат|подробнейш|разж[её]выва|простыми\s+словами|простым[а-яё]*\s+язык|объясни[а-яё]*\s+подробно|исчерпывающ|глубок[а-яё]*\s+погружени)/i
const DESIGN_WORDS = /(?:\b(?:design|architecture|architect|adr|contract|schema|specification)\b|спроект|архитектур|контракт|схем|спецификац)/i
const REVIEW_WORDS = /(?:\b(?:review|audit|inspect|code review)\b|ревью|проверь|аудит|проверить)/i
const RISK_WORDS = /(?:\b(?:security|auth|authentication|authorization|payment|billing|migration|production|prod|data loss|encryption)\b|безопасн|авторизац|аутентификац|оплат|платеж|миграц|прод|потер[яи] данных)/i
const FULLSTACK_WORDS = /(?:\b(?:full[- ]?stack|end[- ]to[- ]end)\b|сквозн)/i
const INFORMATIONAL_START = /^(?:explain|describe|what|why|how|when|where|who|which)\b|^(?:объясни|опиши|как|почему|что|кто|где|когда|какой|какая|какие)/i

function hasAny(text: string, pattern: RegExp): boolean {
  return pattern.test(text)
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text
  return text.slice(0, max - 1) + '…'
}

function roleById(catalog: RouterCatalog, id: string): RoleConfig | undefined {
  return catalog.roles.find(role => role.id === id && role.enabled)
}

function hasRole(catalog: RouterCatalog, id: string): boolean {
  return roleById(catalog, id) !== undefined
}

function addRole(list: string[], catalog: RouterCatalog, id: string | undefined): void {
  if (!id) return
  if (!list.includes(id) && hasRole(catalog, id)) list.push(id)
}

function reviewerFallback(catalog: RouterCatalog): string | undefined {
  if (hasRole(catalog, 'reviewer')) return 'reviewer'
  if (hasRole(catalog, 'teamlead')) return 'teamlead'
  return catalog.roles.find(role => role.enabled && role.canReview)?.id
}

function leadFallback(catalog: RouterCatalog): string | undefined {
  if (hasRole(catalog, 'teamlead')) return 'teamlead'
  return reviewerFallback(catalog)
}

function normalizePlaybookId(catalog: RouterCatalog, id: string | undefined): PlaybookId | undefined {
  if (!id) return undefined
  if (catalog.playbooks.some(playbook => playbook.id === id)) return id
  if (getPlaybook(id)) return id
  return undefined
}

function chooseExpertRole(catalog: RouterCatalog, request: string, roleIds: string[]): string {
  const candidate = roleIds.find(id => id !== 'teamlead' && id !== 'reviewer')
  if (candidate) return candidate
  if (hasAny(request, RESEARCH_WORDS) && hasRole(catalog, 'researcher')) return 'researcher'
  if (hasAny(request, DESIGN_WORDS) && hasRole(catalog, 'solution-architect')) return 'solution-architect'
  if (hasAny(request, UI_WORDS) && hasRole(catalog, 'frontend-dev')) return 'frontend-dev'
  if (hasAny(request, BACKEND_WORDS) && hasRole(catalog, 'backend-dev')) return 'backend-dev'
  if (hasRole(catalog, 'system-analyst')) return 'system-analyst'
  return catalog.roles.find(role => role.enabled && role.kind === 'expert')?.id ?? 'system-analyst'
}

function classifyPlaybook(request: string, catalog: RouterCatalog): PlaybookId {
  const text = request.trim()
  const frontend = hasAny(text, UI_WORDS)
  const backend = hasAny(text, BACKEND_WORDS)
  const implement = hasAny(text, IMPLEMENT_WORDS)
  const fix = hasAny(text, FIX_WORDS)
  const fixAction = hasAny(text, FIX_ACTION)
  const research = hasAny(text, RESEARCH_WORDS) || hasAny(text, DEEP_EXPLANATION_WORDS)
  const design = hasAny(text, DESIGN_WORDS)
  const review = hasAny(text, REVIEW_WORDS)
  const fullstack = hasAny(text, FULLSTACK_WORDS) || (frontend && backend)
  const informational = hasAny(text, INFORMATIONAL_START)

  const fullstackReady = hasRole(catalog, 'frontend-dev') && hasRole(catalog, 'backend-dev') && hasRole(catalog, 'teamlead')

  if (fullstack && (implement || fix || fullstackReady) && !informational && fullstackReady) return 'fullstack'
  if (review && !implement && !fixAction) return 'review_only'
  if (fix || fixAction) return 'bugfix'
  if (design && !implement && !hasAny(text, DEEP_EXPLANATION_WORDS)) return 'design'
  if (research && (!implement || hasAny(text, DEEP_EXPLANATION_WORDS))) return 'research'
  if (informational) {
    if (design || (implement && (frontend || backend))) return 'design'
    if (research) return 'research'
    return 'quick_answer'
  }
  if (implement || frontend || backend) return 'coding'
  return 'quick_answer'
}

function selectedDevRoles(request: string, catalog: RouterCatalog, mode: 'single' | 'both'): string[] {
  const frontend = hasAny(request, UI_WORDS)
  const backend = hasAny(request, BACKEND_WORDS)
  const out: string[] = []
  if (mode === 'both') {
    if (hasRole(catalog, 'frontend-dev')) out.push('frontend-dev')
    if (hasRole(catalog, 'backend-dev')) out.push('backend-dev')
    return out
  }
  if (frontend && !backend) addRole(out, catalog, 'frontend-dev')
  else if (backend && !frontend) addRole(out, catalog, 'backend-dev')
  else {
    // No clear signal (or both): backend is the safe default; Jev can add frontend.
    if (hasRole(catalog, 'backend-dev')) out.push('backend-dev')
    else if (hasRole(catalog, 'frontend-dev')) out.push('frontend-dev')
  }
  return out
}

function rolesForPlaybook(playbookId: PlaybookId, request: string, catalog: RouterCatalog): { roleIds: string[]; expertRoleId?: string } {
  const lead = leadFallback(catalog)
  const reviewer = reviewerFallback(catalog)
  const add = (list: string[], id: string | undefined): void => { addRole(list, catalog, id); }
  const finish = (list: string[], expertRoleId?: string): { roleIds: string[]; expertRoleId?: string } => {
    // Order: lead, experts, reviewer. Deduplicate while preserving order.
    const ordered: string[] = []
    if (lead && list.includes(lead)) ordered.push(lead)
    for (const id of list) if (id !== lead && id !== reviewer && !ordered.includes(id)) ordered.push(id)
    if (reviewer && list.includes(reviewer) && !ordered.includes(reviewer)) ordered.push(reviewer)
    return { roleIds: ordered, ...(expertRoleId !== undefined ? { expertRoleId } : {}) }
  }
  switch (playbookId) {
    case 'quick_answer': {
      const expert = chooseExpertRole(catalog, request, [])
      const list: string[] = []
      add(list, expert)
      add(list, reviewer)
      return finish(list, expert)
    }
    case 'research': {
      const list: string[] = []
      add(list, 'researcher')
      add(list, 'system-analyst')
      add(list, hasRole(catalog, 'researcher-reviewer') ? 'researcher-reviewer' : reviewer)
      return finish(list, hasRole(catalog, 'researcher') ? 'researcher' : undefined)
    }
    case 'design': {
      const list: string[] = []
      add(list, lead)
      add(list, 'system-analyst')
      add(list, 'solution-architect')
      add(list, reviewer)
      return finish(list)
    }
    case 'bugfix': {
      const list: string[] = []
      add(list, lead)
      add(list, 'tester')
      for (const dev of selectedDevRoles(request, catalog, 'single')) add(list, dev)
      add(list, reviewer)
      const dev = list.find(id => id === 'frontend-dev' || id === 'backend-dev')
      return finish(list, dev)
    }
    case 'coding': {
      const list: string[] = []
      add(list, lead)
      add(list, 'solution-architect')
      for (const dev of selectedDevRoles(request, catalog, 'single')) add(list, dev)
      add(list, 'tester')
      add(list, reviewer)
      return finish(list)
    }
    case 'fullstack': {
      const list: string[] = []
      add(list, lead)
      add(list, 'system-analyst')
      add(list, 'solution-architect')
      add(list, 'frontend-dev')
      add(list, 'backend-dev')
      add(list, 'tester')
      add(list, reviewer)
      return finish(list)
    }
    case 'review_only': {
      const list: string[] = []
      add(list, reviewer)
      add(list, lead)
      return finish(list)
    }
    default:
      return rolesForPlaybook('quick_answer', request, catalog)
  }
}

function skillsForRoles(roleIds: readonly string[], catalog: RouterCatalog, playbookId: PlaybookId): string[] {
  const out: string[] = []
  const add = (id: string): void => { if (!out.includes(id)) out.push(id) }
  const skipReview = playbookId !== 'review_only'
  for (const roleId of roleIds) {
    if (roleId === 'reviewer') continue
    if (roleId === 'teamlead') continue
    const role = roleById(catalog, roleId)
    if (!role) continue
    for (const skillId of role.skillIds) {
      if (skipReview && skillId.startsWith('review-')) continue
      add(skillId)
    }
    if (roleId === 'researcher') add('source-verification')
  }
  if (playbookId === 'review_only') {
    add('review-core')
    add('review-code')
    add('review-tests')
  }
  return out
}

function defaultReviewDepth(playbookId: PlaybookId, request: string, base: ReviewDepth): ReviewDepth {
  if (hasAny(request, RISK_WORDS)) return 'strict'
  if (CODE_PLAYBOOKS.has(playbookId)) return 'strict'
  if (playbookId === 'review_only' || playbookId === 'bugfix') return 'strict'
  if (base === 'light' && (playbookId === 'research' || playbookId === 'design')) return 'standard'
  return base
}

/** Heuristic routing: deterministic, testable, always enforces the mandatory review gate. */
export function heuristicRoute(request: string, catalog: RouterCatalog, overrides: RoutingOverrides = {}): RoutingDecision {
  const forced = normalizePlaybookId(catalog, overrides.playbookId)
  let playbookId = forced ?? classifyPlaybook(request, catalog)
  if (playbookId === 'fullstack' && !(hasRole(catalog, 'frontend-dev') && hasRole(catalog, 'backend-dev'))) {
    playbookId = 'coding'
  }
  const playbook = catalog.playbooks.find(item => item.id === playbookId) ?? getPlaybook(playbookId) ?? BUILTIN_PLAYBOOKS[0]!
  const roles = rolesForPlaybook(playbook.id, request, catalog)
  const roleIds = [...roles.roleIds]
  for (const extra of overrides.roleIds ?? []) {
    if (!roleIds.includes(extra)) roleIds.push(extra)
  }
  const reviewer = playbookId === 'research' && hasRole(catalog, 'researcher-reviewer') ? 'researcher-reviewer' : reviewerFallback(catalog)
  const lead = leadFallback(catalog)
  if (reviewer && !roleIds.includes(reviewer)) {
    const idx = roleIds.length
    roleIds.splice(idx, 0, reviewer)
  }
  if (lead && ['design', 'coding', 'fullstack', 'bugfix', 'review_only'].includes(playbook.id) && !roleIds.includes(lead)) {
    roleIds.unshift(lead)
  }
  const requestedExpert = overrides.expertRoleId && overrides.expertRoleId !== 'reviewer' ? overrides.expertRoleId : undefined
  const expertRoleId = requestedExpert
    ?? roles.expertRoleId
    ?? (playbook.id === 'quick_answer' ? chooseExpertRole(catalog, request, roleIds) : undefined)
  const skillIds = skillsForRoles(roleIds, catalog, playbook.id)
  for (const extra of overrides.extraSkillIds ?? []) {
    if (!skillIds.includes(extra)) skillIds.push(extra)
  }
  const depth = defaultReviewDepth(playbook.id, request, overrides.reviewDepth ?? playbook.reviewDepth)
  const hasOverrides = Object.keys(overrides).some(key => (overrides as Record<string, unknown>)[key] !== undefined)
  return {
    source: hasOverrides ? 'user' : 'heuristic',
    playbookId: playbook.id,
    roleIds,
    ...(expertRoleId !== undefined ? { expertRoleId } : {}),
    skillIds,
    reviewDepth: depth,
    confidence: 0.75,
    rationale: 'heuristic classification for playbook ' + playbook.id,
    ...(hasOverrides ? { overrides } : {}),
  }
}

function skillScore(request: string, skill: SkillRecord, roleIds: readonly string[]): number {
  const text = request.toLowerCase()
  let score = 0
  if (skill.roles.some(role => roleIds.includes(role))) score += 3
  for (const tag of skill.tags) if (text.includes(tag.toLowerCase())) score += 2
  for (const token of skill.name.toLowerCase().split(/[^a-z0-9]+/)) if (token.length > 2 && text.includes(token)) score += 1
  if (skill.id.startsWith('review-')) score -= 5
  return score
}

/** Build the bounded System One-style questionnaire. Never includes secrets or full repo content. */
export function buildJevRequest(request: string, catalog: RouterCatalog): JevRequestPayload {
  const base = heuristicRoute(request, catalog)
  const playbookChoices = [...catalog.playbooks.map(playbook => playbook.id), 'abstain']
  const questions: JevQuestion[] = [
    {
      id: 'playbook',
      type: 'choice',
      prompt: 'Which execution playbook best fits this request? Prefer the smallest playbook that still reduces risk. Choose abstain if the catalog does not fit.',
      choices: playbookChoices,
    },
    {
      id: 'needs_code',
      type: 'noul',
      prompt: 'The request requires changing or creating code, tests or configuration in a repository.',
    },
    {
      id: 'needs_research',
      type: 'noul',
      prompt: 'The request depends on external facts, sources or evidence that are not in the repository.',
    },
    {
      id: 'risk',
      type: 'score',
      prompt: 'How high is the risk of a costly mistake (security, payments, data loss, production, architecture)?',
      choices: ['low', 'medium', 'high'],
    },
    {
      id: 'review_depth',
      type: 'choice',
      prompt: 'How deep should the mandatory review gate be?',
      choices: ['light', 'standard', 'strict'],
    },
  ]
  for (const roleId of JEV_ROLE_CANDIDATES) {
    const role = roleById(catalog, roleId)
    if (!role) continue
    questions.push({
      id: ROLE_QUESTION_PREFIX + roleId,
      type: 'noul',
      prompt: 'Role "' + role.title + '" (' + roleId + ') is needed: ' + clip(role.description, 200),
    })
  }
  const skills = catalog.skills
    .filter(skill => skill.trust !== 'quarantined' && !skill.id.startsWith('review-'))
    .map(skill => ({ skill, score: skillScore(request, skill, base.roleIds) }))
    .sort((a, b) => b.score - a.score || a.skill.id.localeCompare(b.skill.id))
    .slice(0, 6)
  for (const { skill } of skills) {
    questions.push({
      id: SKILL_QUESTION_PREFIX + skill.id,
      type: 'noul',
      prompt: 'Apply skill "' + skill.name + '" (' + skill.id + '): ' + clip(skill.description, 180),
    })
  }
  const state = {
    request: clip(request, 4000),
    workspace: { filesSample: [], languages: [], hasTests: false },
    constraints: { reviewRequired: true, maxQuestions: 32 },
    catalog: {
      playbooks: catalog.playbooks.map(playbook => ({ id: playbook.id, title: playbook.title, description: clip(playbook.description, 220), whenToUse: clip(playbook.whenToUse, 220), reviewDepth: playbook.reviewDepth })),
      roles: catalog.roles.filter(role => role.enabled).map(role => ({ id: role.id, title: role.title, kind: role.kind, description: clip(role.description, 200) })),
      skills: catalog.skills.filter(skill => skill.trust !== 'quarantined').map(skill => ({ id: skill.id, name: skill.name, description: clip(skill.description, 180), roles: skill.roles, tags: skill.tags })),
    },
    heuristicHint: {
      playbookId: base.playbookId,
      roleIds: base.roleIds,
      reviewDepth: base.reviewDepth,
    },
  }
  return { state, questions }
}

function isConfidentNoul(answer: JevAnswer | undefined, minConfidence = 0.7): answer is JevAnswer {
  if (!answer || typeof answer.noul !== 'boolean') return false
  const confidence = answer.confidence ?? 1
  return confidence >= minConfidence
}

function choiceAnswer(answers: JevAnswers, id: string): JevAnswer | undefined {
  const answer = answers[id]
  return answer && typeof answer.choice === 'string' ? answer : undefined
}

/**
 * Map normalized Jev answers to a bounded routing decision. Returns undefined
 * when the answer is absent, abstains, is low-confidence or invalid, so the
 * host can fall back to heuristics. Jev can add roles/skills and tighten
 * review, but cannot remove mandatory roles or the review gate.
 */
export function routeFromJev(answers: JevAnswers, request: string, catalog: RouterCatalog, meta: JevRouteMeta = {}): RoutingDecision | undefined {
  if (!answers || typeof answers !== 'object') return undefined
  const threshold = Math.max(0.6, meta.confidenceThreshold ?? 0.6)
  const playbookAnswer = choiceAnswer(answers, 'playbook')
  if (!playbookAnswer) return undefined
  if ((playbookAnswer.confidence ?? 0) < threshold) return undefined
  let playbookId = normalizePlaybookId(catalog, playbookAnswer.choice)
  if (!playbookId || playbookAnswer.choice === 'abstain') return undefined

  // A confident "no" is still a "no": only a confident true escalates the playbook.
  const needsCode = isConfidentNoul(answers['needs_code']) && answers['needs_code']?.noul === true
  const needsResearch = isConfidentNoul(answers['needs_research']) && answers['needs_research']?.noul === true
  if (needsCode && playbookId === 'quick_answer') playbookId = 'coding'
  if (needsResearch && playbookId === 'quick_answer') playbookId = 'research'
  if (playbookId === 'fullstack' && !(hasRole(catalog, 'frontend-dev') && hasRole(catalog, 'backend-dev'))) playbookId = 'coding'

  const playbook = catalog.playbooks.find(item => item.id === playbookId) ?? getPlaybook(playbookId)
  if (!playbook) return undefined
  const base = heuristicRoute(request, catalog, { playbookId })
  const roleIds = [...base.roleIds]
  // Optional expert roles: insert before reviewer; never remove mandatory roles.
  for (const roleId of JEV_ROLE_CANDIDATES) {
    const answer = answers[ROLE_QUESTION_PREFIX + roleId]
    if (!isConfidentNoul(answer)) continue
    if (!answer.noul) continue
    if (!hasRole(catalog, roleId) || roleIds.includes(roleId)) continue
    const reviewerIndex = roleIds.indexOf('reviewer')
    if (reviewerIndex === -1) roleIds.push(roleId)
    else roleIds.splice(reviewerIndex, 0, roleId)
  }
  const skillIds = [...base.skillIds]
  for (const [id, answer] of Object.entries(answers)) {
    if (!id.startsWith(SKILL_QUESTION_PREFIX)) continue
    const skillId = id.slice(SKILL_QUESTION_PREFIX.length)
    if (!isConfidentNoul(answer) || !answer.noul) continue
    const skill = catalog.skills.find(item => item.id === skillId && item.trust !== 'quarantined')
    if (!skill || skill.id.startsWith('review-')) continue
    if (!skillIds.includes(skillId)) skillIds.push(skillId)
  }
  let depth: ReviewDepth = base.reviewDepth
  const depthAnswer = choiceAnswer(answers, 'review_depth')
  if (depthAnswer && (depthAnswer.confidence ?? 0) >= threshold && (depthAnswer.choice === 'light' || depthAnswer.choice === 'standard' || depthAnswer.choice === 'strict')) {
    depth = depthAnswer.choice
  }
  const risk = answers['risk']?.score
  if (typeof risk === 'number' && risk >= 0.7) depth = 'strict'
  // Guardrails: code changes are always strict; source-backed research is at least standard.
  if (CODE_PLAYBOOKS.has(playbookId) || playbookId === 'review_only') depth = 'strict'
  if (playbookId === 'research' && depth === 'light') depth = 'standard'

  let expertRoleId = base.expertRoleId
  if (playbookId === 'quick_answer') {
    expertRoleId = roleIds.find(id => id !== 'teamlead' && id !== 'reviewer') ?? expertRoleId
  }
  const source: RoutingSource = meta.source === 'llm-router' ? 'llm-router' : 'jev'
  return {
    source,
    playbookId,
    roleIds,
    ...(expertRoleId !== undefined ? { expertRoleId } : {}),
    skillIds,
    reviewDepth: depth,
    confidence: playbookAnswer.confidence,
    rationale: 'Jev selected playbook ' + playbookId + '; guardrails enforce the review gate and mandatory roles',
    ...(meta.mode !== undefined ? { mode: meta.mode } : {}),
    ...(meta.endpoint !== undefined ? { endpoint: meta.endpoint } : {}),
    ...(meta.model !== undefined ? { model: meta.model } : {}),
    ...(meta.latencyMs !== undefined ? { latencyMs: meta.latencyMs } : {}),
    ...(meta.catalogRevision !== undefined ? { catalogRevision: meta.catalogRevision } : {}),
  }
}

/** Apply user overrides as additive/safety-preserving changes; never removes mandatory roles. */
export function applyRoutingOverrides(route: RoutingDecision, overrides: RoutingOverrides = {}): RoutingDecision {
  if (Object.keys(overrides).length === 0) return route
  const roleIds = [...route.roleIds]
  for (const id of overrides.roleIds ?? []) if (!roleIds.includes(id)) roleIds.push(id)
  // Keep the reviewer last when it is present.
  const reviewer = roleIds.find(id => id === 'reviewer')
  if (reviewer) {
    const filtered = roleIds.filter(id => id !== reviewer)
    filtered.push(reviewer)
    roleIds.splice(0, roleIds.length, ...filtered)
  }
  const skillIds = [...route.skillIds]
  for (const id of overrides.extraSkillIds ?? []) if (!skillIds.includes(id)) skillIds.push(id)
  const expertRoleId = overrides.expertRoleId && overrides.expertRoleId !== 'reviewer' ? overrides.expertRoleId : route.expertRoleId
  return {
    ...route,
    roleIds,
    skillIds,
    ...(expertRoleId !== undefined ? { expertRoleId } : {}),
    reviewDepth: overrides.reviewDepth ?? route.reviewDepth,
    ...(overrides.playbookId !== undefined && overrides.playbookId !== route.playbookId ? { playbookId: overrides.playbookId } : {}),
    source: route.source === 'jev' || route.source === 'llm-router' ? route.source : 'user',
    overrides: { ...route.overrides, ...overrides },
  }
}

/** Deterministic short revision hash of the routing catalog. */
export function catalogRevision(catalog: RouterCatalog): string {
  const payload = JSON.stringify({
    playbooks: catalog.playbooks.map(playbook => [playbook.id, playbook.reviewDepth, playbook.finalReview.required]),
    roles: catalog.roles.map(role => [role.id, role.enabled, role.skillIds]),
    skills: catalog.skills.map(skill => [skill.id, skill.version, skill.trust]),
  })
  let hash = 0x811C9DC5
  for (let index = 0; index < payload.length; index += 1) {
    hash ^= payload.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

export {PLAYBOOK_IDS} from './playbooks.ts'