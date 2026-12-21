/** Shared seed builder for the role-separated pipeline playbooks (coding/fullstack/bugfix/design). */
import { ROLE_COMPETENCIES } from './competencies.ts'
import { GIT_DELIVERY_CRITERION } from './git-obligation.ts'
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
  'CRITICAL: prose statements like "two follow-up tasks are added" create NO tasks. You MUST append the fenced JSON block above (or explicitly state that no follow-ups are needed). The review gate rejects lead artifacts that declare follow-ups in prose without a valid followUpTasks block, and the final gate will fail if promised follow-ups were never executed.',
].join('\n')

export const FOLLOW_UP_REQUESTS_CONTRACT = [
  'Follow-up requests (all expert roles, optional): if you find a real gap that needs another role/agent, append ONE fenced json block to your artifact:',
  '```json',
  '{"followUpRequests":[{"kind":"fix","title":"Short actionable title","description":"What to do and what NOT to do","reason":"Evidence/why it is needed","targetRoleId":"backend-dev","scope":"server/","dependsOn":["tests"],"acceptanceCriteria":["Testable criterion"]}]}',
  '```',
  'Jev decides for each request whether to create it or skip it and which owner (role:stage) gets it; heuristic fallback applies when Jev is unavailable. Allowed kinds: fix, implementation, rootcause, testing, regression, reproduce, architecture, analysis. Use testing/regression when QA coverage or verification is missing after a change (an open QA task already covers it and the request is skipped; after QA ran, a new request becomes regression); use fix with targetRoleId/scope for a defect found in QA (the owning developer fixes it); use architecture/analysis when a design decision is needed. Rules: max 4 requests per artifact; finish what you can inside your own task/scope first; title + description are required; dependsOn is optional (default: this task; list existing task keys only); scope is a relative hint inside the workspace; acceptanceCriteria are optional (defaults generated); do not request planning/lead_review/review tasks or work outside the target role competence. New tasks are added to the backlog, reviewed normally, and must finish before lead-review/final.',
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
  const expert = spec.roleId !== 'teamlead'
  const followUp = 'Out-of-scope gaps or cross-role needs are filed as followUpRequests (Jev routes create/skip and owner) or explicitly reported; no work is taken outside the role competence.'
  return {
    key: spec.key,
    title: spec.title,
    description: expert ? spec.description + '\n\n' + FOLLOW_UP_REQUESTS_CONTRACT : spec.description,
    roleId: spec.roleId,
    stage: spec.stage,
    dependsOnKeys: [...(spec.dependsOn ?? [])],
    skillIds: [...new Set(spec.skills)],
    acceptanceCriteria: [...spec.acceptance, ...(expert ? [followUp] : []), GIT_DELIVERY_CRITERION],
    writeScopes: [...spec.writeScopes],
    review,
    ...(spec.producesCode === true ? { producesCode: true } : {}),
    ...(spec.requireDiff === true ? { verification: { commands: [], requireDiff: true } } : {}),
  }
}
