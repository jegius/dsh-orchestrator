/** Shared helpers for the live subagent adapter: model bindings, prompt text, abort races and child naming. */
import type { AgentOptions } from '@deepseek-ai/dsh-agent'
import type { ModelBinding, RoleConfig, Task } from '../core/types.ts'

export function clip(text: string, max: number): string {
  if (text.length <= max) return text
  return text.slice(0, max - 1) + '…'
}

const RANDOM_SUFFIX = (): string => globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 6)

export function safeName(prefix: string, task: Task): string {
  const base = (prefix + '-' + task.key).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '')
  return (base.slice(0, 25) + '-' + RANDOM_SUFFIX()).slice(0, 32)
}

export function contentText(blocks: readonly unknown[]): string {
  const parts: string[] = []
  for (const block of blocks) {
    if (block === null || typeof block !== 'object') continue
    const candidate = block as { type?: unknown; text?: unknown }
    if (candidate.type === 'text' && typeof candidate.text === 'string') parts.push(candidate.text)
  }
  return parts.join('\n').trim()
}

export function bindingLabel(binding: ModelBinding): string {
  return binding.kind === 'dsh' ? binding.provider + '/' + binding.model : binding.model
}

export function sameBinding(a: ModelBinding, b: ModelBinding): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'openai' && b.kind === 'openai') return a.baseUrl === b.baseUrl && a.model === b.model && a.apiKeyEnv === b.apiKeyEnv
  if (a.kind === 'dsh' && b.kind === 'dsh') return a.provider === b.provider && a.model === b.model && a.reasoningEffort === b.reasoningEffort
  return false
}

/** Ordered model bindings for a role: primary, then the optional degraded-mode fallback. */
export function modelCandidates(role: RoleConfig): { binding: ModelBinding; fallback: boolean }[] {
  const list: { binding: ModelBinding; fallback: boolean }[] = [{ binding: role.model, fallback: false }]
  if (role.fallbackModel && !sameBinding(role.model, role.fallbackModel)) list.push({ binding: role.fallbackModel, fallback: true })
  return list
}

export function bindingToAgentOptions(binding: ModelBinding, role: RoleConfig): AgentOptions {
  if (binding.kind === 'openai') {
    throw new Error(
      'Role "' + role.id + '" uses a direct OpenAI-compatible endpoint (' + (binding.baseUrl || 'not configured') + '). ' +
      'Live tool-using tasks and reviewers must use a DSH provider/model route so they can call tools. ' +
      'Change the role model to kind "dsh" in Team settings.',
    )
  }
  if (!binding.provider || !binding.model) {
    throw new Error('Role "' + role.id + '" has an incomplete DSH model binding (provider and model are required).')
  }
  const options: Record<string, unknown> = { provider: binding.provider, model: binding.model }
  if (binding.reasoningEffort) options['reasoningEffort'] = binding.reasoningEffort
  if (typeof binding.maxTokens === 'number' && binding.maxTokens > 0) options['maxTokens'] = binding.maxTokens
  return options
}

/**
 * Race one child result against an abort signal. On abort, call the supplied
 * cleanup (which disposes the activation and cancels the subagent) and reject
 * with the abort reason, so a hung model cannot outlive its task deadline.
 */
export function raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal, onAbort: () => void): Promise<T> {
  const abortError = (): Error => {
    const reason: unknown = signal.reason
    return reason instanceof Error ? reason : new Error('aborted')
  }
  if (signal.aborted) {
    onAbort()
    return Promise.reject(abortError())
  }
  return new Promise<T>((resolve, reject) => {
    let settled = false
    const handler = (): void => {
      if (settled) return
      settled = true
      signal.removeEventListener('abort', handler)
      try {
        onAbort()
      } finally {
        reject(abortError())
      }
    }
    signal.addEventListener('abort', handler, { once: true })
    promise.then(
      value => {
        if (settled) return
        settled = true
        signal.removeEventListener('abort', handler)
        resolve(value)
      },
      (error: unknown) => {
        if (settled) return
        settled = true
        signal.removeEventListener('abort', handler)
        reject(error instanceof Error ? error : new Error(String(error)))
      },
    )
  })
}
