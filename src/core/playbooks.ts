/** Built-in playbooks and their DAG expansion. Pure data + deterministic planning. */
import type {
  FinalReviewPolicy,
  Playbook,
  PlaybookId,
  ReviewDepth,
  ReviewPolicy,
  RoutingDecision,
  TaskSeed,
  VerificationSpec,
} from './types.ts'

const CODE_REVIEW_SKILLS = ['review-core', 'review-code', 'review-tests']
const RESEARCH_REVIEW_SKILLS = ['review-core', 'review-research']
const ARCH_REVIEW_SKILLS = ['review-core', 'review-architecture']
const FINAL_CODE_SKILLS = ['review-core', 'review-code', 'review-tests', 'review-final', 'delivery']
const FINAL_ARCH_SKILLS = ['review-core', 'review-architecture', 'review-final', 'delivery']
const FINAL_RESEARCH_SKILLS = ['review-core', 'review-research', 'review-final']

function policy(depth: ReviewDepth, skillIds: string[], maxRevisions?: number): ReviewPolicy {
  return {
    required: true,
    depth,
    reviewerRoleId: 'reviewer',
    skillIds,
    ...(maxRevisions !== undefined ? { maxRevisions } : {}),
  }
}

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
  description: 'Researchers gather evidence with sources, synthesize findings and pass source verification and a final review.',
  whenToUse: 'Investigation, comparison, market/landscape review, fact-finding or any task where external evidence matters more than code changes.',
  stages: ['research', 'synthesis'],
  reviewDepth: 'standard',
  finalReview: finalPolicy(true, 'reviewer', FINAL_RESEARCH_SKILLS, 1),
}

const DESIGN: Playbook = {
  id: 'design',
  title: 'Design',
  description: 'Requirements analysis followed by architecture, risks and contracts; reviewed for completeness and architecture quality.',
  whenToUse: 'Designing a feature or system, writing an ADR/contract, or planning architecture before implementation.',
  stages: ['analysis', 'architecture'],
  reviewDepth: 'standard',
  finalReview: finalPolicy(true, 'teamlead', FINAL_ARCH_SKILLS, 1),
}

const BUGFIX: Playbook = {
  id: 'bugfix',
  title: 'Bug fix',
  description: 'Reproduce, find root cause, fix, review code and tests, run regression verification and pass the final gate.',
  whenToUse: 'A defect, crash, regression or broken behavior that must be fixed in code.',
  stages: ['reproduce', 'rootcause', 'fix', 'regression'],
  reviewDepth: 'strict',
  finalReview: finalPolicy(true, 'teamlead', FINAL_CODE_SKILLS, 1),
}

const CODING: Playbook = {
  id: 'coding',
  title: 'Coding',
  description: 'Plan and design, implement with the relevant developer roles, verify with tests, review every artifact and pass the final gate.',
  whenToUse: 'Implementing a feature or change in one layer (frontend, backend, library or CLI), or refactoring code.',
  stages: ['planning', 'architecture', 'implementation', 'testing'],
  reviewDepth: 'strict',
  finalReview: finalPolicy(true, 'teamlead', FINAL_CODE_SKILLS, 1),
}

