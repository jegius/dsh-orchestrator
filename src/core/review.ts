/** Review verdict parsing, validation and the deterministic review gate. */
import { unresolvedPriorBlockers } from './prior-blockers.ts'
import { leadFollowUpGateReasons } from './followup-gate.ts'
import type {
  Finding,
  FindingCategory,
  FindingSeverity,
  GateDecision,
  
  Review,
  ReviewCheck,
  ReviewCriterion,
  ReviewLimits,
  ReviewVerdict,
  Run,
  Task,
  
} from './types.ts'

const SEVERITIES: FindingSeverity[] = ['blocker', 'major', 'minor', 'nit']
const CATEGORIES: FindingCategory[] = ['correctness', 'requirements', 'tests', 'security', 'architecture', 'facts', 'integration', 'style', 'other']
const VERDICTS: ReviewVerdict[] = ['pass', 'revise', 'reject']
const CHECK_STATUSES: ReviewCheck['status'][] = ['passed', 'failed', 'skipped', 'unverified']
const CRITERION_STATUSES: ReviewCriterion['status'][] = ['met', 'not_met', 'unverified', 'n/a']

/**
 * JSON Schema for the reviewer's structured output. It stays inside the raw
 * JSON Schema subset accepted by DSH subagent outputSchema (object root,
 * properties, required arrays, additionalProperties: false, enum).
 */
export const REVIEW_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['verdict', 'summary', 'findings', 'checks', 'criteria'],
  properties: {
    verdict: { type: 'string', enum: VERDICTS, description: 'pass only when the artifact satisfies every criterion and required check; revise for fixable issues; reject when the approach is wrong.' },
    summary: { type: 'string', description: 'Concise explanation of the verdict and what was verified.' },
    confidence: { type: 'number', description: 'Reviewer confidence in this verdict, 0..1.' },
    findings: {
      type: 'array',
      description: 'Concrete defects or gaps. Empty array when none.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['severity', 'category', 'title', 'evidence'],
        properties: {
          severity: { type: 'string', enum: SEVERITIES },
          category: { type: 'string', enum: CATEGORIES },
          title: { type: 'string' },
          evidence: { type: 'string', description: 'file:line, command output, quote or URL that proves the finding.' },
          requiredFix: { type: 'string', description: 'What the author must change; required for blocker and major findings.' },
          location: { type: 'string' },
        },
      },
    },
    checks: {
      type: 'array',
      description: 'What the reviewer actually verified or ran. At least one passed check with evidence is required for a pass.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'status', 'required'],
        properties: {
          name: { type: 'string' },
          status: { type: 'string', enum: CHECK_STATUSES },
          required: { type: 'boolean' },
          command: { type: 'string' },
          evidence: { type: 'string' },
        },
      },
    },
    criteria: {
      type: 'array',
      description: 'Traceability of every acceptance criterion to met/not_met/unverified/n/a with evidence.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['criterion', 'status'],
        properties: {
          criterion: { type: 'string' },
          status: { type: 'string', enum: CRITERION_STATUSES },
          evidence: { type: 'string' },
        },
      },
    },
  },
} as const

export interface ReviewMeta {
  taskId: string
  round: number
  reviewerRoleId: string
  reviewerModel?: string
  source: 'demo' | 'dsh' | 'manual'
  now?: string
  id?: string
}

export interface GateOptions {
  /** Revisions already consumed by this task (default: attempts - 1). */
  revisionsUsed?: number
  /** Revisions already consumed by the whole run. */
  runRevisionsUsed?: number
  /** Per-task revision ceiling; defaults to task.review.maxRevisions then limits. */
  maxRevisions?: number
  /** Prior reviews for unresolved-blocker closure checks. */
  priorReviews?: Review[]
  /** Optional clock override for callers that pass it inside options. */
  now?: string
  /** Explicit owner override: bypasses prior-blocker closure and code/source evidence requirements. */
  manual?: boolean
  /** Validated follow-up contract errors from the host (lead followUpTasks semantic validation). */
  followUpErrors?: string[]
}

export type BuildReviewResult =
  | { ok: true; review: Review; errors: [] }
  | { ok: false; errors: string[]; review?: undefined }

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined
  return value as Record<string, unknown>
}

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined
}

