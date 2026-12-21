/** Shared seed builder for the role-separated pipeline playbooks (coding/fullstack/bugfix/design). */
import { ROLE_COMPETENCIES } from './competencies.ts'
import type { ReviewDepth, ReviewPolicy, TaskSeed } from './types.ts'

export const FRONTEND_TASK_SCOPES: readonly string[] = ROLE_COMPETENCIES['frontend-dev']?.domains ?? []
export const BACKEND_TASK_SCOPES: readonly string[] = ROLE_COMPETENCIES['backend-dev']?.domains ?? []
export const TEST_TASK_SCOPES: readonly string[] = ['test/', 'tests/', 'e2e/', 'test-results/']
export const PLAN_SCOPES: readonly string[] = ['docs/plans/', 'notes/']
export const ANALYSIS_SCOPES: readonly string[] = ['docs/analysis/', 'docs/requirements/', 'notes/']
export const ARCHITECTURE_SCOPES: readonly string[] = ['docs/architecture/', 'docs/design/', 'docs/adr/']
export const LEAD_REVIEW_SCOPES: readonly string[] = ['docs/reviews/', 'notes/']

export const FOLLOW_UP_CONTRACT = [
  'Follow-up tasks (teamlead only, optional): if the baseline chain leaves a real gap, add tasks by appending ONE fenced json block to your artifact:',
  '```json',
  '{"followUpTasks":[{"key":"slug-key","title":"Short title","description":"What to do and what NOT to do","roleId":"backend-dev","stage":"implementation","dependsOn":["lead-review"],"writeScopes":["src/backend/"],"acceptanceCriteria":["Testable criterion 1","Testable criterion 2"],"producesCode":true}]}',
  '```',
  'Rules: only real gaps; max 8 tasks; keys are unique slugs; stage must be one of analysis, architecture, implementation, fix, rootcause, testing, regression, reproduce and match the role (analyst→analysis, architect→architecture, backend/frontend→implementation/fix/rootcause, tester→testing/regression/reproduce); dependsOn is required (existing task keys or keys from this block; use ["lead-review"] to run after the lead review); writeScopes must stay inside the role competence and are mandatory when the default is too broad; acceptanceCriteria are required and testable; producesCode=true for code/test tasks.',
  'Do NOT add planning, lead_review or review tasks; do not assign work to a role outside its competence; the validator rejects the whole batch on any error.',
].join('\n')

export interface PipelineSeedSpec {
  key: string
  title: string
  description: string
  roleId: string
  stage: string
  dependsOn?: readonly string[]
  skills: readonly string[]
  acceptance: readonly string[]
  writeScopes: readonly string[]
  reviewSkills: readonly string[]
  reviewerRoleId?: string
  depth?: ReviewDepth
  producesCode?: boolean
  requireDiff?: boolean
}

export function pipelineSeed(spec: PipelineSeedSpec): TaskSeed {
  const review: ReviewPolicy = {
    required: true,
    depth: spec.depth ?? 'strict',
    reviewerRoleId: spec.reviewerRoleId ?? 'reviewer',
    skillIds: [...spec.reviewSkills],
  }
  return {
    key: spec.key,
    title: spec.title,
    description: spec.description,
    roleId: spec.roleId,
    stage: spec.stage,
    dependsOnKeys: [...(spec.dependsOn ?? [])],
    skillIds: [...new Set(spec.skills)],
    acceptanceCriteria: [...spec.acceptance],
    writeScopes: [...spec.writeScopes],
    review,
    ...(spec.producesCode === true ? { producesCode: true } : {}),
    ...(spec.requireDiff === true ? { verification: { commands: [], requireDiff: true } } : {}),
  }
}