const FULLSTACK: Playbook = {
  id: 'fullstack',
  title: 'Full-stack feature',
  description: 'Analysis and architecture, a lead plan, parallel frontend/backend implementation, integration, QA and final delivery review.',
  whenToUse: 'A feature spanning UI and API/server/data layers, especially when integration risk is real.',
  stages: ['analysis', 'architecture', 'planning', 'implementation', 'integration', 'testing'],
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

export const BUILTIN_PLAYBOOKS: Playbook[] = [QUICK_ANSWER, RESEARCH, DESIGN, BUGFIX, CODING, FULLSTACK, REVIEW_ONLY]
export const PLAYBOOK_IDS: PlaybookId[] = BUILTIN_PLAYBOOKS.map(playbook => playbook.id)

export function getPlaybook(id: string, playbooks: readonly Playbook[] = BUILTIN_PLAYBOOKS): Playbook | undefined {
  return playbooks.find(playbook => playbook.id === id)
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text
  return text.slice(0, max - 1) + '…'
}

function hasAny(text: string, pattern: RegExp): boolean {
  return pattern.test(text)
}

const UI_WORDS = /(?:\b(?:ui|frontend|front-end|react|vue|svelte|component|button|page|form|css|tailwind|layout|modal|accessib)\b|вёрстк|верстк|интерфейс|кнопк|страниц|форм|фронт|компонент)/i
const BACKEND_WORDS = /(?:\b(?:api|endpoint|backend|back-end|server|database|db|sql|prisma|express|nest|graphql|rest|auth|migration)\b|эндпоинт|сервер|бд|база данных|бэкенд|бекенд|миграц)/i

function requestSignals(request: string): { frontend: boolean; backend: boolean } {
  return { frontend: hasAny(request, UI_WORDS), backend: hasAny(request, BACKEND_WORDS) }
}

function availableRoles(route: RoutingDecision, playbook: Playbook): Set<string> {
  const set = new Set(route.roleIds)
  set.add('reviewer')
  if (playbook.id !== 'quick_answer' && playbook.id !== 'research') set.add('teamlead')
  return set
}

function expertRole(route: RoutingDecision, request: string): string {
  const requested = route.expertRoleId
  if (requested && requested !== 'reviewer') return requested
  const candidate = route.roleIds.find(roleId => roleId !== 'teamlead' && roleId !== 'reviewer')
  if (candidate) return candidate
  if (hasAny(request, /(?:\b(?:research|compare|source)\b|исследуй|сравни|источник)/i)) return 'researcher'
  return 'system-analyst'
}

function developerRoles(route: RoutingDecision, request: string): { frontend: boolean; backend: boolean; single: string } {
  const roles = new Set(route.roleIds)
  const signals = requestSignals(request)
  let frontend = roles.has('frontend-dev')
  let backend = roles.has('backend-dev')
  if (!frontend && !backend) {
    if (signals.frontend && !signals.backend) frontend = true
    else backend = true
  }
  const single = frontend && backend ? (signals.frontend && !signals.backend ? 'frontend-dev' : 'backend-dev') : (frontend ? 'frontend-dev' : 'backend-dev')
  return { frontend, backend, single }
}

function codeVerification(requireDiff = true): VerificationSpec {
  return { commands: [], ...(requireDiff ? { requireDiff: true } : {}) }
}

function sourceVerification(): VerificationSpec {
  return { commands: [], requireSources: true }
}

function baseSeed(key: string, title: string, description: string, roleId: string, stage: string, dependsOnKeys: string[], taskSkillIds: string[], acceptanceCriteria: string[], writeScopes: string[], reviewSkillIds: string[], depth: ReviewDepth, options: { verification?: VerificationSpec; producesCode?: boolean; reviewerRoleId?: string; maxRevisions?: number } = {}): TaskSeed {
  const review: ReviewPolicy = {
    required: true,
    depth,
    reviewerRoleId: options.reviewerRoleId ?? 'reviewer',
    skillIds: [...reviewSkillIds],
    ...(options.maxRevisions !== undefined ? { maxRevisions: options.maxRevisions } : {}),
  }
  return {
    key,
    title,
    description: clip(description, 4000),
    roleId,
    stage,
    dependsOnKeys: [...dependsOnKeys],
    skillIds: [...new Set(taskSkillIds)],
    acceptanceCriteria: [...acceptanceCriteria],
    writeScopes: [...writeScopes],
    review,
    ...(options.verification !== undefined ? { verification: options.verification } : {}),
    ...(options.producesCode ? { producesCode: true } : {}),
  }
}

function expertSkills(route: RoutingDecision, includeReview = false): string[] {
  const skills = route.skillIds ?? []
  return includeReview ? [...new Set(skills)] : [...new Set(skills.filter(id => !id.startsWith('review-')))]
}

/** Expand a playbook into a validated task DAG for a routed request. */
export function expandPlaybook(playbookOrId: Playbook | PlaybookId, route: RoutingDecision, request: string): TaskSeed[] {
  const playbook = typeof playbookOrId === 'string' ? getPlaybook(playbookOrId) : playbookOrId
  if (!playbook) throw new Error('Unknown playbook: ' + String(playbookOrId))
  const roles = availableRoles(route, playbook)
  const expertSkillsForTask = expertSkills(route)
  const taskSkillIds = [...expertSkillsForTask]
  const depth = route.reviewDepth ?? playbook.reviewDepth
  const ctx = 'Request: ' + request
  const dev = developerRoles(route, request)

  switch (playbook.id) {
    case 'quick_answer': {
      const roleId = expertRole(route, request)
      return [
        baseSeed(
          'answer',
          'Answer the request',
          'Produce a direct, complete answer to the request.\n\n' + ctx + '\n\nStay within the request scope. If the answer relies on external facts, cite sources and mark anything unverified as an assumption. Do not claim work or checks that were not actually performed.',
          roleId,
          'answer',
          [],
          taskSkillIds,
          [
            'The answer directly addresses every part of the request.',
            'External factual claims are supported by verifiable sources or explicitly marked as assumptions.',
            'No unstated assumptions, TODOs or open questions remain unaddressed.',
          ],
          [],
          ['review-core'],
          depth,
          { reviewerRoleId: 'reviewer' },
        ),
      ]
    }

    case 'research': {
      const researchDepth = depth === 'light' ? 'standard' : depth
      return [
        baseSeed(
          'research',
          'Gather evidence',
          'Research the request and collect verifiable evidence. For each factual claim record the source URL, a short quote or precise paraphrase, and the date when time-sensitive. Separate facts from opinions and flag contradictions.\n\n' + ctx,
          'researcher',
          'research',
          [],
          taskSkillIds,
          [
            'Every factual claim has a source URL plus quote/paraphrase or is explicitly marked as an assumption.',
            'Sources are relevant, current enough for the claim and not contradicted without explanation.',
            'Facts, opinions and uncertainties are clearly separated.',
          ],
          [],
          RESEARCH_REVIEW_SKILLS,
          researchDepth,
          { verification: sourceVerification() },
        ),
        baseSeed(
          'synthesis',
          'Synthesize findings',
          'Turn the gathered evidence into a decision-ready synthesis: what is known, what is uncertain, what it means for the request, and what to do next. Reuse only claims supported by the evidence; link them back to sources.\n\n' + ctx,
          'researcher',
          'synthesis',
          ['research'],
          taskSkillIds,
          [
            'Synthesis answers the request directly and distinguishes evidence from interpretation.',
            'Each substantive claim traces to a source or is explicitly labelled as inference.',
            'Uncertainties, contradictions and next steps are stated.',
          ],
          [],
          RESEARCH_REVIEW_SKILLS,
          researchDepth,
          { verification: sourceVerification() },
        ),
      ]
    }

    case 'design': {
      return [
        baseSeed(
          'analysis',
          'Requirements and constraints',
          'Extract the functional and non-functional requirements, actors, flows, edge cases, constraints and assumptions for the request. Define testable acceptance criteria for the design.\n\n' + ctx,
          'system-analyst',
          'analysis',
          [],
          taskSkillIds,
          [
            'Requirements, actors, flows and edge cases are explicit.',
            'Assumptions and open questions are listed instead of hidden.',
            'Acceptance criteria are testable and traceable to the request.',
          ],
          [],
          ['review-core', 'review-architecture'],
          depth,
        ),
        baseSeed(
          'architecture',
          'Architecture and contracts',
          'Design the solution: components/boundaries, data flow, interfaces/contracts, error handling, security, trade-offs, alternatives and risks. Record decisions so an engineer could implement them without guessing.\n\n' + ctx,
          'solution-architect',
          'architecture',
          ['analysis'],
          taskSkillIds,
          [
            'Components, boundaries, data flow and interfaces/contracts are specified.',
            'Error handling, security, failure modes and migration/rollout concerns are addressed where relevant.',
            'Trade-offs, rejected alternatives and risks are recorded; the design fits existing constraints.',
          ],
          [],
          ARCH_REVIEW_SKILLS,
          depth,
        ),
      ]
    }

    case 'bugfix': {
      const devRole = dev.single
      return [
        baseSeed(
          'reproduce',
          'Reproduce and characterize the defect',
          'Reproduce the defect from the report, identify the failing path and record the exact reproduction steps, expected vs actual behavior and affected files. If it cannot be reproduced, say exactly what was tried.\n\n' + ctx,
          'tester',
          'reproduce',
          [],
          taskSkillIds,
          [
            'The defect is reproduced or a precise reproduction gap is documented.',
            'Expected vs actual behavior and affected paths are recorded.',
            'The reproduction is small enough to turn into a regression test.',
          ],
          ['tests/'],
          ['review-core', 'review-tests'],
          'strict',
          { producesCode: true },
        ),
        baseSeed(
          'root-cause',
          'Find the root cause',
          'Trace the defect to its root cause. Explain the causal chain, identify the faulty assumption/code path and list the minimal fix options with risks. Do not patch symptoms.\n\n' + ctx,
          devRole,
          'rootcause',
          ['reproduce'],
          taskSkillIds,
          [
            'The causal chain from trigger to failure is explained and checked against the code.',
            'Alternative explanations were considered and ruled out or noted.',
            'The proposed fix targets the root cause and states its blast radius.',
          ],
          [],
          ['review-core', 'review-code'],
          'strict',
        ),
        baseSeed(
          'fix',
          'Implement the fix',
          'Implement the minimal correct fix for the root cause. Add or update a regression test that fails before and passes after the fix. Keep unrelated changes out. Report commands and results.\n\n' + ctx,
          devRole,
          'fix',
          ['root-cause'],
          taskSkillIds,
          [
            'The root cause is fixed, not just the symptom.',
            'A regression test covers the defect path.',
            'Tests/typecheck/build evidence is recorded; no unrelated behavior is broken.',
          ],
          ['src/', 'test/'],
          CODE_REVIEW_SKILLS,
          'strict',
          { verification: codeVerification(true), producesCode: true },
        ),
        baseSeed(
          'regression',
          'Regression verification',
          'Verify the fix with the reproduction plus broader checks: run relevant tests, inspect the diff for unintended changes and confirm the original expected behavior. Record exact commands and outcomes.\n\n' + ctx,
          'tester',
          'regression',
          ['fix'],
          taskSkillIds,
          [
            'The original reproduction now passes and the regression test is present.',
            'Relevant existing tests/checks were run and results recorded.',
            'The diff contains no unrelated behavior changes or leftover debug artifacts.',
          ],
          ['tests/'],
          ['review-core', 'review-tests'],
          'strict',
          { verification: codeVerification(true), producesCode: true },
        ),
      ]
    }

    case 'coding': {
      const impls: TaskSeed[] = []
      const implKeys: string[] = []
      const plan = baseSeed(
        'plan',
        'Plan the implementation',
        'Decompose the request into concrete implementation tasks with owners, dependencies, write scopes and acceptance criteria. Call out risks, unknowns and what will be verified. Keep the plan as small as possible while covering the request; every task must end in review.\n\n' + ctx,
        'teamlead',
        'planning',
        [],
        taskSkillIds,
        [
          'The plan covers the full request and names concrete files/components and verification steps.',
          'Tasks have clear owners, dependencies, write scopes and acceptance criteria.',
          'Risks, unknowns and out-of-scope items are stated explicitly.',
        ],
        [],
        ['review-core'],
        depth,
      )
      const architecture = baseSeed(
        'architecture',
        'Technical design',
        'Design the implementation within the existing codebase: modules, contracts, data shapes, error handling, edge cases and test strategy. Keep it proportionate to the change.\n\n' + ctx,
        'solution-architect',
        'architecture',
        ['plan'],
        taskSkillIds,
        [
          'Interfaces, data flow and error handling are specified for the change.',
          'Edge cases and compatibility with existing behavior are addressed.',
          'The design includes a concrete verification/test approach.',
        ],
        [],
        ARCH_REVIEW_SKILLS,
        depth,
      )
      if (dev.frontend) {
        implKeys.push('impl-frontend')
        impls.push(baseSeed(
          'impl-frontend',
          'Implement frontend changes',
          'Implement the frontend part of the design. Cover loading, error and empty states, accessibility and responsiveness. Add or update tests where the project supports them. Report files changed, commands run and results.\n\n' + ctx,
          'frontend-dev',
          'implementation',
          ['architecture'],
          taskSkillIds,
          [
            'Requested UI behavior is implemented within the agreed write scope.',
            'Loading, error, empty and edge states are handled; accessibility and responsiveness are respected.',
            'Evidence of tests/typecheck/build or a clear explanation of any skipped check is recorded.',
          ],
          ['src/frontend/', 'src/components/', 'app/'],
          CODE_REVIEW_SKILLS,
          'strict',
          { verification: codeVerification(true), producesCode: true },
        ))
      }
      if (dev.backend) {
        implKeys.push('impl-backend')
        impls.push(baseSeed(
          'impl-backend',
          'Implement backend changes',
          'Implement the backend part of the design: API/domain/data behavior, validation, error handling and tests. Respect existing contracts and data shapes. Report files changed, commands run and results.\n\n' + ctx,
          'backend-dev',
          'implementation',
          ['architecture'],
          taskSkillIds,
          [
            'Requested backend behavior is implemented within the agreed write scope.',
            'Validation, error paths, edge cases and security-relevant concerns are handled.',
            'Evidence of tests/typecheck/build or a clear explanation of any skipped check is recorded.',
          ],
          ['src/backend/', 'src/api/', 'server/'],
          CODE_REVIEW_SKILLS,
          'strict',
          { verification: codeVerification(true), producesCode: true },
        ))
      }
      const tests = baseSeed(
        'tests',
        'Verify the implementation',
        'Design and run verification for the change: happy path, error path and important edge cases. Inspect the diff, run the relevant test/typecheck/build commands and record evidence. Report any failing or skipped check honestly.\n\n' + ctx,
        'tester',
        'testing',
        [...implKeys],
        taskSkillIds,
        [
          'Tests cover the happy path, error paths and at least one edge case.',
          'Relevant test/typecheck/build commands were run and evidence is recorded.',
          'Skipped checks are explained; no failing check is reported as green.',
        ],
        ['test/', 'tests/', 'src/'],
        ['review-core', 'review-tests'],
        'strict',
        { verification: codeVerification(true), producesCode: true },
      )
      return [plan, architecture, ...impls, tests]
    }

    case 'fullstack': {
      const analysis = baseSeed(
        'analysis',
        'Analyze requirements and flows',
        'Define the end-to-end user flow, requirements, data/API contracts, edge cases and acceptance criteria for the full-stack feature. State assumptions and open questions.\n\n' + ctx,
        'system-analyst',
        'analysis',
        [],
        taskSkillIds,
        [
          'End-to-end user flow, data/API contract and edge cases are explicit.',
          'Acceptance criteria are testable across UI and backend.',
          'Assumptions and open questions are listed.',
        ],
        [],
        ['review-core', 'review-architecture'],
        depth,
      )
      const architecture = baseSeed(
        'architecture',
        'Design the full-stack architecture',
        'Design frontend/backend boundaries, API contract, data model, error states, security and integration strategy. Record trade-offs and risks.\n\n' + ctx,
        'solution-architect',
        'architecture',
        ['analysis'],
        taskSkillIds,
        [
          'Frontend/backend responsibilities, API contract and data model are specified.',
          'Error states, security and integration failure modes are addressed.',
          'Trade-offs and risks are recorded; the design fits existing conventions.',
        ],
        [],
        ['review-core', 'review-architecture'],
        depth,
      )
      const plan = baseSeed(
        'plan',
        'Plan the delivery',
        'Turn the design into an execution plan: backend and frontend tasks, dependencies, write scopes, integration and QA. Keep parallel work disjoint and every task reviewable.\n\n' + ctx,
        'teamlead',
        'planning',
        ['architecture'],
        taskSkillIds,
        [
          'Backend/frontend/integration/QA tasks have owners, dependencies and write scopes.',
          'Parallel tasks do not overlap write scopes.',
          'Verification and integration steps are explicit.',
        ],
        [],
        ['review-core'],
        depth,
      )
      const backend = baseSeed(
        'impl-backend',
        'Implement backend/API/data',
        'Implement the backend/API/data part of the design with validation, error handling and tests. Respect the API contract and existing conventions. Report files, commands and results.\n\n' + ctx,
        'backend-dev',
        'implementation',
        ['plan'],
        taskSkillIds,
        [
          'API/domain/data behavior matches the agreed contract.',
          'Validation, error paths, edge cases and security-relevant concerns are handled.',
          'Tests/typecheck/build evidence is recorded or skipped checks are explained.',
        ],
        ['src/backend/', 'src/api/', 'server/'],
        CODE_REVIEW_SKILLS,
        'strict',
        { verification: codeVerification(true), producesCode: true },
      )
      const frontend = baseSeed(
        'impl-frontend',
        'Implement frontend/UI',
        'Implement the frontend/UI part of the design: components, state, loading/error/empty states, accessibility and tests. Integrate with the agreed API contract. Report files, commands and results.\n\n' + ctx,
        'frontend-dev',
        'implementation',
        ['plan'],
        taskSkillIds,
        [
          'UI behavior matches the design and acceptance criteria.',
          'Loading, error, empty and edge states are handled; accessibility and responsiveness are respected.',
          'Tests/typecheck/build evidence is recorded or skipped checks are explained.',
        ],
        ['src/frontend/', 'src/components/', 'app/'],
        CODE_REVIEW_SKILLS,
        'strict',
        { verification: codeVerification(true), producesCode: true },
      )
      const integration = baseSeed(
        'integration',
        'Integrate frontend and backend',
        'Wire the frontend to the backend contract, verify end-to-end data flow and error handling, and resolve contract mismatches. Record the integration checks and evidence.\n\n' + ctx,
        'backend-dev',
        'integration',
        ['impl-backend', 'impl-frontend'],
        taskSkillIds,
        [
          'Frontend and backend are wired end-to-end using the agreed contract.',
          'Error and loading states behave consistently across the boundary.',
          'Integration checks/evidence are recorded; no known mismatch remains.',
        ],
        ['src/'],
        CODE_REVIEW_SKILLS,
        'strict',
        { verification: codeVerification(true), producesCode: true },
      )
      const qa = baseSeed(
        'tests',
        'QA and regression verification',
        'Verify the feature end-to-end: happy path, error paths, edge cases, API contract and regression risk. Run relevant checks and record evidence; report failures honestly.\n\n' + ctx,
        'tester',
        'testing',
        ['integration'],
        taskSkillIds,
        [
          'End-to-end tests cover happy path, error paths and key edge cases.',
          'API/UI contract mismatches and regressions are checked.',
          'Commands and observed results are recorded; skipped checks are explained.',
        ],
        ['test/', 'tests/', 'src/'],
        ['review-core', 'review-tests'],
        'strict',
        { verification: codeVerification(true), producesCode: true },
      )
      return [analysis, architecture, plan, backend, frontend, integration, qa]
    }

    case 'review_only': {
      return [
        baseSeed(
          'review',
          'Independent review',
          'Review the supplied artifact/request against the stated criteria. Inspect the actual artifact, verify facts and claims, run or inspect checks where possible and report findings with evidence. Do not rewrite the artifact; return a verdict with actionable findings.\n\n' + ctx,
          'reviewer',
          'review',
          [],
          [...new Set([...taskSkillIds, ...CODE_REVIEW_SKILLS])],
          [
            'Every acceptance criterion is explicitly checked with evidence.',
            'Findings include severity, concrete evidence and required fixes where applicable.',
            'The verdict follows from the findings; no unverified claim is treated as passed.',
          ],
          [],
          ['review-core', 'review-code', 'review-tests', 'review-final'],
          'strict',
          { reviewerRoleId: 'teamlead', maxRevisions: 1 },
        ),
      ]
    }

    default:
      throw new Error('No expansion defined for playbook: ' + playbook.id)
  }
}

/** Validate a seed DAG; returns human-readable errors (empty when valid). */
export function validateTaskDag(seeds: readonly TaskSeed[]): string[] {
  const errors: string[] = []
  if (seeds.length === 0) return ['plan has no tasks']
  const keys = new Set<string>()
  for (const seed of seeds) {
    if (!seed.key || seed.key.trim() === '') errors.push('task with empty key')
    else if (keys.has(seed.key)) errors.push('duplicate task key: ' + seed.key)
    keys.add(seed.key)
  }
  const graph = new Map<string, string[]>()
  for (const seed of seeds) {
    if (!seed.roleId) errors.push('task ' + seed.key + ' has no role')
    if (!seed.review?.required) errors.push('task ' + seed.key + ' is missing its mandatory review gate')
    for (const dep of seed.dependsOnKeys) {
      if (dep === seed.key) errors.push('task ' + seed.key + ' depends on itself')
      else if (!keys.has(dep)) errors.push('task ' + seed.key + ' depends on unknown task ' + dep)
    }
    graph.set(seed.key, [...seed.dependsOnKeys])
  }
  const visiting = new Set<string>()
  const visited = new Set<string>()
  const visit = (key: string): boolean => {
    if (visited.has(key)) return true
    if (visiting.has(key)) return false
    visiting.add(key)
    for (const dep of graph.get(key) ?? []) {
      if (!graph.has(dep)) continue
      if (!visit(dep)) return false
    }
    visiting.delete(key)
    visited.add(key)
    return true
  }
  for (const key of graph.keys()) {
    if (!visit(key)) { errors.push('dependency cycle involving ' + key); break }
  }
  return errors
}