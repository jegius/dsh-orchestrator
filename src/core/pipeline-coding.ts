/** Role-separated coding and full-stack pipelines: teamlead → analyst → architect → backend/frontend → QA → lead review. */
import type { ReviewDepth, TaskSeed } from './types.ts'
import {
  ANALYSIS_SCOPES, ARCHITECTURE_SCOPES, BACKEND_TASK_SCOPES, FOLLOW_UP_CONTRACT, FRONTEND_TASK_SCOPES, LEAD_REVIEW_SCOPES,
  PLAN_SCOPES, TEST_TASK_SCOPES, pipelineSeed,
} from './pipeline-common.ts'

export interface PipelineInput {
  ctx: string
  taskSkillIds: readonly string[]
  dev: { frontend: boolean; backend: boolean; single: string }
  depth: ReviewDepth
}

const PLAN_REVIEW = ['review-core']
const ARCH_REVIEW = ['review-core', 'web-design-review', 'review-architecture', 'algorithmic-complexity', 'design-patterns']
const CODE_REVIEW = ['review-core', 'review-code', 'clean-code', 'clean-readability', 'dry-kiss-solid-yagni', 'tdd', 'review-tests', 'algorithmic-complexity', 'design-patterns']
const FRONTEND_REVIEW = ['review-core', 'web-design-review', 'review-code', 'clean-code', 'clean-readability', 'dry-kiss-solid-yagni', 'tdd', 'review-tests', 'algorithmic-complexity', 'frontend-algorithms', 'design-patterns']
const TEST_REVIEW = ['review-core', 'web-design-review', 'review-tests', 'tdd', 'clean-code', 'clean-readability', 'dry-kiss-solid-yagni', 'algorithmic-complexity', 'frontend-algorithms', 'backend-algorithms']

function planSeed(input: PipelineInput, description: string): TaskSeed {
  return pipelineSeed({
    key: 'plan', title: 'Decompose and distribute the work', roleId: 'teamlead', stage: 'planning',
    description: description + '\n\n' + FOLLOW_UP_CONTRACT + '\n\n' + input.ctx,
    skills: input.taskSkillIds, writeScopes: PLAN_SCOPES, reviewSkills: PLAN_REVIEW,
    acceptance: [
      'The plan decomposes the request into a verifiable task graph with explicit owners, dependencies, write scopes and acceptance criteria inside each role competence.',
      'Every task is assigned to the right archetype (analyst → analysis, architect → architecture, backend/frontend → their layer, tester → tests/verification); no specialist is asked to do another role\'s work.',
      'Handoffs between stages are explicit; follow-up tasks are added only for real gaps and pass the follow-up contract (or no follow-ups are needed).',
      'The plan covers the WHOLE application: existing-app impact, integration, regression and app-level QA checks (not only the new diff).',
      'No code, tests, architecture or analysis is produced by the teamlead in this task.',
    ],
  })
}

function analysisSeed(input: PipelineInput, dependsOn: readonly string[]): TaskSeed {
  return pipelineSeed({
    key: 'analysis', title: 'System analysis: requirements, flows, edge cases', roleId: 'system-analyst', stage: 'analysis',
    description: 'Perform system analysis of the request for the whole chain AND in the context of the existing application: actors, end-to-end flows, affected/adjacent features, compatibility/constraints, functional/non-functional requirements, edge cases, assumptions, app-level risks and testable acceptance criteria. For user-facing changes, cover UX flows: users and jobs, journeys, information architecture/navigation, key states, content/microcopy and usability/accessibility risks. Do NOT design the architecture, write code or tests, or run implementation checks. Hand off requirements and criteria to the architect, developers, QA and teamlead.\n\n' + input.ctx,
    dependsOn, skills: input.taskSkillIds, writeScopes: ANALYSIS_SCOPES, reviewSkills: ARCH_REVIEW, depth: input.depth,
    acceptance: [
      'Actors, flows, requirements, constraints, edge cases and assumptions are explicit; open questions are listed instead of hidden.',
      'Acceptance criteria are testable and traceable to the request for every downstream layer; for user-facing changes UX flows, states and usability/accessibility risks are explicit.',
      'Analysis covers the existing application context: affected/adjacent flows, compatibility/constraints and app-level risks are explicit.',
      'Non-functional constraints are explicit: data volumes, throughput/request rate, latency and memory budgets, worst-case inputs and scaling expectations.',
      'No architecture decisions, code or tests are included; the analysis is a handoff for the architect and QA.',
    ],
  })
}

