/** Lead-review follow-up contract gate: prose-only follow-up promises must not slip past review into the final gate. */
import { parseFollowUpTasks, planFollowUpTasks } from './task-additions.ts'
import type { RoleConfig, Run, Task } from './types.ts'

const DECLARED = /(?:follow[- ]?up(?: task)?s?)\s+(?:are|were|is|have been|will be)?\s*(?:added|created|filed|declared|promised|listed)|(?:add|create|file|queue)\s+(?:the\s+)?(?:two|three|four|\d+)?\s*follow[- ]?up|follow[- ]?up tasks?\s*:/i

/** True when content claims follow-up tasks were/will be added rather than explicitly stating none are needed. */
export function declaresFollowUpsInProse(content: string): boolean {
  if (/\bno\s+follow[- ]?ups?\b|\bnone\s+(?:are\s+)?needed\b|\bno\s+follow[- ]?up\s+tasks?\s+(?:are\s+)?needed\b/i.test(content)) return false
  return DECLARED.test(content) || /\bfollowUpTasks\b/.test(content)
}

/**
 * Gate reasons for teamlead plan/lead-review artifacts: a declared follow-up must be machine-readable via the
 * fenced followUpTasks JSON block; prose declarations create no tasks and would strand the final gate.
 */
function blockReasons(parsed: ReturnType<typeof parseFollowUpTasks>): string[] {
  const reasons = parsed.errors.map(error => 'followUpTasks block is invalid: ' + error)
  if (parsed.present && parsed.tasks.length === 0) reasons.push('followUpTasks block is empty; remove it or list the promised follow-up tasks')
  return reasons
}

export function leadFollowUpGateReasons(task: Task): string[] {
  if (task.roleId !== 'teamlead') return []
  if (task.stage !== 'planning' && task.stage !== 'lead_review') return []
  const content = task.artifact?.content
  if (content === undefined || content === '') return []
  const parsed = parseFollowUpTasks(content)
  const reasons = blockReasons(parsed)
  if (!parsed.present && declaresFollowUpsInProse(content)) {
    reasons.push('lead artifact declares follow-up tasks in prose but has no fenced followUpTasks JSON block; prose declarations create no tasks — append the contract block (key/title/description/roleId/stage/dependsOn/writeScopes/acceptanceCriteria) or state explicitly that no follow-ups are needed')
  }
  return reasons
}

/** Semantic validation of the lead artifact's followUpTasks block against the run/roles (gate options). */
export function leadFollowUpGateOptions(run: Run, task: Task, roles: readonly RoleConfig[]): { followUpErrors: string[] } | undefined {
  if (task.roleId !== 'teamlead') return undefined
  if (task.stage !== 'planning' && task.stage !== 'lead_review') return undefined
  const errors = planFollowUpTasks(run, roles, task.artifact?.content).errors
  return errors.length > 0 ? { followUpErrors: errors.map(error => 'follow-up tasks invalid: ' + error) } : undefined
}
