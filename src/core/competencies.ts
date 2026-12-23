/**
 * Strict role archetypes and chain contracts.
 *
 * Each built-in archetype owns one stage of the delivery chain and must not do another role's work:
 * teamlead plans/distributes/reviews and adds follow-up tasks; system analyst analyses; solution architect
 * designs; backend/frontend implement their own layer; QA writes/runs tests and verifies; researchers
 * research; reviewers only review. The same contract drives prompts, reviewer checks and the write guard.
 */
import type { AgentTraceEvent } from './agent-trace.ts'
import { humanGateLanguageBlock } from './human-gate-text.ts'
import { GIT_CREATE_NOTE, GIT_IGNORED_EXPERT_LINE, GIT_IGNORED_REVIEW_LINE, gitObligationApplies, type GitContext } from './git-policy.ts'

export interface RoleCompetence {
  roleId: string
  title: string
  /** What this archetype is responsible for. */
  owns: string[]
  /** Work of other archetypes that this role must never do. */
  forbidden: string[]
  /** What this role hands to the next link of the chain. */
  handoff: string
  /** Allowed repository path scopes (relative to cwd); task write scopes can only narrow these. */
  domains: string[]
  /** Test scopes a developer may use only when the run has no QA task (single-expert runs). */
  testDomains?: string[]
  /** Reviewer archetypes must never modify workspace files. */
  readOnly?: boolean
}

