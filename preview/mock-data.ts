/**
 * Rich in-memory fixture for the standalone preview.
 *
 * The primary run is a fullstack CSV-export feature mid-flight: four done
 * tasks, one in progress, one under review (round 2), one back for changes,
 * one blocked after exhausting its revision budget, and three still queued.
 * Every review carries findings with evidence and required fixes, checks,
 * criteria traces, confidence, and round history.
 *
 * Pure data + pure builders: the transport/mutation logic lives in
 * preview/mock-client.ts.
 */
import type {
  Artifact,
  CheckStatus,
  CriterionStatus,
  EvidenceItem,
  Finding,
  FindingSeverity,
  GateDecision,
  JevMode,
  JevStatus,
  OrchestratorSettings,
  OrchestratorState,
  Playbook,
  PlaybookSummary,
  Review,
  ReviewCheck,
  ReviewCriterion,
  RoleConfig,
  Run,
  RunEvent,
  RunMode,
  RunStatus,
  SkillRecord,
  Task,
  TaskStatus,
} from '../src/core/types.ts'

export const PREVIEW_DEFAULT_REQUEST = 'Add CSV export for the orders report with date-range and status filters'
export const REVIEWER_MODEL = 'autojev/quality'
const REVIEWER_ID = 'reviewer'

export const iso = (ms: number): string => new Date(ms).toISOString()

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function hashOf(text: string): string {
  let h1 = 2166136261
  let h2 = 0x9e3779b9
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 16777619) >>> 0
    h2 = Math.imul(h2 ^ (code + i), 2246822519) >>> 0
  }
  const chunk = (seed: number): string => seed.toString(16).padStart(8, '0')
  return (chunk(h1) + chunk(h2) + chunk(h1 ^ 0x5bd1e995) + chunk(h2 ^ 0x1b873593) + chunk(h1 + 0x27d4eb2f) + chunk(h2 + 0x165667b1) + chunk(h1 ^ h2) + chunk((h1 + h2) >>> 0)).slice(0, 64)
}

export function slugify(text: string): string {
  const value = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 42)
  return value !== '' ? value : 'run'
}

// ---------------------------------------------------------------------------
// Small builders
// ---------------------------------------------------------------------------

function check(name: string, status: CheckStatus, required: boolean, evidence?: string, command?: string): ReviewCheck {
  return { name, status, required, ...(command !== undefined ? { command } : {}), ...(evidence !== undefined ? { evidence } : {}) }
}

function crit(criterion: string, status: CriterionStatus, evidence: string): ReviewCriterion {
  return { criterion, status, evidence }
}

function finding(
  id: string,
  severity: FindingSeverity,
  category: Finding['category'],
  title: string,
  evidence: string,
  requiredFix?: string,
  location?: string,
): Finding {
  return {
    id,
    severity,
    category,
    title,
    evidence,
    ...(requiredFix !== undefined ? { requiredFix } : {}),
    ...(location !== undefined ? { location } : {}),
  }
}

function artifact(
  summary: string,
  content: string,
  files: string[],
  evidence: EvidenceItem[] = [],
  links: string[] = [],
): Artifact {
  return {
    summary,
    content,
    files,
    ...(links.length > 0 ? { links } : {}),
    evidence,
    demo: true,
  }
}

function evidenceCommand(label: string, value: string, passed = true): EvidenceItem {
  return { kind: 'command', label, value, passed }
}

function evidenceFile(label: string, value: string): EvidenceItem {
  return { kind: 'file', label, value, passed: true }
}

interface SeedTask {
  key: string
  title: string
  description: string
  roleId: string
  stage: string
  status: TaskStatus
  deps?: string[]
  skills: string[]
  criteria: string[]
  scopes: string[]
  attempts: number
  reviewRound: number
  artifact?: Artifact
  reviews: Review[]
  latestReviewId?: string
  revisionFeedback?: string
  blockedReason?: string
  error?: string
  createdAt: string
  startedAt?: string
  finishedAt?: string
  updatedAt: string
  producesCode?: boolean
}

function buildRunTasks(runId: string, seeds: SeedTask[], limits: { maxRevisionsPerTask: number }): Task[] {
  const tasks: Task[] = seeds.map(seed => ({
    id: runId + '-' + seed.key,
    runId,
    key: seed.key,
    title: seed.title,
    description: seed.description,
    roleId: seed.roleId,
    stage: seed.stage,
    status: seed.status,
    dependsOn: [],
    skillIds: seed.skills,
    acceptanceCriteria: seed.criteria,
    writeScopes: seed.scopes,
    review: {
      required: true,
      depth: 'strict',
      reviewerRoleId: REVIEWER_ID,
      skillIds: ['review-core', 'review-code'],
      maxRevisions: limits.maxRevisionsPerTask,
    },
    ...(seed.producesCode === true ? { producesCode: true } : {}),
    attempts: seed.attempts,
    reviewRound: seed.reviewRound,
    ...(seed.artifact !== undefined ? { artifact: seed.artifact } : {}),
    reviews: seed.reviews,
    ...(seed.latestReviewId !== undefined ? { latestReviewId: seed.latestReviewId } : {}),
    ...(seed.revisionFeedback !== undefined ? { revisionFeedback: seed.revisionFeedback } : {}),
    ...(seed.blockedReason !== undefined ? { blockedReason: seed.blockedReason } : {}),
    ...(seed.error !== undefined ? { error: seed.error } : {}),
    createdAt: seed.createdAt,
    ...(seed.startedAt !== undefined ? { startedAt: seed.startedAt } : {}),
    ...(seed.finishedAt !== undefined ? { finishedAt: seed.finishedAt } : {}),
    updatedAt: seed.updatedAt,
  }))
  const byKey = new Map<string, Task>()
  seeds.forEach((seed, index) => {
    const task = tasks[index]
    if (task !== undefined) byKey.set(seed.key, task)
  })
  seeds.forEach((seed, index) => {
    const task = tasks[index]
    if (task === undefined) return
    task.dependsOn = (seed.deps ?? []).map(key => byKey.get(key)?.id ?? key)
  })
  return tasks
}

interface EventSeed {
  minutesAgo: number
  type: string
  message: string
  taskKey?: string
}

function buildEvents(
  runId: string,
  seeds: EventSeed[],
  now: number,
  taskKeyToId: Map<string, string>,
  baseSeq = 0,
): { events: RunEvent[]; eventSeq: number } {
  const sorted = seeds.slice().sort((a, b) => b.minutesAgo - a.minutesAgo)
  let seq = baseSeq
  const events: RunEvent[] = sorted.map(seed => {
    seq += 1
    const taskId = seed.taskKey !== undefined ? taskKeyToId.get(seed.taskKey) : undefined
    return {
      seq,
      runId,
      at: iso(now - seed.minutesAgo * 60_000),
      type: seed.type,
      message: seed.message,
      ...(taskId !== undefined ? { taskId } : {}),
    }
  })
  return { events, eventSeq: seq }
}

// ---------------------------------------------------------------------------
// Roles
// ---------------------------------------------------------------------------

function buildRoles(now: number): RoleConfig[] {
  const stamp = iso(now - 86_400_000)
  return [
    {
      id: 'teamlead',
      title: 'Team Lead',
      description: 'Decomposes the request, sets write scopes, runs the final gate, and escalates blockers.',
      kind: 'lead',
      systemPrompt: 'You are the team lead for this run. Decompose the request into a validated DAG, assign disjoint write scopes, keep the plan within budget, and run the final gate. Escalate to a human instead of looping on a blocker. Cite evidence in every claim.',
      model: { kind: 'dsh', provider: 'alfagen', model: 'VIP-EVC-DeepSeek-V4.1-Flash', reasoningEffort: 'high' },
      skillIds: ['planning', 'requirements', 'review-final', 'delivery'],
      reviewSkillIds: ['review-core', 'review-final'],
      canReview: true,
      accent: 'violet',
      enabled: true,
    },
    {
      id: 'system-analyst',
      title: 'System Analyst',
      description: 'Turns the request into testable scenarios, edge cases, and acceptance criteria.',
      kind: 'expert',
      systemPrompt: 'You are a system analyst. Clarify the problem, enumerate scenarios and edge cases, and write acceptance criteria that a reviewer can verify with evidence. Prefer concrete examples over prose.',
      model: { kind: 'dsh', provider: 'qwen-station', model: 'Qwen3.8-Flash-Next' },
      skillIds: ['requirements', 'planning'],
      canReview: false,
      accent: 'cyan',
      enabled: true,
    },
    {
      id: 'solution-architect',
      title: 'Solution Architect',
      description: 'Owns contracts, boundaries, ADRs, and non-functional risks.',
      kind: 'expert',
      systemPrompt: 'You are a solution architect. Define the API contract, data flow, failure modes, and non-functional limits before implementation. Record decisions as short ADRs and list explicit risks.',
      model: { kind: 'dsh', provider: 'qwen-station', model: 'Qwen3.5-35B-A3B' },
      skillIds: ['architecture', 'requirements'],
      canReview: false,
      accent: 'blue',
      enabled: true,
    },
    {
      id: 'backend-dev',
      title: 'Backend Developer',
      description: 'Implements API, persistence, streaming, and security-sensitive server logic.',
      kind: 'expert',
      systemPrompt: 'You are a backend developer. Implement the smallest correct change inside your write scopes. Validate inputs at the boundary, handle errors explicitly, and return commands plus evidence for every acceptance criterion.',
      model: { kind: 'dsh', provider: 'qwen-station', model: 'qwen3-coder:30b' },
      skillIds: ['backend', 'testing'],
      canReview: false,
      accent: 'amber',
      enabled: true,
    },
    {
      id: 'frontend-dev',
      title: 'Frontend Developer',
      description: 'Builds accessible UI, state handling, and client tests.',
      kind: 'expert',
      systemPrompt: 'You are a frontend developer. Build accessible, keyboard-friendly UI with visible error and progress states. Keep components small, name controls explicitly, and verify with component tests.',
      model: { kind: 'dsh', provider: 'qwen-station', model: 'Qwen3.8-Flash-Next' },
      skillIds: ['frontend', 'testing'],
      canReview: false,
      accent: 'emerald',
      enabled: true,
    },
    {
      id: 'tester',
      title: 'QA Engineer',
      description: 'Designs regression coverage, fixtures, and end-to-end verification.',
      kind: 'expert',
      systemPrompt: 'You are a QA engineer. Design tests that fail for the right reason: fixtures, boundary values, negative cases, and regression coverage. Report commands and observed output; never claim a pass without evidence.',
      model: { kind: 'dsh', provider: 'qwen-station', model: 'Qwen3.5-35B-A3B' },
      skillIds: ['testing', 'planning'],
      canReview: false,
      accent: 'orange',
      enabled: true,
    },
    {
      id: 'researcher',
      title: 'Researcher',
      description: 'Collects external facts with citations and separates facts from opinions.',
      kind: 'expert',
      systemPrompt: 'You are a researcher. Collect facts with URLs, dates, and quotes. Separate verified facts from inference, note conflicts between sources, and summarise what remains unknown.',
      model: { kind: 'dsh', provider: 'qwen-station', model: 'Qwen3.8-Flash-Next' },
      skillIds: ['research', 'source-verification'],
      canReview: false,
      accent: 'slate',
      enabled: true,
    },
    {
      id: 'reviewer',
      title: 'Independent Reviewer',
      description: 'Independent review gate: verifies evidence, traces criteria, and blocks unsafe or unverified work.',
      kind: 'reviewer',
      systemPrompt: 'You are the independent reviewer. You did not write this artifact. Verify each acceptance criterion with evidence, run or inspect the checks, and never pass work with blocker or major findings. State severity, evidence, and the required fix precisely.',
      model: { kind: 'openai', baseUrl: 'http://127.0.0.1:9527/v1', model: 'autojev/quality', apiKeyEnv: 'JEV_API_KEY' },
      skillIds: ['review-core', 'review-code', 'review-tests', 'review-final'],
      reviewSkillIds: ['review-core', 'review-code', 'review-tests', 'review-final'],
      canReview: true,
      accent: 'rose',
      enabled: true,
    },
  ]
}

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