function architectureSeed(input: PipelineInput, dependsOn: readonly string[]): TaskSeed {
  return pipelineSeed({
    key: 'architecture', title: 'Architecture and contracts (design only)', roleId: 'solution-architect', stage: 'architecture',
    description: 'Design the solution from the system analysis AND for the existing application: components/boundaries, interfaces/contracts, data flow, error handling, security, trade-offs, rejected alternatives and risks; inspect current modules/contracts/conventions and state integration points, compatibility/migration, blast radius and app-level regression risks. For UI changes, include a design direction and UI/UX contract: UX flows, hierarchy/composition, typography/color/spacing tokens, component/state inventory, motion/reduced-motion, responsive breakpoints and WCAG 2.2 AA accessibility, so frontend can build a distinctive, consistent interface without guessing. Make it implementable by backend/frontend engineers without guessing. Specify algorithmic time/memory budgets and the data structures/algorithms implementers must use under the stated constraints (with the simpler alternative rejected), and choose the simplest fitting design pattern from the real forces (or explicitly no pattern) with caching/streaming/backpressure/queue bounds and memory limits. Design on paper: bash is for read-only inspection and scoped doc writes only (no python/node/tsx or code execution; use echo $((...)) for arithmetic). Do NOT write product code, scratch source files, tests or algorithms; do NOT implement or run verification loops — this stage delivers the design only and hands off to teamlead/developers/QA.\n\n' + input.ctx,
    dependsOn, skills: input.taskSkillIds, writeScopes: ARCHITECTURE_SCOPES, reviewSkills: ARCH_REVIEW, depth: input.depth,
    acceptance: [
      'Components, boundaries, data flow and interfaces/contracts are specified and consistent with the analysis.',
      'Error handling, failure modes, security and trade-offs/risks are addressed where relevant.',
      'The design fits the existing application architecture/contracts/conventions; integration points, compatibility/blast radius and app-level regression risks are stated.',
      'The design is implementable by the backend/frontend roles without guessing; handoff notes name what each implementer and QA must do.',
      'When the change includes UI: UX flows, design direction, design-system/token contract (typography, color, spacing, components/states), motion, responsive breakpoints and WCAG 2.2 AA accessibility are specified; the intended look is distinctive and consistent with the app, not a generic template.',
      'Test strategy and testability are specified: what is unit/integration/E2E, seams/fixtures/deterministic data/auth, critical contracts/risks and observability; the design supports TDD and clean boundaries (no untestable god-modules or hidden I/O).',
      'Boundaries apply SOLID pragmatically (SRP/DIP at real seams, small interfaces, substitutable contracts) and YAGNI (no speculative abstractions/options); DRY for shared knowledge/contracts without coupling unrelated concerns; the simplest design that meets requirements (KISS).',
      'Algorithmic design is explicit: time/space complexity budgets and data structures/algorithms under the stated constraints, the simpler alternative rejected, and design-pattern choices justified from real forces (or explicitly no pattern); memory/caching/streaming/backpressure/queue limits are stated.',
      'When the frontend is multi-team or portal-like: microfrontends with Module Federation are justified (or a single SPA+FSD is chosen) with host/remote boundaries, exposes/remotes/shared singleton/versioning, routing/auth/design-system/fallback/security and independent-deploy plan; FSD layers/slices/public APIs/import enforcement and backend/BFF module mapping are specified; for BDUI/BFF, schema versioning, component/action allowlists, capability negotiation, authz/idempotency, data aggregation and client-owned accessibility are specified.',
      'NO production code, scratch source files, tests or implementation/verification work were performed at this stage.',
    ],
  })
}

