/**
 * User-facing error copy for API and unknown errors.
 *
 * Split from src/client/model.ts; re-exported by that barrel.
 */
import { errorMessage, isOrchestratorApiError } from '../api.ts'
import type { Translate } from '../strings.ts'

// ---------------------------------------------------------------------------
// Error copy
// ---------------------------------------------------------------------------

export function describeError(t: Translate, error: unknown): string {
  if (isOrchestratorApiError(error)) {
    if (error.code === 'network') return t('error.network')
    if (error.code === 'invalid_response') return t('error.invalidResponse')
    if (error.code === 'aborted') return t('error.aborted')
    return error.message
  }
  const message = errorMessage(error)
  return message === 'Unknown error' ? t('error.unknown') : message
}