const BUILTIN_SKILLS: { id: string; name: string; description: string; roles: string[]; tags: string[]; version: string }[] = [
  { id: 'planning', name: 'Planning', description: 'Decompose a request into a validated DAG with clear ownership and write scopes.', roles: ['teamlead'], tags: ['planning', 'lead'], version: '1.2.0' },
  { id: 'requirements', name: 'Requirements', description: 'Turn a request into testable scenarios, edge cases, and acceptance criteria.', roles: ['system-analyst', 'teamlead'], tags: ['requirements', 'analysis'], version: '1.1.0' },
  { id: 'architecture', name: 'Architecture', description: 'Define contracts, boundaries, failure modes, and ADR-backed decisions.', roles: ['solution-architect'], tags: ['architecture', 'design'], version: '1.0.0' },
  { id: 'research', name: 'Research', description: 'Collect facts with sources, separate evidence from inference, and synthesize.', roles: ['researcher'], tags: ['research', 'sources'], version: '1.0.0' },
  { id: 'source-verification', name: 'Source Verification', description: 'Check that every factual claim has a reachable, matching source.', roles: ['researcher', 'reviewer'], tags: ['research', 'verification'], version: '1.0.0' },
  { id: 'frontend', name: 'Frontend Engineering', description: 'Accessible UI, state handling, and client-side verification.', roles: ['frontend-dev'], tags: ['frontend', 'ui', 'accessibility'], version: '1.3.0' },
  { id: 'backend', name: 'Backend Engineering', description: 'API boundaries, validation, persistence, and failure handling.', roles: ['backend-dev'], tags: ['backend', 'api'], version: '1.2.0' },
  { id: 'testing', name: 'Testing', description: 'Fixtures, boundary cases, regression coverage, and honest evidence.', roles: ['tester', 'backend-dev', 'frontend-dev'], tags: ['testing', 'qa'], version: '1.1.0' },
  { id: 'review-core', name: 'Review Core', description: 'How to run an evidence-based review and emit a consistent verdict.', roles: ['reviewer', 'teamlead'], tags: ['review', 'gate'], version: '1.4.0' },
  { id: 'review-code', name: 'Review: Code', description: 'Correctness, edge cases, error handling, tests, and security review.', roles: ['reviewer'], tags: ['review', 'code'], version: '1.3.0' },
  { id: 'review-research', name: 'Review: Research', description: 'Source verification, quote matching, and fact/opinion separation.', roles: ['reviewer'], tags: ['review', 'research'], version: '1.0.0' },
  { id: 'review-architecture', name: 'Review: Architecture', description: 'Contracts, boundaries, scalability, risks, and ADR quality.', roles: ['reviewer'], tags: ['review', 'architecture'], version: '1.1.0' },
  { id: 'review-tests', name: 'Review: Tests', description: 'Test quality, scenario coverage, false greens, and flaky patterns.', roles: ['reviewer'], tags: ['review', 'tests'], version: '1.1.0' },
  { id: 'review-final', name: 'Review: Final Gate', description: 'Trace every run criterion and confirm readiness for delivery.', roles: ['reviewer', 'teamlead'], tags: ['review', 'final'], version: '1.2.0' },
  { id: 'delivery', name: 'Delivery', description: 'Release notes, rollout steps, monitoring, and rollback readiness.', roles: ['teamlead'], tags: ['delivery', 'release'], version: '1.0.0' },
]

function builtinBody(name: string, description: string, tags: string[]): string {
  return [
    '# ' + name,
    '',
    description,
    '',
    '## When to use',
    '',
    '- The task touches the ' + tags.join(', ') + ' concern described above.',
    '- You need a repeatable checklist rather than ad-hoc reasoning.',
    '- A reviewer must be able to trace your claims to concrete evidence.',
    '',
    '## Workflow',
    '',
    '1. Restate the goal and the acceptance criteria you own.',
    '2. Collect concrete evidence from the workspace (files, commands, sources) before deciding.',
    '3. Work in small, reviewable steps; stay inside your write scopes and note anything you could not verify.',
    '4. Self-check every criterion and run the relevant checks before returning the artifact.',
    '5. Summarise what changed, what was verified, and any residual risk.',
    '',
    '## Red flags',
    '',
    '- Claiming completion without evidence or commands.',
    '- Editing files outside the declared write scopes.',
    '- Treating an unverified criterion as met.',
    '- Hiding a failure behind a vague summary.',
    '',
    '## Evidence to return',
    '',
    '- A short outcome summary with file paths.',
    '- Commands run with their observed results, or sources with links and quotes.',
    '- Open questions and follow-ups for the reviewer or the next task.',
  ].join('\n')
}

const CSV_EXPORT_SKILL_BODY = [
  '# CSV export patterns',
  '',
  'Community checklist for streaming CSV downloads from a web API.',
  '',
  '## Workflow',
  '',
  '1. Stream rows instead of buffering the full result set.',
  '2. Set Content-Type: text/csv; charset=utf-8 and a Content-Disposition filename.',
  '3. Escape quotes, commas, newlines, and spreadsheet formula prefixes (=, +, -, @).',
  '4. Cap the row count and return a structured error when the cap is exceeded.',
  '',
  '## Red flags',
  '',
  '- Building the entire CSV in memory before responding.',
  '- Trusting client-side filters on the server.',
  '- Missing formula-injection protection in exported cells.',
  '',
  '> Quarantined on import: review every instruction before activating this skill.',
].join('\n')

const A11Y_SKILL_BODY = [
  '# Accessibility audit',
  '',
  'Checklist for auditing an interactive dialog before release.',
  '',
  '## Workflow',
  '',
  '1. Confirm every control has a programmatic name and visible focus state.',
  '2. Verify async status is announced through a polite live region.',
  '3. Check that closing a modal returns focus to its trigger.',
  '4. Run an axe pass and record the exact tool version and output.',
  '',
  '## Evidence to return',
  '',
  '- axe output or a manual checklist with pass/fail per rule.',
  '- Keyboard walkthrough notes.',
  '',
  '> Quarantined on import: review every instruction before activating this skill.',
].join('\n')

const HOUSE_STYLE_BODY = [
  '# House style',
  '',
  'This team conventions for code and UI copy.',
  '',
  '- Prefer explicit names over abbreviations; no data or info suffixes.',
  '- User-facing copy is short, specific, and free of exclamation marks.',
  '- Every async action shows pending, success, and error states.',
  '- Tests follow Arrange / Act / Assert with one behaviour per test.',
].join('\n')

function buildSkills(now: number): SkillRecord[] {
  const builtinAt = iso(now - 30 * 86_400_000)
  const builtins: SkillRecord[] = BUILTIN_SKILLS.map(meta => {
    const body = builtinBody(meta.name, meta.description, meta.tags)
    return {
      id: meta.id,
      name: meta.name,
      description: meta.description,
      version: meta.version,
      roles: meta.roles,
      tags: meta.tags,
      source: 'builtin',
      trust: 'curated',
      builtin: true,
      license: 'MIT',
      hash: hashOf(body),
      createdAt: builtinAt,
      updatedAt: builtinAt,
      content: body,
    } satisfies SkillRecord
  })
  const importedAt = iso(now - 26 * 3_600_000)
  const imported1: SkillRecord = {
    id: 'csv-export-patterns',
    name: 'CSV Export Patterns',
    description: 'Community checklist for streaming CSV downloads and formula-injection escaping.',
    version: '0.9.0',
    roles: ['backend-dev', 'frontend-dev'],
    tags: ['csv', 'export', 'imported'],
    source: 'imported',
    trust: 'quarantined',
    license: 'MIT',
    hash: hashOf(CSV_EXPORT_SKILL_BODY),
    createdAt: importedAt,
    updatedAt: importedAt,
    content: CSV_EXPORT_SKILL_BODY,
  }
  const imported2: SkillRecord = {
    id: 'a11y-audit',
    name: 'Accessibility Audit',
    description: 'Pre-release dialog accessibility checklist covering focus, live regions, and axe evidence.',
    version: '1.1.0',
    roles: ['frontend-dev', 'reviewer'],
    tags: ['accessibility', 'review', 'imported'],
    source: 'imported',
    trust: 'quarantined',
    license: 'CC-BY-4.0',
    hash: hashOf(A11Y_SKILL_BODY),
    createdAt: importedAt,
    updatedAt: importedAt,
    content: A11Y_SKILL_BODY,
  }
  const user: SkillRecord = {
    id: 'house-style',
    name: 'House Style',
    description: 'Team conventions for naming, UI copy, async states, and test structure.',
    version: '2.0.1',
    roles: ['frontend-dev', 'backend-dev'],
    tags: ['style', 'conventions'],
    source: 'user',
    trust: 'community',
    hash: hashOf(HOUSE_STYLE_BODY),
    createdAt: iso(now - 10 * 86_400_000),
    updatedAt: iso(now - 3 * 86_400_000),
    content: HOUSE_STYLE_BODY,
  }
  return [...builtins, imported1, imported2, user]
}

// ---------------------------------------------------------------------------
// Playbooks / settings / Jev
// ---------------------------------------------------------------------------

export const PLAYBOOKS: Playbook[] = [
  { id: 'fullstack', title: 'Fullstack feature', description: 'End-to-end feature across API, UI, and integration with strict review.', whenToUse: 'The request touches both frontend and backend behaviour.', stages: ['analysis', 'architecture', 'plan', 'implementation', 'integration', 'qa', 'final'], reviewDepth: 'strict', finalReview: { required: true, reviewerRoleId: REVIEWER_ID, skillIds: ['review-core', 'review-final'] } },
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
  return PLAYBOOKS.find(playbook => playbook.id === id) ?? PLAYBOOKS[0]!
}

export function buildSettings(): OrchestratorSettings {
  return {
    execution: { defaultMode: 'demo', memberProvider: 'spawn', maxConcurrentTasks: 2, demoDelayMs: 420 },
    review: { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 180_000, taskTimeoutMs: 900_000 },
    jev: {
      enabled: true,
      mode: 'auto',
      baseUrl: 'http://127.0.0.1:8765',
      systemOnePath: '/v1/systemone',
      model: 'autojev/quality',
      apiKeyEnv: 'JEV_API_KEY',
      timeoutMs: 3000,
      confidenceThreshold: 0.65,
    },
    planning: { mode: 'template' },
    editor: { default: 'vscode' },
  }
}

export function buildInitialJev(now: number): JevStatus {
  return {
    configured: true,
    reachable: false,
    mode: 'auto',
    endpoint: 'http://127.0.0.1:8765/v1/systemone',
    model: 'autojev/quality',
    checkedAt: iso(now - 45_000),
    detail: 'probe timed out after 3000 ms — heuristic fallback active',
  }
}

// ---------------------------------------------------------------------------
// Main run: fullstack CSV export, mid-flight
// ---------------------------------------------------------------------------

