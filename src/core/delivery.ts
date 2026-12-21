/**
 * Small pull requests and the human gate.
 *
 * Every coder/QA subagent delivers its change as one or more small git PRs to the base branch (main/master):
 * at most 5 files per PR and at most 300 changed lines per file; larger change sets are split into multiple PRs,
 * a file over the limit blocks the task until it is split/refactored. PRs are reviewed, tested by QA and prepared
 * for merge; after all reviews/tests the human gate approves and merges them (or auto-merges when humanGate is off).
 */
import type { Run, Task } from './types.ts'

export const SMALL_PR_LIMITS = { maxFilesPerPr: 5, maxChangedLinesPerFile: 300 } as const
export const PR_PLAYBOOKS: readonly string[] = ['coding', 'fullstack', 'bugfix']
export const PR_CODER_ROLES: readonly string[] = ['backend-dev', 'frontend-dev']
export const PR_STAGES: readonly string[] = ['implementation', 'fix', 'testing', 'regression', 'reproduce']

export type PullRequestFileStatus = 'added' | 'modified' | 'deleted'
export type PullRequestStatus = 'open' | 'reviewed' | 'tested' | 'ready_for_merge' | 'merged' | 'blocked' | 'merge_failed'
export type HumanGateStatus = 'pending' | 'approved' | 'auto_approved' | 'merge_failed'

export interface PullRequestFile {
  path: string
  status: PullRequestFileStatus
  additions: number
  deletions: number
  changedLines: number
  totalLines: number
  binary?: boolean
}

export interface PullRequest {
  /** PR-01, PR-02, … within the run. */
  id: string
  runId: string
  taskId: string
  taskKey: string
  roleId: string
  stage: string
  part: number
  parts: number
  title: string
  branch: string
  baseBranch: string
  baseCommit: string
  commit: string
  /** Set when the PR branch was pushed to origin. */
  pushedAt?: string
  pushError?: string | undefined
  remote?: string | undefined
  files: PullRequestFile[]
  changedLines: number
  diff: string
  summary: string
  status: PullRequestStatus
  createdAt: string
  reviewedAt?: string
  testedAt?: string
  readyAt?: string
  mergedAt?: string
  mergeCommit?: string
  blockedReason?: string | undefined
}

export interface GitBaseline {
  eligible: boolean
  reason?: string
  root: string
  baseBranch: string
  baseCommit: string
  dirty?: string[]
}

export interface RunDelivery {
  humanGate: boolean
  baseline?: GitBaseline
  prs: PullRequest[]
  humanGateStatus?: HumanGateStatus
  humanReviewedAt?: string
  humanReviewNote?: string
  mergedAt?: string
  mergeError?: string | undefined
  basePushedAt?: string
  basePushError?: string | undefined
}

export function isPrPlaybook(playbookId: string): boolean {
  return PR_PLAYBOOKS.includes(playbookId)
}

export function isPrTask(task: Pick<Task, 'roleId' | 'stage'>): boolean {
  if (!PR_STAGES.includes(task.stage)) return false
  return PR_CODER_ROLES.includes(task.roleId) || task.roleId === 'tester'
}

export function prDocPath(pr: Pick<PullRequest, 'id' | 'taskKey'>): string {
  return 'pull-requests/' + pr.id + '-' + pr.taskKey + '.md'
}

export function splitPrFileChunks<T>(files: readonly T[], maxFiles: number = SMALL_PR_LIMITS.maxFilesPerPr): T[][] {
  const chunks: T[][] = []
  const size = Math.max(1, Math.floor(maxFiles))
  for (let index = 0; index < files.length; index += size) chunks.push(files.slice(index, index + size))
  return chunks
}

/** Validate the size limits of one PR; returns actionable errors (empty when the PR is small enough). */
export function validatePrFiles(files: readonly PullRequestFile[]): string[] {
  const errors: string[] = []
  if (files.length === 0) errors.push('A PR must contain at least one changed file.')
  if (files.length > SMALL_PR_LIMITS.maxFilesPerPr) errors.push('A PR may contain at most ' + String(SMALL_PR_LIMITS.maxFilesPerPr) + ' files (got ' + String(files.length) + ').')
  for (const file of files) {
    if (file.binary === true) errors.push(file.path + ': binary files are not reviewable as a small PR; split or avoid binary changes.')
    if (file.changedLines > SMALL_PR_LIMITS.maxChangedLinesPerFile) {
      errors.push(file.path + ': ' + String(file.changedLines) + ' changed lines exceeds the limit of ' + String(SMALL_PR_LIMITS.maxChangedLinesPerFile) + ' per file; split/refactor it into smaller files or smaller changes.')
    }
  }
  return errors
}

