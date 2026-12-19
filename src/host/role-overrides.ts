/** Per-run role resolution: applies the run's teamlead model override to the lead role only. */
import type { RoleConfig, Run, Task } from '../core/types.ts'

function withLeadModel(run: Run, role: RoleConfig): RoleConfig {
  const leadModel = run.routing.overrides?.leadModel
  if (leadModel === undefined || role.id !== 'teamlead') return role
  return { ...role, model: { kind: 'dsh', provider: leadModel.provider, model: leadModel.model } }
}

/** Resolve a role for a run, applying the per-run teamlead model override. */
export function resolveRoleForRun(roles: readonly RoleConfig[], run: Run, roleId: string): RoleConfig | undefined {
  const role = roles.find(item => item.id === roleId)
  return role === undefined ? undefined : withLeadModel(run, role)
}

/** Resolve the independent reviewer for a task, honoring the per-run teamlead model override. */
export function resolveReviewerForRun(roles: readonly RoleConfig[], run: Run, task: Task): RoleConfig | undefined {
  const preferred = resolveRoleForRun(roles, run, task.review.reviewerRoleId)
  if (preferred && preferred.enabled && preferred.canReview && preferred.id !== task.roleId) return preferred
  const fallback = roles.find(role => role.enabled && role.canReview && role.id !== task.roleId)
  return fallback === undefined ? undefined : withLeadModel(run, fallback)
}

/** Resolve the final gate reviewer, honoring the per-run teamlead model override. */
export function resolveFinalReviewerForRun(roles: readonly RoleConfig[], run: Run): RoleConfig | undefined {
  const preferred = resolveRoleForRun(roles, run, run.finalReview.reviewerRoleId)
  if (preferred && preferred.enabled && preferred.canReview) return preferred
  const fallback = roles.find(role => role.enabled && role.canReview && role.id !== 'reviewer')
    ?? roles.find(role => role.enabled && role.canReview)
  return fallback === undefined ? undefined : withLeadModel(run, fallback)
}
