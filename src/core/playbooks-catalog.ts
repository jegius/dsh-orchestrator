/**
 * Built-in playbook catalogue (pure data). Kept separate from expansion logic
 * so playbooks.ts stays a small planner and new playbooks do not grow it.
 */
import type { FinalReviewPolicy, Playbook, PlaybookId } from './types.ts'

export const CODE_REVIEW_SKILLS = ['review-core', 'review-code', 'review-tests', 'algorithmic-complexity', 'design-patterns']
export const RESEARCH_REVIEW_SKILLS = ['review-core', 'review-research', 'source-verification']
export const ARCH_REVIEW_SKILLS = ['review-core', 'review-architecture', 'algorithmic-complexity', 'design-patterns']
const FINAL_CODE_SKILLS = ['review-core', 'review-final', 'web-design-review', 'review-code', 'clean-code', 'clean-readability', 'dry-kiss-solid-yagni', 'tdd', 'review-tests', 'algorithmic-complexity', 'design-patterns', 'delivery']
const FINAL_ARCH_SKILLS = ['review-core', 'review-architecture', 'web-design-review', 'review-final', 'algorithmic-complexity', 'design-patterns', 'delivery']
const FINAL_RESEARCH_SKILLS = ['review-core', 'review-research', 'source-verification', 'review-final']

function finalPolicy(required: boolean, reviewerRoleId: string, skillIds: string[], maxRevisions = 1): FinalReviewPolicy {
  return { required, reviewerRoleId, skillIds, maxRevisions }
}

const QUICK_ANSWER: Playbook = {
  id: 'quick_answer',
  title: 'Quick answer',
  description: 'One expert answers the request and an independent reviewer verifies completeness and facts before delivery.',
  whenToUse: 'A question, explanation, recommendation or small advisory task that does not change code or require a multi-stage pipeline.',
  stages: ['answer'],
  reviewDepth: 'light',
  finalReview: finalPolicy(false, 'reviewer', ['review-core'], 1),
}

const RESEARCH: Playbook = {
  id: 'research',
  title: 'Research',
  description: 'Researcher investigates a topic and writes a thorough, plain-language explanatory article: every technical term defined at first use, step-by-step explanation with analogies and verified examples, misconceptions and edge cases, a recap, glossary and sources; a researcher-reviewer gate checks definitions, sourcing and examples.',
  whenToUse: 'Requests for a thorough, plain-language explanatory article or deep dive on a technical or factual topic, where clear definitions, canonical sources and verified examples matter more than code changes.',
  stages: ['synthesis'],
  reviewDepth: 'strict',
  finalReview: finalPolicy(true, 'researcher-reviewer', FINAL_RESEARCH_SKILLS, 1),
}

const DESIGN: Playbook = {
  id: 'design',
  title: 'Design',
  description: 'Role-separated design chain: teamlead plan → system analysis → architecture (design only) → teamlead chain review; no implementation is done. Reviewed for completeness and architecture quality.',
  whenToUse: 'Designing a feature or system, writing an ADR/contract, or planning architecture before implementation.',
  stages: ['planning', 'analysis', 'architecture', 'lead_review'],
  reviewDepth: 'standard',
  finalReview: finalPolicy(true, 'teamlead', FINAL_ARCH_SKILLS, 1),
}

const BUGFIX: Playbook = {
  id: 'bugfix',
  title: 'Bug fix',
  description: 'Role-separated bugfix chain: teamlead plan → QA reproduce → developer root-cause (read-only) and fix → QA regression test/verification → teamlead chain review; QA owns tests, the developer owns production code.',
  whenToUse: 'A defect, crash, regression or broken behavior that must be fixed in code.',
  stages: ['planning', 'reproduce', 'rootcause', 'fix', 'regression', 'lead_review'],
  reviewDepth: 'strict',
  finalReview: finalPolicy(true, 'teamlead', FINAL_CODE_SKILLS, 1),
}

