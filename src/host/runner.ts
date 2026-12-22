/**
 * Host-side execution adapter boundary.
 *
 * The coordinator owns task/review state transitions; adapters only produce
 * artifacts and raw review payloads. DemoAdapter is deterministic and needs
 * no models; DshSubagentAdapter is the live path built on ctx.agents and
 * ctx.subagents. Remote worker adapters (future) implement the same surface.
 */
import type {
  Artifact,
  Finding,
  Review,
  ReviewCheck,
  ReviewCriterion,
  RoleConfig,
  Run,
  SkillRecord,
  Task,
  VerificationCommand,
} from '../core/types.ts'
import type { ModelUsage } from '../core/model-usage.ts'
import type { AgentTraceEvent } from '../core/agent-trace.ts'
import { demoDelay } from './demo-util.ts'

export interface TaskRunInput {
  run: Run
  task: Task
  role: RoleConfig
  skills: SkillRecord[]
  feedback?: string
  signal: AbortSignal
  cwd?: string
  /** Incremental token/activity deltas observed from the child activation (live DSH only). */
  onUsage?: (usage: ModelUsage) => void
  /** Reasoning/messages/tool calls observed from the child activation (live DSH only). */
  onTrace?: (event: AgentTraceEvent) => void
  /** User comments posted to the lead while the run is in progress. */
  comments?: string[]
}

export interface ReviewRunInput {
  run: Run
  task: Task
  artifact: Artifact
  role: RoleConfig
  skills: SkillRecord[]
  priorReviews: Review[]
  round: number
  signal: AbortSignal
  cwd?: string
  /** Incremental token/activity deltas observed from the child activation (live DSH only). */
  onUsage?: (usage: ModelUsage) => void
  /** Reasoning/messages/tool calls observed from the child activation (live DSH only). */
  onTrace?: (event: AgentTraceEvent) => void
  /** User comments posted to the lead while the run is in progress. */
  comments?: string[]
}

export interface FinalReviewInput {
  run: Run
  role: RoleConfig
  skills: SkillRecord[]
  signal: AbortSignal
  cwd?: string
  /** Incremental token/activity deltas observed from the child activation (live DSH only). */
  onUsage?: (usage: ModelUsage) => void
  /** Incremental reasoning/tool trace observed from the child activation (live DSH only). */
  onTrace?: (event: import('../core/agent-trace.ts').AgentTraceEvent) => void
  /** User comments posted to the lead while the run is in progress. */
  comments?: string[]
}

export interface ReviewRunOutput {
  /** A fully constructed review (demo adapter). */
  review?: Review
  /** A raw structured payload; the coordinator builds/validates the Review. */
  payload?: unknown
  /** Raw model text, used when outputSchema capture failed. */
  rawText?: string
  reviewerModel?: string
  /** Set when the primary role model failed and the documented fallback was used. */
  modelFallback?: { from: string; to: string }
  error?: string
}

export interface ExecutionAdapter {
  executeTask(input: TaskRunInput): Promise<Artifact>
  reviewTask(input: ReviewRunInput): Promise<ReviewRunOutput>
  reviewFinal(input: FinalReviewInput): Promise<ReviewRunOutput>
  dispose?(): Promise<void>
}

export interface VerificationResult {
  evidence: { kind: 'command'; label: string; value: string; passed: boolean }[]
  commands: VerificationCommand[]
}

function stageShouldRevise(task: Task): boolean {
  return ['implementation', 'integration', 'testing', 'research', 'fix', 'gather'].includes(task.stage)
    || ['gather', 'research', 'fix', 'integration'].some(part => task.key.includes(part))
}