export function prsForTask(run: Run, taskId: string): PullRequest[] {
  return (run.delivery?.prs ?? []).filter(pr => pr.taskId === taskId)
}

export function humanGatePending(run: Run): boolean {
  const delivery = run.delivery
  if (delivery === undefined || delivery.prs.length === 0 || !delivery.humanGate) return false
  return delivery.humanGateStatus === 'pending' || delivery.humanGateStatus === 'merge_failed'
}

export function allPrsReady(prs: readonly PullRequest[]): boolean {
  return prs.length > 0 && prs.every(pr => pr.status === 'ready_for_merge' || pr.status === 'merged')
}

export function prStatusCounts(prs: readonly PullRequest[]): Record<PullRequestStatus, number> {
  const counts: Record<PullRequestStatus, number> = { open: 0, reviewed: 0, tested: 0, ready_for_merge: 0, merged: 0, blocked: 0, merge_failed: 0 }
  for (const pr of prs) counts[pr.status] += 1
  return counts
}

export function prLimitsLine(): string {
  return 'Small PR limits: max ' + String(SMALL_PR_LIMITS.maxFilesPerPr) + ' files per PR, max ' + String(SMALL_PR_LIMITS.maxChangedLinesPerFile) + ' changed lines per file. Prefer several small PRs over one large PR.'
}

export function prPushStatus(pr: Pick<PullRequest, 'pushedAt' | 'pushError' | 'remote'>): string {
  return pr.pushedAt !== undefined ? 'pushed to origin at ' + pr.pushedAt : pr.pushError !== undefined ? 'push FAILED: ' + pr.pushError : 'not pushed (no origin remote)'
}

export function prListLines(prs: readonly PullRequest[]): string[] {
  return prs.map(pr => '- ' + pr.id + ' [' + pr.status + '] ' + pr.title + ' · push: ' + prPushStatus(pr) + ' · branch ' + pr.branch + ' → ' + pr.baseBranch + ' · ' + String(pr.files.length) + ' file(s), ' + String(pr.changedLines) + ' changed line(s) · commit ' + pr.commit.slice(0, 10) + ' · files: ' + pr.files.map(file => file.path + ' (' + String(file.changedLines) + '/' + String(file.totalLines) + ' lines)').join(', '))
}

function prCoderBlock(run: Run): string[] {
  const base = run.delivery?.baseline?.baseBranch ?? 'main'
  return [
    '# Small PR delivery (git)',
    prLimitsLine(),
    '- Your change is delivered as one or more SMALL PRs to ' + base + ': the host creates PR branch(es), commits from the files you changed inside this task write scope, and PUSHES each branch to origin (git.pushed / pushedAt). Git push is mandatory when origin exists; push failure blocks the task. Do not run git commit/push/merge yourself; keep your change scoped and reviewable.',
    '- If you need more than ' + String(SMALL_PR_LIMITS.maxFilesPerPr) + ' files, the host auto-splits them into multiple PRs; if any file needs more than ' + String(SMALL_PR_LIMITS.maxChangedLinesPerFile) + ' changed lines, the task is blocked until you split/refactor it into smaller files or smaller changes.',
    '- Do not mix unrelated refactors or generated files; tests are QA-owned, architecture/analysis docs are not part of PRs. Each PR is reviewed, tested by QA and prepared for merge; the human gate approves/merges after all reviews/tests (unless the run has humanGate disabled).',
  ]
}

function prTesterBlock(run: Run, task: Task): string[] {
  const prs = run.delivery?.prs ?? []
  const lines: string[] = ['# Small PR delivery and QA (git)', prLimitsLine()]
  if (task.roleId !== 'tester') lines.push('- Coder PRs are under test; QA must validate them in the integrated application.')
  lines.push('- Your test/fixture files in the test scope become small PR(s) too (the host creates the branch/commit and pushes it to origin — git.pushed; do not git commit/push/merge yourself). Keep them scoped and reviewable.')
  if (prs.length > 0) {
    lines.push('- PRs currently in the run (code/test changes under test):')
    lines.push(...prListLines(prs))
    lines.push('- QA tests the integrated workspace (which contains the PR changes); start/run the application where runnable and exercise real user/API/E2E flows (HTTP or headless browser/Playwright); evidence must cover the PR changes as a whole, existing app regression and adjacent flows. Put runtime artifacts in test-results/, tmp/ or data/ and stop test servers. Report defects against the PR/task; do not modify production code.')
  }
  return lines
}

