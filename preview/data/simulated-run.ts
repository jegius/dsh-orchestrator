/**
 * New demo runs and simulated task definitions.
 */
import type { OrchestratorSettings, Run, RunEvent, RunMode, Task } from '../../src/core/types.ts'
import { getPlaybook } from './playbooks.ts'
import { REVIEWER_ID, iso, slugify } from './shared.ts'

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
  const runId = 'run-' + slugify(input.request) + '-' + String(input.seq)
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
  tasks.forEach(task => { task.skillIds.forEach(id => skillIds.add(id)); })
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
