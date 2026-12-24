/** Lead triage: when an agent is stuck (loop guard, exhausted retries, rejected approach), ask the teamlead agent to decompose/re-scope and continue without a human. */
import { autoRetryVerdict, MAX_AUTO_RETRIES_PER_TASK, type AutoRetryTask } from './auto-retry.ts'
import type { Run, Task } from './types.ts'

export const LEAD_TRIAGE_MARKER = '[lead-triage] source='
export const LEAD_VERIFY_MARKER = '[lead-triage-verify] '
export const MAX_TRIAGE_ROUNDS = 2

export type TriageMode = 'supersede' | 'retry'

export type TriageTaskState = Task & { triageRounds?: number | undefined; autoRetries?: number | undefined }

export function isLeadTriageTask(task: Pick<Task, 'description'>): boolean {
  return task.description.startsWith(LEAD_TRIAGE_MARKER)
}

export function triageSourceId(task: Pick<Task, 'description'>): string | undefined {
  if (!isLeadTriageTask(task)) return undefined
  const match = /^\[lead-triage\] source=(\S+)/.exec(task.description)
  return match?.[1]
}

export function triageAction(content: string): TriageMode {
  return /TRIAGE_ACTION:\s*supersede\b/i.test(content) ? 'supersede' : 'retry'
}

export function triageRoundsOf(task: Task): number {
  return (task as TriageTaskState).triageRounds ?? 0
}

/** True when a blocked task should be handed to the teamlead for decomposition instead of being retried/blocks. */
export function triageEligible(run: Run, task: Task): boolean {
  if (task.status !== 'blocked') return false
  if (isLeadTriageTask(task)) return false
  if (triageRoundsOf(task) >= MAX_TRIAGE_ROUNDS) return false
  const reason = (task.error ?? task.blockedReason ?? '').trim()
  if (reason === '') return false
  if (isConfigBlock(reason)) return false
  if (isImmediateTriage(reason)) return true
  return !autoRetryVerdict(run, task).retry
}

function isConfigBlock(reason: string): boolean {
  return /no reviewer role|role not found or disabled/i.test(reason)
}

function isImmediateTriage(reason: string): boolean {
  return /Loop guard:/i.test(reason) || /Guard redirect loop protection/i.test(reason)
}


function existingOpenSummary(run: Run, source: Task): string {
  const open = run.tasks.filter(task => task.id !== source.id && !isLeadTriageTask(task) && task.status !== 'done' && task.status !== 'cancelled')
  if (open.length === 0) return '(none)'
  return open.map(task => task.key + ' [' + task.status + (task.writeScopes.length > 0 ? '; ' + task.writeScopes.join(',') : '') + ']').join('; ')
}

function descendantsOf(run: Run, sourceId: string): Set<string> {
  const out = new Set<string>()
  let grew = true
  while (grew) {
    grew = false
    for (const task of run.tasks) {
      if (task.id === sourceId || out.has(task.id)) continue
      if (task.dependsOn.some(dep => dep === sourceId || out.has(dep))) { out.add(task.id); grew = true }
    }
  }
  return out
}

/** Safe dependsOn keys for triage follow-ups: done/independent tasks only; unsafe = source + everything downstream of it. */
export function triageDependencyPolicy(run: Run, source: Task): { safe: string[]; unsafe: string[] } {
  const downstream = descendantsOf(run, source.id)
  const unsafe = run.tasks.filter(task => task.id === source.id || downstream.has(task.id)).map(task => task.key)
  const safe = run.tasks.filter(task => task.id !== source.id && !downstream.has(task.id) && task.status === 'done' && !isLeadTriageTask(task)).map(task => task.key)
  return { safe: [...new Set(safe)], unsafe: [...new Set(unsafe)] }
}