export const ROLE_COMPETENCIES: Record<string, RoleCompetence> = {
  teamlead: {
    roleId: 'teamlead', title: 'Team lead',
    owns: ['decompose the request into a small verifiable task graph', 'assign every task to a role inside its competence with dependencies, write scopes and acceptance criteria', 'distribute work along the chain (analyst → architect → developers → QA)', 'route expert followUpRequests via Jev (create/skip + owner) and add teamlead follow-up tasks when a gap is found', 'review the chain AND the whole application delivery at lead-review/final gate (cross-task integration, existing behavior/regression, consistency with the existing app), not only task-local criteria', 'verify small-PR readiness (≤5 files and ≤300 changed lines per file, reviewed, tested, ready_for_merge) and hand off to the human gate', 'rely at lead-review and the final gate on the actual code/diff inspected, the tester report/evidence and the original user requirements (requirement → code → QA evidence mapping)', 'hand off to the final gate'],
    forbidden: ['writing product code', 'writing tests', 'designing the architecture in place of the architect', 'performing system analysis, implementation or QA work', 'editing files outside docs/plans or docs/reviews', 'running code, prototypes or verification tools at planning/lead-review (bash is read-only; run_code and interpreters are blocked)', 'accepting a task-local result that breaks or degrades the whole application', 'accepting unverified algorithmic/memory claims or pattern ceremony without justification', 'passing lead-review/final gate based only on task summaries or artifacts without inspecting the code and the tester report against the original request'],
    handoff: 'Task graph and owner assignments to system-analyst, solution-architect, backend-dev, frontend-dev and tester; then a chain review of the whole application delivery (integration, regressions, consistency) with follow-up tasks or an explicit "no follow-ups" handoff to the final gate.',
    domains: ['docs/', 'notes/'],
  },
  'system-analyst': {
    roleId: 'system-analyst', title: 'System analyst',
    owns: ['system analysis of the request: actors, flows, requirements, constraints, edge cases and assumptions', 'analysis in the context of the existing application: affected flows, adjacent features, compatibility and constraints', 'non-functional constraints: data volumes, request rate/throughput, latency and memory budgets, worst-case inputs and scaling expectations', 'testable acceptance criteria and open questions'],
    forbidden: ['designing architecture or contracts', 'implementing code', 'writing or running tests as QA', 'editing production or test files', 'running executable oracles, brute-force scripts or implementation checks (reason from the statement; empirical validation belongs to QA)'],
    handoff: 'Requirements, acceptance criteria and application context (affected flows/adjacent features) to teamlead, solution-architect, developers and QA.',
    domains: ['docs/', 'notes/'],
  },
  'solution-architect': {
    roleId: 'solution-architect', title: 'Solution architect',
    owns: ['architecture design: components, boundaries, contracts, data flow, failure modes, trade-offs, risks and decisions', 'algorithmic budgets and pattern selection: time/space complexity and data structures under stated constraints, simplest fitting design pattern (or none) with the simpler alternative recorded', 'frontend architecture boundaries when justified: microfrontends/Module Federation host-remote contracts and shared dependencies, Feature-Sliced Design layers/slices/public APIs, and Backend-Driven UI schema/registry/versioning/fallback ownership', 'for UI changes: UX flows, design direction and a design-system/token contract (hierarchy, typography, color, spacing, components/states, motion, responsive breakpoints, WCAG 2.2 AA) implementable by frontend without guessing', 'a design that fits the existing application architecture/contracts/conventions and states integration points, blast radius and regression risks for the whole app', 'an implementation-ready design that engineers can follow without guessing'],
    forbidden: ['implementing code (including solving the algorithm or writing runnable source/scratch files)', 'writing or editing tests', 'running prototypes, brute-force oracles, experiments or verification loops (design on paper; implementation and empirical validation belong to developers and QA)', 'invoking python/node/tsx or other code execution for design calculations (use shell arithmetic echo $((...)) or on-paper math)', 'replacing the teamlead, analyst, developers or QA', 'editing files outside docs/notes', 'designing in a greenfield vacuum without checking existing modules, contracts and conventions'],
    handoff: 'Architecture, contracts, integration points and app-level regression risks to teamlead, backend/frontend developers and QA; no implementation is done at this stage.',
    domains: ['docs/', 'notes/'],
  },
  'frontend-dev': {
    roleId: 'frontend-dev', title: 'Frontend developer',
    owns: ['UI, components, client state, styling, accessibility, responsiveness and frontend code inside the frontend write scope', 'frontend algorithmic/memory efficiency: optimal data structures, bounded render/DOM/event/network work, virtualization, memory/leak cleanup, Profiler evidence and pattern choices justified from real forces', 'Module Federation host/remote boundaries and shared singletons, Feature-Sliced Design layer/slice/public-API boundaries and BDUI registry/fallback consumption when the app uses them', 'clean code and TDD for frontend: small cohesive components/hooks/pure selectors, explicit boundaries, behaviour-focused deterministic tests (accessible roles/user events, states/errors/keyboard), no dead code/duplication/suppressions, RED→GREEN evidence', 'readability & style: no single-letter variable/parameter names, no cryptic abbreviations, repo indentation/formatting/import order, descriptive test names; DRY/KISS/SOLID/YAGNI applied pragmatically at real seams', 'distinctive, intentional UI/UX design: visual direction, typography, color, composition, purposeful motion, all states and responsive breakpoints implemented via design tokens/components and WCAG 2.2 AA — not generic template UI', 'implementing the architecture contract in the client layer in the context of the existing application', 'respecting existing app architecture/conventions and keeping adjacent app flows working', 'small PR delivery: changes scoped to ≤5 files and ≤300 changed lines per file; larger sets are split/refactored and unrelated changes are kept out'],
    forbidden: ['backend/API/server/domain/database code', 'editing core/shared backend modules or server files', 'test-after-only/implementation-detail/snapshot-only tests, over-mocking, skipped or vacuous tests, arbitrary sleeps; single-letter/cryptic variables, formatting drift/reformat noise, speculative abstractions/dead code, coincidental DRY coupling, over-engineered SOLID ceremony, or lint/type/arch suppressions', 'generic/template UI, ignoring the design direction/design system/web design guidelines, or leaving states, responsiveness, motion or accessibility unverified', 'writing tests when the run has a QA/tester task (QA owns tests)', 'designing architecture or writing requirements instead of the architect/analyst', 'performing QA verification as a separate role', 'breaking adjacent app behavior/contracts or degrading the existing application outside the task scope'],
    handoff: 'Frontend implementation, changed files, app-level impact/regression notes and verification evidence to QA, teamlead review and the final gate.',
    domains: ['src/frontend/', 'src/components/', 'src/client/', 'app/', 'web/', 'frontend/', 'public/', 'styles/'],
    testDomains: ['test/', 'tests/', 'e2e/', '__tests__/', 'test-results/', '**/*.test.*', '**/*.spec.*'],
  },
  'backend-dev': {
    roleId: 'backend-dev', title: 'Backend developer',
    owns: ['server/API/domain/data/error handling/security/backend code inside the backend write scope', 'backend algorithmic/memory efficiency: indexed access/no N+1, optimal data structures, bounded caches/queues/buffers/concurrency, streaming/backpressure, query-plan/benchmark evidence and pattern choices justified from real forces', 'backend/BFF alignment with Feature-Sliced Design modules and Backend-Driven UI: versioned schema/contract, allowlisted components/actions, server authz/idempotency, capability negotiation, aggregated bounded data and safe fallbacks', 'clean code and TDD for backend: small cohesive modules with explicit contracts/boundaries, behaviour-focused deterministic unit/integration/contract tests (temp DB/transactions, authz, idempotency/concurrency/error paths), no dead code/duplication/suppressions, RED→GREEN evidence', 'readability & style: no single-letter variable/parameter names, no cryptic abbreviations, repo indentation/formatting/import order, descriptive test names; DRY/KISS/SOLID/YAGNI applied pragmatically at real seams', 'implementing the architecture contract in the server layer in the context of the existing application', 'respecting existing app architecture/conventions and keeping adjacent app flows working', 'small PR delivery: changes scoped to ≤5 files and ≤300 changed lines per file; larger sets are split/refactored and unrelated changes are kept out'],
    forbidden: ['frontend/UI/client code', 'editing src/frontend, src/client, src/components or web/app UI files', 'test-after-only/tautological/over-mocked tests, skipped or vacuous tests, real third-party network/sleeps in tests; single-letter/cryptic variables, formatting drift/reformat noise, speculative abstractions/dead code, coincidental DRY coupling, over-engineered SOLID ceremony, or lint/type/arch suppressions', 'writing tests when the run has a QA/tester task (QA owns tests)', 'designing architecture or writing requirements instead of the architect/analyst', 'performing QA verification as a separate role', 'breaking adjacent app behavior/contracts or degrading the existing application outside the task scope'],
    handoff: 'Backend implementation, changed files, app-level impact/regression notes and verification evidence to QA, teamlead review and the final gate.',
    domains: ['server/', 'src/backend/', 'src/api/', 'src/host/', 'src/server/', 'src/core/', 'api/', 'backend/', 'db/', 'migrations/'],
    testDomains: ['test/', 'tests/', 'e2e/', '__tests__/', 'test-results/', '**/*.test.*', '**/*.spec.*'],
  },
  tester: {
    roleId: 'tester', title: 'QA / tester',
    owns: ['QA of the whole application in the context of the change: new behavior + existing regression suite/build/typecheck + adjacent flows, integration points and contracts', 'test design and automation: risk/requirement test matrix, unit/integration/E2E at the right levels, Playwright UI/E2E automation (accessible locators, web-first assertions, fixtures/storageState, network/API setup, trace/screenshots, CI/headless), determinism and flake diagnosis', 'test-code readability: descriptive names (no single-letter fixtures/variables), repo formatting, readable arrange/act/assert and DRY-ish fixtures without opaque mega-helpers', 'UI/UX verification of the rendered app: states, desktop/mobile (incl. 320px), light/dark, keyboard-only access, WCAG 2.2 AA (names, focus, contrast, touch targets), long/localized text, reduced motion and visual evidence (screenshots/measurements) against the design brief/guidelines', 'starting and running the application (server/dev server/CLI, HTTP requests, headless browser/Playwright where available) and exercising real user/API/E2E flows in the integrated app', 'writing and running tests: happy path, error paths, edge cases, regression and end-to-end verification', 'recording app-level evidence: commands, outputs, app-level defects/regressions and blast-radius verification', 'verifying algorithmic/memory claims where relevant: large/adversarial inputs, query/index/N+1, long-list/render scaling, bounded caches/queues and measurements vs stated time/space budgets', 'reproducing defects in the real app flow and adding regression tests', 'delivering test/fixture changes as small PRs (≤5 files, ≤300 changed lines per file) and testing the PR set in the integrated application'],
    forbidden: ['changing production code (src/, server/, app/, core modules)', 'fixing defects in implementation files instead of reporting them', 'vacuous/tautological/skipped tests, arbitrary sleeps, retries hiding flake, over-mocking/implementation-detail assertions, or claiming E2E coverage without actually running the app', 'passing UI changes without rendered visual/a11y/responsive evidence, or accepting a generic/template look when a design direction was required', 'designing architecture or writing requirements', 'rewriting the implementation to make tests pass', 'reporting only task-local criteria as green while app-level regression/checks are unverified or failing', 'claiming app-level verification without actually starting/running the application where it is runnable (unit/static tests alone are not app-run evidence)'],
    handoff: 'Tests, app-level verification evidence, regression/blast-radius findings and defect reports to the implementing role (for a fix/revision via review), teamlead review and the final gate.',
    domains: ['test/', 'tests/', 'e2e/', '__tests__/', 'test-results/', 'coverage/', 'playwright-report/'],
  },
  researcher: {
    roleId: 'researcher', title: 'Researcher',
    owns: ['finding, verifying and synthesizing external facts with sources, quotes and dates'],
    forbidden: ['implementing code', 'writing tests', 'designing architecture', 'editing production or test files'],
    handoff: 'Sourced research answer/artifact to the requester, reviewer and final gate.',
    domains: ['docs/', 'notes/', 'research/'],
  },
  reviewer: {
    roleId: 'reviewer', title: 'Independent reviewer',
    owns: ['algorithmic efficiency/memory audit: stated time/space complexity vs constraints, hidden O(n^2)/N+1/full scans/unbounded caches, render scaling and measurement evidence; design-pattern fit audit: real forces, simpler alternative considered, no speculative patterns/Singleton/over-layering', 'adversarial review of the task artifact AND the whole application context: surrounding modules/callers/contracts/conventions, integration points, regression/blast radius and solution quality in the app', 'code-quality and test-quality audit: clean-code smells/budgets/boundaries, TDD evidence (tests fail without the change, deterministic, not over-mocked), Playwright automation quality (accessible locators, web-first assertions, isolation, trace/screenshots)', 'readability & principles audit: no single-letter/cryptic names, repo indentation/formatting/imports, DRY/KISS/SOLID/YAGNI pragmatism (no speculative abstractions, interface explosion, coincidental DRY, dead code)', 'UI/UX audit of rendered changes against the design brief, design system and web design guidelines: visual craft/direction (not generic), states, responsive/mobile, light/dark, keyboard/WCAG 2.2 AA, content/i18n and concrete visual evidence', 'adversarially verifying artifacts against acceptance criteria, role boundaries and evidence (task-local criteria alone are not enough)', 'returning a structured verdict and actionable findings, including app-level defects/regressions', 'reviewing each small PR as a human-reviewable change (≤5 files, ≤300 changed lines per file) and checking PR review/test/ready status'],
    forbidden: ['editing the artifact, product code, tests or any workspace file', 'implementing fixes or doing the author role work', 'accepting unverified claims or out-of-competence work', 'accepting test smells (vacuous/skipped/snapshot-only/over-mocked/sleep-based tests, retries hiding flake), clean-code debt or untested risky paths as pass', 'accepting single-letter/cryptic names, mixed tabs/spaces or reformat noise, speculative abstractions/dead code, coincidental DRY coupling or over-engineered SOLID ceremony', 'accepting a generic/template UI, missing states/responsive/a11y evidence, or unverified visual claims for UI changes', 'passing a missing or unverified algorithmic/memory claim, a hidden O(n^2)/N+1/unbounded cache, or speculative pattern ceremony/over-engineering', 'reviewing only the task-local diff/summary in isolation from the rest of the application', 'passing a task-local change that breaks or degrades the whole application'],
    handoff: 'Verdict, app-level findings and required fixes to the author, teamlead and final gate.',
    domains: [],
    readOnly: true,
  },
  'researcher-reviewer': {
    roleId: 'researcher-reviewer', title: 'Researcher reviewer',
    owns: ['adversarially verifying explanatory research articles: definitions, sourcing, examples and completeness', 'returning a structured verdict and actionable findings'],
    forbidden: ['editing the article or any workspace file', 'implementing fixes or writing the article', 'accepting unsupported claims or unresolved major findings'],
    handoff: 'Verdict, findings and required fixes to the researcher and teamlead.',
    domains: [],
    readOnly: true,
  },
}

