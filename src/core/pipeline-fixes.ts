/** Role-separated bugfix and design pipelines: teamlead plans → QA/analyst → architect → developers/QA → lead review. */
import type { TaskSeed } from './types.ts'
import {
  ANALYSIS_SCOPES, ARCHITECTURE_SCOPES, BACKEND_TASK_SCOPES, FOLLOW_UP_CONTRACT, FRONTEND_TASK_SCOPES, LEAD_REVIEW_SCOPES,
  PLAN_SCOPES, TEST_TASK_SCOPES, pipelineSeed,
} from './pipeline-common.ts'
import type { PipelineInput } from './pipeline-coding.ts'

const PLAN_REVIEW = ['review-core']
const ARCH_REVIEW = ['review-core', 'web-design-review', 'review-architecture', 'algorithmic-complexity', 'design-patterns']
const CODE_REVIEW = ['review-core', 'review-code', 'clean-code', 'clean-readability', 'dry-kiss-solid-yagni', 'tdd', 'review-tests', 'algorithmic-complexity', 'design-patterns']
const FRONTEND_REVIEW = ['review-core', 'web-design-review', 'review-code', 'clean-code', 'clean-readability', 'dry-kiss-solid-yagni', 'tdd', 'review-tests', 'algorithmic-complexity', 'frontend-algorithms', 'design-patterns']
const TEST_REVIEW = ['review-core', 'web-design-review', 'review-tests', 'tdd', 'clean-code', 'clean-readability', 'dry-kiss-solid-yagni', 'algorithmic-complexity', 'frontend-algorithms', 'backend-algorithms']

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
    description: 'Reproduce the defect in the real application flow/context from the report: start/run the application where it is runnable (server/dev server/CLI, HTTP or headless browser/Playwright where available), identify the failing path and record exact reproduction steps, expected vs actual behavior, affected entry points and app-level impact (adjacent flows/callers); for UI defects capture screenshots/measurements (viewport/theme/locale/state) and keyboard/contrast evidence where relevant; automate UI reproduction with Playwright where available (role/label locators, web-first assertions, isolated data/auth, trace/screenshots) and write the failing regression/reproduction test first (TDD: RED before fix). Add a minimal failing reproduction/regression test in the test scope. Do NOT modify production code or fix the defect; hand off reproduction steps and the failing test to the developer.\n\n' + input.ctx,
    dependsOn: ['plan'], skills: input.taskSkillIds, writeScopes: TEST_TASK_SCOPES, reviewSkills: TEST_REVIEW,
    producesCode: true, requireDiff: true,
    acceptance: [
      'The defect is reproduced (or a precise reproduction gap is documented) with expected vs actual behavior and affected paths.',
      'A minimal reproduction/regression test exists in the test scope and fails on the current code (or the reproduction gap explains why not).',
      'TDD/test-design: the failing reproduction test is written first and is deterministic/able to fail; for UI it is automated with Playwright where available (accessible locators, web-first assertions, isolated data/auth, trace/screenshots), not only manual steps.',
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
      'The causal chain from trigger to failure is explained and checked against the code with concrete evidence; for performance/memory defects the algorithmic/data-structure/memory cause and before/after time/space complexity are stated.',
      'Alternative explanations were considered and ruled out or noted; the proposed fix targets the root cause and states its blast radius.',
      'No workspace file was created or modified during this read-only diagnosis.',
    ],
  })
}