/** Full lead-triage prompt: diagnose, decompose into follow-ups (clarification or smaller slices), choose supersede vs retry. */
export function buildTriageDescription(input: { run: Run; source: Task; reason: string }): string {
  const { run, source, reason } = input
  const graph = run.tasks
    .filter(task => task.id !== source.id && !isLeadTriageTask(task))
    .map(task => task.key + ' [' + task.roleId + '/' + task.stage + '] ' + task.status + (task.dependsOn.length > 0 ? ' deps=' + task.dependsOn.join(',') : ''))
    .join('; ')
  return [
    LEAD_TRIAGE_MARKER + source.id + ' key=' + source.key,
    'Lead triage requested: task ' + source.key + ' (' + source.roleId + '/' + source.stage + ') is stuck after ' + String(source.attempts) + ' attempt(s).',
    'Block reason: ' + reason.slice(0, 900),
    'Source write scope: [' + source.writeScopes.join(', ') + ']. Source acceptance: ' + source.acceptanceCriteria.map(item => item.slice(0, 160)).join(' | ').slice(0, 700),
    'Task graph: ' + graph.slice(0, 1500),
    'STOP investigating: do NOT inspect PR records, run.json, previous-attempt diffs, git history or guard internals. Decide from THIS PROMPT ONLY and write the artifact within at most 5 tool calls (ideally 0-2).',
    'Fast decomposition recipe for a huge implementation/refactor/cleanup task: create 3-8 follow-ups split by independent areas, e.g. root metadata (.gitignore, LICENSE, package.json, scripts) → backend-dev implementation; spikes/ removal → backend-dev implementation; dead-code cleanup and refactor batches of the modules listed in the source write scope (split src/core and src/host into batches) → backend-dev implementation; tests/QA updates → tester testing/regression; docs/requirements → system-analyst analysis or solution-architect documentation. Every follow-up: key, title, description (what to do and NOT do), roleId+valid stage, dependsOn on already-done/independent tasks (analysis/architecture; never ' + source.key + ' or lead-review), writeScopes, acceptanceCriteria, producesCode true for code.',
    'Choose TRIAGE_ACTION: supersede when follow-ups cover the source scope (the normal choice for an overloaded task); use retry only for a narrow clarification gap.',
    'Decide how to continue without a human:',
    '1) If the task is too large/overloaded or the approach is wrong: DECOMPOSE it into smaller follow-up tasks (roles/stages/writeScopes/acceptanceCriteria/producesCode) that together cover the source work, and put TRIAGE_ACTION: supersede on its own line. The source task becomes a tester verification task that runs after your follow-ups; its stale PRs are removed.',
    '2) If a clarification/decision or a specific gap is enough: add follow-up task(s) for the analyst/architect/other team member and put TRIAGE_ACTION: retry on its own line; the source task retries with your guidance after the follow-ups complete.',
    '3) If no new task is needed: write "No follow-up tasks are needed" and put TRIAGE_ACTION: retry; give concrete guidance for the retry.',
    'Existing open tasks (do NOT add a follow-up that duplicates their scope; existing tasks already cover those files — omit that scope or explain why it is a real gap): ' + existingOpenSummary(run, source) + '.',
    'Safe dependsOn keys (done/independent tasks; use ONLY these, [] if none): ' + (triageDependencyPolicy(run, source).safe.join(', ') || '(none — use [])') + '. FORBIDDEN dependsOn keys (source and everything that depends on it): ' + triageDependencyPolicy(run, source).unsafe.join(', ') + '.',
    'Follow-up rules: max 8 tasks; valid stage for the role; dependsOn, writeScopes and acceptanceCriteria are required; you may depend on earlier follow-up keys from your own block to order the chain, but never on a forbidden key; do not add implementation follow-ups overlapping open tasks unless the task explicitly replaces them; when adding tasks append exactly ONE fenced json block with key followUpTasks and never promise follow-ups in prose without the block.',
    'Do NOT write code, tests, architecture or analysis yourself; this triage/decomposition artifact is the deliverable. Put retry guidance in a "Guidance for source:" paragraph.',
  ].join('\n')
}

/** Guidance block that becomes the source task retry prompt after triage. */
export function buildTriageRetryContext(input: { triageKey: string; mode: TriageMode; guidance: string; followUpKeys: readonly string[] }): string {
  const lines = [
    '[lead-triage] Teamlead triage ' + input.triageKey + ' completed with action: ' + input.mode + '.',
    'Follow-up tasks: ' + (input.followUpKeys.length > 0 ? input.followUpKeys.join(', ') : 'none (retry with guidance)') + '.',
    'Lead guidance: ' + input.guidance.slice(0, 1800),
  ]
  if (input.mode === 'supersede') {
    lines.push('The original scope was decomposed into the follow-up tasks above; do NOT redo it. You are now the verification owner: wait for the follow-ups, verify their results/regression evidence and report concise evidence; no code changes outside integration fixes.')
  } else {
    lines.push('Continue the task with fresh budgets after the follow-up tasks complete; fix the blocked cause using the guidance and do not repeat the stuck behavior.')
  }
  return lines.join('\n')
}

/** Compact guidance extracted from the triage artifact. */
export function triageGuidance(content: string): string {
  const match = /Guidance for source:\s*([\s\S]*?)(?:\n##\s|\nGuidance|$)/i.exec(content)
  const raw = match?.[1]?.trim() ?? content
  return raw.replace(/\s+/g, ' ').slice(0, 1500)
}

export function triageAutoBudget(task: Task): number {
  return MAX_AUTO_RETRIES_PER_TASK - ((task as AutoRetryTask).autoRetries ?? 0)
}
