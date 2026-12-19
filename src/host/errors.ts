/** Typed host errors mapped to JSON API responses. */
export class OrchestratorError extends Error {
  readonly code: string
  readonly status: number
  readonly details?: unknown

  constructor(code: string, message: string, status = 400, details?: unknown) {
    super(message)
    this.name = 'OrchestratorError'
    this.code = code
    this.status = status
    this.details = details
  }
}

export function badRequest(message: string, details?: unknown): OrchestratorError {
  return new OrchestratorError('bad_request', message, 400, details)
}

export function notFound(message: string, details?: unknown): OrchestratorError {
  return new OrchestratorError('not_found', message, 404, details)
}

export function conflict(message: string, details?: unknown): OrchestratorError {
  return new OrchestratorError('conflict', message, 409, details)
}

export function limitExceeded(message: string, details?: unknown): OrchestratorError {
  return new OrchestratorError('limit_exceeded', message, 429, details)
}

export function forbidden(message: string, details?: unknown): OrchestratorError {
  return new OrchestratorError('forbidden', message, 403, details)
}