/** Extract the first JSON object from a reviewer's text answer. */
export function parseReviewText(rawText: string): unknown {
  if (typeof rawText !== 'string') return undefined
  let text = rawText.trim()
  if (text.length === 0) return undefined
  text = text.replace(/^\u0060{3}(?:json)?\s*/i, '').replace(/\s*\u0060{3}$/, '').trim()
  const tryParse = (candidate: string): unknown => {
    try { return JSON.parse(candidate) } catch { return undefined }
  }
  const direct = tryParse(text)
  if (direct !== undefined) return direct
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start !== -1 && end > start) {
    const parsed = tryParse(text.slice(start, end + 1))
    if (parsed !== undefined) return parsed
  }
  // Some models fence the JSON in the middle of a prose answer.
  const fence = /\u0060{3}(?:json)?\s*([\s\S]*?)\u0060{3}/i.exec(text)
  if (fence?.[1]) return tryParse(fence[1].trim())
  return undefined
}

/** Validate and normalize a raw reviewer payload into a Review record. */
export function buildReviewFromPayload(payload: unknown, meta: ReviewMeta): BuildReviewResult {
  const errors: string[] = []
  const root = asRecord(payload)
  if (!root) return { ok: false, errors: ['review payload is not a JSON object'] }
  const verdict = root['verdict']
  if (typeof verdict !== 'string' || !VERDICTS.includes(verdict as ReviewVerdict)) {
    errors.push('verdict must be one of pass, revise, reject')
  }
  const summary = asNonEmptyString(root['summary'])
  if (!summary) errors.push('summary must be a non-empty string')
  const rawFindings = root['findings']
  const rawChecks = root['checks']
  const rawCriteria = root['criteria']
  if (!Array.isArray(rawFindings)) errors.push('findings must be an array')
  if (!Array.isArray(rawChecks)) errors.push('checks must be an array')
  if (!Array.isArray(rawCriteria)) errors.push('criteria must be an array')
  const findings: Finding[] = []
  if (Array.isArray(rawFindings)) {
    rawFindings.forEach((raw, index) => {
      const f = asRecord(raw)
      if (!f) { errors.push('findings[' + index + '] must be an object'); return }
      const severity = f['severity']
      const title = asNonEmptyString(f['title'])
      const evidence = asNonEmptyString(f['evidence'])
      if (typeof severity !== 'string' || !SEVERITIES.includes(severity as FindingSeverity)) {
        errors.push('findings[' + index + '].severity is invalid')
        return
      }
      if (!title) errors.push('findings[' + index + '].title is required')
      if (!evidence) errors.push('findings[' + index + '].evidence is required')
      if (!title || !evidence) return
      const categoryRaw = typeof f['category'] === 'string' ? f['category'] : 'other'
      const category = (CATEGORIES as string[]).includes(categoryRaw) ? categoryRaw as FindingCategory : 'other'
      const requiredFix = asNonEmptyString(f['requiredFix'])
      const location = asNonEmptyString(f['location'])
      findings.push({
        id: 'f-' + meta.taskId + '-r' + meta.round + '-' + (index + 1),
        severity: severity as FindingSeverity,
        category,
        title,
        evidence,
        ...(requiredFix !== undefined ? { requiredFix } : {}),
        ...(location !== undefined ? { location } : {}),
      })
    })
  }
  const checks: ReviewCheck[] = []
  if (Array.isArray(rawChecks)) {
    rawChecks.forEach((raw, index) => {
      const c = asRecord(raw)
      if (!c) { errors.push('checks[' + index + '] must be an object'); return }
      const name = asNonEmptyString(c['name'])
      const status = c['status']
      if (!name) errors.push('checks[' + index + '].name is required')
      if (typeof status !== 'string' || !CHECK_STATUSES.includes(status as ReviewCheck['status'])) {
        errors.push('checks[' + index + '].status is invalid')
        return
      }
      if (!name) return
      const required = typeof c['required'] === 'boolean' ? c['required'] : true
      const command = asNonEmptyString(c['command'])
      const evidence = asNonEmptyString(c['evidence'])
      checks.push({
        name,
        status: status as ReviewCheck['status'],
        required,
        ...(command !== undefined ? { command } : {}),
        ...(evidence !== undefined ? { evidence } : {}),
      })
    })
  }
  const criteria: ReviewCriterion[] = []
  if (Array.isArray(rawCriteria)) {
    rawCriteria.forEach((raw, index) => {
      const c = asRecord(raw)
      if (!c) { errors.push('criteria[' + index + '] must be an object'); return }
      const criterion = asNonEmptyString(c['criterion'])
      const status = c['status']
      if (!criterion) errors.push('criteria[' + index + '].criterion is required')
      if (typeof status !== 'string' || !CRITERION_STATUSES.includes(status as ReviewCriterion['status'])) {
        errors.push('criteria[' + index + '].status is invalid')
        return
      }
      if (!criterion) return
      const evidence = asNonEmptyString(c['evidence'])
      criteria.push({ criterion, status: status as ReviewCriterion['status'], ...(evidence !== undefined ? { evidence } : {}) })
    })
  }
  if (errors.length > 0) return { ok: false, errors }
  let confidence: number | undefined
  if (typeof root['confidence'] === 'number' && Number.isFinite(root['confidence'])) {
    confidence = Math.min(1, Math.max(0, root['confidence']))
  }
  const now = meta.now ?? new Date().toISOString()
  const review: Review = {
    id: meta.id ?? ('rev-' + meta.taskId + '-r' + meta.round),
    taskId: meta.taskId,
    round: meta.round,
    reviewerRoleId: meta.reviewerRoleId,
    ...(meta.reviewerModel !== undefined ? { reviewerModel: meta.reviewerModel } : {}),
    verdict: verdict as ReviewVerdict,
    summary: summary!,
    findings,
    checks,
    criteria,
    ...(confidence !== undefined ? { confidence } : {}),
    source: meta.source,
    createdAt: now,
    raw: payload,
  }
  return { ok: true, review, errors: [] }
}

