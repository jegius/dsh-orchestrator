/**
 * Preview-only skill review: simulates a completed skill_review run with a
 * teamlead verdict and owner decisions (approve/delete) without a host.
 */
import {
  BUILTIN_PLAYBOOKS,
  BUILTIN_ROLES,
  DEFAULT_SETTINGS,
  createRun,
  expandPlaybook,
  getPlaybook,
  heuristicRoute,
  skillIdFromReviewRequest,
  skillReviewReportFromRun,
  skillReviewRequest,
  type SkillReviewDecisionRequest,
  type SkillReviewDecisionResponse,
  type SkillReviewLang,
  type SkillReviewStartRequest,
  type SkillReviewStartResponse,
} from '../src/core/index.ts'
import type { OrchestratorState, Run, SkillRecord } from '../src/core/types.ts'
import { OrchestratorApiError } from '../src/client/api-errors.ts'
import { clone } from './mock-data.ts'

export interface MockSkillReviewHost {
  state: OrchestratorState
  nextRunSeq: () => number
  snapshot: () => OrchestratorState
  touch: () => void
}

function requireSkill(state: OrchestratorState, skillId: string): SkillRecord {
  const skill = state.skills.find(item => item.id === skillId)
  if (!skill) throw new OrchestratorApiError('not_found', 'Unknown skill: ' + skillId, 404)
  if (skill.builtin === true || skill.source === 'builtin') throw new OrchestratorApiError('bad_request', 'Built-in skills are read-only.', 400)
  return skill
}

function mockReport(skill: SkillRecord, lang: SkillReviewLang): string {
  const ru = lang !== 'en'
  const verdict = skill.content.trim().length < 40 ? 'reject' : 'approve'
  return JSON.stringify({
    verdict,
    summary: ru ? 'Скил проверен тимлидом: структура и намерения понятны.' : 'Skill reviewed by the teamlead: structure and intent are clear.',
    answer: ru
      ? 'Скил безопасен и полезен для оркестратора; рекомендации ниже — что улучшить перед активным использованием.'
      : 'The skill is safe and useful for the orchestrator; see recommendations for improvements before relying on it.',
    recommendations: ru
      ? ['Добавить проверяемые критерии результата.', 'Уточнить границы применимости и анти-паттерны.']
      : ['Add verifiable success criteria.', 'Clarify scope and anti-patterns.'],
    risks: ru ? ['Нет явного запрета на секреты и внешние URL.'] : ['No explicit ban on secrets or external URLs.'],
  })
}

function buildRun(host: MockSkillReviewHost, skill: SkillRecord, lang: SkillReviewLang): Run {
  const request = skillReviewRequest(skill, lang)
  const catalog = { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills: host.state.skills }
  const route = heuristicRoute(request, catalog, { playbookId: 'skill_review', roleIds: ['teamlead', 'reviewer'], expertRoleId: 'teamlead' })
  const playbook = getPlaybook('skill_review')
  if (!playbook) throw new OrchestratorApiError('internal_error', 'skill_review playbook is missing.', 500)
  const tasks = expandPlaybook(playbook, route, request)
  const now = new Date().toISOString()
  const run = createRun({ id: 'run-skill-review-' + String(host.nextRunSeq()), request, mode: 'live', demo: true, playbook, routing: route, tasks, limits: DEFAULT_SETTINGS.review, now })
  const content = mockReport(skill, lang)
  for (const task of run.tasks) {
    task.status = 'done'
    task.artifact = { summary: task.key === 'analyze' ? 'Team lead skill verdict' : 'Independent verification passed', content: task.key === 'analyze' ? content : 'Verified: verdict and recommendations match the SKILL.md.' }
    task.startedAt = now
    task.finishedAt = now
  }
  run.status = 'completed'
  run.finishedAt = now
  run.finalReviewRecord = { id: 'rev-final-' + run.id, taskId: run.id, round: 1, reviewerRoleId: 'teamlead', verdict: 'pass', summary: 'Skill review passed the final gate.', findings: [], checks: [], criteria: [], source: 'demo', createdAt: now }
  run.artifact = { summary: 'Team lead skill verdict', content, demo: true }
  host.state.runs = [...host.state.runs, run]
  host.state.activeRunId = run.id
  host.touch()
  return run
}

export function startMockSkillReview(host: MockSkillReviewHost, input: SkillReviewStartRequest): SkillReviewStartResponse {
  if (typeof input.skillId !== 'string' || input.skillId.trim() === '') throw new OrchestratorApiError('bad_request', 'skillId is required.', 400)
  const skill = requireSkill(host.state, input.skillId.trim())
  const lang = input.lang === 'en' ? 'en' : 'ru'
  const run = buildRun(host, skill, lang)
  return { run: clone(run), state: host.snapshot() }
}

function validateReviewRun(state: OrchestratorState, skillId: string, runId: string): Run {
  const run = state.runs.find(item => item.id === runId)
  if (!run) throw new OrchestratorApiError('not_found', 'Unknown review run: ' + runId, 404)
  if (run.playbookId !== 'skill_review' || skillIdFromReviewRequest(run.request) !== skillId) throw new OrchestratorApiError('bad_request', 'Review run does not belong to this skill.', 400)
  return run
}

export function decideMockSkillReview(host: MockSkillReviewHost, input: SkillReviewDecisionRequest): SkillReviewDecisionResponse {
  if (input.action !== 'approve' && input.action !== 'delete') throw new OrchestratorApiError('bad_request', 'action must be approve or delete.', 400)
  const skill = requireSkill(host.state, input.skillId)
  if (input.action === 'delete') {
    host.state.skills = host.state.skills.filter(item => item.id !== skill.id)
    host.touch()
    return { action: 'delete', skillId: skill.id, state: host.snapshot() }
  }
  if (input.runId === undefined) throw new OrchestratorApiError('bad_request', 'runId is required to approve.', 400)
  const run = validateReviewRun(host.state, skill.id, input.runId)
  if (run.status !== 'completed') throw new OrchestratorApiError('conflict', 'Skill review is not completed yet.', 409)
  const { report } = skillReviewReportFromRun(run)
  if (!report) throw new OrchestratorApiError('bad_request', 'Teamlead did not return a structured verdict.', 400)
  if (report.verdict === 'reject') throw new OrchestratorApiError('conflict', 'Teamlead recommends rejecting this skill; delete it instead.', 409)
  host.state.skills = host.state.skills.map(item => (item.id === skill.id ? { ...item, trust: 'community' } : item))
  host.touch()
  return { action: 'approve', skillId: skill.id, state: host.snapshot() }
}
