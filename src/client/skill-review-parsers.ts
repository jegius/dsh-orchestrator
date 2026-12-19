/** Response parsers for the skill review endpoints (browser transport). */
import type { Run } from '../core/types.ts'
import type {
  SkillReviewDecisionResponse,
  SkillReviewStartResponse,
} from '../core/skill-review.ts'
import { asRecord, invalidResponse, requireEntity, requireState } from './api-parsers.ts'

export function parseSkillReviewStartResponse(value: unknown): SkillReviewStartResponse {
  const record = asRecord(value, 'skill review start response')
  const state = requireState(record['state'], 'skill review start response.state')
  requireEntity(record['run'], 'skill review start response.run')
  return { run: record['run'] as Run, state }
}

export function parseSkillReviewDecisionResponse(value: unknown): SkillReviewDecisionResponse {
  const record = asRecord(value, 'skill review decision response')
  const state = requireState(record['state'], 'skill review decision response.state')
  const action = record['action']
  if (action !== 'approve' && action !== 'delete') throw invalidResponse('skill review decision response.action')
  if (typeof record['skillId'] !== 'string') throw invalidResponse('skill review decision response.skillId')
  return { action, skillId: record['skillId'], state }
}
