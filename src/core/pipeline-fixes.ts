/** Role-separated bugfix and design pipelines: teamlead plans → QA/analyst → architect → developers/QA → lead review. */
import type { TaskSeed } from './types.ts'
import {
  ANALYSIS_SCOPES, ARCHITECTURE_SCOPES, BACKEND_TASK_SCOPES, FOLLOW_UP_CONTRACT, FRONTEND_TASK_SCOPES, LEAD_REVIEW_SCOPES,
  PLAN_SCOPES, TEST_TASK_SCOPES, pipelineSeed,
} from './pipeline-common.ts'
import type { PipelineInput } from './pipeline-coding.ts'

const PLAN_REVIEW = ['review-core']
const ARCH_REVIEW = ['review-core', 'review-architecture']
const CODE_REVIEW = ['review-core', 'review-code', 'review-tests']
const TEST_REVIEW = ['review-core', 'review-tests']

function bugfixPlan(input: PipelineInput): TaskSeed {
  return pipelineSeed({
    key: 'plan', title: 'Decompose the bugfix and distribute it', roleId: 'teamlead', stage: 'planning',
    description: 'Decompose the bug report and distribute it along the chain: QA reproduction → backend/frontend root cause → the same developer fixes it → QA adds the regression test and verifies → your chain review. Confirm the affected layer/owner, write scopes and acceptance criteria; add follow-up tasks only for real gaps. Do not debug, write code or tests yourself.\n\n' + FOLLOW_UP_CONTRACT + '\n\n' + input.ctx,
    skills: input.taskSkillIds, writeScopes: PLAN_SCOPES, reviewSkills: PLAN_REVIEW,
    acceptance: [
      'The fix pipeline has explicit owners inside their competence (QA reproduce/regression, developer root-cause/fix), dependencies, write scopes and acceptance criteria.',
      'The affected layer (backend or frontend) is identified; QA owns tests and the developer owns production code only.',
      'The plan covers the WHOLE application: impact/blast radius on adjacent flows, regression and app-level QA checks (not only the reported symptom).',
      'Follow-up tasks are added only for real gaps and pass the follow-up contract (or none are needed); the teamlead does not debug or implement.',
    ],
  })
}

function reproduceSeed(input: PipelineInput): TaskSeed {
  return pipelineSeed({
    key: 'reproduce', title: 'QA: reproduce and characterize the defect', roleId: 'tester', stage: 'reproduce',
    description: 'Reproduce the defect in the real application flow/context from the report: start/run the application where it is runnable (server/dev server/CLI, HTTP or headless browser/Playwright where available), identify the failing path and record exact reproduction steps, expected vs actual behavior, affected entry points and app-level impact (adjacent flows/callers). Add a minimal failing reproduction/regression test in the test scope. Do NOT modify production code or fix the defect; hand off reproduction steps and the failing test to the developer.\n\n' + input.ctx,
    dependsOn: ['plan'], skills: input.taskSkillIds, writeScopes: TEST_TASK_SCOPES, reviewSkills: TEST_REVIEW,
    producesCode: true, requireDiff: true,
    acceptance: [
      'The defect is reproduced (or a precise reproduction gap is documented) with expected vs actual behavior and affected paths.',
      'A minimal reproduction/regression test exists in the test scope and fails on the current code (or the reproduction gap explains why not).',
      'Reproduction reflects the real application flow and impact (not only an isolated unit snippet); app-level impact is recorded.',
      'The application was actually run where runnable and the failing flow exercised (server/CLI/HTTP or headless browser/Playwright); commands/URLs/outputs recorded.',
      'No production code is modified by QA.',
    ],
  })
}