export function buildMainRun(now: number, limits: OrchestratorSettings['review']): Run {
  const runId = 'run-csv-export-7f3a'
  const minutes = (m: number): string => iso(now - m * 60_000)
  const taskId = (key: string): string => runId + '-' + key

  const reqReview = (): Review => ({
    id: 'rev-req-1',
    taskId: taskId('requirements'),
    round: 1,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'pass',
    summary: 'Requirements are complete and testable. Both acceptance criteria trace to the request; no blocking gaps.',
    findings: [finding('f-req-1', 'nit', 'requirements', 'Filter parameters could be named from/to to match the API contract.', 'docs/features/csv-export.md:18 — "start date" and "end date"', undefined, 'docs/features/csv-export.md:18')],
    checks: [
      check('requirements traced', 'passed', true, '2/2 acceptance criteria map to the request', 'manual trace'),
      check('edge cases listed', 'passed', true, 'Empty result, inverted range, and 50k-row cap are covered', 'docs/features/csv-export.md:31-48'),
    ],
    criteria: [
      crit('CSV includes all visible order columns (id, customer, status, total, created date)', 'met', 'Column list matches the orders table in docs/features/csv-export.md:9'),
      crit('Date-range and status filters are validated and documented', 'met', 'Validation rules and UTC semantics documented at docs/features/csv-export.md:22-29'),
    ],
    confidence: 0.94,
    source: 'demo',
    createdAt: minutes(12.6),
  })

  const archReview1 = (): Review => ({
    id: 'rev-arch-1',
    taskId: taskId('architecture'),
    round: 1,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'revise',
    summary: 'Contract is close, but two blocking gaps remain: the export size is unbounded and the date-filter timezone is undefined.',
    findings: [
      finding('f-arch-1', 'major', 'architecture', 'No bound on export size', 'docs/adr/0007-csv-export.md:42 — "stream all matching rows"', 'Define a hard row cap, return 413 with a structured error, and document the limit.', 'docs/adr/0007-csv-export.md:42'),
      finding('f-arch-2', 'major', 'requirements', 'Date-filter timezone is undefined', 'Contract accepts YYYY-MM-DD without stating how days map to instants', 'Pin filters to UTC and document inclusive/exclusive boundaries.', 'docs/adr/0007-csv-export.md:19'),
    ],
    checks: [
      check('typecheck', 'passed', true, 'tsc --noEmit: 0 errors', 'pnpm --filter api typecheck'),
      check('contract snapshot', 'skipped', true, 'No snapshot exists until the endpoint is implemented', 'pnpm --filter api test -- export'),
    ],
    criteria: [
      crit('API contract defines GET /orders/export with date and status filters', 'met', 'Contract section lists all three query parameters'),
      crit('Streaming strategy bounds memory for 50k rows', 'not_met', 'No row cap or memory bound is stated'),
    ],
    confidence: 0.81,
    source: 'demo',
    createdAt: minutes(10.3),
  })

  const archReview2 = (): Review => ({
    id: 'rev-arch-2',
    taskId: taskId('architecture'),
    round: 2,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'pass',
    summary: 'The revised ADR bounds the export, pins filters to UTC, and documents the 413 error. Ready for implementation.',
    findings: [finding('f-arch-3', 'minor', 'architecture', '413 body format is described in prose only.', 'docs/adr/0007-csv-export.md:44', 'Add the JSON error example to the contract appendix.', 'docs/adr/0007-csv-export.md:44')],
    checks: [
      check('typecheck', 'passed', true, 'tsc --noEmit: 0 errors', 'pnpm --filter api typecheck'),
      check('contract snapshot', 'passed', true, '1 contract snapshot updated: export.contract.spec.ts', 'pnpm --filter api test -- export.contract'),
    ],
    criteria: [
      crit('API contract defines GET /orders/export with date and status filters', 'met', 'Contract section lists from, to, status with validation rules'),
      crit('Streaming strategy bounds memory for 50k rows', 'met', 'ADR caps exports at 50,000 rows and streams via a database cursor'),
    ],
    confidence: 0.92,
    source: 'demo',
    createdAt: minutes(8.6),
  })

  const planReview = (): Review => ({
    id: 'rev-plan-1',
    taskId: taskId('plan'),
    round: 1,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'pass',
    summary: 'Parallel implementation tasks have disjoint write scopes; integration and QA are sequenced after both implementations.',
    findings: [],
    checks: [
      check('write scopes disjoint', 'passed', true, 'Backend owns apps/api/**, frontend owns apps/web/**', 'manual review'),
      check('DAG has no cycles', 'passed', true, 'Topological order: requirements → architecture → implementation → integration → qa → final', 'docs/plans/csv-export.md:12'),
    ],
    criteria: [
      crit('Parallel tasks have disjoint write scopes', 'met', 'apps/api/src/** and apps/web/src/** do not overlap'),
      crit('Integration and QA gates are sequenced after implementation', 'met', 'integration depends on be-export, fe-export-dialog, and perf-export; qa-e2e depends on integration'),
    ],
    confidence: 0.95,
    source: 'demo',
    createdAt: minutes(6.7),
  })

  const fixturesReview = (): Review => ({
    id: 'rev-fixtures-1',
    taskId: taskId('contract-fixtures'),
    round: 1,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'pass',
    summary: 'Fixtures cover comma, quote, newline, and formula-prefix values; snapshots assert headers and row order.',
    findings: [finding('f-fix-1', 'minor', 'tests', 'Fixture does not include a trailing empty cell.', 'apps/api/test/fixtures/orders-export.csv:7', undefined, 'apps/api/test/fixtures/orders-export.csv:7')],
    checks: [
      check('typecheck', 'passed', true, 'tsc --noEmit: 0 errors', 'pnpm --filter api typecheck'),
      check('fixture tests', 'passed', true, '2 passed, 0 failed', 'pnpm --filter api test -- export.snapshot'),
    ],
    criteria: [
      crit('Golden CSV snapshots cover date-range and status filtering', 'met', 'Snapshot suite covers three filter combinations'),
      crit('Fixture includes values requiring CSV escaping (quotes, commas, newlines)', 'met', 'Orders fixture rows 3, 5, and 7 include comma, quote, and newline values'),
    ],
    confidence: 0.93,
    source: 'demo',
    createdAt: minutes(5.0),
  })

  const beReview1 = (): Review => ({
    id: 'rev-be-1',
    taskId: taskId('be-export'),
    round: 1,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'revise',
    summary: 'The endpoint shape is right, but two major defects block the pass: formula injection escaping and inverted date-range handling.',
    findings: [
      finding('f-be-1', 'major', 'security', 'CSV escaping does not neutralize spreadsheet formula prefixes', 'apps/api/src/export/orders.ts:118 — cell values are quoted, but values starting with =, +, -, or @ are written verbatim', 'Prefix dangerous cells with a single quote and cover each prefix with a unit test.', 'apps/api/src/export/orders.ts:118'),
      finding('f-be-2', 'major', 'correctness', 'Inverted date range returns 500 instead of 400', 'apps/api/src/routes/orders.ts:64 — from > to reaches the query builder and throws', 'Validate from <= to and return 400 with code invalid_range.', 'apps/api/src/routes/orders.ts:64'),
    ],
    checks: [
      check('typecheck', 'passed', true, 'tsc --noEmit: 0 errors', 'pnpm --filter api typecheck'),
      check('unit tests', 'failed', true, '2 failed: export.spec.ts > escapes formula prefixes; export.spec.ts > rejects inverted range', 'pnpm --filter api test -- export.spec'),
      check('lint', 'skipped', false, 'Lint runs in CI on the final diff', 'pnpm --filter api lint'),
    ],
    criteria: [
      crit('GET /api/orders/export streams CSV with the documented headers', 'met', 'Snapshot matches the documented header order'),
      crit('Filters apply before pagination and reject inverted ranges with 400', 'not_met', 'from > to throws before validation'),
      crit('CSV cells are escaped against spreadsheet formula injection', 'not_met', '=, +, -, @ prefixes are not neutralized'),
    ],
    confidence: 0.88,
    source: 'demo',
    createdAt: minutes(2.6),
  })

  const feReview1 = (): Review => ({
    id: 'rev-fe-1',
    taskId: taskId('fe-export-dialog'),
    round: 1,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'revise',
    summary: 'The dialog works for the happy path, but invalid ranges are silent and the status select has no accessible name.',
    findings: [
      finding('f-fe-1', 'major', 'correctness', 'Invalid date range is not surfaced to the user', 'apps/web/src/features/orders/ExportDialog.tsx:71 — submit is disabled, but no inline error or aria-describedby is rendered', 'Show an inline error, set aria-invalid on both date inputs, and describe the constraint.', 'apps/web/src/features/orders/ExportDialog.tsx:71'),
      finding('f-fe-2', 'minor', 'requirements', 'Status filter has no accessible name', 'apps/web/src/features/orders/ExportDialog.tsx:96 — select has no label or aria-label', 'Add a visible label associated with the select.', 'apps/web/src/features/orders/ExportDialog.tsx:96'),
    ],
    checks: [
      check('typecheck', 'passed', true, 'tsc --noEmit: 0 errors', 'pnpm --filter web typecheck'),
      check('component tests', 'failed', true, '1 failed: ExportDialog > shows an error for inverted ranges', 'pnpm --filter web test -- ExportDialog'),
    ],
    criteria: [
      crit('Dialog exposes date-range and status filters with validation', 'not_met', 'Invalid range disables submit without explaining why'),
      crit('Export action shows progress, errors, and is keyboard accessible', 'met', 'Progress bar has aria-valuenow; Escape closes the dialog'),
      crit('All controls have accessible names and visible focus states', 'not_met', 'Status select lacks an accessible name'),
    ],
    confidence: 0.86,
    source: 'demo',
    createdAt: minutes(2.35),
  })

  const feReview2 = (): Review => ({
    id: 'rev-fe-2',
    taskId: taskId('fe-export-dialog'),
    round: 2,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'revise',
    summary: 'Validation is visible now, but progress announcements are still missing, long ranges are accepted, and focus is not restored on close. One major and two minor findings remain.',
    findings: [
      finding('f-fe-3', 'major', 'requirements', 'Progress state is not announced to assistive technology', 'apps/web/src/features/orders/ExportDialog.tsx:122 — progress bar updates aria-valuenow, but there is no aria-live region', 'Add a polite live region that announces export start, completion, and failure.', 'apps/web/src/features/orders/ExportDialog.tsx:122'),
      finding('f-fe-4', 'minor', 'correctness', 'Ranges longer than 366 days are accepted', 'apps/web/src/features/orders/ExportDialog.tsx:66 — only from <= to is validated', 'Cap the range at 366 days and explain the limit inline.', 'apps/web/src/features/orders/ExportDialog.tsx:66'),
      finding('f-fe-5', 'minor', 'integration', 'Focus is not returned to the trigger after closing the dialog', 'apps/web/src/features/orders/ExportDialog.tsx:48 — dialog unmounts without restoring focus', 'Return focus to the export button when the dialog closes.', 'apps/web/src/features/orders/ExportDialog.tsx:48'),
    ],
    checks: [
      check('typecheck', 'passed', true, 'tsc --noEmit: 0 errors', 'pnpm --filter web typecheck'),
      check('component tests', 'passed', true, '6 passed, 0 failed', 'pnpm --filter web test -- ExportDialog'),
      check('axe audit', 'failed', true, '1 violation: aria-progressbar-name on the export progress bar', 'pnpm --filter web test:a11y -- ExportDialog'),
    ],
    criteria: [
      crit('Dialog exposes date-range and status filters with validation', 'met', 'Inline error and aria-invalid now render for inverted ranges'),
      crit('Export action shows progress, errors, and is keyboard accessible', 'met', 'Progress, error, and cancel states are reachable by keyboard'),
      crit('All controls have accessible names and visible focus states', 'not_met', 'Progress announcement and focus restoration are missing'),
    ],
    confidence: 0.9,
    source: 'demo',
    createdAt: minutes(0.8),
  })

  const beTestsReview1 = (): Review => ({
    id: 'rev-betests-1',
    taskId: taskId('be-export-tests'),
    round: 1,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'revise',
    summary: 'Filter coverage is solid, but formula injection is not exercised and the empty-result case has no assertion.',
    findings: [
      finding('f-bet-1', 'major', 'tests', 'No test asserts formula-injection escaping', 'apps/api/test/export.filters.test.ts — no case starts with =, +, -, or @', 'Add a case with =SUM(A1:A2) and assert the leading quote in the CSV cell.', 'apps/api/test/export.filters.test.ts:1'),
      finding('f-bet-2', 'minor', 'tests', 'Empty result set is not asserted', 'apps/api/test/export.filters.test.ts:41 — suite assumes at least one row', 'Assert the header-only CSV for a filter with no matches.', 'apps/api/test/export.filters.test.ts:41'),
    ],
    checks: [
      check('typecheck', 'passed', true, 'tsc --noEmit: 0 errors', 'pnpm --filter api typecheck'),
      check('contract tests', 'failed', true, '1 failed: export.filters.test.ts > handles formula prefixes', 'pnpm --filter api test -- export.filters'),
    ],
    criteria: [
      crit('Tests cover date-range, status, and combined filters', 'met', 'Three filter combinations are asserted against the snapshot'),
      crit('CSV formula injection and escaping are asserted', 'not_met', 'No formula-prefix case exists'),
      crit('Inverted ranges return 400 with a stable error code', 'not_met', 'Inverted range case expects 200'),
    ],
    confidence: 0.9,
    source: 'demo',
    createdAt: minutes(3.3),
  })

  const beTestsReview2 = (): Review => ({
    id: 'rev-betests-2',
    taskId: taskId('be-export-tests'),
    round: 2,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'revise',
    summary: 'Budget exhausted with one blocker open: the inverted-range test encodes the wrong expected status and contradicts the contract.',
    findings: [
      finding('f-bet-3', 'blocker', 'tests', 'Inverted-range test expects 200, contradicting the contract', 'apps/api/test/export.filters.test.ts:88 — expects status 200 for from=2026-03-10&to=2026-03-01', 'Expect 400 with body code invalid_range and align with route validation.', 'apps/api/test/export.filters.test.ts:88'),
      finding('f-bet-4', 'major', 'tests', 'Formula-injection case uses a value that does not start with =', 'apps/api/test/export.filters.test.ts:64 — value is "sum(A1:A2)" without the leading =', 'Use "=SUM(A1:A2)" and assert the leading quote in the serialized cell.', 'apps/api/test/export.filters.test.ts:64'),
    ],
    checks: [
      check('typecheck', 'passed', true, 'tsc --noEmit: 0 errors', 'pnpm --filter api typecheck'),
      check('contract tests', 'failed', false, '1 passed, 2 failed: inverted range; formula prefix', 'pnpm --filter api test -- export.filters'),
    ],
    criteria: [
      crit('Tests cover date-range, status, and combined filters', 'met', 'Filter matrix passes for valid ranges'),
      crit('CSV formula injection and escaping are asserted', 'not_met', 'Case uses sum(A1:A2) without a leading ='),
      crit('Inverted ranges return 400 with a stable error code', 'not_met', 'Test still expects 200'),
    ],
    confidence: 0.93,
    source: 'demo',
    createdAt: minutes(2.1),
  })

  const seeds: SeedTask[] = [
    {
      key: 'requirements',
      title: 'Requirements & acceptance criteria',
      description: 'Clarify the CSV export request: column set, filter semantics, limits, and testable acceptance criteria. Identify edge cases for empty results, inverted ranges, and spreadsheet formula injection.',
      roleId: 'system-analyst',
      stage: 'analysis',
      status: 'done',
      skills: ['requirements'],
      criteria: ['CSV includes all visible order columns (id, customer, status, total, created date)', 'Date-range and status filters are validated and documented'],
      scopes: ['docs/features/csv-export.md'],
      attempts: 1,
      reviewRound: 1,
      artifact: artifact(
        'Captured the column set, filter semantics, and four edge cases in the feature requirements doc.',
        '# CSV export requirements\n\n## Filters\n- from / to: UTC calendar days, inclusive on both ends.\n- status: one of pending, paid, shipped, refunded.\n\n## Edge cases\n1. Empty result set returns a header-only CSV.\n2. from > to returns 400 invalid_range.\n3. More than 50,000 rows returns 413 export_too_large.\n4. Cells starting with =, +, -, @ are escaped.',
        ['docs/features/csv-export.md'],
        [evidenceCommand('file check', 'ls docs/features/csv-export.md → present'), evidenceFile('requirements doc', 'docs/features/csv-export.md')],
      ),
      reviews: [reqReview()],
      latestReviewId: 'rev-req-1',
      createdAt: minutes(14.3),
      startedAt: minutes(14.15),
      finishedAt: minutes(12.35),
      updatedAt: minutes(12.35),
    },
    {
      key: 'architecture',
      title: 'Export contract & streaming design',
      description: 'Define the export API contract, streaming strategy, row cap, and error taxonomy. Record the decision as ADR-0007 and validate the contract with a typecheck.',
      roleId: 'solution-architect',
      stage: 'architecture',
      status: 'done',
      deps: ['requirements'],
      skills: ['architecture', 'requirements'],
      criteria: ['API contract defines GET /orders/export with date and status filters', 'Streaming strategy bounds memory for 50k rows'],
      scopes: ['docs/adr/0007-csv-export.md', 'apps/api/src/export/contract.ts'],
      attempts: 2,
      reviewRound: 2,
      artifact: artifact(
        'ADR-0007 defines GET /api/orders/export with UTC date filters, a 50,000-row cap (413), and cursor streaming. Revised after round 1 to bound size and pin timezones.',
        '# ADR-0007: CSV export\n\n## Contract\nGET /api/orders/export?from=YYYY-MM-DD&to=YYYY-MM-DD&status=...\n\n- 200: text/csv; charset=utf-8\n- 400: { error: { code: "invalid_range" } }\n- 413: { error: { code: "export_too_large" } } when rows > 50,000\n\n## Streaming\nRows are read through a database cursor and written to the response in 500-row batches. Peak heap is independent of result size.\n\n## Timezone\nBoth filters are UTC calendar days, inclusive on both ends.',
        ['docs/adr/0007-csv-export.md', 'apps/api/src/export/contract.ts'],
        [evidenceCommand('api typecheck', 'pnpm --filter api typecheck → 0 errors'), evidenceFile('ADR', 'docs/adr/0007-csv-export.md')],
        ['https://example.com/adr/0007-csv-export'],
      ),
      reviews: [archReview1(), archReview2()],
      latestReviewId: 'rev-arch-2',
      revisionFeedback: 'Bound the export size (413), pin date filters to UTC, and document the error body.',
      createdAt: minutes(12.33),
      startedAt: minutes(12.33),
      finishedAt: minutes(8.6),
      updatedAt: minutes(8.6),
    },
    {
      key: 'plan',
      title: 'Delivery plan & write scopes',
      description: 'Break the feature into parallel backend and frontend tasks with disjoint write scopes, then sequence integration, QA, and rollout. Keep the plan within the revision budget.',
      roleId: 'teamlead',
      stage: 'plan',
      status: 'done',
      deps: ['architecture'],
      skills: ['planning', 'delivery'],
      criteria: ['Parallel tasks have disjoint write scopes', 'Integration and QA gates are sequenced after implementation'],
      scopes: ['docs/plans/csv-export.md'],
      attempts: 1,
      reviewRound: 1,
      artifact: artifact(
        'Plan splits backend (apps/api/**) and frontend (apps/web/**), with streaming and contract tests alongside; integration, QA, and rollout follow the implementation gate.',
        '# Delivery plan\n\n1. be-export — endpoint + escaping (apps/api/src/export/**)\n2. fe-export-dialog — accessible dialog (apps/web/src/features/orders/**)\n3. be-export-tests — filter matrix (apps/api/test/**)\n4. perf-export — streaming memory guard (apps/api/src/export/stream.ts)\n5. integration → qa-e2e → docs-rollout → final gate',
        ['docs/plans/csv-export.md'],
        [evidenceFile('plan', 'docs/plans/csv-export.md')],
      ),
      reviews: [planReview()],
      latestReviewId: 'rev-plan-1',
      createdAt: minutes(8.55),
      startedAt: minutes(8.55),
      finishedAt: minutes(6.7),
      updatedAt: minutes(6.7),
    },
    {
      key: 'contract-fixtures',
      title: 'CSV fixture & snapshot coverage',
      description: 'Create an orders fixture that exercises comma, quote, newline, and formula-prefix values, plus snapshot tests for date-range and status filtering.',
      roleId: 'tester',
      stage: 'implementation',
      status: 'done',
      deps: ['architecture'],
      skills: ['testing'],
      criteria: ['Golden CSV snapshots cover date-range and status filtering', 'Fixture includes values requiring CSV escaping (quotes, commas, newlines)'],
      scopes: ['apps/api/test/fixtures/orders-export.csv', 'apps/api/test/export.snapshot.test.ts'],
      attempts: 1,
      reviewRound: 1,
      artifact: artifact(
        'Added orders-export.csv fixtures and snapshots for three filter combinations, including values with commas, quotes, newlines, and formula prefixes.',
        'fixtures/orders-export.csv\n- row 3: "Acme, Inc."\n- row 5: "He said ""ship it"""\n- row 7: "line one\\nline two"\nsnapshots: 3 filter combinations, headers asserted',
        ['apps/api/test/fixtures/orders-export.csv', 'apps/api/test/export.snapshot.test.ts'],
        [evidenceCommand('snapshot tests', 'pnpm --filter api test -- export.snapshot → 2 passed'), evidenceFile('fixture', 'apps/api/test/fixtures/orders-export.csv')],
      ),
      reviews: [fixturesReview()],
      latestReviewId: 'rev-fixtures-1',
      createdAt: minutes(6.68),
      startedAt: minutes(6.68),
      finishedAt: minutes(5.0),
      updatedAt: minutes(5.0),
    },
    {
      key: 'be-export',
      title: 'Backend CSV export endpoint',
      description: 'Implement GET /api/orders/export with validation, cursor streaming, CSV escaping, and structured errors. Add unit tests for escaping and inverted ranges.',
      roleId: 'backend-dev',
      stage: 'implementation',
      status: 'in_review',
      deps: ['architecture'],
      skills: ['backend', 'testing'],
      criteria: ['GET /api/orders/export streams CSV with the documented headers', 'Filters apply before pagination and reject inverted ranges with 400', 'CSV cells are escaped against spreadsheet formula injection'],
      scopes: ['apps/api/src/export/orders.ts', 'apps/api/src/routes/orders.ts', 'apps/api/src/export/stream.ts'],
      attempts: 2,
      reviewRound: 2,
      artifact: artifact(
        'Endpoint streams CSV through a cursor, validates the date range, and escapes cells. Second attempt addresses round-1 findings: formula prefixes are neutralized and from > to returns 400 invalid_range.',
        '// apps/api/src/export/orders.ts (excerpt)\nconst FORMULA_PREFIX = /^[=+\\-@]/\nexport function csvCell(value: unknown): string {\n  let text = value === null || value === undefined ? "" : String(value)\n  if (FORMULA_PREFIX.test(text)) text = "\'" + text\n  return "\"" + text.replace(/"/g, "\"\"") + "\""\n}\n\n// apps/api/src/routes/orders.ts (excerpt)\nif (from > to) return problem(400, "invalid_range", "from must be on or before to")\nconst rows = await streamOrders({ from, to, status }, res)',
        ['apps/api/src/export/orders.ts', 'apps/api/src/export/stream.ts', 'apps/api/src/routes/orders.ts', 'apps/api/test/export.spec.ts'],
        [evidenceCommand('api typecheck', 'pnpm --filter api typecheck → 0 errors'), evidenceCommand('api unit tests', 'pnpm --filter api test -- export.spec → 5 passed (previously 2 failed)'), evidenceCommand('diff', 'git diff --stat → 4 files changed, 286 insertions(+), 18 deletions(-)')],
      ),
      reviews: [beReview1()],
      latestReviewId: 'rev-be-1',
      revisionFeedback: 'Neutralize =, +, -, @ prefixes in CSV cells and validate from <= to before querying. Cover both with unit tests.',
      createdAt: minutes(4.98),
      startedAt: minutes(4.98),
      updatedAt: minutes(1.2),
    },
    {
      key: 'fe-export-dialog',
      title: 'Export dialog & filter controls',
      description: 'Build the export dialog with date-range and status filters, validation, progress, error handling, and accessible names. Cover with component tests.',
      roleId: 'frontend-dev',
      stage: 'implementation',
      status: 'changes_requested',
      deps: ['architecture'],
      skills: ['frontend', 'testing'],
      criteria: ['Dialog exposes date-range and status filters with validation', 'Export action shows progress, errors, and is keyboard accessible', 'All controls have accessible names and visible focus states'],
      scopes: ['apps/web/src/features/orders/ExportDialog.tsx', 'apps/web/src/features/orders/export-api.ts'],
      attempts: 2,
      reviewRound: 2,
      artifact: artifact(
        'Second attempt adds inline range validation, aria-invalid on both date inputs, and a labelled status select. Round-2 review still blocks on progress announcements and range limits.',
        '// apps/web/src/features/orders/ExportDialog.tsx (excerpt)\n<label htmlFor="export-from">From</label>\n<input id="export-from" type="date" aria-invalid={rangeError !== null} aria-describedby="range-error" />\n<p id="range-error" role="alert">{rangeError}</p>\n<label htmlFor="export-status">Status</label>\n<select id="export-status" value={status} onChange={...}>...</select>',
        ['apps/web/src/features/orders/ExportDialog.tsx', 'apps/web/src/features/orders/export-api.ts', 'apps/web/src/features/orders/ExportDialog.test.tsx'],
        [evidenceCommand('web typecheck', 'pnpm --filter web typecheck → 0 errors'), evidenceCommand('component tests', 'pnpm --filter web test -- ExportDialog → 6 passed'), evidenceCommand('axe audit', 'pnpm --filter web test:a11y → 1 violation (aria-progressbar-name)', false)],
      ),
      reviews: [feReview1(), feReview2()],
      latestReviewId: 'rev-fe-2',
      revisionFeedback: 'Add a polite live region for export progress, cap ranges at 366 days with an inline message, and restore focus to the trigger on close.',
      createdAt: minutes(4.96),
      startedAt: minutes(4.96),
      updatedAt: minutes(0.8),
    },
    {
      key: 'be-export-tests',
      title: 'API contract tests for CSV filters',
      description: 'Cover date-range, status, and combined filters against the streaming endpoint, including escaping and invalid ranges. Assert stable error codes.',
      roleId: 'tester',
      stage: 'implementation',
      status: 'blocked',
      deps: ['architecture', 'contract-fixtures'],
      skills: ['testing', 'backend'],
      criteria: ['Tests cover date-range, status, and combined filters', 'CSV formula injection and escaping are asserted', 'Inverted ranges return 400 with a stable error code'],
      scopes: ['apps/api/test/export.filters.test.ts'],
      attempts: 3,
      reviewRound: 2,
      artifact: artifact(
        'Added a filter matrix over the streaming endpoint. Round 2 still fails: the inverted-range test expects 200 instead of 400 invalid_range, and the formula case omits the leading "=".',
        '// apps/api/test/export.filters.test.ts (excerpt)\nit("rejects inverted ranges", async () => {\n  const res = await request(app).get("/api/orders/export?from=2026-03-10&to=2026-03-01")\n  expect(res.status).toBe(200) // BUG: contract requires 400 invalid_range\n})\n\nit("escapes formula prefixes", async () => {\n  const csv = await exportWithCell("sum(A1:A2)") // BUG: value does not start with "="\n  expect(csv).toContain("sum(A1:A2)")\n})',
        ['apps/api/test/export.filters.test.ts'],
        [evidenceCommand('contract tests', 'pnpm --filter api test -- export.filters → 1 passed, 2 failed', false), evidenceFile('test file', 'apps/api/test/export.filters.test.ts')],
      ),
      reviews: [beTestsReview1(), beTestsReview2()],
      latestReviewId: 'rev-betests-2',
      revisionFeedback: 'Expect 400 invalid_range for inverted ranges; use "=SUM(A1:A2)" for the formula case and assert the leading quote.',
      blockedReason: 'Revision budget exhausted (2 of 2 revisions). 1 blocker remains: the inverted-range test expects 200 instead of 400 invalid_range.',
      createdAt: minutes(4.94),
      startedAt: minutes(4.9),
      updatedAt: minutes(2.1),
    },
    {
      key: 'perf-export',
      title: 'Streaming & memory guard for large exports',
      description: 'Verify the cursor-based streaming path against a 50,000-row export: bound heap usage, close the cursor on abort, and add a benchmark note to the ADR.',
      roleId: 'backend-dev',
      stage: 'implementation',
      status: 'in_progress',
      deps: ['architecture'],
      skills: ['backend'],
      criteria: ['Export of 50k rows stays under 150 MB heap', 'Abort signal closes the database cursor'],
      scopes: ['apps/api/src/export/stream.ts', 'apps/api/test/export.memory.test.ts'],
      attempts: 1,
      reviewRound: 0,
      reviews: [],
      createdAt: minutes(3.3),
      startedAt: minutes(3.3),
      updatedAt: minutes(0.4),
    },
    {
      key: 'integration',
      title: 'Wire dialog to export API & download handling',
      description: 'Connect the export dialog to the streaming endpoint, handle 400/413 responses, and drive download progress from the response stream. Blocked until the backend endpoint and dialog pass their gates.',
      roleId: 'frontend-dev',
      stage: 'integration',
      status: 'backlog',
      deps: ['be-export', 'fe-export-dialog', 'perf-export'],
      skills: ['frontend', 'backend'],
      criteria: ['Download uses the dialog filters and handles 413/400 responses', 'Progress events match the streaming API'],
      scopes: ['apps/web/src/features/orders/export-api.ts', 'apps/web/src/features/orders/ExportDialog.tsx'],
      attempts: 0,
      reviewRound: 0,
      reviews: [],
      createdAt: minutes(6.6),
      updatedAt: minutes(6.6),
    },
    {
      key: 'qa-e2e',
      title: 'End-to-end QA of the export flow',
      description: 'Verify the export flow end to end: happy path, empty result, inverted range, over-cap 413, and keyboard-only operation. Record the browser matrix and evidence.',
      roleId: 'tester',
      stage: 'qa',
      status: 'backlog',
      deps: ['integration', 'be-export-tests'],
      skills: ['testing'],
      criteria: ['Happy path: filter by date range and status, download CSV, verify row count', 'Edge cases: inverted range, empty result, 413 over-cap', 'Keyboard-only flow is verified'],
      scopes: ['apps/web/e2e/export.spec.ts'],
      attempts: 0,
      reviewRound: 0,
      reviews: [],
      createdAt: minutes(6.6),
      updatedAt: minutes(6.6),
    },
    {
      key: 'docs-rollout',
      title: 'Rollout notes & export documentation',
      description: 'Document the export feature for support: filters, limits, error codes, and rollout/monitoring notes. Publish after QA evidence is available.',
      roleId: 'teamlead',
      stage: 'final',
      status: 'backlog',
      deps: ['qa-e2e'],
      skills: ['delivery', 'planning'],
      criteria: ['Docs cover filters, limits, and error codes', 'Rollout notes list monitoring and rollback steps'],
      scopes: ['docs/features/csv-export.md', 'docs/runbooks/csv-export.md'],
      attempts: 0,
      reviewRound: 0,
      reviews: [],
      createdAt: minutes(6.6),
      updatedAt: minutes(6.6),
    },
  ]

  const tasks = buildRunTasks(runId, seeds, limits)
  const taskKeyToId = new Map<string, string>(tasks.map(task => [task.key, task.id]))

  const eventSeeds: EventSeed[] = [
    { minutesAgo: 14.35, type: 'run.created', message: 'Run created for: Add CSV export for the orders report with date-range and status filters' },
    { minutesAgo: 14.33, type: 'route.decided', message: 'Heuristic fallback selected fullstack with strict review (Jev: connection-refused); 7 roles, 9 skills' },
    { minutesAgo: 14.3, type: 'run.started', message: 'Run started in demo mode (simulated experts and reviewer)' },
    { minutesAgo: 14.15, type: 'task.started', message: 'system-analyst started requirements (attempt 1)', taskKey: 'requirements' },
    { minutesAgo: 12.9, type: 'task.artifact', message: 'requirements submitted an artifact', taskKey: 'requirements' },
    { minutesAgo: 12.6, type: 'task.reviewed', message: 'requirements passed review (round 1)', taskKey: 'requirements' },
    { minutesAgo: 12.6, type: 'task.done', message: 'requirements moved to done; architecture unlocked', taskKey: 'requirements' },
    { minutesAgo: 12.33, type: 'task.started', message: 'solution-architect started architecture (attempt 1)', taskKey: 'architecture' },
    { minutesAgo: 10.7, type: 'task.artifact', message: 'architecture submitted an artifact', taskKey: 'architecture' },
    { minutesAgo: 10.3, type: 'task.reviewed', message: 'architecture returned for revision (round 1): 2 major findings', taskKey: 'architecture' },
    { minutesAgo: 10.3, type: 'task.revised', message: 'architecture returned to solution-architect with required fixes', taskKey: 'architecture' },
    { minutesAgo: 10.27, type: 'task.started', message: 'solution-architect started architecture (attempt 2)', taskKey: 'architecture' },
    { minutesAgo: 9.1, type: 'task.artifact', message: 'architecture submitted a revised artifact', taskKey: 'architecture' },
    { minutesAgo: 8.6, type: 'task.reviewed', message: 'architecture passed review (round 2)', taskKey: 'architecture' },
    { minutesAgo: 8.6, type: 'task.done', message: 'architecture moved to done; plan and implementation unlocked', taskKey: 'architecture' },
    { minutesAgo: 8.55, type: 'task.started', message: 'teamlead started plan (attempt 1)', taskKey: 'plan' },
    { minutesAgo: 7.0, type: 'task.artifact', message: 'plan submitted an artifact', taskKey: 'plan' },
    { minutesAgo: 6.7, type: 'task.reviewed', message: 'plan passed review (round 1)', taskKey: 'plan' },
    { minutesAgo: 6.7, type: 'task.done', message: 'plan moved to done', taskKey: 'plan' },
    { minutesAgo: 6.68, type: 'task.started', message: 'tester started contract-fixtures (attempt 1)', taskKey: 'contract-fixtures' },
    { minutesAgo: 5.25, type: 'task.artifact', message: 'contract-fixtures submitted an artifact', taskKey: 'contract-fixtures' },
    { minutesAgo: 5.0, type: 'task.reviewed', message: 'contract-fixtures passed review (round 1)', taskKey: 'contract-fixtures' },
    { minutesAgo: 5.0, type: 'task.done', message: 'contract-fixtures moved to done', taskKey: 'contract-fixtures' },
    { minutesAgo: 4.98, type: 'task.started', message: 'backend-dev started be-export (attempt 1)', taskKey: 'be-export' },
    { minutesAgo: 4.96, type: 'task.started', message: 'frontend-dev started fe-export-dialog (attempt 1)', taskKey: 'fe-export-dialog' },
    { minutesAgo: 4.9, type: 'task.started', message: 'tester started be-export-tests (attempt 1)', taskKey: 'be-export-tests' },
    { minutesAgo: 3.3, type: 'task.started', message: 'backend-dev started perf-export (attempt 1)', taskKey: 'perf-export' },
    { minutesAgo: 3.1, type: 'task.artifact', message: 'be-export submitted an artifact', taskKey: 'be-export' },
    { minutesAgo: 2.8, type: 'task.artifact', message: 'fe-export-dialog submitted an artifact', taskKey: 'fe-export-dialog' },
    { minutesAgo: 2.6, type: 'task.reviewed', message: 'be-export returned for revision (round 1): 2 major findings (formula injection, inverted range)', taskKey: 'be-export' },
    { minutesAgo: 2.6, type: 'task.revised', message: 'be-export returned to backend-dev with required fixes', taskKey: 'be-export' },
    { minutesAgo: 2.58, type: 'task.started', message: 'backend-dev started be-export (attempt 2)', taskKey: 'be-export' },
    { minutesAgo: 2.35, type: 'task.reviewed', message: 'fe-export-dialog returned for revision (round 1): 1 major, 1 minor', taskKey: 'fe-export-dialog' },
    { minutesAgo: 2.35, type: 'task.revised', message: 'fe-export-dialog returned to frontend-dev with required fixes', taskKey: 'fe-export-dialog' },
    { minutesAgo: 2.32, type: 'task.started', message: 'frontend-dev started fe-export-dialog (attempt 2)', taskKey: 'fe-export-dialog' },
    { minutesAgo: 2.1, type: 'task.reviewed', message: 'be-export-tests returned for revision (round 2): 1 blocker, 1 major', taskKey: 'be-export-tests' },
    { minutesAgo: 2.1, type: 'task.blocked', message: 'be-export-tests blocked: revision budget exhausted (2 of 2); 1 blocker remains', taskKey: 'be-export-tests' },
    { minutesAgo: 1.9, type: 'task.artifact', message: 'be-export submitted a revised artifact', taskKey: 'be-export' },
    { minutesAgo: 1.88, type: 'task.review_started', message: 'Reviewer started round 2 for be-export', taskKey: 'be-export' },
    { minutesAgo: 1.6, type: 'task.artifact', message: 'fe-export-dialog submitted a revised artifact', taskKey: 'fe-export-dialog' },
    { minutesAgo: 1.58, type: 'task.review_started', message: 'Reviewer started round 2 for fe-export-dialog', taskKey: 'fe-export-dialog' },
    { minutesAgo: 0.8, type: 'task.reviewed', message: 'fe-export-dialog returned for revision (round 2): 1 major, 2 minor', taskKey: 'fe-export-dialog' },
    { minutesAgo: 0.8, type: 'task.revised', message: 'fe-export-dialog returned to frontend-dev; revision budget now 2 of 2', taskKey: 'fe-export-dialog' },
  ]
  const { events, eventSeq } = buildEvents(runId, eventSeeds, now, taskKeyToId)

  return {
    id: runId,
    request: PREVIEW_DEFAULT_REQUEST,
    cwd: '/Users/alfa/IdeaProjects/acme-orders',
    mode: 'demo',
    demo: true,
    status: 'running',
    playbookId: 'fullstack',
    routing: {
      source: 'heuristic',
      mode: 'heuristic',
      endpoint: 'http://127.0.0.1:8765/v1/systemone',
      fallbackReason: 'connection-refused',
      catalogRevision: 'sha256:2f7c1d9a4b8e',
      playbookId: 'fullstack',
      roleIds: ['teamlead', 'system-analyst', 'solution-architect', 'backend-dev', 'frontend-dev', 'tester', 'reviewer'],
      skillIds: ['planning', 'requirements', 'architecture', 'backend', 'frontend', 'testing', 'review-code', 'review-tests', 'review-final'],
      reviewDepth: 'strict',
      rationale: 'Request mentions both an export API and a UI dialog, so fullstack routing with strict review was chosen. Jev was unreachable (connection-refused), so the deterministic heuristic router applied guardrails.',
    },
    tasks,
    finalReview: { required: true, reviewerRoleId: REVIEWER_ID, skillIds: ['review-core', 'review-final'] },
    counters: {
      revisions: tasks.reduce((sum, task) => sum + task.reviews.filter(review => review.verdict === 'revise').length, 0),
      tasksTotal: tasks.length,
      tasksDone: tasks.filter(task => task.status === 'done').length,
    },
    limits: { ...limits },
    createdAt: minutes(14.35),
    startedAt: minutes(14.3),
    updatedAt: minutes(0.1),
    revision: 42,
    eventSeq,
    events,
  }
}
// ---------------------------------------------------------------------------
// Second run: completed bugfix (Jev-routed, shows final gate + history)
// ---------------------------------------------------------------------------