export function isBlockingFinding(finding: Finding | FindingSeverity): boolean {
  const severity = typeof finding === 'string' ? finding : finding.severity
  return severity === 'blocker' || severity === 'major'
}

export function blockingFindings(review: Pick<Review, 'findings'>): Finding[] {
  return review.findings.filter(isBlockingFinding)
}

export function isBlockingReview(review: Pick<Review, 'verdict' | 'findings'>): boolean {
  return review.verdict !== 'pass' || blockingFindings(review).length > 0
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, ' ').replace(/\s+/g, ' ').trim()
}

const CRITERION_STOP_WORDS = new Set(['the', 'and', 'for', 'not', 'are', 'with', 'must', 'every', 'their', 'another', 'is', 'to', 'of', 'in', 'on', 'or', 'as', 'by', 'at', 'be', 'do', 'does', 'that', 'this', 'all', 'no', 'its', 'into', 'from', 'only', 'when', 'then', 'than', 'will', 'can', 'should', 'may', 'has', 'have', 'been', 'being', 'was', 'were', 'which', 'who', 'what', 'how', 'also', 'any', 'each', 'such'])

function tokens(value: string): string[] {
  return normalizeText(value).split(' ').filter(token => token.length > 2 && !CRITERION_STOP_WORDS.has(token))
}

/** Criterion trace matching: exact/substring, or a faithful paraphrase (stop-word-filtered token coverage both ways). */
function criteriaMatch(taskCriterion: string, reviewCriterion: string): boolean {
  const a = normalizeText(taskCriterion)
  const b = normalizeText(reviewCriterion)
  if (a.length === 0 || b.length === 0) return false
  if (a === b || a.includes(b) || b.includes(a)) return true
  const at = tokens(taskCriterion)
  const bt = tokens(reviewCriterion)
  if (at.length === 0 || bt.length === 0) return false
  const bSet = new Set(bt)
  const shared = at.filter(token => bSet.has(token)).length
  if (shared < Math.min(3, at.length)) return false
  return shared / at.length >= 0.6 || shared / bt.length >= 0.75
}

function checkMatchesCommand(check: ReviewCheck, command: string, name: string): boolean {
  const haystack = (check.name + ' ' + (check.command ?? '') + ' ' + (check.evidence ?? '')).toLowerCase()
  return check.name === 'verify:' + name || check.name === name || haystack.includes(command.toLowerCase())
}

function hasEvidenceText(value: string | undefined): boolean {
  return typeof value === 'string' && value.trim().length > 0
}