function rootCauseSeed(input: PipelineInput, roleId: string): TaskSeed {
  return pipelineSeed({
    key: 'root-cause', title: 'Developer: diagnose the root cause (read-only)', roleId, stage: 'rootcause',
    description: 'Trace the defect to its root cause in the context of the WHOLE application using the QA reproduction: explain the causal chain, identify the faulty assumption/code path with file/line evidence, inspect callers/shared state/adjacent flows, and list the minimal fix options with risks and app-level blast radius. This stage is READ-ONLY: do NOT create or edit any workspace file and do NOT implement the fix yet. Hand off the diagnosis to the fix stage and QA.\n\n' + input.ctx,
    dependsOn: ['reproduce'], skills: input.taskSkillIds, writeScopes: [], reviewSkills: CODE_REVIEW,
    acceptance: [
      'The causal chain from trigger to failure is explained and checked against the code with concrete evidence.',
      'Alternative explanations were considered and ruled out or noted; the proposed fix targets the root cause and states its blast radius.',
      'No workspace file was created or modified during this read-only diagnosis.',
    ],
  })
}

function fixSeed(input: PipelineInput, roleId: string): TaskSeed {
  const scopes = roleId === 'frontend-dev' ? FRONTEND_TASK_SCOPES : BACKEND_TASK_SCOPES
  return pipelineSeed({
    key: 'fix', title: 'Developer: implement the minimal fix', roleId, stage: 'fix',
    description: 'Implement the minimal correct fix for the diagnosed root cause inside your layer and write scope, checking impact on the whole application: keep adjacent app behavior/contracts working and report blast radius/regression notes. Do NOT edit tests (QA owns the regression test), do NOT make unrelated changes, do NOT do QA verification, do NOT rewrite the architecture. Hand off changed files, the fix rationale and evidence to QA and lead review.\n\n' + input.ctx,
    dependsOn: ['root-cause'], skills: input.taskSkillIds, writeScopes: scopes, reviewSkills: CODE_REVIEW,
    producesCode: true, requireDiff: true,
    acceptance: [
      'The root cause is fixed, not just the symptom; the change stays inside the diagnosed blast radius and the layer write scope.',
      'Existing adjacent application behavior/contracts are preserved; app-level impact/blast-radius notes are reported.',
      'Change is small-PR sized: ≤5 files and ≤300 changed lines per file; no unrelated refactors/generated files; the host-created PR(s) cover all changed code in this scope.',
      'No test files are edited by the developer (QA adds the regression test) and no unrelated behavior changes are introduced.',
      'Files, commands and evidence are reported; skipped checks are explained.',
    ],
  })
}

function regressionSeed(input: PipelineInput): TaskSeed {
  return pipelineSeed({
    key: 'regression', title: 'QA: regression test and verification', roleId: 'tester', stage: 'regression',
    description: 'Add the regression test for the reproduced defect (it must fail without the fix and pass with it), run the reproduction AND broader application-level checks — existing test suite/build/typecheck, adjacent flows, real app flow (start server/CLI/headless browser where available) and blast-radius checks — inspect the diff for unintended changes, and confirm the original expected behavior and that the rest of the app still works. Do NOT modify production code or fix defects; report failures honestly. Hand off tests and evidence to the teamlead.\n\n' + input.ctx,
    dependsOn: ['fix'], skills: input.taskSkillIds, writeScopes: TEST_TASK_SCOPES, reviewSkills: TEST_REVIEW,
    producesCode: true, requireDiff: true,
    acceptance: [
      'The original reproduction passes, the regression test is present and would fail without the fix.',
      'Existing app checks/tests were run (existing suite/build/typecheck or closest available) and adjacent flows exercised; results recorded or unavailability justified.',
      'The application was actually run where runnable (server/CLI/HTTP or headless browser/Playwright) and the regression/real flow exercised; commands/URLs/outputs recorded.',
      'The diff has no unrelated behavior changes or debug leftovers; app-level regressions are reported with evidence.',
      'Small PRs (fix and tests) are verified as a set; QA evidence covers the PR changes and existing app regression/blast radius.',
      'No production code is modified by QA; defects/failures are reported with evidence.',
    ],
  })
}

