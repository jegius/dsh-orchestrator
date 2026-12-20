/** Propagate a revision run's terminal status back to its source run's revision record. */
import type { ArtifactRevisionStatus, Run } from '../core/types.ts'
import type { RunEventEmitter, RunPersister } from './ops-types.ts'
import type { StateStore } from './store.ts'

export interface RevisionStatusDeps extends RunEventEmitter, RunPersister {
  store: StateStore
  bumpRevision: () => void
}

function revisionStatusFor(run: Run): ArtifactRevisionStatus {
  if (run.status === 'completed') return 'completed'
  if (run.status === 'needs_human') return 'needs_human'
  if (run.status === 'failed') return 'failed'
  if (run.status === 'cancelled') return 'cancelled'
  return 'running'
}

export async function syncRevisionStatusOp(deps: RevisionStatusDeps, run: Run): Promise<void> {
  if (run.revisionOf === undefined) return
  const source = deps.store.getRun(run.revisionOf)
  if (!source?.artifactRevisions) return
  const record = source.artifactRevisions.find(item => item.revisionRunId === run.id)
  if (!record) return
  const status = revisionStatusFor(run)
  if (record.status === status) return
  record.status = status
  deps.emit(source, 'artifact.revision_updated', 'Revision ' + record.id + ' is ' + status + ' (' + run.id + ')', undefined, { revisionId: record.id, revisionRunId: run.id, status })
  await deps.persist(source)
  deps.bumpRevision()
}