function backendSeed(input: PipelineInput, dependsOn: readonly string[]): TaskSeed {
  return pipelineSeed({
    key: 'impl-backend', title: 'Implement backend layer', roleId: 'backend-dev', stage: 'implementation',
    description: 'Implement the backend/API/domain/data part of the architecture contract in your backend write scope, in the context of the whole application: inspect surrounding modules/contracts/conventions, keep adjacent app flows working and report blast radius/regression notes. Apply clean-code and TDD: test-first/Red-Green-Refactor (or failing regression test first for fixes), small cohesive modules/functions with explicit contracts and boundaries, no dead code/coincidental duplication/lint suppressions; readability: no single-letter/cryptic variable names, repo indentation/formatting; DRY/KISS/SOLID/YAGNI pragmatically; verify with deterministic unit/integration/contract tests using temp DB/transactions and faked external boundaries (no real third-party network/sleeps). Analyze algorithmic time/memory complexity under the stated constraints and choose optimal data structures/algorithms (indexes, no N+1/full scans/hidden O(n^2), bounded caches/queues/concurrency, streaming/backpressure); report time O(...), space O(...) and benchmark/query-plan evidence; choose design patterns from real forces (or none), no speculative ceremony. Do NOT write tests (QA owns tests), do NOT edit frontend/client files, do NOT redesign the architecture, do NOT do QA verification. Hand off changed files, contract notes and evidence to QA and lead review.\n\n' + input.ctx,
    dependsOn, skills: input.taskSkillIds, writeScopes: BACKEND_TASK_SCOPES, reviewSkills: CODE_REVIEW, depth: input.depth,
    producesCode: true, requireDiff: true,
    acceptance: [
      'API/domain/data behavior matches the agreed architecture contract and acceptance criteria.',
      'Validation, error paths, edge cases and security-relevant concerns are handled in the backend scope.',
      'Existing adjacent backend/shared behavior and contracts are preserved; app-level impact/blast-radius notes are reported.',
      'Code follows clean-code: small cohesive modules/functions within project budgets (<=300-line file, <=80-line/<=25-statement/<=4-param/complexity<=10 functions), explicit contracts/boundaries, no dead code/coincidental duplication/lint suppressions; typecheck/lint/arch pass.',
      'TDD/backend-testing evidence: failing test/regression first (or documented exception), deterministic unit/integration/contract tests covering authz, idempotency/concurrency/error paths where relevant; tests can fail and are not over-mocked; RED→GREEN and commands reported.',
      'Readability & principles: no single-letter/cryptic variable/parameter names, repo indentation/formatting/imports, descriptive test names; DRY for repeated knowledge (not coincidental), KISS, SOLID pragmatically at real seams (SRP/LSP/ISP/DIP, no interface explosion), YAGNI (no speculative options/abstractions/dead code); no reformat noise.',
      'Algorithmic efficiency & memory: time O(...) and space O(...) are stated and justified under the constraints (optimal data structures/algorithms, indexed access, no N+1/full scans/hidden O(n^2), bounded caches/queues/buffers/concurrency, streaming/backpressure where relevant); benchmark/query-plan evidence or an explicit unverified note is reported; design patterns are chosen from real forces (or none) with no speculative ceremony.',
      'Architecture alignment: backend/BFF module and API boundaries match frontend feature/entity slices (no cross-module DB access, public APIs/contracts); when serving BDUI, the versioned schema, component/action allowlists, server-side authorization/idempotency/rate limits, capability/version negotiation, aggregated bounded data (no N+1), safe fallback and client-owned accessibility are implemented and documented.',
      'Change is small-PR sized: ≤5 files and ≤300 changed lines per file; no unrelated refactors/generated files; the host-created PR(s) cover all changed code in this scope.',
      'No frontend/client files and no test files are modified by this task.',
      'Files, commands and evidence are reported; skipped checks are explained.',
    ],
  })
}

