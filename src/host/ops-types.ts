/** Shared dependency signatures for cohesive host operation modules extracted from OrchestratorService. */
import type { Run, RunEvent, TaskId } from '../core/types.ts'

/** Mirrors OrchestratorService.emit; declared as a method so the service passes a bound method. */
export interface RunEventEmitter {
  emit(run: Run, type: RunEvent['type'], message: string, taskId?: TaskId, data?: Record<string, unknown>): RunEvent
}

/** Mirrors OrchestratorService.persist (increments revision, selects the active run, serializes writes). */
export interface RunPersister {
  persist(run: Run): Promise<void>
}