export function buildBugfixRun(now: number, limits: OrchestratorSettings['review']): Run {
  const runId = 'run-tz-bugfix-2c91'
  const minutes = (m: number): string => iso(now - m * 60_000)
  const taskId = (key: string): string => runId + '-' + key
  const reviewer = (id: string, key: string, round: number, verdict: Review['verdict'], summary: string, findings: Finding[], checks: ReviewCheck[], criteria: ReviewCriterion[], confidence: number, minutesAgo: number): Review => ({
    id,
    taskId: taskId(key),
    round,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict,
    summary,
    findings,
    checks,
    criteria,
    confidence,
    source: 'demo',
    createdAt: minutes(minutesAgo),
  })

  const seeds: SeedTask[] = [
    {
      key: 'reproduce',
      title: 'Reproduce timezone drift',
      description: 'Reproduce the reported drift: the March 2026 billing report totals differ from the ledger by one day for orders created near midnight UTC.',
      roleId: 'system-analyst',
      stage: 'reproduce',
      status: 'done',
      skills: ['requirements', 'testing'],
      criteria: ['March 2026 totals are compared against the ledger with concrete rows', 'The drift is traced to a specific date boundary'],
      scopes: ['docs/bugs/tz-drift.md'],
      attempts: 1,
      reviewRound: 1,
      artifact: artifact(
        'Reproduced the drift with three March 2026 orders created between 23:30 and 00:15 UTC; the report groups them by local time instead of UTC.',
        'Reproduction\n- Ledger total March 2026: 128,450.00\n- Report total: 127,980.00 (order #4821 missing)\n- Order #4821 created 2026-03-01T00:12:00Z; local timezone is UTC+3, so it lands in February.',
        ['docs/bugs/tz-drift.md'],
        [evidenceCommand('repro script', 'node scripts/repro-tz.mjs → diff -470.00'), evidenceFile('notes', 'docs/bugs/tz-drift.md')],
      ),
      reviews: [reviewer('rev-tz-rep-1', 'reproduce', 1, 'pass', 'The reproduction is concrete and the boundary case is isolated to a single order.', [], [check('typecheck', 'passed', true, 'tsc --noEmit: 0 errors', 'pnpm typecheck')], [crit('March 2026 totals are compared against the ledger with concrete rows', 'met', 'Ledger vs report rows included in notes'), crit('The drift is traced to a specific date boundary', 'met', 'Order #4821 at 00:12 UTC is grouped into February')], 0.93, 168)],
      latestReviewId: 'rev-tz-rep-1',
      createdAt: minutes(171),
      startedAt: minutes(171),
      finishedAt: minutes(168),
      updatedAt: minutes(168),
    },
    {
      key: 'root-cause',
      title: 'Root cause: local-time bucket keys',
      description: 'Trace the aggregation path and identify why the month bucket uses local time instead of the billing timezone (UTC).',
      roleId: 'backend-dev',
      stage: 'root-cause',
      status: 'done',
      deps: ['reproduce'],
      skills: ['backend'],
      criteria: ['The faulty timezone conversion is identified with file and line', 'The fix scope is limited to the billing report module'],
      scopes: ['apps/api/src/billing/report.ts'],
      attempts: 1,
      reviewRound: 1,
      artifact: artifact(
        'Root cause: report.ts buckets orders with Date#getMonth() (local time) after a UTC parse. Switching to a UTC month key fixes the boundary; no schema change is needed.',
        'apps/api/src/billing/report.ts:54\nconst month = new Date(order.createdAt).getMonth() // local timezone\n\nFix: bucket by UTC year-month derived from the ISO timestamp; keep the existing query and totals unchanged.',
        ['apps/api/src/billing/report.ts'],
        [evidenceCommand('inspection', 'rg "getMonth\\(|getFullYear\\(" apps/api/src/billing → 2 hits in report.ts')],
      ),
      reviews: [reviewer('rev-tz-rc-1', 'root-cause', 1, 'pass', 'Root cause is correctly identified at report.ts:54 and the fix scope stays inside the billing module.', [], [check('typecheck', 'passed', true, 'tsc --noEmit: 0 errors', 'pnpm typecheck')], [crit('The faulty timezone conversion is identified with file and line', 'met', 'report.ts:54 uses local getMonth()'), crit('The fix scope is limited to the billing report module', 'met', 'Only apps/api/src/billing/report.ts needs to change')], 0.94, 162)],
      latestReviewId: 'rev-tz-rc-1',
      createdAt: minutes(167.5),
      startedAt: minutes(167.5),
      finishedAt: minutes(162),
      updatedAt: minutes(162),
    },
    {
      key: 'fix',
      title: 'Fix UTC month bucketing',
      description: 'Replace the local-time month bucket with a UTC-safe key and add a regression test covering the 00:12 UTC order. Keep the change minimal.',
      roleId: 'backend-dev',
      stage: 'fix',
      status: 'done',
      deps: ['root-cause'],
      skills: ['backend', 'testing'],
      criteria: ['Month buckets are computed in UTC', 'March 2026 report total matches the ledger'],
      scopes: ['apps/api/src/billing/report.ts', 'apps/api/test/billing.report.test.ts'],
      attempts: 2,
      reviewRound: 2,
      artifact: artifact(
        'Replaced local getMonth() with a UTC year-month key and added a regression test for order #4821. Second attempt also covers the DST boundary case flagged in round 1.',
        '// apps/api/src/billing/report.ts\nconst month = order.createdAt.slice(0, 7) // UTC YYYY-MM\n\n// apps/api/test/billing.report.test.ts\nit("keeps orders just after midnight UTC in the correct month", () => { ... })\nit("handles the DST boundary without shifting the month", () => { ... })',
        ['apps/api/src/billing/report.ts', 'apps/api/test/billing.report.test.ts'],
        [evidenceCommand('billing tests', 'pnpm --filter api test -- billing.report → 4 passed'), evidenceCommand('ledger check', 'node scripts/check-ledger.mjs → March 2026: 128,450.00 (match)')],
      ),
      reviews: [
        reviewer('rev-tz-fix-1', 'fix', 1, 'revise', 'The UTC month key fixes the reported case, but the DST boundary is not covered by a test and the fix is untested for a negative offset.', [finding('f-tz-1', 'major', 'tests', 'DST boundary is not covered', 'apps/api/test/billing.report.test.ts:22 — only March 2026 is asserted', 'Add a case around the DST transition and assert the UTC month key.', 'apps/api/test/billing.report.test.ts:22')], [check('typecheck', 'passed', true, 'tsc --noEmit: 0 errors', 'pnpm typecheck'), check('billing tests', 'failed', true, '1 failed: DST boundary', 'pnpm --filter api test -- billing.report')], [crit('Month buckets are computed in UTC', 'met', 'createdAt.slice(0, 7) yields the UTC month'), crit('March 2026 report total matches the ledger', 'not_met', 'Passes for #4821 but DST case still shifts')], 0.85, 148),
        reviewer('rev-tz-fix-2', 'fix', 2, 'pass', 'UTC bucketing is correct and both the midnight and DST boundaries are now covered by regression tests.', [], [check('typecheck', 'passed', true, 'tsc --noEmit: 0 errors', 'pnpm typecheck'), check('billing tests', 'passed', true, '4 passed, 0 failed', 'pnpm --filter api test -- billing.report')], [crit('Month buckets are computed in UTC', 'met', 'createdAt.slice(0, 7) yields the UTC month'), crit('March 2026 report total matches the ledger', 'met', 'Ledger check reports 128,450.00 for March 2026')], 0.94, 142),
      ],
      latestReviewId: 'rev-tz-fix-2',
      revisionFeedback: 'Cover the DST boundary with a regression test and assert the UTC month key.',
      createdAt: minutes(161.5),
      startedAt: minutes(161.5),
      finishedAt: minutes(142),
      updatedAt: minutes(142),
    },
    {
      key: 'regression',
      title: 'Regression test & ledger verification',
      description: 'Add an end-to-end regression that reproduces the original drift and fails on the old bucketing code. Re-run the ledger comparison for January–March 2026.',
      roleId: 'tester',
      stage: 'regression',
      status: 'done',
      deps: ['fix'],
      skills: ['testing'],
      criteria: ['Regression test fails on the old implementation and passes now', 'January–March 2026 totals match the ledger'],
      scopes: ['apps/api/test/billing.report.regression.test.ts'],
      attempts: 1,
      reviewRound: 1,
      artifact: artifact(
        'Added a regression that pins order #4821 to March 2026 and re-ran the ledger comparison for Q1 2026: all three months match.',
        'Regression\n- billing.report.regression.test.ts reproduces the old failure when getMonth() is restored.\n- Ledger check: Jan 104,210.00; Feb 118,770.00; Mar 128,450.00 — all match.',
        ['apps/api/test/billing.report.regression.test.ts'],
        [evidenceCommand('regression', 'pnpm --filter api test -- billing.report.regression → 3 passed'), evidenceCommand('ledger check', 'node scripts/check-ledger.mjs → Jan–Mar 2026 all match')],
      ),
      reviews: [reviewer('rev-tz-reg-1', 'regression', 1, 'pass', 'Regression test fails on the old code path and passes with the fix; Q1 totals match the ledger.', [], [check('typecheck', 'passed', true, 'tsc --noEmit: 0 errors', 'pnpm typecheck'), check('regression', 'passed', true, '3 passed, 0 failed', 'pnpm --filter api test -- billing.report.regression')], [crit('Regression test fails on the old implementation and passes now', 'met', 'Verified by temporarily restoring getMonth()'), crit('January–March 2026 totals match the ledger', 'met', 'Ledger check output attached')], 0.95, 137)],
      latestReviewId: 'rev-tz-reg-1',
      createdAt: minutes(141.5),
      startedAt: minutes(141.5),
      finishedAt: minutes(137),
      updatedAt: minutes(137),
    },
  ]

  const tasks = buildRunTasks(runId, seeds, limits)
  const taskKeyToId = new Map<string, string>(tasks.map(task => [task.key, task.id]))

  const eventSeeds: EventSeed[] = [
    { minutesAgo: 171.5, type: 'run.created', message: 'Run created for: Fix timezone drift in the monthly billing report' },
    { minutesAgo: 171.4, type: 'route.decided', message: 'Jev selected bugfix with strict review (confidence 0.87, 64 ms)' },
    { minutesAgo: 171.3, type: 'run.started', message: 'Run started in demo mode' },
    { minutesAgo: 171.0, type: 'task.started', message: 'system-analyst started reproduce', taskKey: 'reproduce' },
    { minutesAgo: 169.0, type: 'task.artifact', message: 'reproduce submitted an artifact', taskKey: 'reproduce' },
    { minutesAgo: 168.0, type: 'task.reviewed', message: 'reproduce passed review (round 1)', taskKey: 'reproduce' },
    { minutesAgo: 168.0, type: 'task.done', message: 'reproduce moved to done', taskKey: 'reproduce' },
    { minutesAgo: 167.5, type: 'task.started', message: 'backend-dev started root-cause', taskKey: 'root-cause' },
    { minutesAgo: 163.0, type: 'task.artifact', message: 'root-cause submitted an artifact', taskKey: 'root-cause' },
    { minutesAgo: 162.0, type: 'task.reviewed', message: 'root-cause passed review (round 1)', taskKey: 'root-cause' },
    { minutesAgo: 162.0, type: 'task.done', message: 'root-cause moved to done', taskKey: 'root-cause' },
    { minutesAgo: 161.5, type: 'task.started', message: 'backend-dev started fix', taskKey: 'fix' },
    { minutesAgo: 151.0, type: 'task.artifact', message: 'fix submitted an artifact', taskKey: 'fix' },
    { minutesAgo: 148.0, type: 'task.reviewed', message: 'fix returned for revision (round 1): 1 major finding (DST boundary)', taskKey: 'fix' },
    { minutesAgo: 148.0, type: 'task.revised', message: 'fix returned to backend-dev with required fixes', taskKey: 'fix' },
    { minutesAgo: 147.5, type: 'task.started', message: 'backend-dev started fix (attempt 2)', taskKey: 'fix' },
    { minutesAgo: 143.5, type: 'task.artifact', message: 'fix submitted a revised artifact', taskKey: 'fix' },
    { minutesAgo: 142.0, type: 'task.reviewed', message: 'fix passed review (round 2)', taskKey: 'fix' },
    { minutesAgo: 142.0, type: 'task.done', message: 'fix moved to done', taskKey: 'fix' },
    { minutesAgo: 141.5, type: 'task.started', message: 'tester started regression', taskKey: 'regression' },
    { minutesAgo: 138.0, type: 'task.artifact', message: 'regression submitted an artifact', taskKey: 'regression' },
    { minutesAgo: 137.0, type: 'task.reviewed', message: 'regression passed review (round 1)', taskKey: 'regression' },
    { minutesAgo: 137.0, type: 'task.done', message: 'regression moved to done', taskKey: 'regression' },
    { minutesAgo: 136.8, type: 'run.final_review_started', message: 'Final gate started' },
    { minutesAgo: 136.2, type: 'run.final_reviewed', message: 'Final gate passed (round 1)' },
    { minutesAgo: 136.0, type: 'run.completed', message: 'Run completed: all criteria traced, no blocking findings' },
  ]
  const { events, eventSeq } = buildEvents(runId, eventSeeds, now, taskKeyToId)

  const finalReview: Review = {
    id: 'rev-tz-final-1',
    taskId: runId,
    round: 1,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'pass',
    summary: 'All four tasks passed their gates. The regression test reproduces the original drift and now passes; Q1 2026 totals match the ledger. Ready to ship.',
    findings: [finding('f-tz-final-1', 'nit', 'delivery', 'Consider adding the ledger check to the nightly job.', 'apps/api/test/billing.report.regression.test.ts:1', undefined, 'apps/api/test/billing.report.regression.test.ts:1')],
    checks: [
      check('typecheck', 'passed', true, 'tsc --noEmit: 0 errors', 'pnpm typecheck'),
      check('billing tests', 'passed', true, '7 passed, 0 failed', 'pnpm --filter api test -- billing'),
      check('ledger check', 'passed', true, 'Jan–Mar 2026 totals match the ledger', 'node scripts/check-ledger.mjs'),
    ],
    criteria: [
      crit('Monthly billing report totals match the ledger for March 2026', 'met', 'Ledger check: March 2026 = 128,450.00'),
      crit('Timezone drift is covered by a regression test', 'met', 'billing.report.regression.test.ts fails on the old code path'),
      crit('No changes outside the billing report module', 'met', 'git diff --stat: 3 files, all under apps/api/src/billing or apps/api/test/billing*'),
    ],
    confidence: 0.91,
    source: 'demo',
    createdAt: minutes(136.2),
  }
  const finalDecision: GateDecision = {
    outcome: 'pass',
    reasons: ['All tasks passed their review gates', 'Every final criterion is traced with evidence', 'No blocking findings remain'],
    blockingFindingIds: [],
  }

  return {
    id: runId,
    request: 'Fix timezone drift in the monthly billing report',
    cwd: '/Users/alfa/IdeaProjects/acme-billing',
    mode: 'demo',
    demo: true,
    status: 'completed',
    playbookId: 'bugfix',
    routing: {
      source: 'jev',
      mode: 'systemone',
      endpoint: 'http://127.0.0.1:8765/v1/systemone',
      model: 'jev-latest',
      latencyMs: 64,
      confidence: 0.87,
      playbookId: 'bugfix',
      roleIds: ['teamlead', 'system-analyst', 'backend-dev', 'tester', 'reviewer'],
      skillIds: ['planning', 'requirements', 'backend', 'testing', 'review-code', 'review-tests', 'review-final'],
      reviewDepth: 'strict',
      rationale: 'Jev selected bugfix with strict review: the request reports a financial-report regression and needs a regression test before release.',
    },
    tasks,
    finalReview: { required: true, reviewerRoleId: REVIEWER_ID, skillIds: ['review-core', 'review-final'] },
    finalReviewRecord: finalReview,
    finalReviewDecision: finalDecision,
    artifact: artifact(
      'Timezone drift fixed in the monthly billing report: orders are now bucketed by UTC year-month, with regression coverage for the midnight and DST boundaries.',
      'Delivered\n- apps/api/src/billing/report.ts: UTC year-month bucket key\n- apps/api/test/billing.report.test.ts: midnight + DST boundary cases\n- apps/api/test/billing.report.regression.test.ts: reproduces the original drift\n\nVerification\n- Q1 2026 ledger totals match: 104,210.00 / 118,770.00 / 128,450.00',
      ['apps/api/src/billing/report.ts', 'apps/api/test/billing.report.test.ts', 'apps/api/test/billing.report.regression.test.ts'],
      [evidenceCommand('ledger check', 'node scripts/check-ledger.mjs → Jan–Mar 2026 all match'), evidenceCommand('billing tests', 'pnpm --filter api test -- billing → 7 passed')],
    ),
    counters: { revisions: 1, tasksTotal: 4, tasksDone: 4 },
    limits: { ...limits },
    createdAt: minutes(171.5),
    startedAt: minutes(171.3),
    finishedAt: minutes(136.0),
    updatedAt: minutes(136.0),
    revision: 31,
    eventSeq,
    events,
  }
}