function hasCodeEvidence(checks: readonly ReviewCheck[]): boolean {
  return checks.some(check => check.status === 'passed' && hasEvidenceText(check.evidence) && /(test|typecheck|lint|build|diff|file|code|verify|command)/i.test(check.name + ' ' + (check.command ?? '') + ' ' + (check.evidence ?? '')))
}

function hasSourceEvidence(checks: readonly ReviewCheck[]): boolean {
  return checks.some(check => check.status === 'passed' && hasEvidenceText(check.evidence) && /(source|url|link|citation|fact|quote)/i.test(check.name + ' ' + (check.command ?? '') + ' ' + (check.evidence ?? '')))
}

function evaluateCommon(review: Review, options: { taskCriteria?: string[]; priorReviews?: Review[]; requireCodeCheck?: boolean; requireSourceCheck?: boolean; manual?: boolean }): string[] {
  const reasons: string[] = []
  const blocking = blockingFindings(review)
  if (blocking.length > 0) {
    reasons.push('blocking findings: ' + blocking.map(f => f.id + ' [' + f.severity + '] ' + f.title).join('; '))
  }
  if (review.checks.length === 0) {
    reasons.push('no verification checks were recorded')
  }
  for (const check of review.checks) {
    if (check.status === 'failed') reasons.push('check failed: ' + check.name)
    // Any check that counts as passed evidence must carry evidence, even when optional.
    if (check.status === 'passed' && !hasEvidenceText(check.evidence)) reasons.push('passed check has no evidence: ' + check.name)
    if (check.required && check.status !== 'passed') reasons.push('required check not passed: ' + check.name + ' (' + check.status + ')')
  }
  const passedChecks = review.checks.filter(check => check.status === 'passed')
  if (passedChecks.length === 0) reasons.push('no check passed')
  if (review.criteria.length === 0) {
    reasons.push('no acceptance criteria were traced')
  }
  for (const criterion of review.criteria) {
    if ((criterion.status === 'met' || criterion.status === 'n/a') && !hasEvidenceText(criterion.evidence)) {
      reasons.push('criterion marked ' + criterion.status + ' without evidence: ' + criterion.criterion)
    }
    if (criterion.status === 'not_met') reasons.push('criterion not met: ' + criterion.criterion)
    if (criterion.status === 'unverified') reasons.push('criterion unverified: ' + criterion.criterion)
  }
  if (options.taskCriteria && options.taskCriteria.length > 0) {
    for (const taskCriterion of options.taskCriteria) {
      const covered = review.criteria.some(criterion => (criterion.status === 'met' || criterion.status === 'n/a') && criteriaMatch(taskCriterion, criterion.criterion))
      if (!covered) reasons.push('acceptance criterion not traced as met/n/a: ' + taskCriterion)
    }
  }
  if (!options.manual && options.requireCodeCheck && !hasCodeEvidence(review.checks)) {
    reasons.push('code task is missing a passed check with test/typecheck/diff/file evidence')
  }
  if (!options.manual && options.requireSourceCheck && !hasSourceEvidence(review.checks)) {
    reasons.push('source-backed task is missing a passed source/citation check')
  }
  if (options.priorReviews && !options.manual) {
    for (const finding of unresolvedPriorBlockers(options.priorReviews, review)) {
      reasons.push('prior blocker finding was not addressed or referenced: ' + finding.id + ' ' + finding.title)
    }
  }
  return reasons
}

