/** LLM helper for skill scouting and revision planning, split from service.ts to respect the size ratchet. */
import type { ModelCatalogResponse } from '../core/protocol.ts'
import type { ScoutLlm } from './scout.ts'

export interface ScoutLlmRuntime {
  stream?: (options: {
    provider: string
    model: string
    messages: { role: 'user'; content: { type: 'text'; text: string }[] }[]
    maxTokens?: number
    temperature?: number
    signal?: AbortSignal
  }) => AsyncIterable<{ type: string; text?: string; reason?: { kind?: string; failure?: { message?: string } } }>
}

type StreamFn = NonNullable<ScoutLlmRuntime['stream']>

function finishError(chunk: { type: string; reason?: { kind?: string; failure?: { message?: string } } }): string | undefined {
  if (chunk.type !== 'finish') return undefined
  const kind = chunk.reason?.kind
  if (kind !== 'error' && kind !== 'aborted' && kind !== 'cancelled') return undefined
  return 'LLM ' + kind + (chunk.reason?.failure?.message ? ': ' + chunk.reason.failure.message : '')
}

async function streamCandidate(stream: StreamFn, candidate: { provider: string; model: string }, prompt: string): Promise<string> {
  let text = ''
  const controller = new AbortController()
  const timer = setTimeout(() => { controller.abort(new Error('timeout')) }, 35_000)
  try {
    for await (const chunk of stream({
      provider: candidate.provider,
      model: candidate.model,
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
      maxTokens: 2400,
      temperature: 0,
      signal: controller.signal,
    })) {
      if (chunk.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text
      const error = finishError(chunk)
      if (error !== undefined) throw new Error(error)
    }
    if (text.trim() === '') throw new Error('LLM returned an empty response')
    return text
  } finally {
    clearTimeout(timer)
  }
}

interface CompletionRoute {
  stream: StreamFn
  candidates: { provider: string; model: string }[]
  prompt: string
}

interface Outcome {
  text: string
  candidate: { provider: string; model: string }
}

async function completeWithFallback(route: CompletionRoute, index: number, lastError: unknown): Promise<Outcome> {
  const candidate = route.candidates[index]
  if (candidate === undefined) throw lastError instanceof Error ? lastError : new Error(String(lastError))
  try {
    const text = await streamCandidate(route.stream, candidate, route.prompt)
    return { text, candidate }
  } catch (error) {
    return completeWithFallback(route, index + 1, error)
  }
}

function pickCandidates(providers: ModelCatalogResponse['providers']): { provider: string; model: string }[] {
  const candidates: { provider: string; model: string }[] = []
  const add = (providerId: string): void => {
    const match = providers.find(item => item.id === providerId && item.models.length > 0)
    const first = match?.models[0]
    if (match && first && !candidates.some(candidate => candidate.provider === match.id)) candidates.push({ provider: match.id, model: first.id })
  }
  for (const providerId of ['deepseek-account', 'qwen-tailscale', 'alfagen']) add(providerId)
  for (const provider of providers) add(provider.id)
  return candidates
}

/**
 * Pick the cheapest advertised providers first (deepseek-account, qwen, alfagen)
 * and fall back to any other registered provider. The mutable provider/model
 * fields record the route that actually answered.
 */
export function createScoutAnalyst(llm: ScoutLlmRuntime | undefined, catalog: ModelCatalogResponse | undefined): ScoutLlm | undefined {
  if (!llm || typeof llm.stream !== 'function') return undefined
  const candidates = pickCandidates(catalog?.providers ?? [])
  const firstCandidate = candidates[0]
  if (firstCandidate === undefined) return undefined
  const stream = llm.stream
  const result: ScoutLlm = {
    provider: firstCandidate.provider,
    model: firstCandidate.model,
    complete: async (prompt: string): Promise<string> => {
      const outcome = await completeWithFallback({ stream, candidates, prompt }, 0, new Error('no LLM route attempted'))
      result.provider = outcome.candidate.provider
      result.model = outcome.candidate.model
      return outcome.text
    },
  }
  return result
}