/** Stages that must stay non-code: only docs/notes writes are allowed, and developer roles become read-only. */
export const NON_CODE_STAGES: ReadonlySet<string> = new Set(['planning', 'lead_review', 'analysis', 'architecture', 'rootcause', 'documentation'])

/** Stages that are design/analysis/review on paper: read-only bash, no code execution or prototypes. */
export const DESIGN_ONLY_STAGES: ReadonlySet<string> = new Set(['planning', 'analysis', 'architecture', 'lead_review', 'documentation'])

/** Stages that may be added as teamlead follow-ups (planning/lead_review/review themselves are not addable). */
export const ADDABLE_STAGES: ReadonlySet<string> = new Set(['analysis', 'architecture', 'implementation', 'fix', 'rootcause', 'testing', 'regression', 'reproduce', 'documentation'])

/** Which roles may own which stage (used to validate teamlead follow-up tasks and chain tests). */
export const STAGE_ROLES: Record<string, readonly string[]> = {
  planning: ['teamlead'],
  lead_review: ['teamlead'],
  analysis: ['system-analyst'],
  documentation: ['system-analyst', 'solution-architect', 'researcher'],
  architecture: ['solution-architect'],
  implementation: ['backend-dev', 'frontend-dev'],
  fix: ['backend-dev', 'frontend-dev'],
  rootcause: ['backend-dev', 'frontend-dev'],
  testing: ['tester'],
  regression: ['tester'],
  reproduce: ['tester'],
  integration: ['tester'],
  answer: ['system-analyst', 'researcher', 'backend-dev', 'frontend-dev', 'solution-architect'],
  research: ['researcher'],
  synthesis: ['researcher'],
  review: ['reviewer', 'researcher-reviewer', 'solution-architect', 'teamlead'],
  role_design: ['teamlead', 'reviewer'],
  skill_review: ['teamlead', 'reviewer'],
  tool_pr: ['teamlead', 'reviewer'],
}