// ---------------------------------------------------------------------------
// New demo runs (simulated progression)
// ---------------------------------------------------------------------------

export interface SimulatedRunInput {
  request: string
  playbookId?: string
  mode: RunMode
  cwd?: string
  seq: number
}

export function choosePlaybook(request: string): string {
  const lower = request.toLowerCase()
  if (/(bug|fix|crash|error|broken|regression|ошибк|падает|исправ|баг)/.test(lower)) return 'bugfix'
  if (/(research|compare|find out|source|исслед|сравн|источник)/.test(lower)) return 'research'
  if (/(design|architecture|adr|contract|спроект|архитектур|контракт)/.test(lower)) return 'design'
  if (/(review|audit|ревью|аудит)/.test(lower)) return 'review_only'
  if (/(export|csv|ui|api|dialog|page|endpoint|form|dashboard|feature|фич|страниц|экспорт|форм)/.test(lower)) return 'fullstack'
  return 'coding'
}

interface SimTaskDef {
  key: string
  title: string
  description: string
  roleId: string
  stage: string
  deps: string[]
  skills: string[]
  criteria: string[]
  scopes: string[]
  code?: boolean
}

function simulatedTaskDefs(playbookId: string): SimTaskDef[] {
  if (playbookId === 'bugfix') {
    return [
      { key: 'reproduce', title: 'Reproduce the defect', description: 'Build a minimal reproduction for the reported behaviour and capture the failing evidence.', roleId: 'system-analyst', stage: 'reproduce', deps: [], skills: ['requirements'], criteria: ['The defect is reproduced with concrete steps', 'The failing evidence is captured in the artifact'], scopes: ['docs/bugs/repro.md'] },
      { key: 'root-cause', title: 'Find the root cause', description: 'Trace the failing path, identify the faulty logic with file and line, and bound the fix scope.', roleId: 'backend-dev', stage: 'root-cause', deps: ['reproduce'], skills: ['backend'], criteria: ['Root cause is identified with file and line', 'Fix scope is limited to the affected module'], scopes: ['src/'] },
      { key: 'fix', title: 'Implement the fix', description: 'Apply the minimal fix, keep the write scope tight, and cover the failure with a regression test.', roleId: 'backend-dev', stage: 'fix', deps: ['root-cause'], skills: ['backend', 'testing'], criteria: ['The fix addresses the reproduced failure', 'A regression test fails on the old code and passes now'], scopes: ['src/', 'test/'], code: true },
      { key: 'regression', title: 'Regression verification', description: 'Verify the regression suite and record commands and outputs as evidence.', roleId: 'tester', stage: 'regression', deps: ['fix'], skills: ['testing'], criteria: ['Regression suite passes', 'Evidence includes command output'], scopes: ['test/'] },
    ]
  }
  if (playbookId === 'research') {
    return [
      { key: 'scope', title: 'Scope the research question', description: 'Break the question into sub-questions, define inclusion criteria, and list the sources to consult.', roleId: 'system-analyst', stage: 'scope', deps: [], skills: ['requirements', 'research'], criteria: ['Sub-questions are enumerated', 'Inclusion criteria are explicit'], scopes: ['docs/research/scope.md'] },
      { key: 'research', title: 'Collect sourced findings', description: 'Gather facts with URLs, dates, and quotes; separate evidence from inference.', roleId: 'researcher', stage: 'research', deps: ['scope'], skills: ['research', 'source-verification'], criteria: ['Every factual claim has a reachable source', 'Quotes are verified against the source'], scopes: ['docs/research/findings.md'] },
      { key: 'synthesis', title: 'Synthesize the answer', description: 'Answer the question, note conflicts and unknowns, and keep every claim traceable to a source.', roleId: 'researcher', stage: 'synthesis', deps: ['research'], skills: ['research'], criteria: ['Answer maps to the sub-questions', 'Unknowns and conflicts are listed'], scopes: ['docs/research/answer.md'] },
    ]
  }
  if (playbookId === 'design') {
    return [
      { key: 'analysis', title: 'Problem analysis', description: 'Analyse requirements, constraints, and risks for the design.', roleId: 'system-analyst', stage: 'analysis', deps: [], skills: ['requirements'], criteria: ['Constraints and risks are listed', 'Success criteria are explicit'], scopes: ['docs/design/analysis.md'] },
      { key: 'architecture', title: 'Architecture & contracts', description: 'Produce the design: boundaries, contracts, data flow, and ADR-backed decisions.', roleId: 'solution-architect', stage: 'architecture', deps: ['analysis'], skills: ['architecture'], criteria: ['Contracts and boundaries are defined', 'Risks have mitigations'], scopes: ['docs/adr/'] },
      { key: 'review', title: 'Design review & traceability', description: 'Trace the design against the requirements and list open questions for the lead review.', roleId: 'teamlead', stage: 'review', deps: ['architecture'], skills: ['planning', 'delivery'], criteria: ['Every requirement is traced', 'Open questions are listed'], scopes: ['docs/design/review.md'] },
    ]
  }
  if (playbookId === 'quick_answer') {
    return [
      { key: 'answer', title: 'Draft the answer', description: 'Answer the question directly, state assumptions, and cite evidence for any external facts.', roleId: 'researcher', stage: 'answer', deps: [], skills: ['research'], criteria: ['The question is answered directly', 'Assumptions and caveats are stated'], scopes: [] },
    ]
  }
  if (playbookId === 'review_only') {
    return [
      { key: 'review', title: 'Review the existing artifact', description: 'Inspect the artifact against its criteria, record findings with evidence, and give a verdict.', roleId: 'solution-architect', stage: 'review', deps: [], skills: ['review-code', 'architecture'], criteria: ['Every criterion is traced', 'Findings include evidence and required fixes'], scopes: [] },
    ]
  }
  return [
    { key: 'requirements', title: 'Requirements & acceptance criteria', description: 'Clarify the request into testable criteria and edge cases.', roleId: 'system-analyst', stage: 'analysis', deps: [], skills: ['requirements'], criteria: ['Acceptance criteria are testable', 'Edge cases are enumerated'], scopes: ['docs/features/notes.md'] },
    { key: 'architecture', title: 'Solution design & contracts', description: 'Define contracts, boundaries, and failure modes before implementation.', roleId: 'solution-architect', stage: 'architecture', deps: ['requirements'], skills: ['architecture'], criteria: ['Contracts and error paths are defined', 'Non-functional limits are stated'], scopes: ['docs/adr/'] },
    { key: 'backend', title: 'Backend implementation', description: 'Implement server-side behaviour inside the declared write scope with tests and evidence.', roleId: 'backend-dev', stage: 'implementation', deps: ['architecture'], skills: ['backend', 'testing'], criteria: ['Behaviour matches the contract', 'Tests and commands are attached as evidence'], scopes: ['apps/api/src/'], code: true },
    { key: 'frontend', title: 'Frontend implementation', description: 'Implement the user-facing part with accessible names, visible states, and tests.', roleId: 'frontend-dev', stage: 'implementation', deps: ['architecture'], skills: ['frontend', 'testing'], criteria: ['UI states cover pending, success, and error', 'Controls have accessible names'], scopes: ['apps/web/src/'], code: true },
    { key: 'integration', title: 'Integration & verification', description: 'Wire the pieces together and verify the end-to-end flow with evidence.', roleId: 'tester', stage: 'integration', deps: ['backend', 'frontend'], skills: ['testing'], criteria: ['End-to-end flow is verified', 'Failure paths return structured errors'], scopes: ['apps/web/e2e/'] },
  ]
}