function frontendSeed(input: PipelineInput, dependsOn: readonly string[]): TaskSeed {
  return pipelineSeed({
    key: 'impl-frontend', title: 'Implement frontend layer', roleId: 'frontend-dev', stage: 'implementation',
    description: 'Implement the frontend/UI part of the architecture contract in your frontend write scope: components, client state, loading/error/empty states, accessibility, responsiveness. Deliver a distinctive, intentional, high-craft UI aligned with the brief/design direction — clear hierarchy, typography/color/layout via design tokens, coherent spacing/radius/elevation, purposeful motion and reduced-motion, all key states, responsive breakpoints and WCAG 2.2 AA; avoid generic template/AI aesthetics and follow the design-system/web design guidelines. Apply clean-code and TDD: test-first/Red-Green-Refactor (or failing regression test first for fixes), small cohesive components/hooks/pure selectors with explicit boundaries, no dead code/coincidental duplication/lint suppressions; readability: no single-letter/cryptic variable names, repo indentation/formatting; DRY/KISS/SOLID/YAGNI pragmatically; test behaviour through accessible roles/user events and cover loading/empty/error/async/keyboard paths — in the context of the whole application: inspect surrounding modules/contracts/conventions, keep adjacent app flows working and report blast radius/regression notes. Analyze algorithmic time/memory complexity on data and render paths: choose optimal data structures (Map/Set/indexes), avoid nested lookups/recomputation, virtualize/paginate long lists, bound caches and clean up listeners/timers/observers/workers; report time O(...), space O(...) and Profiler/measurement evidence; choose design patterns from real forces (or none). Do NOT write tests (QA owns tests), do NOT edit backend/server/API/domain files, do NOT redesign the architecture, do NOT do QA verification. Hand off changed files and evidence to QA and lead review.\n\n' + input.ctx,
    dependsOn, skills: input.taskSkillIds, writeScopes: FRONTEND_TASK_SCOPES, reviewSkills: FRONTEND_REVIEW, depth: input.depth,
    producesCode: true, requireDiff: true,
    acceptance: [
      'UI behavior matches the architecture contract and acceptance criteria; loading, error, empty and edge states are handled.',
      'UI has a deliberate, distinctive visual direction and hierarchy (not a generic template): typography, color, composition and spacing are expressed through design tokens/components and are consistent with the app.',
      'Every relevant state (loading, empty, error, partial, disabled, submitting, success), responsive breakpoint (320/390/tablet/desktop), light/dark theme where supported, long/localized text and reduced motion is implemented; WCAG 2.2 AA (names, keyboard/focus, contrast, touch targets) is respected.',
      'Accessibility and responsiveness are respected; the frontend stays inside its write scope.',
      'Existing adjacent frontend/shared behavior and contracts are preserved; app-level impact/blast-radius notes are reported.',
      'Code follows clean-code: small cohesive components/hooks/pure selectors within project budgets, explicit boundaries, no dead code/coincidental duplication/lint suppressions; typecheck/lint/arch pass.',
      'TDD/frontend-testing evidence: failing test/regression first (or documented exception); behaviour-focused tests via accessible roles/user events covering states, errors and keyboard; deterministic (no sleeps/real network), tests can fail and are not snapshot-only/over-mocked; RED→GREEN and commands reported.',
      'Readability & principles: no single-letter/cryptic variable/parameter names (incl. test fixtures), repo indentation/formatting/import order, descriptive test names; DRY for repeated knowledge (not coincidental), KISS, SOLID pragmatically at real seams (SRP/LSP/ISP/DIP, no interface explosion), YAGNI (no speculative props/options/abstractions/dead code); no reformat noise.',
      'Architecture boundaries: Module Federation host/remote contracts (public exposes, singleton shared deps, fallback/versioning) and/or Feature-Sliced Design layer/slice/public-API import rules are followed; BDUI schemas are consumed only via an allowlisted registry/action dispatcher with validation, capability negotiation, safe unknown-node fallback and client-owned WCAG 2.2 AA.',
      'Algorithmic & memory efficiency: time O(...) and space O(...) are stated for non-trivial data/render paths under realistic data scale; optimal data structures, no nested lookups/recomputation, virtualization/pagination for long lists, bounded caches and cleanup of listeners/timers/observers/workers; Profiler/measurement evidence or an explicit unverified note; design patterns are chosen from real forces (or none), no speculative abstraction.',
      'Change is small-PR sized: ≤5 files and ≤300 changed lines per file; no unrelated refactors/generated files; the host-created PR(s) cover all changed code in this scope.',
      'No backend/server files and no test files are modified by this task.',
      'Files, commands and evidence are reported; skipped checks are explained.',
    ],
  })
}