/** Deterministic gate applied to a task review. */
export function evaluateGate(review: Review, task: Task, limits: ReviewLimits, options: GateOptions = {}): GateDecision {
  const taskMaxRevisions = options.maxRevisions ?? task.review.maxRevisions ?? limits.maxRevisionsPerTask
  const revisionsUsed = options.revisionsUsed ?? task.revisionsUsed ?? task.reviews.filter(prior => prior.verdict !== 'pass').length
  const runUsed = options.runRevisionsUsed ?? 0
  const canRevise = revisionsUsed < taskMaxRevisions && runUsed < limits.maxRevisionsPerRun
  const blockingIds = blockingFindings(review).map(finding => finding.id)

  const requiredCommands = task.verification?.commands ?? []
  const missingCommands: string[] = []
  for (const command of requiredCommands) {
    if (!command.required) continue
    const matched = review.checks.some(check => check.required && checkMatchesCommand(check, command.command, command.name))
    if (!matched) missingCommands.push(command.name)
  }
  const requireCodeCheck = task.producesCode === true || task.verification?.requireDiff === true || (task.stage === 'implementation') || (task.stage === 'integration') || (task.stage === 'fix')
  const requireSourceCheck = task.verification?.requireSources === true

  const commonReasons = evaluateCommon(review, {
    taskCriteria: task.acceptanceCriteria,
    priorReviews: [...(options.priorReviews ?? []), ...task.reviews],
    requireCodeCheck,
    requireSourceCheck,
    ...(options.manual ? { manual: true } : {}),
  })
  if (missingCommands.length > 0) commonReasons.push('required verification command(s) missing from review checks: ' + missingCommands.join(', '))
  commonReasons.push(...leadFollowUpGateReasons(task))
  commonReasons.push(...(options.followUpErrors ?? []))

  const chooseReviseOrEscalate = (reasons: string[]): GateDecision => {
    if (canRevise) {
      return {
        outcome: 'revise',
        reasons: [...reasons, 'revision budget: ' + (revisionsUsed + 1) + '/' + taskMaxRevisions + ' per task, ' + runUsed + '/' + limits.maxRevisionsPerRun + ' per run'],
        blockingFindingIds: blockingIds,
        nextStatus: 'changes_requested',
        budgetExhausted: false,
      }
    }
    const budgetReason = 'revision budget exhausted (task ' + revisionsUsed + '/' + taskMaxRevisions + ', run ' + runUsed + '/' + limits.maxRevisionsPerRun + ')'
    return {
      outcome: 'escalate',
      reasons: [...reasons, budgetReason],
      blockingFindingIds: blockingIds,
      nextStatus: 'blocked',
      budgetExhausted: true,
    }
  }

  if (review.verdict === 'reject') {
    const reasons = commonReasons.length > 0 ? commonReasons : ['reviewer rejected the artifact']
    return {
      outcome: 'reject',
      reasons: [...reasons, 'reviewer rejected the approach/artifact; escalate to the team lead or human'],
      blockingFindingIds: blockingIds,
      nextStatus: 'blocked',
    }
  }

  if (review.verdict === 'revise') {
    const reasons = commonReasons.length > 0 ? commonReasons : ['reviewer requested changes']
    return chooseReviseOrEscalate(reasons)
  }

  if (review.verdict !== 'pass') {
    return {
      outcome: 'escalate',
      reasons: ['invalid reviewer verdict: ' + String(review.verdict)],
      blockingFindingIds: blockingIds,
      nextStatus: 'blocked',
      budgetExhausted: false,
    }
  }

  // verdict === 'pass'
  if (commonReasons.length > 0) {
    return chooseReviseOrEscalate(['verdict says pass but the gate found unresolved issues: ' + commonReasons.join('; ')])
  }
  return {
    outcome: 'pass',
    reasons: [options.manual ? 'manual owner override accepted all criteria; prior findings bypassed explicitly' : 'all acceptance criteria, required checks and blocking-finding rules passed'],
    blockingFindingIds: [],
    nextStatus: 'done',
    ...(options.manual ? { manual: true } : {}),
  }
}

/** True when a task has at least one passing review produced by an independent reviewer (not a manual owner override). */
export function hasIndependentPass(task: Pick<Task, 'reviews'>): boolean {
  return task.reviews.some(item => item.verdict === 'pass' && item.source !== 'manual')
}

/** True when every task has at least one independent pass; manual acceptance alone never satisfies this. */
export function allTasksIndependentlyReviewed(run: Pick<Run, 'tasks'>): boolean {
  return run.tasks.length > 0 && run.tasks.every(task => hasIndependentPass(task))
}

