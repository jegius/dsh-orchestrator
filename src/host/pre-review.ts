/** Pre-review host delivery for docs/design tasks: commit+push scoped docs before independent review so the Git criterion is verifiable. */
import { deliverTaskChanges, deliversBeforeReview } from './git-delivery.ts'
import { repairTaskGraph } from '../core/task-graph-repair.ts'
import type { Run, Task } from '../core/types.ts'

export interface PreReviewDeliveryDeps {
  run: Run
  task: Task
  cwd?: string | undefined
  now: string
  emit: (type: string, message: string, data?: Record<string, unknown>) => void
  persist: () => Promise<void>
}

/** Returns true when pre-review delivery blocked the task (git failure); false lets the review proceed. */
export async function deliverDocsBeforeReview(deps: PreReviewDeliveryDeps): Promise<boolean> {
  const repair = repairTaskGraph(deps.run)
  if (repair.removed.length > 0 || repair.demoted.length > 0) {
    deps.emit('task.graph_repaired', 'Task graph repaired before review: removed ' + String(repair.removed.length) + ' cycle edge(s) [' + repair.removed.join(', ') + '], demoted ' + String(repair.demoted.length) + ' ready task(s)', { removed: repair.removed, demoted: repair.demoted })
    await deps.persist()
  }
  if (!deliversBeforeReview(deps.task)) return false
  const gitError = await deliverTaskChanges({
    run: deps.run, task: deps.task, ...(deps.cwd !== undefined ? { cwd: deps.cwd } : {}), now: deps.now, emit: deps.emit,
  })
  if (gitError === undefined) {
    await deps.persist()
    return false
  }
  Object.assign(deps.task, { status: 'blocked', blockedReason: gitError, error: gitError, updatedAt: deps.now })
  Object.assign(deps.run, { updatedAt: deps.now })
  deps.emit('task.blocked', gitError, { outcome: 'escalate', preReviewGit: true })
  await deps.persist()
  return true
}
