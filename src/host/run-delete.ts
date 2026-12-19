/** Deleting a finished run: purge files, drop chat turns, clean revision links, keep active selection sane. */
import type { Run, RunId } from '../core/types.ts'
import type { StateStore } from './store.ts'
import type { ChatStore } from './chat-store.ts'

export interface RunDeleteDeps {
  store: StateStore
  chatStore: ChatStore
  releaseRunner: (runId: RunId) => void
}

/** Remove a terminal run and every reference that would dangle; returns the removed run snapshot. */
export async function deleteRunRecord(deps: RunDeleteDeps, runId: RunId): Promise<Run | undefined> {
  const existing = deps.store.getRun(runId)
  if (existing === undefined) return undefined
  deps.releaseRunner(runId)
  const removed = await deps.store.deleteRun(runId)
  const activeAfter = deps.store.getActiveRunId()
  await deps.chatStore.removeTurnsByRun(runId)
  const sources = deps.store.getRuns().filter(run => run.artifactRevisions?.some(revision => revision.revisionRunId === runId) === true)
  await Promise.all(sources.map(async source => {
    const kept = source.artifactRevisions?.filter(revision => revision.revisionRunId !== runId) ?? []
    if (kept.length > 0) source.artifactRevisions = kept
    else delete source.artifactRevisions
    await deps.store.saveRun(source)
  }))
  await deps.store.setActiveRun(activeAfter)
  return removed
}