/** Final delivery gate over the complete run. */
export function evaluateFinalGate(review: Review, run: Run): GateDecision {
  const reasons: string[] = []
  const blockingIds = blockingFindings(review).map(finding => finding.id)
  const unfinished = run.tasks.filter(task => task.status !== 'done')
  if (unfinished.length > 0) reasons.push('unfinished tasks: ' + unfinished.map(task => task.key + ' (' + task.status + ')').join(', '))
  const unreviewed = run.tasks.filter(task => !hasIndependentPass(task))
  if (unreviewed.length > 0) reasons.push('tasks without an independent reviewer pass (manual acceptance is not a reviewer pass): ' + unreviewed.map(task => task.key).join(', '))
  for (const task of run.tasks) {
    const latest = task.reviews.at(-1)
    if (latest && blockingFindings(latest).length > 0) {
      reasons.push('task ' + task.key + ' has unresolved blocking findings in its latest review')
    }
  }
  reasons.push(...evaluateCommon(review, {
    priorReviews: [],
    requireCodeCheck: run.tasks.some(task => task.producesCode === true || task.verification?.requireDiff === true),
    requireSourceCheck: run.tasks.some(task => task.verification?.requireSources === true),
  }))
  // Final gate must trace every task acceptance criterion, not just a subset.
  for (const task of run.tasks) {
    for (const criterion of task.acceptanceCriteria) {
      const covered = review.criteria.some(item => (item.status === 'met' || item.status === 'n/a') && criteriaMatch(criterion, item.criterion))
      if (!covered) reasons.push('final review does not trace task criterion: ' + task.key + ': ' + criterion)
    }
  }
  if (review.verdict === 'reject') {
    return {
      outcome: 'reject',
      reasons: [...new Set([...reasons, 'final reviewer rejected delivery'])],
      blockingFindingIds: blockingIds,
    }
  }
  if (review.verdict === 'revise') {
    return {
      outcome: 'escalate',
      reasons: [...new Set([...reasons, 'final reviewer requested changes; M0/M1 escalates final-gate revisions to a human instead of auto-reopening tasks'])],
      blockingFindingIds: blockingIds,
    }
  }
  if (review.verdict !== 'pass') {
    return {
      outcome: 'escalate',
      reasons: [...new Set([...reasons, 'invalid final reviewer verdict: ' + String(review.verdict)])],
      blockingFindingIds: blockingIds,
    }
  }
  if (reasons.length > 0) {
    return {
      outcome: 'escalate',
      reasons: [...new Set(['final verdict says pass but the gate found unresolved issues: ' + reasons.join('; ')])],
      blockingFindingIds: blockingIds,
    }
  }
  return {
    outcome: 'pass',
    reasons: ['all tasks are done and reviewed; no blocking findings or failed required checks remain'],
    blockingFindingIds: [],
  }
}

/** Build the concise feedback passed back to the expert on the next attempt. */
export function buildRevisionFeedback(review: Review, task?: Pick<Task, 'acceptanceCriteria' | 'title'>): string {
  const lines: string[] = []
  lines.push('The independent reviewer requested changes' + (task ? ' for "' + task.title + '"' : '') + '. Address every blocking/major finding, then re-submit the complete artifact.')
  lines.push('Reviewer summary: ' + review.summary)
  const blocking = blockingFindings(review)
  if (blocking.length > 0) {
    lines.push('Blocking findings:')
    for (const finding of blocking) {
      lines.push('- [' + finding.severity + '/' + finding.category + '] ' + finding.title)
      lines.push('  Evidence: ' + finding.evidence)
      if (finding.requiredFix) lines.push('  Required fix: ' + finding.requiredFix)
      if (finding.location) lines.push('  Location: ' + finding.location)
    }
  }
  const minor = review.findings.filter(finding => !isBlockingFinding(finding))
  if (minor.length > 0) {
    lines.push('Non-blocking notes (fix if cheap, otherwise state why not):')
    for (const finding of minor) lines.push('- [' + finding.severity + '] ' + finding.title + ' — ' + finding.evidence)
  }
  const failedChecks = review.checks.filter(check => check.status !== 'passed' && check.required)
  if (failedChecks.length > 0) {
    lines.push('Checks that must pass:')
    for (const check of failedChecks) lines.push('- ' + check.name + ': ' + check.status + (check.evidence ? ' — ' + check.evidence : ''))
  }
  const badCriteria = review.criteria.filter(criterion => criterion.status === 'not_met' || criterion.status === 'unverified')
  if (badCriteria.length > 0) {
    lines.push('Acceptance criteria not yet satisfied:')
    for (const criterion of badCriteria) lines.push('- ' + criterion.criterion + ' (' + criterion.status + ')' + (criterion.evidence ? ' — ' + criterion.evidence : ''))
  }
  const text = lines.join('\n')
  return text.length > 6000 ? text.slice(0, 5999) + '…' : text
}


export {type GateOutcome, type TaskStatus} from './types.ts'