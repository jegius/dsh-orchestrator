/** DSH LLM catalog discovery: providers and their registered models with bounded per-provider waits. */
import type { Context } from '@deepseek-ai/cordis'
import type { DshModelOption, DshProviderModels, ModelCatalogResponse } from '../core/protocol.ts'
import { errorMessage, nowIso } from './service-helpers.ts'

export interface LlmStreamChunk {
  type: string
  text?: string
  reason?: { kind?: string; failure?: { message?: string } }
}

export interface LlmDirectory {
  listProviders(): { id: string; name: string }[]
  listModels(provider: string): Promise<{ provider: string; id: string; name: string; description?: string }[]>
  stream?(options: {
    provider: string
    model: string
    messages: { role: 'user'; content: { type: 'text'; text: string }[] }[]
    maxTokens?: number
    temperature?: number
    signal?: AbortSignal
  }): AsyncIterable<LlmStreamChunk>
}

interface ProviderRoute {
  id: string
  name: string
}

interface RawModel {
  provider: string
  id: string
  name: string
  description?: string
}

/** Read the optional DSH LLM directory from the Cordis context (absent in headless profiles). */
export function llmDirectoryOf(ctx: Context): LlmDirectory | undefined {
  return (ctx as unknown as { llm?: LlmDirectory }).llm
}

function hasModelDirectory(llm: LlmDirectory | undefined): llm is LlmDirectory {
  return llm !== undefined && typeof llm.listProviders === 'function' && typeof llm.listModels === 'function'
}

function modelOption(providerId: string, model: RawModel): DshModelOption {
  return {
    provider: model.provider || providerId,
    id: model.id,
    name: model.name || model.id,
    ...(model.description !== undefined ? { description: model.description } : {}),
  }
}

async function providerModels(llm: LlmDirectory, route: ProviderRoute): Promise<DshProviderModels> {
  try {
    const models = await Promise.race([
      llm.listModels(route.id),
      new Promise<never>((_, reject) => setTimeout(() => { reject(new Error('timeout')) }, 5000)),
    ])
    return { id: route.id, name: route.name || route.id, models: models.map(model => modelOption(route.id, model)) }
  } catch (error) {
    return { id: route.id, name: route.name || route.id, models: [], error: errorMessage(error) }
  }
}

function summarizeCatalog(providers: readonly DshProviderModels[]): ModelCatalogResponse {
  const nonEmpty = providers.filter(provider => provider.models.length > 0)
  const errors = providers.filter(provider => provider.models.length === 0 && provider.error).map(provider => provider.id + ': ' + String(provider.error))
  return {
    providers: nonEmpty,
    fetchedAt: nowIso(),
    ...(nonEmpty.length === 0 ? { detail: 'No DSH models are currently registered' + (errors.length > 0 ? ' (' + errors.join('; ') + ')' : '') } : {}),
  }
}

/** Discover DSH providers and models; never throws (unavailable/error states become detail fields). */
export async function fetchModelCatalog(llm: LlmDirectory | undefined): Promise<ModelCatalogResponse> {
  if (!hasModelDirectory(llm)) {
    return { providers: [], fetchedAt: nowIso(), detail: 'DSH LLM service is not available in this profile.' }
  }
  let routes: ProviderRoute[] = []
  try {
    routes = llm.listProviders()
  } catch (error) {
    return { providers: [], fetchedAt: nowIso(), detail: 'Could not list DSH providers: ' + errorMessage(error) }
  }
  const providers = await Promise.all(routes.map(async route => providerModels(llm, route)))
  return summarizeCatalog(providers)
}