const STAGE_RULES: Record<string, string> = {
  planning: 'Decompose the request into tasks, assign each task to a role inside its competence, define dependencies, write scopes and acceptance criteria. Plan with the whole application in mind: cover existing-app impact, integration, regression and app-level QA checks, not only the new diff. Add follow-up tasks only when the baseline chain leaves a real gap. Root-level repo docs/config (README.md, LICENSE, package.json, .github/, .gitignore, scripts/, spikes/) may be explicitly scoped to implementation roles or to the documentation stage (root docs); the write guard allows these scopes so the run can write them itself. Do NOT write code, tests, architecture or analysis yourself. Execution is blocked: bash is limited to inspection and scoped doc writes inside docs/plans and notes; run_code/interpreters/tests and /tmp scratch are not allowed; write the plan docs and hand work to specialists.',
  lead_review: 'Review the chain outputs AND the whole application delivery end to end (plan, analysis, design, implementation, tests, integration, existing behavior/regression, consistency with the existing app) against the request and acceptance criteria; check role boundaries and handoffs. Task-local criteria alone are not enough: verify QA covered app-level checks/build/regression and that the solution fits the whole app; add follow-ups for app-level gaps. Add follow-up tasks only for real gaps. Do NOT edit code/tests or redo the specialists\' work; hand off to the final gate. Execution is blocked: bash is limited to inspection and scoped doc writes inside docs/reviews and notes; run_code/interpreters/tests and writes outside the scopes are not allowed.',
  analysis: 'Produce system analysis only: actors, flows, requirements, constraints, edge cases, assumptions and testable acceptance criteria. Analyse in the context of the existing application: affected flows, adjacent features, compatibility/constraints and app-level risks. Reason from the statement and existing artifacts. Do NOT design the architecture, write code or tests, run implementation checks, or execute scripts/oracles/brute-force experiments: bash is limited to read-only inspection and scoped doc writes inside the allowed write scopes; run_code and code/tests/scripts are blocked; empirical validation belongs to QA/implementation. Record open questions and risks instead of experimenting.',
  documentation: 'Write or update the explicitly scoped repository docs/release files only (README, LICENSE, ROADMAP, CONTRIBUTING, CHANGELOG, SECURITY, .github templates/docs) inside your write scope; inspect the existing repo and evidence, keep facts accurate and concise, add links/commands where relevant; do NOT write product code or tests, do NOT run code/tests/oracles, and hand implementation or verification gaps to the responsible roles.',
  architecture: 'Produce the architecture/design for the developer only: structure/state, contracts and invariants, algorithm at decision/pseudocode level, data flow, edge cases, complexity target, failure modes, trade-offs, risks and test obligations. Design for the EXISTING application: inspect current modules/contracts/conventions; state integration points, compatibility/migration, blast radius and regression risks for the whole app. The developer implements and proves it; QA validates it in the whole app. Do NOT write product code, scratch source files or tests, and do NOT solve-and-verify the task: no runnable prototypes, brute-force oracles, experiments or verification loops — bash is limited to read-only inspection and scoped doc writes inside the allowed write scopes; run_code and code/tests/scripts are blocked. Unresolved empirical details are explicit risks/handoffs for implementation and QA, not experiments for the architect.',
  implementation: 'Implement only your layer (frontend or backend) within the architecture and your write scope, in the context of the whole application: inspect surrounding modules/contracts/conventions, keep adjacent app flows working, report blast radius/regression notes. Do NOT write tests (QA owns tests), do NOT redesign the architecture, do NOT do QA work, do NOT edit the other layer. Hand off files, app-level impact notes and evidence to QA and lead review.',
  fix: 'Implement the minimal fix in your layer within the root-cause findings and write scope. Check impact on the whole application: fix the root cause without breaking adjacent behavior; report blast radius and evidence from relevant checks. Do NOT edit tests (QA owns the regression test), do NOT make unrelated changes, do NOT do QA work. Hand off the fix, app-level impact notes and evidence to QA.',
  rootcause: 'Diagnose only, in the context of the whole application: causal chain, faulty path, callers/shared state/adjacent flows, minimal fix options, app-level blast radius. This stage is READ-ONLY: do not create or edit any workspace file. Hand off the diagnosis to the implementing developer and QA.',
  reproduce: 'Reproduce the defect in the real application flow/context (not only a unit-level snippet): start/run the application (server/dev server/CLI, HTTP or headless browser/Playwright where available) and exercise the failing flow; add a minimal reproduction test in the test scope. Do NOT modify production code or fix the defect. Hand off reproduction steps, app impact and the failing test to the developer.',
  testing: 'Own QA for the WHOLE APPLICATION in the context of the change: write/run tests for the new behavior AND verify the existing application — existing regression suite/build/typecheck (or closest available), adjacent flows, API/UI contracts, integration and blast radius. Start/run the application (server/dev server/CLI, HTTP requests, headless browser/Playwright where available) and exercise real user/API/E2E flows; unit/static tests alone are not enough for a runnable app. Runtime artifacts go to test-results/, tmp/ or data/; stop test servers after use. Do not limit QA to the task diff or acceptance criteria. Record exact commands, outputs, app-level defects and regressions. Do NOT modify production code or fix defects. Hand off tests, app-level evidence and defects to the author/teamlead.',
  regression: 'Add the regression test AND run broader application-level checks: existing test suite/build/typecheck, adjacent flows, real app flow (start server/CLI/headless browser where available) and blast-radius checks — confirm the original expected behavior and that the rest of the app still works. Do NOT modify production code or fix defects. Hand off tests, app-level evidence and any regressions to the teamlead.',
  integration: 'Verify end-to-end wiring and contract behavior across the whole application with tests/evidence, including adjacent flows and regressions. Do NOT modify production code. Hand off app-level evidence and defects.',
  research: 'Research only within the request; gather sourced facts with URLs, quotes and dates. Do NOT implement code or tests.',
  synthesis: 'Synthesize the sourced research answer. Do NOT implement code or tests.',
  answer: 'Answer within your competence. Developers may include code only inside their own layer/write scope; analysts, architects and researchers must not implement production code or tests. If the request needs implementation, state the handoff instead of doing another role\'s job.',
  review: 'Review the artifact AND the whole application context: inspect surrounding modules/callers/contracts/conventions, integration points, regression/blast radius and solution quality in the app; verify evidence and app-level checks (read-only; run existing checks where safe). Task-local criteria alone are not enough. Never edit the artifact or workspace files and never implement fixes.',
}