const CODING: Playbook = {
  id: 'coding',
  title: 'Coding',
  description: 'Role-separated coding chain: teamlead plan → system analysis → architecture (design only) → backend/frontend implementation in their own scope → QA tests → teamlead chain review → final gate.',
  whenToUse: 'Implementing a feature or change in one layer (frontend, backend, library or CLI), or refactoring code.',
  stages: ['planning', 'analysis', 'architecture', 'implementation', 'testing', 'lead_review'],
  reviewDepth: 'strict',
  finalReview: finalPolicy(true, 'teamlead', FINAL_CODE_SKILLS, 1),
}

const FULLSTACK: Playbook = {
  id: 'fullstack',
  title: 'Full-stack feature',
  description: 'Role-separated full-stack chain: teamlead plan → system analysis → architecture → backend and frontend implementation in their own scopes → QA end-to-end tests/integration verification → teamlead chain review → final gate.',
  whenToUse: 'A feature spanning UI and API/server/data layers, especially when integration risk is real.',
  stages: ['planning', 'analysis', 'architecture', 'implementation', 'testing', 'lead_review'],
  reviewDepth: 'strict',
  finalReview: finalPolicy(true, 'teamlead', FINAL_CODE_SKILLS, 1),
}

const REVIEW_ONLY: Playbook = {
  id: 'review_only',
  title: 'Review only',
  description: 'Independent review of an existing artifact, code or answer; the review itself is checked by the team lead.',
  whenToUse: 'Auditing or reviewing work that already exists, without implementing changes.',
  stages: ['review'],
  reviewDepth: 'strict',
  finalReview: finalPolicy(false, 'teamlead', ['review-core', 'review-final'], 1),
}

const SKILL_REVIEW_FINAL_SKILLS = ['review-core', 'review-final', 'delivery']

const SKILL_REVIEW: Playbook = {
  id: 'skill_review',
  title: 'Skill review',
  description: 'Team Lead evaluates a skill (prompt injection, safety, usefulness, clarity), an independent reviewer verifies the verdict and recommendations, and the final gate checks the review itself.',
  whenToUse: 'Analyzing a user/imported or quarantined skill before trusting it or promoting it out of quarantine. Usually started from the Skills tab.',
  stages: ['skill_review'],
  reviewDepth: 'strict',
  finalReview: finalPolicy(true, 'teamlead', SKILL_REVIEW_FINAL_SKILLS, 1),
}

const ROLE_DESIGN_FINAL_SKILLS = ['review-core', 'review-final', 'delivery']

const ROLE_DESIGN: Playbook = {
  id: 'role_design',
  title: 'Role design',
  description: 'Team Lead designs a new team-member archetype (skills, models, competencies), an independent reviewer verifies it against the request and available catalogues, and the final gate checks the review.',
  whenToUse: 'Adding a new team member through the Team tab when the owner describes the role and lets the Team Lead pick skills, models and competencies. Usually started from the Team tab.',
  stages: ['role_design'],
  reviewDepth: 'strict',
  finalReview: finalPolicy(true, 'teamlead', ROLE_DESIGN_FINAL_SKILLS, 1),
}

const TOOL_PR: Playbook = {
  id: 'tool_pr',
  title: 'Tool PR (human-gated)',
  description: 'Team Lead designs a new orchestrator tool (DSH defineTool module + test + docs), an independent reviewer verifies safety and tests, and the final gate checks the review. The host opens a pull request; a human must review and merge it.',
  whenToUse: 'Adding a missing model-facing orchestrator tool to the plugin repository through a human-gated PR. Usually selected explicitly in New Run with a description of the needed tool.',
  stages: ['tool_pr'],
  reviewDepth: 'strict',
  finalReview: finalPolicy(true, 'teamlead', ['review-core', 'review-final', 'delivery'], 1),
}

export const BUILTIN_PLAYBOOKS: Playbook[] = [QUICK_ANSWER, RESEARCH, DESIGN, BUGFIX, CODING, FULLSTACK, REVIEW_ONLY, SKILL_REVIEW, ROLE_DESIGN, TOOL_PR]
export const PLAYBOOK_IDS: PlaybookId[] = BUILTIN_PLAYBOOKS.map(playbook => playbook.id)

export function getPlaybook(id: string, playbooks: readonly Playbook[] = BUILTIN_PLAYBOOKS): Playbook | undefined {
  return playbooks.find(playbook => playbook.id === id)
}