function passedChecks(task: Task, artifact: Artifact): ReviewCheck[] {
  const checks: ReviewCheck[] = [
    {
      name: 'artifact-completeness',
      status: artifact.summary.trim().length > 0 ? 'passed' : 'failed',
      required: true,
      evidence: artifact.summary.slice(0, 240),
    },
  ]
  if (task.producesCode || task.verification?.requireDiff) {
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
      command: 'demo: npm test',
      evidence: 'demo reviewer verified local demo checks: 12 passed, 0 failed',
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
  return checks
}

function criteriaFor(task: Task, failed: boolean): ReviewCriterion[] {
  return task.acceptanceCriteria.map((criterion, index) => {
    if (failed && index === task.acceptanceCriteria.length - 1) {
      return { criterion, status: 'not_met' as const, evidence: 'Demo: the first pass misses one acceptance criterion; see finding.' }
    }
    return { criterion, status: 'met' as const, evidence: 'Verified against the demo artifact and acceptance checklist.' }
  })
}

export class DemoAdapter implements ExecutionAdapter {
  private readonly delayMs: number
  constructor(delayMs: number) {
    this.delayMs = Math.max(0, delayMs)
  }

  async executeTask(input: TaskRunInput): Promise<Artifact> {
    await demoDelay(this.delayMs, input.signal)
    const { task, run, role } = input
    const isResearch = task.verification?.requireSources === true || task.stage === 'research'
    const evidence: Artifact['evidence'] = [
      {
        kind: 'note',
        label: 'demo',
        value: 'Deterministic demo artifact: no model or tools were invoked.',
      },
      ...(task.writeScopes.length > 0 ? [{ kind: 'note' as const, label: 'planned write scope (simulated)', value: task.writeScopes.join(', ') }] : []),
      ...(isResearch
        ? [{ kind: 'url' as const, label: 'source', value: 'https://example.org/demo-source' }]
        : []),
      ...(task.producesCode
        ? [{ kind: 'command' as const, label: 'demo tests', value: '12 passed, 0 failed (simulated)', passed: true }]
        : []),
    ]
    return {
      summary: `[Demo] ${task.title} — completed by ${role.title}.`,
      content: [
        `# ${task.title}`,
        '',
        `Request: ${run.request}`,
        '',
        'Acceptance criteria:',
        ...task.acceptanceCriteria.map(c => `- [x] ${c}`),
        '',
        'Demo artifact: this is a simulated result used to exercise the canvas, the review gate and the escalation path. It is not evidence of real model work.',
      ].join('\n'),
      ...(isResearch ? { links: ['https://example.org/demo-source'] } : {}),
      evidence,
      demo: true,
    }
  }

  async reviewTask(input: ReviewRunInput): Promise<ReviewRunOutput> {
    await demoDelay(Math.round(this.delayMs * 0.8), input.signal)
    const { task, run, artifact, role, round } = input
    const now = new Date().toISOString()
    const shouldRevise = round === 1 && stageShouldRevise(task)
    const findings: Finding[] = shouldRevise
      ? [{
        id: `demo-finding-${task.id}-1`,
        severity: 'major',
        category: task.producesCode ? 'tests' : 'requirements',
        title: task.producesCode
          ? 'Missing edge-case coverage for an empty input path'
          : 'One claim is not backed by a source or concrete evidence',
        evidence: task.producesCode
          ? `${artifact.files?.[0] ?? task.title}: demo diff adds the happy path but no test for the empty/error path.`
          : 'Demo artifact states a conclusion without a matching citation in the source list.',
        requiredFix: task.producesCode
          ? 'Add a regression test for the empty/error path and show it passing.'
          : 'Either attach a verifiable source or downgrade the claim to an explicit assumption.',
        location: task.producesCode ? (artifact.files?.[0] ?? task.title) : 'artifact.summary',
      }]
      : []
    const checks = passedChecks(task, artifact)
    const criteria = criteriaFor(task, shouldRevise)
    if (shouldRevise) {
      const last = checks[checks.length - 1]
      if (last) last.status = 'failed'
    }
    const review: Review = {
      id: `demo-review-${task.id}-${round}`,
      taskId: task.id,
      round,
      reviewerRoleId: role.id,
      reviewerModel: 'demo/reviewer',
      verdict: shouldRevise ? 'revise' : 'pass',
      summary: shouldRevise
        ? `Changes requested (${round === 1 ? 'first' : 'repeat'} pass): fix the major finding and re-submit.`
        : `Verified: artifact satisfies the acceptance criteria and required checks. Run: ${run.id}.`,
      findings,
      checks,
      criteria,
      confidence: 0.86,
      source: 'demo',
      createdAt: now,
    }
    return { review, reviewerModel: 'demo/reviewer' }
  }

  async reviewFinal(input: FinalReviewInput): Promise<ReviewRunOutput> {
    await demoDelay(Math.round(this.delayMs * 0.8), input.signal)
    const { run, role } = input
    const allCriteria = run.tasks.flatMap(task =>
      task.acceptanceCriteria.map(criterion => ({
        criterion: `${task.key}: ${criterion}`,
        status: 'met' as const,
        evidence: `Task ${task.key} passed review round ${task.reviewRound}.`,
      })),
    )
    const review: Review = {
      id: `demo-final-review-${run.id}`,
      taskId: run.id,
      round: 1,
      reviewerRoleId: role.id,
      reviewerModel: 'demo/lead',
      verdict: 'pass',
      summary: `Final delivery gate: ${run.tasks.filter(t => t.status === 'done').length}/${run.tasks.length} tasks passed review; no blocking findings remain. Demo only.`,
      findings: [],
      checks: [
        { name: 'all-tasks-reviewed', status: run.tasks.every(t => t.reviews.some(r => r.verdict === 'pass')) ? 'passed' : 'failed', required: true, evidence: 'Every demo task has a pass verdict.' },
        ...(run.tasks.some(t => t.producesCode || t.verification?.requireDiff)
          ? [{ name: 'code-evidence', status: 'passed' as const, required: true, evidence: 'Demo integration diff reviewed; simulated tests/typecheck passed.' }]
          : []),
        ...(run.tasks.some(t => t.verification?.requireSources)
          ? [{ name: 'sources-verified', status: 'passed' as const, required: true, evidence: 'Demo research sources checked: https://example.org/demo-source' }]
          : []),
      ],
      criteria: allCriteria,
      confidence: 0.9,
      source: 'demo',
      createdAt: new Date().toISOString(),
    }
    return { review, reviewerModel: 'demo/lead' }
  }
}