/** Bounded self-healing: classify blocked tasks for automatic retry with targeted feedback and loop protection. */
import type { Run, Task } from './types.ts'

export type AutoRetryTask = Task & { autoRetries?: number | undefined }

export const MAX_AUTO_RETRIES_PER_TASK = 3
export const MAX_AUTO_RETRIES_PER_RUN = 12

export interface AutoRetryVerdict {
  retry: boolean
  skip?: string
  hint?: string
}

function retriesOf(task: Task): number {
  return (task as AutoRetryTask).autoRetries ?? 0
}

export function totalAutoRetries(run: Run): number {
  return run.tasks.reduce((total, task) => total + retriesOf(task), 0)
}

const SKIP_PATTERNS: readonly { pattern: RegExp; why: string }[] = [
  { pattern: /reviewer rejected the approach|reviewer rejected|invalid reviewer verdict/i, why: 'reviewer reject' },
  { pattern: /no reviewer role|role not found or disabled/i, why: 'configuration' },
  { pattern: /no code\/test changes found/i, why: 'no changes' },
]

function hintFor(reason: string, triage: boolean): string {
  if (triage) return 'Your triage decomposition was rejected. Address every reviewer finding: fix followUpTasks (depend ONLY on safe done/independent keys listed in the triage prompt; never on the source task or tasks that depend on it; remove duplicate/overlapping tasks; valid role/stage pairs, writeScopes, acceptanceCriteria; max 8) and keep TRIAGE_ACTION plus the single fenced json block valid so the lead follow-up gate passes.'
  if (/^(?:Execution failed:\s*)?stalled:/i.test(reason)) return 'the agent stalled with no activity (a hung/long tool call or a provider stall). Retry with a shorter plan: split long commands, avoid huge single edits/reads, keep the deliverable complete; do not repeat the hanging operation.'
  if (/shared git state is host-owned|guard policy violation|mutating git command/i.test(reason)) return 'shared git state is host-owned: do NOT run git stash/checkout/switch/reset/clean/restore/commit/push/branch/rebase/merge. The host commits and delivers PRs; use read-only git (status/diff/log/show) and edit files inside writeScopes.'
  if (/guard redirect loop protection/i.test(reason)) return 'you hit guard loop protection on a forbidden action/target: do NOT attempt that action again. Complete the deliverable inside your write scope; if the blocked target is genuinely required, record it as a follow-up/handoff in your artifact instead of trying to write it.'
  if (/Small PR limit|exceeds .*per file|binary files are not reviewable/i.test(reason)) {
    return 'reduce changed lines below 300 per non-exempt file or split the work; lockfiles (pnpm-lock.yaml etc.) and deleted files are exempt, but added/modified source files are capped; avoid binary changes.'
  }
  if (/Git push failed|git push failed|push FAILED|non-fast-forward/i.test(reason)) {
    return 'the host recreates and force-pushes run-owned PR branches on retry; keep the change inside your write scope, do not run git push yourself.'
  }
  if (/Incomplete artifact|artifact content/i.test(reason)) {
    return 'return the COMPLETE deliverable as artifact content, or for docs/design update the canonical scoped file and return a concise summary that references its path; never stop at a progress note.'
  }
  if (/reviewer execution failed|timeout|All model attempts failed|failed to produce a valid verdict/i.test(reason)) {
    return 'the previous review run failed or timed out; keep the deliverable complete but concise (no duplicated huge text), stay in scope, and retry.'
  }
  if (/blocking findings|verdict says pass|acceptance criterion|required check|criterion unverified|revision budget/i.test(reason)) {
    return 'address every reviewer finding and gate reason from the previous round; fresh revision budget applies; trace every acceptance criterion verbatim and verify required checks with evidence.'
  }
  return 'diagnose the exact block reason from the previous attempt, fix the cause, stay inside your write scope and retry with the complete deliverable.'
}

export function autoRetryVerdict(run: Run, task: Task): AutoRetryVerdict {
  const reason = (task.error ?? task.blockedReason ?? '').trim()
  if (reason === '') return { retry: false, skip: 'no block reason' }
  if (retriesOf(task) >= MAX_AUTO_RETRIES_PER_TASK) return { retry: false, skip: 'task auto-retry budget exhausted' }
  if (totalAutoRetries(run) >= MAX_AUTO_RETRIES_PER_RUN) return { retry: false, skip: 'run auto-retry budget exhausted' }
  const triage = task.description.startsWith('[lead-triage] source=')
  const skip = SKIP_PATTERNS.find(item => item.pattern.test(reason) && !(triage && item.why === 'reviewer reject'))
  if (skip !== undefined) return { retry: false, skip: skip.why }
  return { retry: true, hint: hintFor(reason, triage) }
}

export function buildAutoRetryContext(input: { taskKey: string; reason: string; attempt: number; max: number; hint: string }): string {
  return [
    '[auto-retry] Automatic retry ' + String(input.attempt) + '/' + String(input.max) + ' for ' + input.taskKey + ' — the previous attempt was blocked, not failed permanently.',
    'Block reason: ' + input.reason.slice(0, 900),
    'Hint: ' + input.hint,
    'Fresh review/guard/artifact budgets apply. Diagnose the cause, fix it, and return the complete deliverable; do not repeat the blocked behavior.',
  ].join('\n')
}
