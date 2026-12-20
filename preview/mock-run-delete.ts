/** Preview run deletion: purge the run, its bound chat thread and revision links; keep active selection in sync. */
import type { Run, RunId } from '../src/core/types.ts'
import { OrchestratorApiError } from '../src/client/api.ts'
import type { RunActionResponse } from '../src/core/protocol.ts'
import type { OrchestratorState } from '../src/core/types.ts'
import { clone } from './mock-data.ts'
import type { MockChat } from './mock-chat.ts'

export interface MockRunDeleteHost {
  state: OrchestratorState
  chat: MockChat
  touch(): void
  snapshot(): OrchestratorState
}

export function deleteMockRun(host: MockRunDeleteHost, run: Run): RunActionResponse {
  if (run.status === 'running' || run.status === 'planning') {
    throw new OrchestratorApiError('conflict', 'Cancel the run before deleting it.', 409)
  }
  host.state.runs = host.state.runs.filter(candidate => candidate.id !== run.id).map(source => {
    if (source.artifactRevisions === undefined) return source
    return { ...source, artifactRevisions: source.artifactRevisions.filter(revision => revision.revisionRunId !== run.id) }
  })
  host.chat.removeRun(run.id)
  const activeId: RunId | undefined = host.chat.activeRunId() ?? host.state.runs[0]?.id
  if (activeId === undefined) delete host.state.activeRunId
  else host.state.activeRunId = activeId
  host.touch()
  return { run: clone(run), state: host.snapshot() }
}