function fixSeed(input: PipelineInput, roleId: string): TaskSeed {
  const scopes = roleId === 'frontend-dev' ? FRONTEND_TASK_SCOPES : BACKEND_TASK_SCOPES
  return pipelineSeed({
    key: 'fix', title: 'Developer: implement the minimal fix', roleId, stage: 'fix',
    description: 'Implement the minimal correct fix for the diagnosed root cause inside your layer and write scope, checking impact on the whole application: keep adjacent app behavior/contracts working and report blast radius/regression notes. Apply clean-code (small cohesive functions/modules, explicit boundaries, no dead code/coincidental duplication/lint suppressions), readability (no single-letter/cryptic names, repo indentation/formatting), DRY/KISS/SOLID/YAGNI pragmatically, and TDD (make the failing reproduction pass; keep the regression test; add unit/integration tests for the root cause; deterministic, not over-mocked). For UI fixes, preserve/improve the design direction and design system (tokens, typography, color, composition, states, responsiveness, WCAG 2.2 AA); fix the visual/UX defect, not just the logic, and avoid generic/template regressions. Analyze time/memory complexity of the fix and use the optimal data structure/simplest fitting design pattern (or none); report O(...) and evidence. Do NOT edit tests (QA owns the regression test), do NOT make unrelated changes, do NOT do QA verification, do NOT rewrite the architecture. Hand off changed files, the fix rationale and evidence to QA and lead review.\n\n' + input.ctx,
    dependsOn: ['root-cause'], skills: input.taskSkillIds, writeScopes: scopes, reviewSkills: roleId === 'frontend-dev' ? FRONTEND_REVIEW : CODE_REVIEW,
    producesCode: true, requireDiff: true,
    acceptance: [
      'The root cause is fixed, not just the symptom; the change stays inside the diagnosed blast radius and the layer write scope.',
      'Existing adjacent application behavior/contracts are preserved; app-level impact/blast-radius notes are reported.',
      'The fix is clean-code compliant: root-cause change in the right module/boundary, small cohesive functions within project budgets, no dead code/coincidental duplication/lint suppressions; typecheck/lint/arch pass.',
      'Readability & principles: no single-letter/cryptic variable names, repo indentation/formatting/imports, descriptive tests; DRY/KISS/SOLID/YAGNI pragmatically (no speculative abstractions, coincidental DRY, interface explosion or dead code); no reformat noise.',
      'TDD/regression evidence: the reproduction test fails before the fix and passes after; unit/integration tests cover the root cause and edge cases (deterministic, not over-mocked); RED→GREEN and commands reported.',
      'Algorithmic efficiency & memory: the fix does not introduce hidden O(n^2)/N+1/full scans/repeated render work or unbounded caches/buffers; time/space complexity and any performance/memory evidence (or unverified note) are reported; any pattern chosen is justified from real forces (or none).',
      'Architecture boundaries: when the app uses Module Federation, FSD or BDUI, the fix keeps host/remote and layer/slice/public-API boundaries, BDUI schema/registry/action allowlists and safe fallback intact; no cross-remote/cross-slice internals or unsafe schema/URL/HTML.',
      'For UI fixes: the rendered result follows the design direction/design system and web design guidelines (states, responsive, light/dark, keyboard/WCAG 2.2 AA, localized text); visual evidence is reported.',
      'Change is small-PR sized: ≤5 files and ≤300 changed lines per file; no unrelated refactors/generated files; the host-created PR(s) cover all changed code in this scope.',
      'No test files are edited by the developer (QA adds the regression test) and no unrelated behavior changes are introduced.',
      'Files, commands and evidence are reported; skipped checks are explained.',
    ],
  })
}

