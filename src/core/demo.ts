/** Deterministic demo artifacts and reviews used by tests and offline demos. */
import type { Artifact, EvidenceItem, Review, ReviewCheck, ReviewCriterion, Run, Task } from './types.ts'

export const DEFAULT_DEMO_REQUEST = 'Add CSV export to the report page: an API endpoint, a UI export button, and regression tests (fullstack feature).'

const REVISABLE_STAGES = new Set(['implementation', 'integration', 'testing', 'research', 'fix', 'rootcause-reproduce'])

function nowIso(now?: string): string {
  return now ?? new Date().toISOString()
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text
  return text.slice(0, max - 1) + '…'
}

function criteriaOf(task: Task): string[] {
  return task.acceptanceCriteria.length > 0 ? task.acceptanceCriteria : ['Task satisfies its description and acceptance intent.']
}

function isResearchTask(task: Task): boolean {
  return task.verification?.requireSources === true || task.stage === 'research' || task.stage === 'synthesis'
}

function isCodeTask(task: Task): boolean {
  return task.producesCode === true || task.verification?.requireDiff === true || ['implementation', 'integration', 'fix', 'regression', 'testing'].includes(task.stage)
}

function shouldRevise(task: Task, round: number): boolean {
  return round === 1 && (REVISABLE_STAGES.has(task.stage) || task.stage === 'testing') && task.roleId !== 'teamlead' && task.roleId !== 'solution-architect' && task.roleId !== 'system-analyst'
}

/** Build a deterministic demo artifact for a task. */
export function demoArtifact(task: Task, run: Run): Artifact {
  const research = isResearchTask(task)
  const code = isCodeTask(task)
  const evidence: EvidenceItem[] = [
    { kind: 'note', label: 'demo', value: 'Deterministic demo artifact: no model or tools were invoked.' },
    ...(task.writeScopes.length > 0 ? [{ kind: 'note' as const, label: 'planned write scope (simulated)', value: task.writeScopes.join(', ') }] : []),
  ]
  if (research) {
    evidence.push({ kind: 'url', label: 'source', value: 'https://example.org/demo-source', passed: true })
  }
  if (code) {
    evidence.push({ kind: 'command', label: 'demo tests', value: '12 passed, 0 failed (simulated)', passed: true })
  }
  return {
    summary: '[Demo] ' + task.title + ' — completed by ' + task.roleId + '.',
    content: [
      '# ' + task.title,
      '',
      'Request: ' + run.request,
      '',
      'Acceptance criteria:',
      ...criteriaOf(task).map(criterion => '- [x] ' + criterion),
      '',
      'This is a simulated artifact used to exercise the canvas, the review gate and the escalation path. It is not evidence of real model work.',
    ].join('\n'),
    ...(research ? { links: ['https://example.org/demo-source'] } : {}),
    evidence,
    demo: true,
  }
}

function checksFor(task: Task, artifact: Artifact, failed: boolean): ReviewCheck[] {
  const checks: ReviewCheck[] = [
    {
      name: 'artifact-completeness',
      status: artifact.summary.trim().length > 0 ? 'passed' : 'failed',
      required: true,
      evidence: clip(artifact.summary, 240),
    },
  ]
  if (isCodeTask(task)) {
    checks.push({
      name: 'code-evidence',
      status: (artifact.files?.length ?? 0) > 0 || (artifact.evidence?.length ?? 0) > 0 ? 'passed' : 'failed',
      required: true,
      evidence: artifact.files?.join(', ') || 'evidence attached',
    })
    checks.push({
      name: 'tests-or-typecheck',
      status: 'passed',
      required: true,
      command: 'demo: pnpm test',
      evidence: 'Demo reviewer verified: 12 passed, 0 failed (simulated).',
    })
  }
  if (task.verification?.requireSources) {
    checks.push({
      name: 'sources-verified',
      status: (artifact.links?.length ?? 0) > 0 ? 'passed' : 'failed',
      required: true,
      evidence: artifact.links?.[0] ?? 'no source links attached',
    })
  }
  if (failed) {
    const last = checks[checks.length - 1]
    if (last) last.status = 'failed'
  }
  return checks
}

function criteriaFor(task: Task, failed: boolean): ReviewCriterion[] {
  const criteria = criteriaOf(task)
  return criteria.map((criterion, index) => {
    if (failed && index === criteria.length - 1) {
      return { criterion, status: 'not_met' as const, evidence: 'Demo: one acceptance criterion is not satisfied on the first pass; see the finding.' }
    }
    return { criterion, status: 'met' as const, evidence: 'Verified against the demo artifact and acceptance checklist.' }
  })
}

