/** Apply teamlead follow-up tasks (plan / lead-review) after the task passes review: validate, append, emit. */
import { appendFollowUpTasks } from '../core/task-additions.ts'
import type { RoleConfig, Run, Task, TaskId } from '../core/types.ts'

export interface LeadFollowUpDeps {
  run: Run
  task: Task
  roles: readonly RoleConfig[]
  now: string
  emit: (type: string, message: string, taskId?: TaskId, data?: Record<string, unknown>) => void
  persist: () => Promise<void>
}

/** Returns true when the run changed and was persisted. */
export async function applyLeadFollowUps(deps: LeadFollowUpDeps): Promise<boolean> {
  if (deps.task.roleId !== 'teamlead') return false
  if (deps.task.stage !== 'planning' && deps.task.stage !== 'lead_review') return false
  const content = deps.task.artifact?.content
  if (content === undefined || content === '') return false
  const outcome = appendFollowUpTasks(deps.run, deps.roles, content, deps.now)
  if (outcome.errors.length > 0) {
    deps.emit('task.add_rejected', 'Teamlead follow-up tasks rejected: ' + outcome.errors.slice(0, 4).join('; '), deps.task.id, { from: deps.task.key, errors: outcome.errors })
    await deps.persist()
    return true
  }
  if (outcome.added.length === 0) return false
  for (const task of outcome.added) {
    deps.emit('task.added', 'Teamlead ' + deps.task.key + ' added ' + task.roleId + ' task ' + task.key + ' (' + task.stage + '): ' + task.title, task.id, {
      from: deps.task.key, roleId: task.roleId, stage: task.stage, dependsOn: task.dependsOn,
    })
  }
  await deps.persist()
  return true
}