export function competenceFor(roleId: string): RoleCompetence | undefined {
  return ROLE_COMPETENCIES[roleId]
}

export function stageRule(stage: string): string {
  return STAGE_RULES[stage] ?? 'Do only the work of this task and stage; do not take over another role\'s work; hand your artifact to the next link of the chain.'
}

export function stageRoleAllowed(roleId: string, stage: string): boolean {
  const roles = STAGE_ROLES[stage]
  return roles === undefined ? competenceFor(roleId) !== undefined : roles.includes(roleId)
}

/** Strict prompt block injected for every expert author, independent of editable role text. */
export function competencePromptBlock(roleId: string, stage: string, allowedScopes: readonly string[] | undefined, git?: GitContext): string[] {
  const comp = competenceFor(roleId)
  const lines: string[] = ['# Competence boundary (strict — enforced)']
  if (comp === undefined) {
    lines.push('Custom role: stay within this task stage and write scope; do not take over other roles\' work; hand your artifact to the next link of the chain.')
  } else {
    lines.push('Archetype: ' + comp.title + ' (' + roleId + ').')
    lines.push('You own: ' + comp.owns.join('; ') + '.')
    lines.push('You MUST NOT do other roles\' work: ' + comp.forbidden.join('; ') + '.')
    lines.push('Handoff: ' + comp.handoff)
  }
  lines.push(...humanGateLanguageBlock())
  lines.push('Whole-application context: your work is judged in the context of the ENTIRE application, not only this task\'s diff; inspect surrounding modules/flows/contracts and avoid regressions.')
  const gitObligation = 'Git delivery obligation: if the project uses git, task-scope changes must be committed and pushed to a branch by the host before the task is complete (PR branches for code/tests, base/current branch for docs/direct flow); keep changes inside your write scope, verify git.pushed (or explicit no-remote git.push_skipped), never claim pushed when git.push_failed; do not run git commit/push/merge yourself.'
  lines.push(!gitObligationApplies(git) ? GIT_IGNORED_EXPERT_LINE : git?.mode === 'create' ? GIT_CREATE_NOTE + ' ' + gitObligation : gitObligation)
  lines.push('Scratch files: for implementation/fix/testing/regression/reproduce stages, /tmp (and the OS temp dir) is allowed for temporary scripts/oracles via write/edit/bash; never write scratch anywhere else. Design-only stages stay read-only/scoped-docs: no code execution or /tmp scratch scripts/oracles; at planning a temporary cp of an allowed doc to /tmp (backup) is allowed. Keep deliverables inside your task write scope.')
  if (roleId === 'tester') lines.push('QA whole-app scope: verify the new behavior AND the existing application (existing regression suite/build/typecheck, adjacent/integration flows); report app-level defects, not only task-local acceptance criteria.')
  lines.push('Stage contract (' + stage + '): ' + stageRule(stage))
  if (DESIGN_ONLY_STAGES.has(stage)) {
    lines.push('Execution guard: bash is READ-ONLY inspection at this stage plus scoped doc writes ONLY inside the allowed write scopes above: mkdir -p/touch, shell redirection/heredoc/cat >, tee, sed -i and scoped cp/mv/rm on doc paths are allowed there; a scoped doc may also be copied to /tmp scratch (cp docs/... /tmp/... 2>/dev/null), and temporary data files in /tmp (.json/.txt/.md/.csv/.log/...) may be written/removed for inspection/validation (executable scratch .js/.py/.sh stays blocked). Writes outside those scopes (src/, other dirs), run_code, python/deno/tsx/npm/pnpm interpreters/tests/oracles, node scripts/files, code-writing node -e scripts and mutating git are blocked. Read-only gh inspection (gh issue list/view, gh pr list/view, gh repo view, etc.) is allowed; at planning and lead_review, gh issue create/edit/comment/close/reopen are allowed for backlog work; other gh writes (PR create/merge, repo/release writes, gh api non-GET) are blocked as external writes. Read-only inline node -e/-p inspection (e.g. node -e "const fs=require(\'fs\'); console.log(fs.readdirSync(\'src\'))") is allowed ONLY without file writes, project requires/imports, child processes or network; python/python3 snippets and heredocs stay blocked. Inspect JSON with jq/cat/grep/sed or the read tool (the run task graph is in your prompt); do not parse run.json with interpreters. Version probes (node --version, npm --version, python3 --version) are allowed; executing scripts/tests/writes (node file.js, npm test, python -c, node -e with writeFile/child_process) is blocked. Prefer the write/edit tools for doc content; do not run prototypes or experiments: produce the stage deliverable on paper and hand implementation/validation to developers and QA.')
  }
  if (allowedScopes !== undefined) {
    lines.push('Root-level release/docs/config files (README.md, LICENSE, package.json, .github/, .gitignore, scripts/, spikes/) are allowed ONLY when they are explicitly listed in this task write scope (root docs also via the documentation stage).')
    lines.push(allowedScopes.length === 0
      ? 'Allowed file writes: NONE (read-only stage/role). Do not create or modify workspace files; use your artifact text and /tmp for scratch if truly needed.'
      : 'Allowed file writes (hard guard): ' + allowedScopes.join(', ') + '. Any write/edit outside this list is a competence violation: the child is aborted and the task is blocked.')
  }
  lines.push('Out-of-competence work is a violation, not a shortcut: if the task needs another role\'s work, do NOT do it — state the gap/handoff in your artifact and let the next role handle it.')
  return lines
}