function regressionSeed(input: PipelineInput): TaskSeed {
  return pipelineSeed({
    key: 'regression', title: 'QA: regression test and verification', roleId: 'tester', stage: 'regression',
    description: 'Add the regression test for the reproduced defect (it must fail without the fix and pass with it), run the reproduction AND broader application-level checks — existing test suite/build/typecheck, adjacent flows, real app flow (start server/CLI/headless browser where available) and blast-radius checks — inspect the diff for unintended changes, and confirm the original expected behavior and that the rest of the app still works; for UI fixes verify the rendered result (desktop/mobile, light/dark, key states, keyboard/WCAG 2.2 AA, long/localized text) with screenshots/measurements and Playwright automation where available (accessible locators, web-first assertions, isolated data/auth, trace/screenshots on failure). Test quality: deterministic, isolated, able to fail; no arbitrary sleeps/over-mocking; flake investigated at root cause. Do NOT modify production code or fix defects; report failures honestly. Hand off tests and evidence to the teamlead.\n\n' + input.ctx,
    dependsOn: ['fix'], skills: input.taskSkillIds, writeScopes: TEST_TASK_SCOPES, reviewSkills: TEST_REVIEW,
    producesCode: true, requireDiff: true,
    acceptance: [
      'The original reproduction passes, the regression test is present and would fail without the fix.',
      'TDD/test-automation evidence: RED before fix → GREEN after; regression/unit/integration tests are deterministic, isolated and able to fail (no vacuous/skipped tests, no arbitrary sleeps, no over-mocking); UI flows automated with Playwright where available (role/label locators, web-first assertions, isolated data/auth, trace/screenshots on failure) and repeat/parallel runs are stable.',
      'Test code follows readability/formatting rules: descriptive names (no single-letter fixtures), repo indentation/imports, clear arrange/act/assert; DRY-ish fixtures without opaque mega-helpers.',
      'Existing app checks/tests were run (existing suite/build/typecheck or closest available) and adjacent flows exercised; results recorded or unavailability justified.',
      'The application was actually run where runnable (server/CLI/HTTP or headless browser/Playwright) and the regression/real flow exercised; commands/URLs/outputs recorded.',
      'For UI fixes: the rendered UI is verified at desktop/mobile (incl. 320px), light/dark where supported, key states, keyboard-only, WCAG 2.2 AA and long/localized text; screenshots/measurements and design/a11y defects are reported.',
      'When the app uses microfrontends/FSD/BDUI, contract/boundary and real-remote/BDUI fallback tests cover the fix; FSD boundary checks pass; security tests reject raw HTML/JS/unsafe URLs and unauthorized actions.',
      'Complexity/memory impact of the fix is checked where relevant (large inputs, list/render scaling, query/index/N+1, bounded caches/queues) and compared with the stated budget; regressions or unverified claims are reported.',
      'The diff has no unrelated behavior changes or debug leftovers; app-level regressions are reported with evidence.',
      'Small PRs (fix and tests) are verified as a set; QA evidence covers the PR changes and existing app regression/blast radius.',
      'No production code is modified by QA; defects/failures are reported with evidence.',
    ],
  })
}

