/** Low-level HTTP response helpers for the browser transport (kept out of the size-ratcheted api.ts). */
import { OrchestratorApiError } from './api-errors.ts'

export function parseJsonText(text: string): unknown {
  if (text.trim() === '') return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function errorFromBody(parsed: unknown, status: string, httpStatus: number): OrchestratorApiError | undefined {
  if (!isRecord(parsed)) return undefined
  const err = parsed['error']
  if (!isRecord(err)) return undefined
  const code = typeof err['code'] === 'string' && err['code'].length > 0 ? err['code'] : 'http_' + status
  const message = typeof err['message'] === 'string' && err['message'].length > 0 ? err['message'] : 'HTTP ' + status
  return new OrchestratorApiError(code, message, httpStatus, err['details'])
}

export function errorFromResponse(response: Response, text: string, parsed: unknown): OrchestratorApiError {
  const status = String(response.status)
  const fromBody = errorFromBody(parsed, status, response.status)
  if (fromBody !== undefined) return fromBody
  const fallback = text.trim().slice(0, 300) || ('HTTP ' + status + ' ' + response.statusText).trim()
  return new OrchestratorApiError('http_' + status, fallback, response.status)
}
