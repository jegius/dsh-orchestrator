/** Browser-side API error types and abort detection (shared by parsers and transport). */

/** Business error surfaced by the host as { error: { code, message, details? } }. */
export class OrchestratorApiError extends Error {
  readonly code: string
  readonly status: number
  readonly details?: unknown

  constructor(code: string, message: string, status = 0, details?: unknown) {
    super(message)
    this.name = 'OrchestratorApiError'
    this.code = code
    this.status = status
    this.details = details
  }
}

export function isOrchestratorApiError(error: unknown): error is OrchestratorApiError {
  return error instanceof OrchestratorApiError
}

/** Abort errors and our own 'aborted' code are expected during unmount/run switch. */
export function isAbortError(error: unknown): boolean {
  if (isOrchestratorApiError(error)) return error.code === 'aborted'
  if (error instanceof DOMException && error.name === 'AbortError') return true
  if (error instanceof Error && error.name === 'AbortError') return true
  return false
}