function leadReviewSeed(input: PipelineInput): TaskSeed {
  return pipelineSeed({
    key: 'lead-review', title: 'Teamlead chain review and handoff', roleId: 'teamlead', stage: 'lead_review',
    description: 'Rely on three sources: inspect the actual fix/test code and diffs in the workspace (not only summaries), read the QA reproduction/regression report/evidence and cross-check it against the code, and map every requirement of the ORIGINAL user report to concrete code + QA evidence — task acceptance criteria alone are not enough. For UI fixes, review the rendered UI/evidence against the design brief/design system/web design guidelines (visual craft/direction, states, responsive/mobile, light/dark, WCAG 2.2 AA, localized text; screenshots/measurements). Review code quality, TDD and test automation (clean-code/tdd/playwright): minimal root-cause fix, boundaries/budgets, no dead code/duplication/suppressions; tests fail without the fix and are deterministic/not over-mocked; Playwright evidence (locators, web-first assertions, isolation, trace/screenshots). Review the complete bugfix chain AND the whole application delivery: plan, QA reproduction, developer root cause and fix, QA regression, and their reviews — including cross-task integration, existing behavior/regression, consistency with the existing app and solution quality in the app. Task-local criteria alone are not enough. Check role boundaries and write scopes (QA did not edit production code; the developer did not edit tests), handoffs, app-level QA evidence and acceptance criteria. Do NOT edit code or tests and do NOT redo QA/developer work. Add follow-up tasks only for real gaps using the contract below; otherwise state explicitly that none are needed and hand off to the final gate.\n\n' + FOLLOW_UP_CONTRACT + '\n\n' + input.ctx,
    dependsOn: ['regression'], skills: input.taskSkillIds, writeScopes: LEAD_REVIEW_SCOPES, reviewSkills: ['review-core', 'review-final', 'web-design-review', 'clean-code', 'clean-readability', 'dry-kiss-solid-yagni', 'tdd', 'algorithmic-complexity', 'design-patterns'],
    acceptance: [
      'Every stage artifact is reviewed against the report/acceptance criteria; role boundaries (QA vs developer) and handoffs are verified.',
      'Whole-application delivery is reviewed: the fix does not regress adjacent flows, app-level checks/evidence are verified and the solution fits the existing app; task-local criteria alone are not accepted.',
      'Small PRs are within limits (≤5 files, ≤300 changed lines per file), reviewed, tested and ready_for_merge (or merged when humanGate is off); the human gate handoff is stated.',
      'The actual fix/test code and diffs were inspected, and the QA report/evidence was read and cross-checked against the code and the original report; code-vs-report mismatches are handled.',
      'Every original user report requirement is traced to inspected code + QA evidence (not only task criteria); missing/contradicted requirements are follow-ups or explicit blockers.',
      'Gaps are covered by valid follow-up tasks (follow-up contract) or the artifact explicitly states that none are needed; follow-ups declared only in prose without the fenced followUpTasks block are a blocking finding.',
      'Expert follow-up requests (followUpRequests) were routed/created or skipped with a reason; every created follow-up task is done before handoff (no open follow-ups remain).',
      'For UI fixes, the rendered UI/evidence is reviewed against the design brief/design system/web design guidelines (visual craft, states, responsive, light/dark, WCAG 2.2 AA, localized text); a generic look or missing visual/a11y evidence is a follow-up or blocker.',
      'Algorithmic efficiency/memory (time/space vs constraints, hidden O(n^2)/N+1/unbounded memory, measurement evidence) and design-pattern fit (real forces, simpler alternative, no ceremony) are audited. Clean-code/TDD/Playwright evidence is reviewed: root-cause fix, boundaries/budgets, no suppressions/dead code; tests fail without the fix and are deterministic (no over-mocking/sleeps/skipped tests); Playwright automation quality (locators/assertions/isolation/trace); missing/degraded evidence is a follow-up or blocker.',
      'Readability & principles: no single-letter/cryptic names, repo indentation/formatting (no reformat noise), DRY/KISS/SOLID/YAGNI pragmatism (no speculative abstractions/interface explosion/coincidental DRY/dead code) are reviewed; missing/degraded quality is a follow-up or blocker.',
      'When applicable, microfrontend/FSD/BDUI boundaries, contracts, versioning, fallbacks, security/permissions and accessibility ownership are audited; missing contract/boundary/security evidence is a follow-up/blocker.',
      'Algorithmic efficiency, memory and pattern fit are audited against the report/constraints: stated complexity matches code and evidence; no hidden O(n^2)/N+1/unbounded memory; pattern choices justified from real forces (or none); missing analysis/evidence is a follow-up or blocker.',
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
      description: 'Extract functional/non-functional requirements, actors, flows, edge cases, constraints, assumptions and testable acceptance criteria for the design IN THE CONTEXT OF THE EXISTING APPLICATION: affected modules/flows, adjacent features, compatibility/constraints and app-level risks. For user-facing UI design, include UX flows: users/jobs, journeys, information architecture/navigation, key states, content/microcopy and usability/accessibility risks. Do NOT design the architecture, write code or tests. Hand off requirements and criteria to the architect and teamlead.\n\n' + input.ctx,
      dependsOn: ['plan'], skills: input.taskSkillIds, writeScopes: ANALYSIS_SCOPES, reviewSkills: ARCH_REVIEW, depth: input.depth,
      acceptance: [
        'Requirements, actors, flows and edge cases are explicit; assumptions/open questions are listed.',
        'Existing application context is covered: affected modules/flows, adjacent features, compatibility/constraints and app-level risks.',
        'Acceptance criteria are testable and traceable to the request; for UI design, UX flows, states and usability/accessibility risks are explicit.',
        'No architecture decisions, code or tests are included.',
      ],
    }),
    pipelineSeed({
      key: 'architecture', title: 'Architecture and contracts (design only)', roleId: 'solution-architect', stage: 'architecture',
      description: 'Design the solution for the EXISTING application: components/boundaries, data flow, interfaces/contracts, error handling, security, trade-offs, rejected alternatives and risks; inspect current modules/contracts/conventions and state integration points, compatibility/migration, blast radius and app-level regression risks. For UI design, include the UX flows, design direction and design-system/token contract: hierarchy/composition, typography/color/spacing, component/state inventory, motion/reduced-motion, responsive breakpoints and WCAG 2.2 AA accessibility — a distinctive, consistent direction, not a generic template. Record decisions so engineers could implement them without guessing. Specify algorithm/data-structure choices and time/space budgets under the constraints (with the simpler alternative rejected), and choose the simplest fitting design pattern from real forces (or none) with memory/caching/streaming limits. Design on paper: bash is for read-only inspection and scoped doc writes only (no python/node/tsx or code execution; use echo $((...)) for arithmetic). Do NOT write product code, scratch source files or tests; do NOT implement or run verification loops. Hand off the design to the teamlead/engineers.\n\n' + input.ctx,
      dependsOn: ['analysis'], skills: input.taskSkillIds, writeScopes: ARCHITECTURE_SCOPES, reviewSkills: ARCH_REVIEW, depth: input.depth,
      acceptance: [
        'Components, boundaries, data flow and interfaces/contracts are specified.',
        'Error handling, security, failure modes and trade-offs/risks are addressed where relevant.',
        'The design fits the existing application architecture/contracts/conventions; integration points, compatibility/blast radius and app-level regression risks are stated.',
        'The design is implementable without guessing and contains no implementation, scratch code or tests.',
        'For UI design: UX flows, design direction/visual craft, design-system/token contract, states, responsive breakpoints, motion and WCAG 2.2 AA accessibility are specified; the direction is distinctive and consistent with the app, not generic.',
        'Algorithmic design is explicit: time/space budgets and data structures/algorithms under constraints, simpler alternative rejected, and design-pattern choices justified from real forces (or none); memory/caching/streaming/backpressure limits stated.',
        'When relevant: microfrontends/Module Federation host/remote contracts and shared singleton/versioning/fallback plan, FSD layer/slice/public-API/import rules, and BDUI schema/registry/action allowlists/capability negotiation/authz/accessibility ownership are specified with a justified simpler alternative.',
        'Implementation/test strategy is specified: component/module boundaries, contracts and seams are testable (TDD-friendly), with unit/integration/E2E split, deterministic fixtures/data/auth and key risks; no untestable god-modules or hidden I/O.',
        'Boundaries apply SOLID pragmatically (SRP/DIP at real seams, small interfaces, substitutable contracts) and YAGNI (no speculative abstractions/options); DRY for shared knowledge/contracts; KISS.',
      ],
    }),
    pipelineSeed({
      key: 'lead-review', title: 'Teamlead design review and handoff', roleId: 'teamlead', stage: 'lead_review',
      description: 'Rely on the actual analysis/architecture docs and evidence (inspect the docs, not only summaries) and map every requirement of the ORIGINAL user request to the analysis/architecture decisions and evidence — task acceptance criteria alone are not enough. Review the analysis and architecture end to end against the request/acceptance criteria AND the whole application context: fit with existing modules/contracts/conventions, integration/compatibility, blast radius, app-level risks and open questions. Do NOT edit the design/code or redo the analyst/architect work. Add follow-up tasks only for real gaps using the contract below; otherwise state explicitly that none are needed and hand off to the final gate.\n\n' + FOLLOW_UP_CONTRACT + '\n\n' + input.ctx,
      dependsOn: ['architecture'], skills: input.taskSkillIds, writeScopes: LEAD_REVIEW_SCOPES, reviewSkills: ['review-core', 'review-final', 'web-design-review', 'algorithmic-complexity', 'design-patterns'], depth: input.depth,
      acceptance: [
        'Analysis and architecture are reviewed against the request/acceptance criteria; role boundaries and handoffs are verified.',
        'Whole-application fit is reviewed: existing modules/contracts/conventions, integration/compatibility and app-level risks are covered.',
        'Every original user request requirement is traced to the actual analysis/architecture docs and evidence (not only task criteria); gaps are follow-ups or explicit blockers.',
        'Gaps are covered by valid follow-up tasks (follow-up contract) or the artifact explicitly states that none are needed.',
        'For UI design, visual craft/design direction (not generic), UX flows, design-system/tokens, states, responsive/mobile, accessibility WCAG 2.2 AA and evidence are reviewed; gaps are follow-ups or blockers.',
        'No design/code is authored by the teamlead; final-gate readiness and open questions are stated.',
      ],
    }),
  ]
}