function prLeadReviewBlock(run: Run): string[] {
  const prs = run.delivery?.prs ?? []
  if (prs.length === 0) return []
  const base = run.delivery?.baseline?.baseBranch ?? 'main'
  return [
    '# Small PR delivery review',
    prLimitsLine(),
    '- All PRs in this run (must all be reviewed and tested before handoff):',
    ...prListLines(prs),
    '- Verify each PR is small and human-reviewable (≤' + String(SMALL_PR_LIMITS.maxFilesPerPr) + ' files, ≤' + String(SMALL_PR_LIMITS.maxChangedLinesPerFile) + ' changed lines per file), pushed to origin (push: pushed; push FAILED or not-pushed-with-remote = blocking), reviewed, tested by QA, and in ready_for_merge (or merged when humanGate is disabled). Review the whole-app impact and evidence; add follow-up tasks for real gaps. Do not merge PRs yourself; the human gate approves/merges into ' + base + ' (unless humanGate is disabled).',
  ]
}

function prAuthorKind(task: Task): 'lead' | 'tester' | 'coder' | undefined {
  if (task.roleId === 'teamlead' && task.stage === 'lead_review') return 'lead'
  if (task.roleId === 'tester' && PR_STAGES.includes(task.stage)) return 'tester'
  if (PR_CODER_ROLES.includes(task.roleId) && (task.stage === 'implementation' || task.stage === 'fix')) return 'coder'
  return undefined
}

/** Prompt block for PR authors/QA/lead-review (empty when the run is not a small-PR run). */
function prSkippedBlock(reason: string): string[] {
  return ['# Small PR delivery (git)', 'Small PR delivery is skipped for this run: ' + reason + '. Work directly in the workspace; no PRs and no human gate are created.']
}

export function prAuthorBlock(run: Run, task: Task): string[] {
  if (run.mode !== 'live' || !isPrPlaybook(run.playbookId) || run.delivery === undefined) return []
  const kind = prAuthorKind(task)
  if (kind === undefined) return []
  const baseline = run.delivery.baseline
  if (baseline !== undefined && !baseline.eligible) return prSkippedBlock(baseline.reason ?? 'git repository is not eligible')
  if (kind === 'lead') return prLeadReviewBlock(run)
  if (kind === 'tester') return prTesterBlock(run, task)
  return prCoderBlock(run)
}

/** Prompt block for a task reviewer: review each small PR, not only the task summary. */
export function prReviewBlock(run: Run, task: Task): string[] {
  const prs = prsForTask(run, task.id)
  if (run.mode !== 'live' || prs.length === 0) return []
  const lines: string[] = [
    '# Small pull requests under review (git)',
    prLimitsLine(),
    '- Review EACH PR as a human-reviewable small change; the human gate will rely on your PR review:',
    ...prListLines(prs),
    '- Inspect the actual diff for every PR: run read-only git commands such as git diff <baseCommit>..<branch> / git show <commit> (or use the PR diff in the artifact) and verify the branch contains exactly the listed files. Check: size limits (≤' + String(SMALL_PR_LIMITS.maxFilesPerPr) + ' files, ≤' + String(SMALL_PR_LIMITS.maxChangedLinesPerFile) + ' changed lines per file), no unrelated changes/generated files, correctness, whole-app context/regression risk, tests/evidence. A PR that is too large, mixes unrelated changes, or is not human-reviewable is a BLOCKING finding. Report PR-specific evidence (PR id, file:line).',
  ]
  if (prs.some(pr => pr.status === 'merge_failed' || pr.status === 'blocked' || pr.pushError !== undefined)) lines.push('- One or more PRs are blocked/merge_failed or failed to push; do not pass until resolved.')
  lines.push('- Verify each PR branch is pushed to origin: check pushedAt/git.pushed and (where useful) git ls-remote origin refs/heads/<branch>; a missing push with a configured remote is a BLOCKING finding (no-remote skip is acceptable only when recorded).',)
  return lines
}

