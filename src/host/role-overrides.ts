/** Per-run role resolution: applies the run's teamlead model override to the lead role only. */
import type { RoleConfig, RoutingOverrides, Run, Task } from '../core/types.ts'

function withLeadModel(run: Run, role: RoleConfig): RoleConfig {
  const leadModel = run.routing.overrides?.leadModel
  if (leadModel === undefined || role.id !== 'teamlead') return role
  return { ...role, model: { kind: 'dsh', provider: leadModel.provider, model: leadModel.model }, modelAuto: false }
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

/**
 * When Team Lead's model is replaced, drop per-run leadModel pins from old runs
 * that can still execute (planning/running/needs_human), so retries, resumed
 * tasks, revisions and final gates use the current team models. Terminal runs
 * keep their history untouched. Mutates those runs and returns them.
 */
export function clearLeadModelOverrides(runs: readonly Run[], changedRoleId: string): Run[] {
  if (changedRoleId !== 'teamlead') return []
  const changed: Run[] = []
  for (const run of runs) {
    if (run.status === 'completed' || run.status === 'cancelled' || run.status === 'failed') continue
    const overrides = run.routing.overrides
    if (overrides?.leadModel === undefined) continue
    const rest: RoutingOverrides = { ...overrides }
    delete rest.leadModel
    if (Object.keys(rest).length === 0) delete run.routing.overrides
    else run.routing.overrides = rest
    changed.push(run)
  }
  return changed
}