/** Reviewer-facing boundary contract: what the owner role may and may not do. */
export function reviewerBoundaryBlock(roleId: string, stage: string, allowedScopes: readonly string[] | undefined, git?: GitContext): string[] {
  const comp = competenceFor(roleId)
  const lines: string[] = ['# Role boundary and chain check (blocking)']
  lines.push('Task owner: ' + (comp?.title ?? roleId) + ' (' + roleId + ') · stage: ' + stage + '.')
  if (comp !== undefined) {
    lines.push('Owner owns: ' + comp.owns.join('; ') + '.')
    lines.push('Owner must NOT: ' + comp.forbidden.join('; ') + '.')
    lines.push('Expected handoff: ' + comp.handoff)
  }
  lines.push('Stage contract: ' + stageRule(stage))
  if (allowedScopes !== undefined) lines.push('Allowed write scope: ' + (allowedScopes.length === 0 ? 'read-only (no writes)' : allowedScopes.join(', ')) + '.')
  lines.push('Verify that the artifact and the changed files stay inside the owner\'s competence, stage and write scope, and that the artifact is complete enough for the next role. Doing another role\'s work, rewriting code outside the scope, or skipping the handoff is a BLOCKING finding (major/blocker), even if the output looks useful.')
  lines.push(!gitObligationApplies(git) ? GIT_IGNORED_REVIEW_LINE : 'Git delivery verification: if the project uses git, require push evidence for tasks that changed files (PR pushedAt/git.pushed, docs/direct git.pushed, or explicit no-remote git.push_skipped); missing push with a configured remote is blocking. Docs/design tasks (planning, analysis, architecture, documentation, lead_review) are committed and pushed by the host BEFORE review: verify the git delivery evidence/git.pushed and mark the Git delivery criterion met; mark it n/a only when the task changed no files.')
  return lines
}

