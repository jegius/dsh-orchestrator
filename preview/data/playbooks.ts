/**
 * Preview playbook catalog and lookup helpers.
 */
import type { Playbook, PlaybookSummary } from '../../src/core/types.ts'
import { REVIEWER_ID } from './shared.ts'

const FULLSTACK_PLAYBOOK: Playbook = { id: 'fullstack', title: 'Fullstack feature', description: 'End-to-end feature across API, UI, and integration with strict review.', whenToUse: 'The request touches both frontend and backend behaviour.', stages: ['analysis', 'architecture', 'plan', 'implementation', 'integration', 'qa', 'final'], reviewDepth: 'strict', finalReview: { required: true, reviewerRoleId: REVIEWER_ID, skillIds: ['review-core', 'review-final'] } }

export const PLAYBOOKS: Playbook[] = [
  FULLSTACK_PLAYBOOK,
  { id: 'coding', title: 'Coding task', description: 'Scoped implementation with tests, code review, and a final gate.', whenToUse: 'A code change confined to one layer or a small set of files.', stages: ['plan', 'implementation', 'tests', 'final'], reviewDepth: 'strict', finalReview: { required: true, reviewerRoleId: REVIEWER_ID, skillIds: ['review-core', 'review-final'] } },
  { id: 'bugfix', title: 'Bugfix', description: 'Reproduce, find the root cause, fix, and prove with a regression test.', whenToUse: 'A defect, crash, or regression with a reproducible symptom.', stages: ['reproduce', 'root-cause', 'fix', 'regression', 'final'], reviewDepth: 'strict', finalReview: { required: true, reviewerRoleId: REVIEWER_ID, skillIds: ['review-core', 'review-final'] } },
  { id: 'research', title: 'Research', description: 'Scope, source-backed research, synthesis, and a fact-checked final gate.', whenToUse: 'A question that needs external facts or a comparison.', stages: ['scope', 'research', 'synthesis', 'final'], reviewDepth: 'standard', finalReview: { required: true, reviewerRoleId: REVIEWER_ID, skillIds: ['review-core', 'review-research', 'review-final'] } },
  { id: 'design', title: 'Design', description: 'Analysis, architecture, review, and a lead review without implementation.', whenToUse: 'Design a feature or system before writing code.', stages: ['analysis', 'architecture', 'review', 'final'], reviewDepth: 'standard', finalReview: { required: true, reviewerRoleId: REVIEWER_ID, skillIds: ['review-core', 'review-architecture', 'review-final'] } },
  { id: 'quick_answer', title: 'Quick answer', description: 'A single expert answer with a light review gate.', whenToUse: 'A simple question, explanation, or recommendation.', stages: ['answer', 'final'], reviewDepth: 'light', finalReview: { required: true, reviewerRoleId: REVIEWER_ID, skillIds: ['review-core', 'review-final'] } },
  { id: 'review_only', title: 'Review only', description: 'Independent review of an existing artifact with a final gate.', whenToUse: 'Audit or review work that already exists.', stages: ['review', 'final'], reviewDepth: 'strict', finalReview: { required: true, reviewerRoleId: REVIEWER_ID, skillIds: ['review-core', 'review-final'] } },
]

export function summarizePlaybooks(): PlaybookSummary[] {
  return PLAYBOOKS.map(playbook => ({
    id: playbook.id,
    title: playbook.title,
    description: playbook.description,
    whenToUse: playbook.whenToUse,
    stages: [...playbook.stages],
    reviewDepth: playbook.reviewDepth,
    finalReviewRequired: playbook.finalReview.required,
  }))
}


export function getPlaybook(id: string): Playbook {
  return PLAYBOOKS.find(playbook => playbook.id === id) ?? FULLSTACK_PLAYBOOK
}
