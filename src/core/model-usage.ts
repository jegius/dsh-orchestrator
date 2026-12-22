/**
 * Per-task/run model usage accounting. Samples come from DSH session events
 * (provider-reported TokenUsage); steps/tool calls come from observed child
 * activity so a task detail can show what the model is doing and how many
 * tokens (including reasoning) it has spent.
 */
export interface TokenSample {
  inputTokens: number
  outputTokens: number
  totalTokens?: number
  cacheReadTokens?: number
  cacheWriteTokens?: number
  reasoningTokens?: number
  /** Provider/model route label for this sample (e.g. a registered DSH provider/model). */
  model?: string
}

export interface ModelUsage {
  /** Uncached prompt tokens (provider inputTokens). */
  inputTokens: number
  outputTokens: number
  /** Full billed total (input + cache + output); derived when the provider omits it. */
  totalTokens: number
  cacheReadTokens?: number
  cacheWriteTokens?: number
  /** Reasoning tokens reported inside outputTokens; sum of reported samples. */
  reasoningTokens?: number
  /** Number of samples that reported reasoningTokens (for partial-coverage display). */
  reasoningRequests?: number
  /** Model requests that reported token usage. */
  requests: number
  /** Agent-loop steps started by the model (incl. tool-continuation steps). */
  steps: number
  /** Tool calls emitted by the model. */
  toolCalls: number
  models: string[]
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function readOptional(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key]
  return isCount(value) ? value : undefined
}

function optionalPart<K extends 'totalTokens' | 'cacheReadTokens' | 'cacheWriteTokens' | 'reasoningTokens'>(key: K, value: number | undefined): Partial<Pick<TokenSample, K>> {
  return value === undefined ? {} : ({ [key]: value } as Pick<TokenSample, K>)
}

/** Normalize a raw DSH TokenUsage record into a TokenSample; undefined when malformed. */
export function tokenSampleFromRaw(raw: unknown, model?: string): TokenSample | undefined {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const record = raw as Record<string, unknown>
  const inputTokens = record['inputTokens']
  const outputTokens = record['outputTokens']
  if (!isCount(inputTokens) || !isCount(outputTokens)) return undefined
  const sample: TokenSample = {
    inputTokens,
    outputTokens,
    ...optionalPart('totalTokens', readOptional(record, 'totalTokens')),
    ...optionalPart('cacheReadTokens', readOptional(record, 'cacheReadTokens')),
    ...optionalPart('cacheWriteTokens', readOptional(record, 'cacheWriteTokens')),
    ...optionalPart('reasoningTokens', readOptional(record, 'reasoningTokens')),
  }
  if (model !== undefined && model !== '') sample.model = model
  return sample
}

function totalFor(sample: TokenSample): number {
  if (sample.totalTokens !== undefined) return sample.totalTokens
  return sample.inputTokens + (sample.cacheReadTokens ?? 0) + (sample.cacheWriteTokens ?? 0) + sample.outputTokens
}

export function emptyModelUsage(): ModelUsage {
  return { inputTokens: 0, outputTokens: 0, totalTokens: 0, requests: 0, steps: 0, toolCalls: 0, models: [] }
}

function optionalAdd(base: number | undefined, next: number | undefined): number | undefined {
  if (next === undefined) return base
  return (base ?? 0) + next
}

function addReasoning(base: ModelUsage, sample: TokenSample): Pick<ModelUsage, 'reasoningTokens' | 'reasoningRequests'> {
  if (sample.reasoningTokens === undefined) {
    return base.reasoningTokens === undefined ? {} : { reasoningTokens: base.reasoningTokens, reasoningRequests: base.reasoningRequests ?? 0 }
  }
  return { reasoningTokens: (base.reasoningTokens ?? 0) + sample.reasoningTokens, reasoningRequests: (base.reasoningRequests ?? 0) + 1 }
}

function nextModels(base: ModelUsage, sample: TokenSample): string[] {
  const models = [...base.models]
  if (sample.model !== undefined && !models.includes(sample.model)) models.push(sample.model)
  return models
}

/** Merge a token sample into an aggregate; reasoning/cache buckets stay absent until reported. */
export function addTokenSample(current: ModelUsage | undefined, sample: TokenSample): ModelUsage {
  const base = current ?? emptyModelUsage()
  const cacheRead = optionalAdd(base.cacheReadTokens, sample.cacheReadTokens)
  const cacheWrite = optionalAdd(base.cacheWriteTokens, sample.cacheWriteTokens)
  return {
    inputTokens: base.inputTokens + sample.inputTokens,
    outputTokens: base.outputTokens + sample.outputTokens,
    totalTokens: base.totalTokens + totalFor(sample),
    requests: base.requests + 1,
    steps: base.steps,
    toolCalls: base.toolCalls,
    models: nextModels(base, sample),
    ...(cacheRead === undefined ? {} : { cacheReadTokens: cacheRead }),
    ...(cacheWrite === undefined ? {} : { cacheWriteTokens: cacheWrite }),
    ...addReasoning(base, sample),
  }
}

/** Aggregate delta for one agent-loop step (no tokens; counts steps and optional tool call). */
export function activitySample(toolCall: boolean): ModelUsage {
  return { ...emptyModelUsage(), steps: toolCall ? 0 : 1, toolCalls: toolCall ? 1 : 0 }
}

function unionModels(a: readonly string[], b: readonly string[]): string[] {
  const models = [...a]
  for (const model of b) if (!models.includes(model)) models.push(model)
  return models
}

function mergeReasoning(a: ModelUsage, b: ModelUsage, requests: number): Pick<ModelUsage, 'reasoningTokens' | 'reasoningRequests'> {
  if (requests === 0) return {}
  return { reasoningTokens: (a.reasoningTokens ?? 0) + (b.reasoningTokens ?? 0), reasoningRequests: requests }
}

/** Merge two usage aggregates (e.g. task into run); undefined-safe. */
export function mergeModelUsage(a: ModelUsage | undefined, b: ModelUsage | undefined): ModelUsage | undefined {
  if (a === undefined) return b === undefined ? undefined : { ...b, models: [...b.models] }
  if (b === undefined) return { ...a, models: [...a.models] }
  const reasoningRequests = (a.reasoningRequests ?? 0) + (b.reasoningRequests ?? 0)
  const cacheRead = optionalAdd(a.cacheReadTokens, b.cacheReadTokens)
  const cacheWrite = optionalAdd(a.cacheWriteTokens, b.cacheWriteTokens)
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    totalTokens: a.totalTokens + b.totalTokens,
    requests: a.requests + b.requests,
    steps: a.steps + b.steps,
    toolCalls: a.toolCalls + b.toolCalls,
    models: unionModels(a.models, b.models),
    ...(cacheRead === undefined ? {} : { cacheReadTokens: cacheRead }),
    ...(cacheWrite === undefined ? {} : { cacheWriteTokens: cacheWrite }),
    ...mergeReasoning(a, b, reasoningRequests),
  }
}

/** True when the usage carries any model activity worth showing. */
export function hasModelUsage(usage: ModelUsage | undefined): usage is ModelUsage {
  return usage !== undefined && (usage.requests > 0 || usage.steps > 0 || usage.toolCalls > 0)
}