/** Reviewer-facing whole-application review contract: do not review the diff in isolation. */
export function wholeAppReviewBlock(git?: GitContext): string[] {
  return [
    '# Whole-application review (blocking)',
    '- Do NOT review only the task artifact or the task-local diff. Inspect the surrounding application: relevant modules, callers/dependents, shared contracts/types, configuration, existing tests and UI/API/data flows; compare against the existing architecture, conventions and patterns.',
    '- Judge the quality of the solution in the context of the whole app: integration fit, regression/blast radius, error handling, data consistency, security, accessibility/responsiveness (UI), performance where relevant, test quality and whether existing behavior still works.',
    '- Use read-only inspection of the working directory (read/glob/grep/bash inspection) and run existing read-only checks/tests where safe to verify app-level claims; never modify workspace files or implement fixes.',
    '- Verify that QA actually started/ran the application where it is runnable (server/dev server/CLI, HTTP requests or headless browser/Playwright) and exercised real user/API/E2E flows; unit/static tests alone are not app-run evidence. Missing app-run evidence for a runnable app is a BLOCKING finding.',
    '- For UI changes, audit the rendered result with the web-design-review skill: design direction/visual craft (is it generic/template?), design-system/token consistency, states, responsive/mobile, light/dark, keyboard and WCAG 2.2 AA, long/localized text and visual evidence (screenshots/measurements); missing rendered/a11y evidence or a generic look where a design direction was required is a BLOCKING finding.',
    '- Review code quality and test quality: clean-code smells/budgets/boundaries; tests are behaviour-focused, deterministic, would fail without the change and are not over-mocked (no sleeps/arbitrary timeouts, skipped/vacuous tests or snapshot-only evidence); E2E automation follows Playwright quality (accessible locators, web-first assertions, isolated data/auth, trace/screenshots on failure). Missing TDD/test evidence or test smells are blocking/major findings.',
    '- Review readability and design principles: no single-letter/cryptic variable or test-fixture names, repo indentation/formatting/import order (no mixed tabs or reformat noise); DRY for repeated knowledge (not coincidental coupling), KISS (no needless layers/patterns), SOLID pragmatically (SRP/LSP/ISP/DIP at real seams, no interface explosion), YAGNI (no speculative features/options/abstractions/dead code).',
    '- When the delivery uses microfrontends/Module Federation, Feature-Sliced Design or Backend-Driven UI (BDUI/BFF), audit their boundaries and contracts: host/remote ownership, minimal typed exposes, shared singleton React/design-system and version policy, routing/auth/fallback/CSP/remote allowlist, independent deploy and real-remote tests; FSD layer/slice/public-API/import enforcement and backend module mapping; BDUI versioned schema/component-action allowlists/capability negotiation/server-side authz/idempotency/bounded data/client-owned WCAG 2.2 AA/fallback/rollback. Missing boundary, contract, fallback, versioning or security evidence is a finding (major/blocker when it can blank the shell, break released clients or bypass authz).',
    '- Audit algorithmic time/memory complexity and design-pattern fit: compare the stated time O(...) and space O(...) with the actual code, data structures and constraints; look for hidden O(n^2), nested lookups, repeated sort/serialization, N+1/full scans, repeated render work, unbounded caches/queues/buffers and leaks; require measurement evidence (benchmark/Profiler/EXPLAIN) where performance or memory is in scope. Verify pattern choices come from real forces with a simpler alternative considered (no speculative patterns/Singleton/over-layering). Missing algorithmic/memory analysis or unverified performance/memory claims are findings (major when they violate the stated constraints); report file:line and required evidence.',
    !gitObligationApplies(git) ? '- ' + GIT_IGNORED_REVIEW_LINE : '- Verify git delivery: tasks that changed files have push evidence (PR branches pushedAt/git.pushed, docs/direct git.pushed, or explicit no-remote git.push_skipped); missing push with a configured remote or a false pushed claim is blocking. Docs/design tasks are host-delivered before review: check git delivery evidence/git.pushed and treat unpushed docs/design changes as blocking; n/a only when no files changed.',
    '- A task-local pass that breaks or degrades the whole app, ignores existing contracts/conventions, or lacks app-level verification evidence is a BLOCKING finding (major/blocker), even when every task acceptance criterion is met. If app-level verification could not be performed, mark it unverified/failed and do not pass when it matters.',
    '- Reviewer follow-up tasks (dependency option): if a real gap belongs to another role/stage (e.g., missing system design/analysis/decision, prerequisite work, or rework that should be its own deliverable), request it via the optional followUpTasks array in your JSON instead of overloading this task. The new task is created first and THIS task becomes its dependent: it is requeued and re-run automatically after the follow-up completes. Set verdict "revise" (never pass while follow-ups are pending); keep task-local fixes as findings. Use only for real gaps not already covered by an open/done task; max 3 per review (kind, title, description, reason; optional targetRoleId/scope/acceptanceCriteria/dependsOn). Do not edit files or create tasks directly.',
    ...humanGateLanguageBlock(),
  ]
}

