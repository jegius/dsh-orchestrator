/** Seed builders for playbooks extracted from playbooks.ts to keep the planner within its size ratchet. */
import type { ReviewPolicy, TaskSeed } from './types.ts'
import { CODE_REVIEW_SKILLS } from './playbooks-catalog.ts'

function clip(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max - 1) + '…'
}

interface SeedSpec {
  key: string
  title: string
  description: string
  roleId: string
  stage: string
  dependsOn?: string[]
  taskSkills: string[]
  acceptance: string[]
  reviewSkills: string[]
  reviewerRoleId?: string
  maxRevisions?: number
}

function seed(spec: SeedSpec): TaskSeed {
  const review: ReviewPolicy = {
    required: true,
    depth: 'strict',
    reviewerRoleId: spec.reviewerRoleId ?? 'reviewer',
    skillIds: [...spec.reviewSkills],
    ...(spec.maxRevisions !== undefined ? { maxRevisions: spec.maxRevisions } : {}),
  }
  return {
    key: spec.key,
    title: spec.title,
    description: clip(spec.description, 4000),
    roleId: spec.roleId,
    stage: spec.stage,
    dependsOnKeys: [...(spec.dependsOn ?? [])],
    skillIds: [...new Set(spec.taskSkills)],
    acceptanceCriteria: [...spec.acceptance],
    writeScopes: [],
    review,
  }
}

/** review_only: independent review of existing work, checked by the team lead. */
export function reviewOnlySeeds(ctx: string, taskSkillIds: readonly string[]): TaskSeed[] {
  return [
    seed({
      key: 'review',
      title: 'Independent review',
      description: 'Review the supplied artifact/request against the stated criteria. Inspect the actual artifact, verify facts and claims, run or inspect checks where possible and report findings with evidence. Do not rewrite the artifact; return a verdict with actionable findings.\n\n' + ctx,
      roleId: 'reviewer',
      stage: 'review',
      taskSkills: [...new Set([...taskSkillIds, ...CODE_REVIEW_SKILLS])],
      acceptance: [
        'Every acceptance criterion is explicitly checked with evidence.',
        'Findings include severity, concrete evidence and required fixes where applicable.',
        'The verdict follows from the findings; no unverified claim is treated as passed.',
      ],
      reviewSkills: ['review-core', 'review-code', 'review-tests', 'review-final'],
      reviewerRoleId: 'teamlead',
      maxRevisions: 1,
    }),
  ]
}

/** role_design    ),
  ]
}

/** role_design: teamlead designs a new team-member archetype; reviewer verifies it; final gate checks it. */
export function roleDesignSeeds(): TaskSeed[] {
  const reviewSkills = ['review-core', 'review-final', 'delivery']
  return [
    seed({
      key: 'analyze',
      title: 'Design a new team-member archetype',
      description: 'Act as the Team Lead and design ONE new team-member archetype for the owner request. Select only available skills and models from the request, cover the required competencies, and write a focused system prompt. Return ONLY the JSON role draft exactly as requested (title, description, systemPrompt, kind, canReview, competencies, skillIds, reviewSkillIds, model, fallbackModel, accent).',
      roleId: 'teamlead',
      stage: 'role_design',
      taskSkills: ['planning', 'review-core', 'delivery'],
      acceptance: [
        'The response is a single valid JSON role draft with all required keys.',
        'Title, description, competencies and systemPrompt address the owner request without duplicating an existing archetype.',
        'Every selected skill and model exists in the provided lists; no quarantined skill or invented model is used.',
        'Competencies are concrete and testable; systemPrompt states the quality bar and boundaries.',
      ],
      reviewSkills,
      reviewerRoleId: 'reviewer',
    }),
    seed({
      key: 'verify',
      title: 'Independently verify the role draft',
      description: 'Independently verify the Team Lead role draft against the owner request, available skills and available models. Check that selected skills/models exist, competencies are covered, the system prompt is safe and useful, and the role does not duplicate an existing archetype. Do not rewrite the draft; return findings and a verdict.',
      roleId: 'reviewer',
      stage: 'role_design',
      dependsOn: ['analyze'],
      taskSkills: ['review-core', 'review-code', 'review-final'],
      acceptance: [
        'Every selected skill exists and is not quarantined; every selected model/provider exists in the catalog.',
        'Competencies are covered by the description, systemPrompt and selected skills.',
        'The draft is safe (no secret exfiltration, no bypassing review) and does not duplicate an existing role.',
        'The verdict follows from the findings; no unverified claim is treated as passed.',
      ],
      reviewSkills: ['review-core', 'review-final', 'delivery'],
      reviewerRoleId: 'teamlead',
      maxRevisions: 1,
    }),
  ]
}
