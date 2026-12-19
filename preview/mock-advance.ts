/** Advance simulated runs one visible step per poll (split from mock-client.ts for size). */
import type { OrchestratorState, Run } from '../src/core/types.ts'
import { stepSimulatedRun } from './mock-data.ts'
import { attachMockUsage } from './mock-usage.ts'

function isTerminal(run: Run): boolean {
  return run.status === 'completed' || run.status === 'cancelled' || run.status === 'failed'
}

export interface MockAdvanceHost {
  state: OrchestratorState
  simulated: Set<string>
  touch: () => void
}

export function advanceMockRuns(host: MockAdvanceHost): void {
  let changed = false
  const now = Date.now()
  for (const run of host.state.runs) {
    if (host.simulated.has(run.id) && stepSimulatedRun(run, host.state.settings.execution.maxConcurrentTasks, now)) changed = true
    if (attachMockUsage(run)) changed = true
  }
  if (!changed) return
  host.touch()
  const activeId = host.state.activeRunId
  if (activeId === undefined) return
  const active = host.state.runs.find(run => run.id === activeId)
  if (active === undefined || isTerminal(active)) return
  const nextActive = host.state.runs.find(run => run.status === 'running' || run.status === 'planning')
  if (nextActive !== undefined) host.state.activeRunId = nextActive.id
}
