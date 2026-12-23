/** Reject incomplete/monologue artifacts before review; retry the task with targeted feedback instead of burning revision budget. */
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { artifactCompletenessProblem, buildArtifactRejectContext, referencedScopedFiles } from '../core/artifact-guard.ts'
import type { Artifact, Run, Task, TaskId } from '../core/types.ts'

export const MAX_ARTIFACT_REJECTS = 2
const SCOPED_DELIVERABLE_MIN_CHARS = 1000

export interface ArtifactGuardDeps {
  run: Run
  task: Task
  artifact: Artifact
  cwd?: string | undefined
  now: string
  emit: (type: string, message: string, taskId?: TaskId, data?: Record<string, unknown>) => void
  persist: () => Promise<void>
}

function retryIncomplete(deps: ArtifactGuardDeps, problem: string, rejects: number): void {
  const previousChars = (deps.task.artifact?.content ?? '').trim().length
  const nextChars = (deps.artifact.content ?? '').trim().length
  deps.task.artifactRejects = rejects + 1
  deps.task.status = 'ready'
  deps.task.blockedReason = undefined
  deps.task.error = undefined
  deps.task.retryContext = buildArtifactRejectContext({ stage: deps.task.stage, problem, previousChars, nextChars, rejects: rejects + 1, maxRejects: MAX_ARTIFACT_REJECTS })
  deps.task.updatedAt = deps.now
  deps.run.updatedAt = deps.now
  deps.emit('task.artifact_incomplete', 'Artifact incomplete for ' + deps.task.key + ' (retry ' + String(rejects + 1) + '/' + String(MAX_ARTIFACT_REJECTS) + '): ' + problem, deps.task.id, {
    problem, previousChars, nextChars, rejects: rejects + 1, maxRejects: MAX_ARTIFACT_REJECTS,
  })
}


async function scopedDeliverableChars(deps: ArtifactGuardDeps): Promise<number> {
  if (deps.cwd === undefined) return 0
  const refs = referencedScopedFiles(deps.artifact.content ?? '', deps.task.writeScopes)
  const sizes = await Promise.all(refs.map(async ref => {
    try {
      const info = await stat(path.resolve(deps.cwd ?? '', ref))
      return info.isFile() ? info.size : 0
    } catch {
      return 0
    }
  }))
  return sizes.reduce((total, size) => total + size, 0)
}

/** A concise artifact is acceptable for non-planning docs tasks when it references a substantive scoped deliverable file (the reviewer checks the file). */
async function canonicalFileBacksArtifact(deps: ArtifactGuardDeps, problem: string): Promise<boolean> {
  if (deps.task.stage === 'planning') return false
  if (!problem.startsWith('artifact content shrank')) return false
  return (await scopedDeliverableChars(deps)) >= SCOPED_DELIVERABLE_MIN_CHARS
}

async function blockIncomplete(deps: ArtifactGuardDeps, problem: string): Promise<void> {
  const reason = 'Incomplete artifact after ' + String(MAX_ARTIFACT_REJECTS) + ' retries: ' + problem
  deps.task.status = 'blocked'
  deps.task.blockedReason = reason
  deps.task.error = reason
  deps.task.updatedAt = deps.now
  deps.run.updatedAt = deps.now
  deps.emit('task.blocked', reason, deps.task.id, { artifactIncomplete: true })
  await deps.persist()
}

/** Returns true when the artifact was rejected (task retried or blocked) and the caller must not submit/review it. */
export async function rejectIncompleteArtifact(deps: ArtifactGuardDeps): Promise<boolean> {
  const problem = artifactCompletenessProblem({ stage: deps.task.stage, previous: deps.task.artifact, next: deps.artifact })
  if (problem === undefined) return false
  if (await canonicalFileBacksArtifact(deps, problem)) return false
  const rejects = deps.task.artifactRejects ?? 0
  if (rejects >= MAX_ARTIFACT_REJECTS) {
    await blockIncomplete(deps, problem)
    return true
  }
  retryIncomplete(deps, problem, rejects)
  await deps.persist()
  return true
}