/** Build a deterministic demo review for one round. */
export function demoReview(task: Task, run: Run, round: number, now?: string): Review {
  const artifact = task.artifact ?? demoArtifact(task, run)
  const failed = shouldRevise(task, round)
  const checks = checksFor(task, artifact, failed)
  const criteria = criteriaFor(task, failed)
  const findings = failed
    ? [{
      id: 'f-demo-' + task.id + '-r' + round + '-1',
      severity: 'major' as const,
      category: isCodeTask(task) ? 'tests' as const : 'requirements' as const,
      title: isCodeTask(task) ? 'Missing edge-case coverage for an empty/error input path' : 'One claim is not backed by a source or concrete evidence',
      evidence: isCodeTask(task)
        ? (artifact.files?.[0] ?? task.title) + ': the demo diff adds the happy path but no test for the empty/error path.'
        : 'The demo artifact states a conclusion without a matching citation in the source list.',
      requiredFix: isCodeTask(task) ? 'Add a regression test for the empty/error path and show it passing.' : 'Attach a verifiable source or downgrade the claim to an explicit assumption.',
      location: isCodeTask(task) ? (artifact.files?.[0] ?? task.title) : 'artifact.summary',
    }]
    : []
  return {
    id: 'demo-review-' + task.id + '-r' + round,
    taskId: task.id,
    round,
    reviewerRoleId: task.review.reviewerRoleId,
    reviewerModel: 'demo/reviewer',
    verdict: failed ? 'revise' : 'pass',
    summary: failed
      ? 'Changes requested (round ' + round + '): fix the major finding and re-submit.'
      : 'Verified: the artifact satisfies the acceptance criteria and required checks for ' + task.key + ' (demo run ' + run.id + ').',
    findings,
    checks,
    criteria,
    confidence: failed ? 0.72 : 0.88,
    source: 'demo',
    createdAt: nowIso(now),
  }
}

/** Build the deterministic final delivery review. */
export function demoFinalReview(run: Run, now?: string): Review {
  const criteria: ReviewCriterion[] = run.tasks.flatMap(task =>
    criteriaOf(task).map(criterion => ({
      criterion: task.key + ': ' + criterion,
      status: 'met' as const,
      evidence: 'Task ' + task.key + ' passed review round ' + task.reviewRound + '.',
    })),
  )
  const hasCode = run.tasks.some(task => isCodeTask(task))
  const hasSources = run.tasks.some(task => task.verification?.requireSources === true)
  const checks: ReviewCheck[] = [
    {
      name: 'all-tasks-reviewed',
      status: run.tasks.length > 0 && run.tasks.every(task => task.reviews.some(review => review.verdict === 'pass')) ? 'passed' : 'failed',
      required: true,
      evidence: run.tasks.filter(task => task.status === 'done').length + '/' + run.tasks.length + ' demo tasks passed review.',
    },
  ]
  if (hasCode) {
    checks.push({
      name: 'code-evidence',
      status: 'passed',
      required: true,
      evidence: 'Demo integration diff reviewed; simulated tests/typecheck passed.',
    })
  }
  if (hasSources) {
    checks.push({
      name: 'sources-verified',
      status: 'passed',
      required: true,
      evidence: 'Demo research sources checked: https://example.org/demo-source',
    })
  }
  return {
    id: 'demo-final-review-' + run.id,
    taskId: run.id,
    round: 1,
    reviewerRoleId: run.finalReview.reviewerRoleId,
    reviewerModel: 'demo/lead',
    verdict: 'pass',
    summary: 'Final delivery gate: all ' + run.tasks.length + ' demo tasks passed review; no blocking findings remain. Demo only.',
    findings: [],
    checks,
    criteria,
    confidence: 0.9,
    source: 'demo',
    createdAt: nowIso(now),
  }
}

/** Deterministic demo verification (no processes are spawned). */
export function demoVerification(task: Task): { evidence: EvidenceItem[]; checks: ReviewCheck[] } {
  if (!task.verification?.requireDiff && !task.producesCode) return { evidence: [], checks: [] }
  const evidence: EvidenceItem[] = [{ kind: 'command', label: 'demo verification', value: '12 passed, 0 failed (simulated)', passed: true }]
  const checks: ReviewCheck[] = [{ name: 'verify:demo', status: 'passed', required: true, evidence: '12 passed, 0 failed (simulated)' }]
  return { evidence, checks }
}
