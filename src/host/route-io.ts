/** Shared JSON/body helpers for exact HTTP route registrations. */
import type { ApiErrorBody } from '../core/protocol.ts'
import { OrchestratorError, badRequest } from './errors.ts'

export function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}

export function errorResponse(error: unknown): Response {
  if (error instanceof OrchestratorError) {
    const body: ApiErrorBody = { error: { code: error.code, message: error.message, ...(error.details !== undefined ? { details: error.details } : {}) } }
    return json(body, error.status)
  }
  const message = error instanceof Error ? error.message : String(error)
  const body: ApiErrorBody = { error: { code: 'internal', message } }
  return json(body, 500)
}

export async function readJson<T>(request: Request): Promise<T> {
  let text: string
  try {
    text = await request.text()
  } catch {
    throw badRequest('Could not read request body.')
  }
  if (text.trim() === '') return {} as T
  if (text.length > 2 * 1024 * 1024) throw badRequest('Request body is too large.')
  try {
    return JSON.parse(text) as T
  } catch {
    throw badRequest('Request body is not valid JSON.')
  }
}

export function asRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw badRequest('Expected a JSON object.')
  return value as Record<string, unknown>
}