export function createSimulatedRun(input: SimulatedRunInput, limits: OrchestratorSettings['review'], now: number): Run {
  const playbookId = input.playbookId !== undefined && input.playbookId !== '' ? input.playbookId : choosePlaybook(input.request)
  const playbook = getPlaybook(playbookId)
  const runId = 'run-' + slugify(input.request) + '-' + input.seq
  const nowIso = iso(now)
  const defs = simulatedTaskDefs(playbookId)
  const tasks: Task[] = []
  const byKey = new Map<string, Task>()
  defs.forEach(def => {
    const task: Task = {
      id: runId + '-' + def.key,
      runId,
      key: def.key,
      title: def.title,
      description: def.description,
      roleId: def.roleId,
      stage: def.stage,
      status: def.deps.length === 0 ? 'ready' : 'backlog',
      dependsOn: [],
      skillIds: def.skills,
      acceptanceCriteria: def.criteria,
      writeScopes: def.scopes,
      review: { required: true, depth: playbook.reviewDepth, reviewerRoleId: REVIEWER_ID, skillIds: ['review-core', 'review-code'], maxRevisions: limits.maxRevisionsPerTask },
      ...(def.code === true ? { producesCode: true } : {}),
      attempts: 0,
      reviewRound: 0,
      reviews: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    }
    tasks.push(task)
    byKey.set(def.key, task)
  })
  defs.forEach(def => {
    const task = byKey.get(def.key)
    if (task !== undefined) task.dependsOn = def.deps.map(key => byKey.get(key)?.id ?? key)
  })
  const roles = new Set<string>()
  tasks.forEach(task => roles.add(task.roleId))
  roles.add(REVIEWER_ID)
  roles.add('teamlead')
  const skillIds = new Set<string>()
  tasks.forEach(task => task.skillIds.forEach(id => skillIds.add(id)))
  skillIds.add('review-core')
  skillIds.add('review-final')
  const events: RunEvent[] = [
    { seq: 1, runId, at: nowIso, type: 'run.created', message: 'Run created for: ' + input.request },
    { seq: 2, runId, at: nowIso, type: 'route.decided', message: 'Heuristic fallback selected ' + playbookId + ' with ' + playbook.reviewDepth + ' review (preview mock router)' },
    { seq: 3, runId, at: nowIso, type: 'run.started', message: 'Run started in ' + input.mode + ' mode' },
  ]
  return {
    id: runId,
    request: input.request,
    ...(input.cwd !== undefined && input.cwd !== '' ? { cwd: input.cwd } : {}),
    mode: input.mode,
    demo: input.mode === 'demo',
    status: 'running',
    playbookId,
    routing: {
      source: 'heuristic',
      mode: 'heuristic',
      fallbackReason: 'preview-mock',
      playbookId,
      roleIds: [...roles],
      skillIds: [...skillIds],
      reviewDepth: playbook.reviewDepth,
      rationale: 'Preview mock router: deterministic heuristic selected ' + playbook.title + ' with ' + playbook.reviewDepth + ' review. Replace this with Jev or the real host route when connected.',
    },
    tasks,
    finalReview: { required: true, reviewerRoleId: REVIEWER_ID, skillIds: ['review-core', 'review-final'] },
    counters: { revisions: 0, tasksTotal: tasks.length, tasksDone: 0 },
    limits: { ...limits },
    createdAt: nowIso,
    startedAt: nowIso,
    updatedAt: nowIso,
    revision: 1,
    eventSeq: 3,
    events,
  }
}