function leadReviewSeed(input: PipelineInput): TaskSeed {
  return pipelineSeed({
    key: 'lead-review', title: 'Teamlead chain review and handoff', roleId: 'teamlead', stage: 'lead_review',
    description: 'Rely on three sources: inspect the actual fix/test code and diffs in the workspace (not only summaries), read the QA reproduction/regression report/evidence and cross-check it against the code, and map every requirement of the ORIGINAL user report to concrete code + QA evidence — task acceptance criteria alone are not enough. Review the complete bugfix chain AND the whole application delivery: plan, QA reproduction, developer root cause and fix, QA regression, and their reviews — including cross-task integration, existing behavior/regression, consistency with the existing app and solution quality in the app. Task-local criteria alone are not enough. Check role boundaries and write scopes (QA did not edit production code; the developer did not edit tests), handoffs, app-level QA evidence and acceptance criteria. Do NOT edit code or tests and do NOT redo QA/developer work. Add follow-up tasks only for real gaps using the contract below; otherwise state explicitly that none are needed and hand off to the final gate.\n\n' + FOLLOW_UP_CONTRACT + '\n\n' + input.ctx,
    dependsOn: ['regression'], skills: input.taskSkillIds, writeScopes: LEAD_REVIEW_SCOPES, reviewSkills: ['review-core', 'review-final'],
    acceptance: [
      'Every stage artifact is reviewed against the report/acceptance criteria; role boundaries (QA vs developer) and handoffs are verified.',
      'Whole-application delivery is reviewed: the fix does not regress adjacent flows, app-level checks/evidence are verified and the solution fits the existing app; task-local criteria alone are not accepted.',
      'Small PRs are within limits (≤5 files, ≤300 changed lines per file), reviewed, tested and ready_for_merge (or merged when humanGate is off); the human gate handoff is stated.',
      'The actual fix/test code and diffs were inspected, and the QA report/evidence was read and cross-checked against the code and the original report; code-vs-report mismatches are handled.',
      'Every original user report requirement is traced to inspected code + QA evidence (not only task criteria); missing/contradicted requirements are follow-ups or explicit blockers.',
      'Gaps are covered by valid follow-up tasks (follow-up contract) or the artifact explicitly states that none are needed.',
      'No code/tests are authored by the teamlead; final-gate readiness and remaining app-level risks are stated.',
    ],
  })
}

/** bugfix: plan → QA reproduce → developer root-cause (read-only) → developer fix → QA regression → lead review. */
export function bugfixSeeds(input: PipelineInput): TaskSeed[] {
  const roleId = input.dev.single === 'frontend-dev' ? 'frontend-dev' : 'backend-dev'
  return [bugfixPlan(input), reproduceSeed(input), rootCauseSeed(input, roleId), fixSeed(input, roleId), regressionSeed(input), leadReviewSeed(input)]
}

