/** Host-owned git delivery for tasks: commit+push scoped changes when the project uses git (all archetypes). */
import { isPrTask } from '../core/delivery.ts'
import { deliverScopedChanges, gitRepoInfo } from './git-push.ts'
import { withRunLock } from './pr-git.ts'
import type { EvidenceItem, Run, Task } from '../core/types.ts'

export interface TaskGitDeliveryDeps {
  run: Run
  task: Task
  cwd?: string | undefined
  now: string
  emit: (type: string, message: string, data?: Record<string, unknown>) => void
}

const DOC_STAGES: ReadonlySet<string> = new Set(['planning', 'analysis', 'architecture', 'documentation', 'lead_review'])

/** Docs/design tasks are host-delivered BEFORE review so the reviewer can verify the push; code/test PR tasks stay post-pass. */
export function deliversBeforeReview(task: Task): boolean {
  return !isPrTask(task) && DOC_STAGES.has(task.stage) && task.writeScopes.length > 0
}

function short(sha: string | undefined): string {
  return sha === undefined ? '?' : sha.slice(0, 10)
}

function appendEvidence(task: Task, evidence: EvidenceItem): void {
  if (task.artifact === undefined) return
  task.artifact = { ...task.artifact, evidence: [...(task.artifact.evidence ?? []), evidence] }
}

function deliveryData(task: Task, result: Awaited<ReturnType<typeof deliverScopedChanges>>, branch: string): Record<string, unknown> {
  return { taskKey: task.key, branch, commit: result.commit ?? null, changed: result.changed, remote: result.remote }
}

function recordPushResult(deps: TaskGitDeliveryDeps, task: Task, result: Awaited<ReturnType<typeof deliverScopedChanges>>, branch: string): string | undefined {
  const data = deliveryData(task, result, branch)
  if (result.pushed) {
    deps.emit('git.pushed', 'Git pushed ' + task.key + ' changes: ' + branch + ' @ ' + short(result.commit) + ' → origin', data)
    appendEvidence(task, { kind: 'command', label: 'git delivery', value: 'Committed ' + short(result.commit) + ' on ' + branch + ' and pushed to origin (' + String(result.changed.length) + ' file(s): ' + result.changed.slice(0, 8).join(', ') + ')', passed: true })
    return undefined
  }
  if (result.skipped === 'no-remote') {
    deps.emit('git.push_skipped', 'Git push skipped for ' + task.key + ': no origin remote configured; committed ' + branch + ' @ ' + short(result.commit) + ' locally', data)
    appendEvidence(task, { kind: 'command', label: 'git delivery', value: 'Committed ' + short(result.commit) + ' on ' + branch + ' locally; NOT pushed — no origin remote configured', passed: false })
    return undefined
  }
  const error = result.error ?? 'git push failed'
  deps.emit('git.push_failed', 'Git push failed for ' + task.key + ': ' + error + ' (branch ' + branch + ' @ ' + short(result.commit) + ')', { ...data, error })
  appendEvidence(task, { kind: 'command', label: 'git delivery', value: 'Committed ' + short(result.commit) + ' on ' + branch + ' but push FAILED: ' + error, passed: false })
  return 'Git push failed: ' + error + '. Changes are committed on ' + branch + ' @ ' + short(result.commit) + '; fix the remote/auth and Retry.'
}

/**
 * Commit+push task-scope changes. PR-managed code/test tasks are handled by the small-PR flow (branch pushed
 * there); docs/design tasks are delivered before review (deliverDocsBeforeReview) and other direct-flow tasks
 * after pass. Returns a block reason when a configured remote rejects the push.
 */
function eligibleCwd(run: Run, task: Task, cwd: string | undefined): string | undefined {
  if (run.mode !== 'live' || cwd === undefined || cwd.trim() === '') return undefined
  if (task.writeScopes.length === 0) return undefined
  if (run.delivery?.baseline?.eligible === true && isPrTask(task)) return undefined
  return cwd
}

export async function deliverTaskChanges(deps: TaskGitDeliveryDeps): Promise<string | undefined> {
  const { run, task } = deps
  if (task.status !== 'done' && task.status !== 'in_review') return undefined
  if (run.delivery?.git?.mode === 'none') return undefined
  const cwd = eligibleCwd(run, task, deps.cwd)
  if (cwd === undefined) return undefined
  const repo = await gitRepoInfo(cwd)
  if (repo.root === undefined) return undefined
  const result = await withRunLock(run.id, async () => await deliverScopedChanges(repo.root ?? '', task.writeScopes, 'task: ' + task.title + ' [' + task.key + ']'))
  if (result.changed.length === 0) return undefined
  const branch = result.branch ?? 'HEAD'
  deps.emit('git.committed', 'Git committed ' + String(result.changed.length) + ' file(s) for ' + task.key + ' on ' + branch + ' @ ' + short(result.commit), deliveryData(task, result, branch))
  return recordPushResult(deps, task, result, branch)
}