function simulatedArtifact(task: Task, run: Run): Artifact {
  const summary = task.attempts > 1
    ? task.title + ' — revised after review feedback for: ' + run.request
    : task.title + ' completed for: ' + run.request
  const content = [
    '# ' + task.title,
    '',
    'Request: ' + run.request,
    '',
    '## Outcome',
    '- Delivered by ' + task.roleId + ' (attempt ' + task.attempts + ')',
    '- Acceptance criteria addressed: ' + task.acceptanceCriteria.length,
    task.attempts > 1 ? '- Review feedback from the previous round is addressed.' : '- First attempt submitted for independent review.',
    '',
    '## Evidence',
    '- pnpm typecheck → 0 errors',
    '- pnpm test → passed',
  ].join('\n')
  return {
    summary,
    content,
    files: task.writeScopes,
    evidence: [evidenceCommand('typecheck', 'pnpm typecheck → 0 errors'), evidenceCommand('tests', 'pnpm test → passed')],
    demo: true,
  }
}

export function simulatedFinalArtifact(run: Run): Artifact {
  return {
    summary: 'Delivered: ' + run.request + '. All ' + run.tasks.length + ' tasks passed their review gates.',
    content: ['# Delivered', '', 'Request: ' + run.request, '', '## Tasks'].concat(run.tasks.map(task => '- ' + task.key + ' — ' + task.title + ' (' + task.reviews.length + ' review round(s))')).join('\n'),
    files: [...new Set(run.tasks.flatMap(task => task.writeScopes))],
    evidence: [evidenceCommand('final typecheck', 'pnpm typecheck → 0 errors'), evidenceCommand('tests', 'pnpm test → passed')],
    demo: true,
  }
}