/** design: plan → system analysis → architecture → lead review (no implementation). */
export function designSeeds(input: PipelineInput): TaskSeed[] {
  return [
    pipelineSeed({
      key: 'plan', title: 'Decompose the design request', roleId: 'teamlead', stage: 'planning',
      description: 'Decompose the design request and distribute it: system analysis → architecture → your chain review. Confirm owners, dependencies, write scopes and acceptance criteria; add follow-up tasks only for real gaps. Do not write the analysis or the architecture yourself.\n\n' + FOLLOW_UP_CONTRACT + '\n\n' + input.ctx,
      skills: input.taskSkillIds, writeScopes: PLAN_SCOPES, reviewSkills: PLAN_REVIEW,
      acceptance: [
        'The design work is decomposed with explicit owners, dependencies, write scopes and acceptance criteria inside role competence.',
        'Analysis and architecture are assigned to system-analyst and solution-architect; the teamlead does not design or analyse.',
        'Follow-up tasks are added only for real gaps and pass the follow-up contract (or none are needed).',
        'The plan covers the WHOLE application: affected existing modules/flows, integration, compatibility and app-level risks (not only a greenfield design).',
      ],
    }),
    pipelineSeed({
      key: 'analysis', title: 'System analysis: requirements and constraints', roleId: 'system-analyst', stage: 'analysis',
      description: 'Extract functional/non-functional requirements, actors, flows, edge cases, constraints, assumptions and testable acceptance criteria for the design IN THE CONTEXT OF THE EXISTING APPLICATION: affected modules/flows, adjacent features, compatibility/constraints and app-level risks. Do NOT design the architecture, write code or tests. Hand off requirements and criteria to the architect and teamlead.\n\n' + input.ctx,
      dependsOn: ['plan'], skills: input.taskSkillIds, writeScopes: ANALYSIS_SCOPES, reviewSkills: ARCH_REVIEW, depth: input.depth,
      acceptance: [
        'Requirements, actors, flows and edge cases are explicit; assumptions/open questions are listed.',
        'Existing application context is covered: affected modules/flows, adjacent features, compatibility/constraints and app-level risks.',
        'Acceptance criteria are testable and traceable to the request.',
        'No architecture decisions, code or tests are included.',
      ],
    }),
    pipelineSeed({
      key: 'architecture', title: 'Architecture and contracts (design only)', roleId: 'solution-architect', stage: 'architecture',
      description: 'Design the solution for the EXISTING application: components/boundaries, data flow, interfaces/contracts, error handling, security, trade-offs, rejected alternatives and risks; inspect current modules/contracts/conventions and state integration points, compatibility/migration, blast radius and app-level regression risks. Record decisions so engineers could implement them without guessing. Do NOT write product code, scratch source files or tests; do NOT implement or run verification loops. Hand off the design to the teamlead/engineers.\n\n' + input.ctx,
      dependsOn: ['analysis'], skills: input.taskSkillIds, writeScopes: ARCHITECTURE_SCOPES, reviewSkills: ARCH_REVIEW, depth: input.depth,
      acceptance: [
        'Components, boundaries, data flow and interfaces/contracts are specified.',
        'Error handling, security, failure modes and trade-offs/risks are addressed where relevant.',
        'The design fits the existing application architecture/contracts/conventions; integration points, compatibility/blast radius and app-level regression risks are stated.',
        'The design is implementable without guessing and contains no implementation, scratch code or tests.',
      ],
    }),
    pipelineSeed({
      key: 'lead-review', title: 'Teamlead design review and handoff', roleId: 'teamlead', stage: 'lead_review',
      description: 'Rely on the actual analysis/architecture docs and evidence (inspect the docs, not only summaries) and map every requirement of the ORIGINAL user request to the analysis/architecture decisions and evidence — task acceptance criteria alone are not enough. Review the analysis and architecture end to end against the request/acceptance criteria AND the whole application context: fit with existing modules/contracts/conventions, integration/compatibility, blast radius, app-level risks and open questions. Do NOT edit the design/code or redo the analyst/architect work. Add follow-up tasks only for real gaps using the contract below; otherwise state explicitly that none are needed and hand off to the final gate.\n\n' + FOLLOW_UP_CONTRACT + '\n\n' + input.ctx,
      dependsOn: ['architecture'], skills: input.taskSkillIds, writeScopes: LEAD_REVIEW_SCOPES, reviewSkills: ['review-core', 'review-final'], depth: input.depth,
      acceptance: [
        'Analysis and architecture are reviewed against the request/acceptance criteria; role boundaries and handoffs are verified.',
        'Whole-application fit is reviewed: existing modules/contracts/conventions, integration/compatibility and app-level risks are covered.',
        'Every original user request requirement is traced to the actual analysis/architecture docs and evidence (not only task criteria); gaps are follow-ups or explicit blockers.',
        'Gaps are covered by valid follow-up tasks (follow-up contract) or the artifact explicitly states that none are needed.',
        'No design/code is authored by the teamlead; final-gate readiness and open questions are stated.',
      ],
    }),
  ]
}