function testsSeed(input: PipelineInput, dependsOn: readonly string[], scopeNote: string): TaskSeed {
  return pipelineSeed({
    key: 'tests', title: 'QA: write and run verification tests', roleId: 'tester', stage: 'testing',
    description: 'Own QA for the WHOLE APPLICATION in the context of the change: write and run tests in the test scope for the new behavior — happy path, error paths, edge cases, contract/integration checks and regressions — AND verify the existing application: existing test suite/build/typecheck (or closest available), adjacent flows and regression/blast radius. Do not limit QA to the task diff or task acceptance criteria. Start and run the application where it is runnable (server/dev server/CLI; HTTP requests or headless browser/Playwright where available) and exercise real user/API/E2E flows; put runtime artifacts in test-results/, tmp/ or data/ and stop test servers after use. For UI changes, verify the rendered interface against the design brief/design system/web design guidelines: desktop/mobile (incl. 320px), light/dark where supported, key states, keyboard-only access, WCAG 2.2 AA (names, focus, contrast, touch targets), long/localized text and reduced motion. Use Playwright where available for UI/E2E automation (role/label locators, web-first assertions, isolated data/auth, trace/screenshots on failure) and build a risk/requirement test matrix across unit/integration/E2E; tests must be deterministic and able to fail, with no vacuous/skipped tests or arbitrary sleeps. Record commands/URLs/outputs/screenshots/measurements, and report app-level and design/UX defects honestly. Do NOT modify production code (src/, server/, app/) and do NOT fix defects; the author gets them via review/revision or the teamlead adds a follow-up task. ' + scopeNote + '\n\n' + input.ctx,
    dependsOn, skills: input.taskSkillIds, writeScopes: TEST_TASK_SCOPES, reviewSkills: TEST_REVIEW, depth: input.depth,
    producesCode: true, requireDiff: true,
    acceptance: [
      'Tests cover the happy path, error paths and key edge cases; acceptance criteria are traced to evidence.',
      'Existing application checks were actually run (existing suite/build/typecheck or closest available) and adjacent flows/integration were exercised; commands/outputs recorded or unavailability justified.',
      'The application was actually started/run where runnable and real user/API/E2E flows were exercised (HTTP or headless browser/Playwright); commands/URLs/outputs/screenshots recorded — unit/static tests alone are not app-run evidence.',
      'For UI changes: rendered screens/states were reviewed at desktop and mobile (incl. 320px), light/dark where supported, keyboard-only, WCAG 2.2 AA (names/focus/contrast/touch targets), long/localized text and reduced motion; screenshots/measurements and any design/UX/a11y defects are reported.',
      'App-level defects and regressions are reported with reproduction/evidence; no task-local green while app-level checks are failing or unverified.',
      'Test design follows requirements/risks: unit/integration/E2E at the right levels; tests are deterministic, isolated and able to fail (no vacuous/skipped tests, no arbitrary sleeps, no over-mocking/implementation-detail assertions); flaky tests are investigated, not retried away.',
      'Test code follows readability/formatting rules: descriptive names (no single-letter variables/fixtures), repo indentation/imports, clear arrange/act/assert; fixtures/helpers DRY-ish without opaque mega-helpers or coincidental coupling.',
      'UI/E2E automation uses Playwright where available: role/label locators, web-first assertions, isolated data/auth (storageState/API setup), network/error-state coverage, trace/screenshots on failure, headless/CI-ready; evidence includes test output and artifacts.',
      'The small PRs under test are verified as a set; QA evidence covers the PR changes, existing app regression and adjacent flows.',
      'When the app uses microfrontends/Module Federation, FSD boundaries or BDUI/BFF: contract/golden tests cover remote public APIs and BDUI schemas (valid/invalid, version/capability, unknown/fallback, old-client compatibility), FSD boundary/import enforcement runs in CI, and Playwright E2E covers shell↔remote navigation and BDUI fallback/error paths; security tests reject raw HTML/JS/unsafe URLs and unauthorized actions.',
      'Complexity/memory claims are verified where relevant: large/adversarial inputs, query/index/N+1, long-list/render scaling, bounded caches/queues/buffers and measurements vs the stated time/space budget; missing/regressed complexity is reported and unverified claims are marked unverified (no unbounded stress loops).',
      'No production code is modified by QA — only tests/fixtures and test artifacts in the test scope.',
    ],
  })
}