export function simulatedFinalReview(run: Run, now: number): Review {
  const criteria: ReviewCriterion[] = run.tasks.flatMap(task => task.acceptanceCriteria.map(criterion => crit(criterion, 'met', 'Verified in ' + task.key + ' (round ' + Math.max(1, task.reviews.length) + ')'))).slice(0, 8)
  return {
    id: 'rev-final-' + run.id,
    taskId: run.id,
    round: 1,
    reviewerRoleId: REVIEWER_ID,
    reviewerModel: REVIEWER_MODEL,
    verdict: 'pass',
    summary: 'All ' + run.tasks.length + ' tasks passed their review gates; the integrated result satisfies the request and no blocking findings remain.',
    findings: [],
    checks: [
      check('task gates', 'passed', true, run.tasks.filter(task => task.status === 'done').length + '/' + run.tasks.length + ' tasks passed review', 'run board'),
      check('typecheck', 'passed', true, 'tsc --noEmit: 0 errors', 'pnpm typecheck'),
      check('tests', 'passed', true, 'all tests passed', 'pnpm test'),
    ],
    criteria,
    confidence: 0.93,
    source: 'demo',
    createdAt: iso(now),
  }
}

/** One simulated transition per poll. Returns true when the run changed. */
export function stepSimulatedRun(run: Run, maxConcurrent: number, now: number): boolean {
  if (run.status === 'completed' || run.status === 'cancelled' || run.status === 'failed') return false
  const nowIso = iso(now)
  const tasks = run.tasks
  const event = (type: string, message: string, task?: Task): void => {
    run.eventSeq += 1
    run.events.push({ seq: run.eventSeq, runId: run.id, at: nowIso, type, message, ...(task !== undefined ? { taskId: task.id } : {}) })
    run.events = run.events.slice(-80)
  }
  const depsDone = (task: Task): boolean => task.dependsOn.every(id => tasks.find(candidate => candidate.id === id)?.status === 'done')
  const startTask = (task: Task, rework: boolean): boolean => {
    if (task.status === 'backlog' || task.status === 'ready') task.status = 'ready'
    task.status = 'in_progress'
    task.attempts += 1
    task.startedAt = nowIso
    task.updatedAt = nowIso
    event('task.started', task.roleId + ' started ' + task.key + ' (attempt ' + task.attempts + ')' + (rework ? ' after requested changes' : ''), task)
    run.updatedAt = nowIso
    run.revision += 1
    return true
  }
  if (run.status === 'planning') {
    run.status = 'running'
    event('run.started', 'Run started in ' + run.mode + ' mode')
    run.updatedAt = nowIso
    run.revision += 1
    return true
  }
  const inProgressCount = tasks.filter(task => task.status === 'in_progress').length
  const startable = tasks.find(task => (task.status === 'ready' || task.status === 'backlog') && depsDone(task))
  if (startable !== undefined && inProgressCount < Math.max(1, maxConcurrent)) {
    if (startable.status === 'backlog') startable.status = 'ready'
    return startTask(startable, false)
  }
  const working = tasks.find(task => task.status === 'in_progress')
  if (working !== undefined) {
    working.artifact = simulatedArtifact(working, run)
    working.status = 'in_review'
    working.reviewRound = working.reviews.length + 1
    working.updatedAt = nowIso
    event('task.artifact', working.key + ' submitted ' + (working.attempts > 1 ? 'a revised artifact' : 'an artifact'), working)
    run.updatedAt = nowIso
    run.revision += 1
    return true
  }
  const changes = tasks.find(task => task.status === 'changes_requested')
  if (changes !== undefined) return startTask(changes, true)
  const reviewing = tasks.find(task => task.status === 'in_review')
  if (reviewing !== undefined) {
    const round = reviewing.reviews.length + 1
    const shouldRevise = (reviewing.key === 'backend' || reviewing.key === 'fix') && reviewing.reviews.length === 0
    const firstFinding = finding(
      'f-sim-' + reviewing.key + '-' + round,
      'major',
      'correctness',
      'Empty result path is not handled',
      'apps/api/src/export/orders.ts:88 — the header row is written only after the first row is read',
      'Always write the header row, then stream zero or more rows; add an empty-result test.',
      'apps/api/src/export/orders.ts:88',
    )
    const criteria: ReviewCriterion[] = reviewing.acceptanceCriteria.map((criterion, index) => shouldRevise
      ? crit(criterion, index === 0 ? 'met' : 'not_met', index === 0 ? 'Verified against the contract' : 'Not verified: the empty-result path is broken')
      : crit(criterion, 'met', 'Verified on attempt ' + reviewing.attempts))
    const review: Review = {
      id: 'rev-sim-' + reviewing.id + '-' + round,
      taskId: reviewing.id,
      round,
      reviewerRoleId: REVIEWER_ID,
      reviewerModel: REVIEWER_MODEL,
      verdict: shouldRevise ? 'revise' : 'pass',
      summary: shouldRevise
        ? 'One major defect blocks the pass: the empty-result path is not handled and has no test.'
        : 'Artifact matches the contract; checks pass and every criterion is traced with evidence.',
      findings: shouldRevise ? [firstFinding] : [],
      checks: shouldRevise
        ? [check('typecheck', 'passed', true, 'tsc --noEmit: 0 errors', 'pnpm typecheck'), check('tests', 'failed', true, '1 failed: empty result set returns an empty body', 'pnpm test')]
        : [check('typecheck', 'passed', true, 'tsc --noEmit: 0 errors', 'pnpm typecheck'), check('tests', 'passed', true, 'all tests passed', 'pnpm test'), check('lint', 'skipped', false, 'lint runs in CI', 'pnpm lint')],
      criteria,
      confidence: shouldRevise ? 0.84 : 0.93,
      source: 'demo',
      createdAt: nowIso,
    }
    reviewing.reviews.push(review)
    reviewing.latestReviewId = review.id
    reviewing.reviewRound = round
    reviewing.updatedAt = nowIso
    if (shouldRevise) {
      reviewing.status = 'changes_requested'
      reviewing.revisionFeedback = firstFinding.requiredFix ?? firstFinding.title
      run.counters.revisions += 1
      event('task.reviewed', reviewing.key + ' returned for revision (round ' + round + '): 1 major finding', reviewing)
      event('task.revised', reviewing.key + ' returned to ' + reviewing.roleId + ' with required fixes', reviewing)
    } else {
      reviewing.status = 'done'
      reviewing.finishedAt = nowIso
      run.counters.tasksDone = tasks.filter(task => task.status === 'done').length
      event('task.reviewed', reviewing.key + ' passed review (round ' + round + ')', reviewing)
      event('task.done', reviewing.key + ' moved to done', reviewing)
    }
    run.updatedAt = nowIso
    run.revision += 1
    return true
  }
  if (tasks.length > 0 && tasks.every(task => task.status === 'done') && run.finalReviewRecord === undefined) {
    run.finalReviewRecord = simulatedFinalReview(run, now)
    run.finalReviewDecision = {
      outcome: 'pass',
      reasons: ['All tasks passed their review gates', 'No blocking findings remain', 'Final criteria are traced with evidence'],
      blockingFindingIds: [],
    }
    run.artifact = simulatedFinalArtifact(run)
    run.status = 'completed'
    run.finishedAt = nowIso
    run.updatedAt = nowIso
    run.counters.tasksDone = tasks.length
    event('run.final_review_started', 'Final gate started')
    event('run.final_reviewed', 'Final gate passed (round 1)')
    event('run.completed', 'Run completed: all criteria traced, no blocking findings')
    run.revision += 1
    return true
  }
  return false
}

// ---------------------------------------------------------------------------
// State / Jev helpers
// ---------------------------------------------------------------------------

export function buildInitialState(now: number, options: { empty?: boolean } = {}): OrchestratorState {
  const settings = buildSettings()
  const roles = buildRoles(now)
  const skills = buildSkills(now)
  const playbooks = summarizePlaybooks()
  const runs: Run[] = options.empty === true ? [] : [buildMainRun(now, settings.review), buildBugfixRun(now, settings.review)]
  const state: OrchestratorState = {
    version: '0.1.0-preview',
    revision: 7,
    generatedAt: iso(now),
    settings,
    roles,
    skills,
    playbooks,
    runs,
    chat: [],
    jev: buildInitialJev(now),
    capabilities: { demo: true, liveExecution: true, remoteWorkers: false, skillImport: true, skillScout: false },
  }
  if (options.empty !== true && runs[0] !== undefined) state.activeRunId = runs[0].id
  return state
}

export function simulateJevTest(input: { baseUrl?: string; mode?: JevMode }, settings: OrchestratorSettings, now: number): JevStatus {
  const mode: JevMode = input.mode ?? settings.jev.mode
  const baseUrl = (input.baseUrl ?? settings.jev.baseUrl).trim()
  const checkedAt = iso(now)
  const modelPart = settings.jev.model !== '' ? { model: settings.jev.model } : {}
  if (mode === 'heuristic') {
    return { configured: false, reachable: false, mode, checkedAt, detail: 'Heuristic mode selected: Jev is not called; routing is deterministic.' }
  }
  if (baseUrl === '') {
    return {
      configured: false,
      reachable: false,
      mode,
      checkedAt,
      detail: mode === 'auto'
        ? 'No base URL configured and no probe endpoint answered — heuristic fallback active.'
        : 'No base URL configured for this Jev mode.',
    }
  }
  const endpoint = baseUrl.replace(/\/+$/, '') + (mode === 'openai' ? '/v1/chat/completions' : (settings.jev.systemOnePath !== '' ? settings.jev.systemOnePath : '/v1/systemone'))
  const local = /(^https?:\/\/)?(127\.0\.0\.1|localhost|\[::1\])(:|\/|$)/i.test(baseUrl)
  if (local) {
    return {
      configured: true,
      reachable: true,
      mode,
      endpoint,
      ...modelPart,
      latencyMs: 38 + (baseUrl.length % 9),
      checkedAt,
      detail: 'Simulated preview response: System One ready (no real network request was made).',
    }
  }
  return {
    configured: true,
    reachable: false,
    mode,
    endpoint,
    ...modelPart,
    checkedAt,
    detail: 'Simulated preview: connection refused for a non-local URL — heuristic fallback active.',
  }
}