/** Prompt block for the final gate: verify small PRs are reviewed, tested and ready for the human gate. */
export function prReadinessBlock(run: Run): string[] {
  const delivery = run.delivery
  if (run.mode !== 'live' || delivery === undefined || delivery.prs.length === 0) return []
  const base = delivery.baseline?.baseBranch ?? 'main'
  return [
    '# Small PR delivery and human gate (blocking)',
    prLimitsLine(),
    '- Human gate: ' + (delivery.humanGate ? 'ON — after your pass, PRs stay ready_for_merge and a human reviews + approves/merges them (run -> needs_human until then).' : 'OFF (full access) — after your pass the PRs are auto-merged into ' + base + ' and the run completes without human approval.'),
    '- PRs in this run:',
    ...prListLines(delivery.prs),
    '- Final gate checks: every PR must be within limits (≤' + String(SMALL_PR_LIMITS.maxFilesPerPr) + ' files, ≤' + String(SMALL_PR_LIMITS.maxChangedLinesPerFile) + ' changed lines per file), pushed to origin (pushedAt/git.pushed; push FAILED or unpushed-with-remote is blocking; no-remote skip must be explicit), reviewed and tested, with status ready_for_merge (or merged when humanGate is off). Each PR must be small, coherent and human-reviewable; task-local criteria alone are not enough. Open/oversized/unreviewed/untested/unpushed PRs or a failed merge are blocking findings.',
  ]
}

/** Summary block appended to the run artifact and shown to the human gate. */
export function prSummaryLines(run: Run): string[] {
  const delivery = run.delivery
  if (delivery === undefined || delivery.prs.length === 0) return []
  const base = delivery.baseline?.baseBranch ?? 'main'
  return [
    '## Small pull requests (human gate: ' + (delivery.humanGate ? 'ON' : 'OFF — auto-merge') + ')',
    prLimitsLine(),
    'Base branch: ' + base + ' · ' + String(delivery.prs.length) + ' PR(s) · base push: ' + (delivery.basePushError !== undefined ? 'FAILED: ' + delivery.basePushError : delivery.basePushedAt !== undefined ? 'pushed at ' + delivery.basePushedAt : 'not pushed (no origin remote)'),
    ...prListLines(delivery.prs),
    '',
  ]
}

export function prDiffFence(diff: string): string[] {
  const fence = String.fromCodePoint(96).repeat(3)
  return [fence + 'diff', diff.trimEnd(), fence]
}

/** Markdown PR document for the artifact bundle and human review. */
export function renderPrMarkdown(pr: PullRequest, run: Run): string {
  const delivery = run.delivery
  const lines: string[] = [
    '# ' + pr.id + ': ' + pr.title,
    '',
    '- Task: ' + pr.taskKey + ' (' + pr.roleId + ' · ' + pr.stage + ')',
    '- Branch: ' + pr.branch + ' → ' + pr.baseBranch + ' (base ' + pr.baseCommit.slice(0, 10) + ', commit ' + pr.commit.slice(0, 10) + ') · push: ' + prPushStatus(pr),
    '- Status: ' + pr.status + (pr.mergedAt !== undefined ? ' (merged at ' + pr.mergedAt + ')' : ''),
    '- Size: ' + String(pr.files.length) + '/' + String(SMALL_PR_LIMITS.maxFilesPerPr) + ' files · ' + String(pr.changedLines) + ' changed lines · per-file limit ' + String(SMALL_PR_LIMITS.maxChangedLinesPerFile),
    '- Human gate: ' + (delivery?.humanGate === false ? 'OFF (auto-merge after final gate)' : 'ON (human review + approval before merge)'),
    '- ' + prLimitsLine(),
    '',
    '## Files',
    '',
    '| file | status | + | - | changed | total lines |',
    '| --- | --- | --- | --- | --- | --- |',
    ...pr.files.map(file => '| ' + file.path + ' | ' + file.status + ' | ' + String(file.additions) + ' | ' + String(file.deletions) + ' | ' + String(file.changedLines) + ' | ' + String(file.totalLines) + ' |'),
    '',
    '## Review and test evidence',
    '',
    '- Reviewed: ' + (pr.reviewedAt ?? 'pending'),
    '- Tested by QA: ' + (pr.testedAt ?? 'pending'),
    '- Ready for merge: ' + (pr.readyAt ?? 'pending'),
    '- Merged: ' + (pr.mergedAt ?? 'not merged yet'),
    '',
    '## Diff',
    '',
    ...prDiffFence(pr.diff),
    '',
    '## Human gate checklist',
    '',
    '- [ ] The diff is small and human-reviewable (≤' + String(SMALL_PR_LIMITS.maxFilesPerPr) + ' files, ≤' + String(SMALL_PR_LIMITS.maxChangedLinesPerFile) + ' changed lines per file) and contains no unrelated/generated changes.',
    '- [ ] The change is correct in the context of the whole application (existing behavior, integration, regressions, security/a11y where relevant) and is covered by the QA evidence.',
    '- [ ] Approve and merge into ' + pr.baseBranch + '; the orchestrator merges only after human approval (or auto-merges when humanGate is disabled).',
    '',
  ]
  return lines.join('\n')
}