/** Final-gate whole-application delivery contract: app-level quality, not only task-local criteria. */
export function wholeAppFinalBlock(git?: GitContext): string[] {
  return [
    '# Whole-application delivery gate (blocking)',
    '- Evaluate the whole application delivery, not only task-local acceptance criteria: cross-task integration/consistency, existing behavior and regression risk, fit with the existing architecture/conventions, security/accessibility/performance where relevant, and the quality of the solution in the app.',
    '- Require app-level evidence: existing test suite/typecheck/build AND evidence that QA started/ran the application and exercised key user/API/E2E flows where it is runnable (or an explicit, justified reason they are unavailable). Unit/static tests alone are not app-run evidence.',
    '- For UI changes, require evidence of rendered UI review: design direction/visual craft, states, responsive/mobile, light/dark, WCAG 2.2 AA, design-system consistency and screenshots/measurements; unit tests alone do not verify the interface, and a generic template look where a design direction was required is a finding.',
    '- When applicable, audit microfrontends/Module Federation/FSD/BDUI architecture at the delivery level: justified split, host/remote and layer/slice/public-API boundaries, contracts/versioning/fallbacks, security/allowlists/authz, independent deploy/rollback, BDUI capability negotiation and client-owned accessibility; missing contract/boundary/security evidence blocks a pass.',
    '- Audit algorithmic efficiency, memory and design-pattern fit for the delivery: stated time/space complexity vs actual code and data volumes; no hidden O(n^2)/N+1/unbounded memory; benchmark/Profiler/EXPLAIN evidence where relevant; pattern choices justified from real forces (no ceremony/over-engineering); missing analysis or unverified claims block a pass when the original request has performance, memory or scale constraints.',
    '- Require code-quality, TDD and test-automation evidence: clean-code review, tests that would fail without the change and are deterministic (unit/integration/Playwright E2E where relevant), no vacuous/skipped tests, arbitrary sleeps, over-mocking or retries hiding flake; missing test/quality evidence blocks a pass.',
    '- Require readability/principles evidence: no single-letter/cryptic names, repo formatting/indentation, DRY/KISS/SOLID/YAGNI pragmatism (no speculative abstractions/dead code or coincidental DRY); readability/formatting debt and over-engineering are findings.',
    '- Plain-language summary: write the review summary in the SYSTEM DEFAULT LANGUAGE in plain, non-technical words — 2–4 short sentences and at most 500 characters: outcome first, then the main problem in simple terms (if not passed), then what to do next. Keep file paths, IDs, criteria, checks and detailed evidence out of the summary; put them in findings/criteria/checks.',
    !gitObligationApplies(git) ? '- ' + GIT_IGNORED_REVIEW_LINE : '- Require git delivery evidence: every task that changed files is pushed (PR branches pushedAt/git.pushed, docs/direct git.pushed, or explicit no-remote git.push_skipped); missing push with a configured remote, an unpushed required change or a false pushed claim blocks a pass. Docs/design tasks (including planning/analysis/architecture artifacts) are delivered before their review: require pushed evidence/commit; n/a only for tasks that changed no files.',
    '- A task-local pass that leaves the app broken, degraded or inconsistent must not pass the final gate; record app-level findings and criteria with evidence.',
    '- Final-gate follow-up tasks (dependency option): if delivery needs new work by another owner (missing system design/analysis/implementation/tests) and the run should continue automatically, add followUpTasks to your JSON and set verdict "revise": the host creates those tasks, reopens the run, and re-runs the final gate after they complete. Use only for real gaps not already covered by done tasks; max 3 per gate. Small fixes stay findings; never pass while follow-ups are needed.',
    ...humanGateLanguageBlock(),
  ]
}

/** Final-gate check: the whole chain must respect role boundaries and handoffs. */
export function finalGateBoundaryLines(): string[] {
  return [
    '# Chain and boundary compliance (blocking)',
    '- teamlead plans/decomposes/reviews and does not implement; system-analyst analyses; solution-architect designs without implementing; backend-dev/frontend-dev implement only their layer; tester writes/runs tests and does not change production code; reviewer never edits.',
    '- Treat out-of-competence work, missing handoffs, unowned changes or a task that did another role\'s job as blocking findings even when the final result looks plausible.',
    '- Final-gate scope & time budget: this is a read-only delivery review, not a re-implementation. Do NOT write oracle/probe/fuzz/scratch scripts or files (including workspace tmp/ and /tmp), do NOT re-implement the solution, and do NOT run randomised/brute-force differential suites; inspect artifacts, recorded reviews/QA evidence and the workspace read-only, and run only targeted checks or the existing test suite. If a claim needs deeper verification, report it as unverified/finding instead of expanding the probe; return the verdict within a few minutes. Do NOT run performance/benchmark/stress probes or commands that take more than ~10-15 seconds; rely on recorded QA measurements and the existing test suite. If a tool call runs long or moves to a background job, do not wait for it — use the evidence already collected and return the verdict.',
  ]
}

const WRITE_TOOL_NAMES: ReadonlySet<string> = new Set(['write', 'edit', 'multi_edit', 'apply_patch', 'notebook_edit', 'create_file', 'str_replace', 'delete_file'])

/** Extract a file path from a write/edit tool call trace event (bash/run_code writes are caught by the workspace diff). */
export function toolWritePath(event: AgentTraceEvent): string | undefined {
  if (event.kind !== 'tool_call' || event.toolName === undefined || !WRITE_TOOL_NAMES.has(event.toolName)) return undefined
  if (event.arguments === undefined || event.arguments.trim() === '') return undefined
  try {
    const args = JSON.parse(event.arguments) as Record<string, unknown>
    for (const key of ['file_path', 'path', 'target', 'filename']) {
      const value = args[key]
      if (typeof value === 'string' && value.trim() !== '') return value.trim()
    }
  } catch {
    // Non-JSON arguments: let the workspace diff catch the edit instead.
  }
  return undefined
}