function leadReviewSeed(input: PipelineInput, dependsOn: readonly string[]): TaskSeed {
  return pipelineSeed({
    key: 'lead-review', title: 'Teamlead chain review and handoff', roleId: 'teamlead', stage: 'lead_review',
    description: 'Review the whole chain AND the whole application delivery end to end: plan, system analysis, architecture, implementation artifacts, QA tests/evidence and their reviews — including cross-task integration, existing behavior/regression, consistency with the existing app and solution quality in the app. Task-local criteria alone are not enough. Rely on three sources: inspect the actual code/diffs in the workspace (not only task summaries), read the tester report/evidence and cross-check it against the code, and map every requirement of the ORIGINAL user request to concrete code + QA evidence — task acceptance criteria alone are not enough. For UI changes, review the actual rendered UI/evidence against the design brief, design system and web design guidelines (visual craft/direction — not generic; states, responsive/mobile, light/dark, accessibility WCAG 2.2 AA, long/localized text; screenshots/measurements). Review code quality, readability, principles, TDD and test automation with clean-code/clean-readability/dry-kiss-solid-yagni/tdd/playwright skills: no single-letter/cryptic names, repo indentation/formatting, DRY/KISS/SOLID/YAGNI pragmatism, code smells/budgets/boundaries, tests that fail without the change and are deterministic (no over-mocking/sleeps/skipped tests), Playwright evidence (locators, web-first assertions, isolation, trace/screenshots). Audit algorithmic complexity/memory (stated time/space vs code and constraints, hidden O(n^2)/N+1/unbounded memory, measurement evidence) and design-pattern fit (real forces, simpler alternative considered, no ceremonial patterns). Check that every task stayed inside its role competence and write scope, that handoffs are complete and acceptance criteria are covered, and that no gaps remain for the final gate. Do NOT edit code or tests and do NOT redo the specialists\' work. If you find a real gap, add follow-up tasks using the contract below; otherwise state explicitly that no follow-ups are needed and hand off to the final gate.\n\n' + FOLLOW_UP_CONTRACT + '\n\n' + input.ctx,
    dependsOn, skills: input.taskSkillIds, writeScopes: LEAD_REVIEW_SCOPES, reviewSkills: ['review-core', 'review-final', 'web-design-review', 'clean-code', 'clean-readability', 'dry-kiss-solid-yagni', 'tdd', 'algorithmic-complexity', 'design-patterns'], depth: input.depth,
    acceptance: [
      'Every stage artifact is reviewed against the request/acceptance criteria; role boundaries and handoffs are verified.',
      'Whole-application delivery is reviewed: cross-task integration, existing behavior/regression, architecture/convention fit and app-level QA evidence; task-local criteria alone are not accepted.',
      'Small PRs are within limits (≤5 files, ≤300 changed lines per file), reviewed, tested and ready_for_merge (or merged when humanGate is off); the human gate handoff is stated.',
      'The actual implementation/test code and diffs were inspected, and the tester report/evidence was read and cross-checked against the code; code-vs-report mismatches are handled.',
      'Every original user request requirement is traced to inspected code + QA evidence (not only task criteria); missing/contradicted requirements are follow-ups or explicit blockers.',
      'Gaps are covered by valid follow-up tasks (follow-up contract) or the artifact explicitly states that none are needed; follow-ups declared only in prose without the fenced followUpTasks block are a blocking finding.',
      'Expert follow-up requests (followUpRequests) were routed/created or skipped with a reason; every created follow-up task is done before handoff (no open follow-ups remain).',
      'Clean-code, TDD and test-automation evidence is reviewed: code smells/budgets/boundaries, tests fail without the change and are deterministic (no over-mocking/sleeps/skipped tests, no vacuous assertions), Playwright E2E quality (locators/assertions/isolation/trace); missing/degraded quality is a follow-up or blocker.',
      'Readability & principles: no single-letter/cryptic names, repo indentation/formatting/imports (no reformat noise), DRY/KISS/SOLID/YAGNI pragmatism (no speculative abstractions/interface explosion/coincidental DRY/dead code) are reviewed; missing/degraded quality is a follow-up or blocker.',      'For UI changes, the rendered UI/evidence is reviewed against the design brief/design system/web design guidelines (visual craft, states, responsive, light/dark, WCAG 2.2 AA, localized text); a generic look or missing visual/a11y evidence is a follow-up or blocker.',
      'When the app uses microfrontends/Module Federation, FSD or BDUI/BFF, their boundaries/contracts/versioning/fallbacks/security/permissions/accessibility ownership and real-remote/contract/E2E evidence are audited; missing boundary, fallback, contract or security evidence is a follow-up/blocker.',
      'Algorithmic efficiency, memory and design-pattern fit are audited against the original constraints: stated time/space complexity matches code and evidence; no hidden O(n^2)/N+1/repeated render work/unbounded caches; pattern choices are justified from real forces (or none); missing analysis/evidence is a follow-up or blocker.',
      'No code/tests/design are authored by the teamlead; final-gate readiness and remaining app-level risks are stated.',
    ],
  })
}

