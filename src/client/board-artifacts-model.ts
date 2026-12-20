/** Pure board artifacts model: final run artifact plus every task artifact, in board order. */
import type { Artifact, Run, TaskId, TaskStatus } from '../core/types.ts'

export type BoardArtifactKind = 'final' | 'task'

export interface BoardArtifactEntry {
  key: string
  kind: BoardArtifactKind
  taskId: TaskId | undefined
  taskKey: string | undefined
  title: string
  taskStatus: TaskStatus | undefined
  artifact: Artifact
  summary: string
}

/** Final artifact first (if assembled), then task artifacts in plan order. */
export function boardArtifactEntries(run: Run): BoardArtifactEntry[] {
  const entries: BoardArtifactEntry[] = []
  if (run.artifact !== undefined) {
    entries.push({
      key: 'final',
      kind: 'final',
      taskId: undefined,
      taskKey: undefined,
      title: '',
      taskStatus: undefined,
      artifact: run.artifact,
      summary: run.artifact.summary,
    })
  }
  for (const task of run.tasks) {
    if (task.artifact === undefined) continue
    entries.push({
      key: 'task-' + task.id,
      kind: 'task',
      taskId: task.id,
      taskKey: task.key,
      title: task.title,
      taskStatus: task.status,
      artifact: task.artifact,
      summary: task.artifact.summary,
    })
  }
  return entries
}

export function boardArtifactCount(run: Run): number {
  let count = run.artifact !== undefined ? 1 : 0
  for (const task of run.tasks) {
    if (task.artifact !== undefined) count += 1
  }
  return count
}
