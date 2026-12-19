/**
 * Teamlead skill review: start a dedicated skill_review pipeline run and let the
 * owner accept the teamlead verdict (promote out of quarantine) or delete the
 * skill. Approve requires a completed run whose final gate passed and whose
 * teamlead artifact contains a valid non-reject verdict.
 */
import type { OrchestratorState, Run } from '../core/types.ts'
import type { CreateRunRequest, CreateRunResponse } from '../core/protocol.ts'
import {
  SKILL_REVIEW_PLAYBOOK_ID,
  skillIdFromReviewRequest,
  skillReviewReportFromRun,
  skillReviewRequest,
  type SkillReviewDecisionRequest,
  type SkillReviewDecisionResponse,
  type SkillReviewStartRequest,
  type SkillReviewStartResponse,
} from '../core/skill-review.ts'
import type { SkillRecord } from '../core/types.ts'
import { badRequest, conflict, notFound } from './errors.ts'

/** Narrow seam so tests can fake the service; OrchestratorService satisfies it. */
export interface SkillReviewService {
  getState(): OrchestratorState
  getRun(runId: string): Run | undefined
  createRun(input: CreateRunRequest): Promise<CreateRunResponse>
  approveSkill(skillId: string): Promise<{ state: OrchestratorState }>
  deleteSkill(skillId: string): Promise<{ state: OrchestratorState }>
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw badRequest('Expected a JSON object.')
  return value as Record<string, unknown>
}

function requireSkill(service: SkillReviewService, skillId: string): SkillRecord {
  const skill = service.getState().skills.find(item => item.id === skillId)
  if (!skill) throw notFound('Unknown skill: ' + skillId)
  if (skill.builtin === true || skill.source === 'builtin') throw badRequest('Built-in skills are read-only and cannot be reviewed or removed.')
  return skill
}

function readSkillId(input: Record<string, unknown>): string {
  if (typeof input['skillId'] !== 'string' || input['skillId'].trim() === '') throw badRequest('skillId is required.')
  return input['skillId'].trim()
}

function readRunId(input: Record<string, unknown>): string | undefined {
  const raw = input['runId']
  if (raw === undefined) return undefined
  if (typeof raw !== 'string' || raw.trim() === '') throw badRequest('runId must be a non-empty string when provided.')
  return raw.trim()
}

function reviewRunFor(service: SkillReviewService, skillId: string, runId: string): Run {
  const run = service.getRun(runId)
  if (!run) throw notFound('Unknown review run: ' + runId)
  if (run.playbookId !== SKILL_REVIEW_PLAYBOOK_ID) throw badRequest('Run is not a skill review run.')
  if (skillIdFromReviewRequest(run.request) !== skillId) throw badRequest('Review run does not belong to this skill.')
  return run
}

/** Start a skill review run through the teamlead pipeline. */
export async function startSkillReview(service: SkillReviewService, rawInput: SkillReviewStartRequest): Promise<SkillReviewStartResponse> {
  const input = asRecord(rawInput) as unknown as SkillReviewStartRequest
  const skill = requireSkill(service, readSkillId(asRecord(rawInput)))
  const mode = input.mode === 'demo' ? 'demo' : 'live'
  const lang = input.lang === 'en' ? 'en' : 'ru'
  const request = skillReviewRequest(skill, lang)
  const created = await service.createRun({
    request,
    playbookId: SKILL_REVIEW_PLAYBOOK_ID,
    mode,
    overrides: {
      roleIds: ['teamlead', 'reviewer'],
      expertRoleId: 'teamlead',
    },
  })
  if (created.run.playbookId !== SKILL_REVIEW_PLAYBOOK_ID) throw badRequest('Host did not start a skill_review run.')
  return { run: created.run, state: created.state }
}

async function approveReviewedSkill(service: SkillReviewService, skill: SkillRecord, runId: string): Promise<SkillReviewDecisionResponse> {
  const run = reviewRunFor(service, skill.id, runId)
  if (run.status !== 'completed') throw conflict('Skill review is not completed yet; wait for the teamlead pipeline or delete the skill.')
  if (run.finalReviewRecord?.verdict !== 'pass') throw conflict('Skill review did not pass the final gate; the teamlead verdict is not final.')
  const { report } = skillReviewReportFromRun(run)
  if (!report) throw badRequest('Teamlead did not return a structured verdict; rerun the analysis or delete the skill.')
  if (report.verdict === 'reject') throw conflict('Teamlead recommends rejecting this skill; agree by deleting it instead.')
  const result = await service.approveSkill(skill.id)
  return { action: 'approve', skillId: skill.id, state: result.state }
}

/** Owner decision after review: approve (promote out of quarantine) or delete. */
export async function decideSkillReview(service: SkillReviewService, rawInput: SkillReviewDecisionRequest): Promise<SkillReviewDecisionResponse> {
  const record = asRecord(rawInput)
  const action = record['action']
  if (action !== 'approve' && action !== 'delete') throw badRequest('action must be approve or delete.')
  const skill = requireSkill(service, readSkillId(record))
  const runId = readRunId(record)
  if (action === 'delete') {
    if (runId !== undefined) reviewRunFor(service, skill.id, runId)
    const result = await service.deleteSkill(skill.id)
    return { action: 'delete', skillId: skill.id, state: result.state }
  }
  if (runId === undefined) throw badRequest('runId is required to approve a skill review.')
  return approveReviewedSkill(service, skill, runId)
}