/** coding: plan → system analysis → architecture → backend and/or frontend → QA tests → lead review. */
export function codingSeeds(input: PipelineInput): TaskSeed[] {
  const implKeys: string[] = []
  const impls: TaskSeed[] = []
  if (input.dev.frontend) { implKeys.push('impl-frontend'); impls.push(frontendSeed(input, ['architecture'])) }
  if (input.dev.backend) { implKeys.push('impl-backend'); impls.push(backendSeed(input, ['architecture'])) }
  if (impls.length === 0) { implKeys.push('impl-backend'); impls.push(backendSeed(input, ['architecture'])) }
  return [
    planSeed(input, 'Decompose the coding request and distribute it along the chain: system analysis → architecture → backend/frontend implementation → QA tests → your chain review. Confirm owners, dependencies, write scopes and acceptance criteria; plan whole-app integration/regression/app-level QA checks, not only the new diff; add follow-up tasks only for real gaps. Do not write code, tests or the design yourself.'),
    analysisSeed(input, ['plan']),
    architectureSeed(input, ['analysis']),
    ...impls,
    testsSeed(input, implKeys, 'Run the project checks/tests relevant to the changed layers; do not edit implementation files.'),
    leadReviewSeed(input, ['tests']),
  ]
}

/** fullstack: plan → system analysis → architecture → backend + frontend → QA end-to-end tests → lead review. */
export function fullstackSeeds(input: PipelineInput): TaskSeed[] {
  return [
    planSeed(input, 'Decompose the full-stack feature and distribute it along the chain: system analysis → architecture → backend and frontend implementation → QA end-to-end verification → your chain review. Keep backend/frontend write scopes disjoint; plan whole-app integration/regression/app-level QA checks, not only the new diff; add follow-up tasks only for real gaps. Do not write code, tests or the design yourself.'),
    analysisSeed(input, ['plan']),
    architectureSeed(input, ['analysis']),
    backendSeed(input, ['architecture']),
    frontendSeed(input, ['architecture']),
    testsSeed(input, ['impl-backend', 'impl-frontend'], 'Verify the end-to-end integration: API/UI contract, data flow, error/loading states and regression risk; run both backend and frontend checks where available.'),
    leadReviewSeed(input, ['tests']),
  ]
}
