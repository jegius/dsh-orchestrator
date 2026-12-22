/** Active orchestrator child sessions: maps a DSH child session id to its run/task and a stop hook for ask_lead. */
export interface OrchestratorChildBinding {
  runId: string
  taskId: string
  /** Abort only this child activation (used after ask_lead pauses the task). */
  stop: () => void
}

/** Error thrown when a child is stopped because it asked the teamlead for user input. */
export class InputRequestStop extends Error {
  constructor() {
    super('Input requested from teamlead')
    this.name = 'InputRequestStop'
  }
}

const children = new Map<string, OrchestratorChildBinding>()

export function registerOrchestratorChild(childId: string, binding: OrchestratorChildBinding): () => void {
  children.set(childId, binding)
  return () => {
    if (children.get(childId) === binding) children.delete(childId)
  }
}

export function orchestratorChildFor(childId: string | undefined): OrchestratorChildBinding | undefined {
  return childId === undefined ? undefined : children.get(childId)
}
