/**
 * Settings draft shape, server-to-draft mapping, and pure validation/patch
 * building. All Jev/execution/review field rules live here, outside React.
 */
import type { EditorChoice, ExecutionSettings, JevConfig, JevMode, OrchestratorSettings, ReviewLimits, RunMode } from '../core/types.ts'
import type { SettingsPatch } from '../core/protocol.ts'
import type { Translate } from './strings.ts'

export interface SettingsDraft {
  jev: {
    enabled: boolean
    mode: JevMode
    baseUrl: string
    systemOnePath: string
    model: string
    apiKeyEnv: string
    timeoutMs: string
    confidenceThreshold: string
  }
  execution: {
    defaultMode: RunMode
    memberProvider: string
    maxConcurrentTasks: string
    demoDelayMs: string
  }
  review: {
    maxRevisionsPerTask: string
    maxRevisionsPerRun: string
    maxTasksPerRun: string
    reviewerTimeoutMs: string
    taskTimeoutMs: string
  }
  planning: {
    mode: 'template' | 'llm'
  }
  editor: {
    default: EditorChoice
  }
}

export type FieldKey =
  | 'jev.baseUrl'
  | 'jev.apiKeyEnv'
  | 'jev.timeoutMs'
  | 'jev.confidenceThreshold'
  | 'execution.memberProvider'
  | 'execution.maxConcurrentTasks'
  | 'execution.demoDelayMs'
  | 'review.maxRevisionsPerTask'
  | 'review.maxRevisionsPerRun'
  | 'review.maxTasksPerRun'
  | 'review.reviewerTimeoutMs'
  | 'review.taskTimeoutMs'

export type FieldErrors = Partial<Record<FieldKey, string>>

/** Jev modes that cannot route without an explicit base URL. */
const URL_REQUIRED_MODES = new Set<JevMode>(['systemone', 'decide', 'openai'])

export function draftFromSettings(settings: OrchestratorSettings): SettingsDraft {
  return {
    jev: {
      enabled: settings.jev.enabled,
      mode: settings.jev.mode,
      baseUrl: settings.jev.baseUrl,
      systemOnePath: settings.jev.systemOnePath,
      model: settings.jev.model,
      apiKeyEnv: settings.jev.apiKeyEnv,
      timeoutMs: String(settings.jev.timeoutMs),
      confidenceThreshold: String(settings.jev.confidenceThreshold),
    },
    execution: {
      defaultMode: settings.execution.defaultMode,
      memberProvider: settings.execution.memberProvider,
      maxConcurrentTasks: String(settings.execution.maxConcurrentTasks),
      demoDelayMs: String(settings.execution.demoDelayMs ?? 300),
    },
    review: {
      maxRevisionsPerTask: String(settings.review.maxRevisionsPerTask),
      maxRevisionsPerRun: String(settings.review.maxRevisionsPerRun),
      maxTasksPerRun: String(settings.review.maxTasksPerRun),
      reviewerTimeoutMs: String(settings.review.reviewerTimeoutMs),
      taskTimeoutMs: String(settings.review.taskTimeoutMs),
    },
    planning: { mode: settings.planning.mode },
    editor: { default: settings.editor.default },
  }
}

/** Drop one field error without mutating the previous map. */
export function withoutFieldError(errors: FieldErrors, key: FieldKey): FieldErrors {
  const next: FieldErrors = {}
  for (const entry of Object.keys(errors) as FieldKey[]) {
    const message = errors[entry]
    if (entry !== key && message !== undefined) next[entry] = message
  }
  return next
}

interface ParsedNumber {
  value: number | undefined
  error: string | undefined
}

function parseInteger(raw: string, min: number, max: number, t: Translate): ParsedNumber {
  const trimmed = raw.trim()
  const value = Number(trimmed)
  if (trimmed === '' || !Number.isFinite(value)) return { value: undefined, error: t('settings.error.number', { min }) }
  if (!Number.isInteger(value)) return { value: undefined, error: t('settings.error.integer') }
  if (value < min || value > max) return { value: undefined, error: t('settings.error.range', { min, max }) }
  return { value, error: undefined }
}

function parseFraction(raw: string, t: Translate): ParsedNumber {
  const trimmed = raw.trim()
  const value = Number(trimmed)
  if (trimmed === '' || !Number.isFinite(value)) return { value: undefined, error: t('settings.error.number', { min: 0 }) }
  if (value < 0 || value > 1) return { value: undefined, error: t('settings.error.fraction') }
  return { value, error: undefined }
}

interface IntSpec {
  key: FieldKey
  min: number
  max: number
}

function parseIntField(raw: string, spec: IntSpec, errors: FieldErrors, t: Translate): number | undefined {
  const parsed = parseInteger(raw, spec.min, spec.max, t)
  if (parsed.error !== undefined) errors[spec.key] = parsed.error
  return parsed.value
}

function jevUrlError(jev: SettingsDraft['jev'], t: Translate): string | undefined {
  const baseUrl = jev.baseUrl.trim()
  if (baseUrl !== '' && !/^https?:\/\//i.test(baseUrl)) return t('settings.error.url')
  if (jev.enabled && baseUrl === '' && URL_REQUIRED_MODES.has(jev.mode)) return t('settings.error.urlRequired')
  return undefined
}

function jevApiKeyError(apiKeyEnv: string, t: Translate): string | undefined {
  if (apiKeyEnv === '' || /^[A-Za-z_][A-Za-z0-9_]*$/.test(apiKeyEnv)) return undefined
  return t('settings.error.env')
}

interface SectionPatch<P> {
  errors: FieldErrors
  patch: P
}

function buildJev(jev: SettingsDraft['jev'], t: Translate): SectionPatch<JevConfig> {
  const errors: FieldErrors = {}
  const baseUrl = jev.baseUrl.trim()
  const urlError = jevUrlError(jev, t)
  if (urlError !== undefined) errors['jev.baseUrl'] = urlError
  const apiKeyEnv = jev.apiKeyEnv.trim()
  const keyError = jevApiKeyError(apiKeyEnv, t)
  if (keyError !== undefined) errors['jev.apiKeyEnv'] = keyError
  const timeoutMs = parseIntField(jev.timeoutMs, { key: 'jev.timeoutMs', min: 100, max: 120_000 }, errors, t)
  const threshold = parseFraction(jev.confidenceThreshold, t)
  if (threshold.error !== undefined) errors['jev.confidenceThreshold'] = threshold.error
  return {
    errors,
    patch: {
      enabled: jev.enabled,
      mode: jev.mode,
      baseUrl,
      systemOnePath: jev.systemOnePath.trim() === '' ? '/v1/systemone' : jev.systemOnePath.trim(),
      model: jev.model.trim(),
      apiKeyEnv,
      timeoutMs: timeoutMs ?? 20000,
      confidenceThreshold: threshold.value ?? 0.7,
    },
  }
}

function buildExecution(execution: SettingsDraft['execution'], t: Translate): SectionPatch<Omit<ExecutionSettings, 'anchorModel'>> {
  const errors: FieldErrors = {}
  const memberProvider = execution.memberProvider.trim()
  if (memberProvider === '') errors['execution.memberProvider'] = t('settings.error.required')
  const maxConcurrentTasks = parseIntField(execution.maxConcurrentTasks, { key: 'execution.maxConcurrentTasks', min: 1, max: 16 }, errors, t)
  const demoDelayMs = parseIntField(execution.demoDelayMs, { key: 'execution.demoDelayMs', min: 0, max: 10_000 }, errors, t)
  return {
    errors,
    patch: {
      defaultMode: execution.defaultMode,
      memberProvider,
      maxConcurrentTasks: maxConcurrentTasks ?? 2,
      demoDelayMs: demoDelayMs ?? 300,
    },
  }
}

function buildReview(review: SettingsDraft['review'], t: Translate): SectionPatch<ReviewLimits> {
  const errors: FieldErrors = {}
  const maxRevisionsPerTask = parseIntField(review.maxRevisionsPerTask, { key: 'review.maxRevisionsPerTask', min: 0, max: 10 }, errors, t)
  const maxRevisionsPerRun = parseIntField(review.maxRevisionsPerRun, { key: 'review.maxRevisionsPerRun', min: 0, max: 100 }, errors, t)
  const maxTasksPerRun = parseIntField(review.maxTasksPerRun, { key: 'review.maxTasksPerRun', min: 1, max: 100 }, errors, t)
  const reviewerTimeoutMs = parseIntField(review.reviewerTimeoutMs, { key: 'review.reviewerTimeoutMs', min: 1000, max: 3_600_000 }, errors, t)
  const taskTimeoutMs = parseIntField(review.taskTimeoutMs, { key: 'review.taskTimeoutMs', min: 1000, max: 7_200_000 }, errors, t)
  return {
    errors,
    patch: {
      maxRevisionsPerTask: maxRevisionsPerTask ?? 2,
      maxRevisionsPerRun: maxRevisionsPerRun ?? 12,
      maxTasksPerRun: maxTasksPerRun ?? 40,
      reviewerTimeoutMs: reviewerTimeoutMs ?? 360_000,
      taskTimeoutMs: taskTimeoutMs ?? 900_000,
    },
  }
}

export function buildPatch(draft: SettingsDraft, t: Translate): { patch: SettingsPatch | null; errors: FieldErrors } {
  const jev = buildJev(draft.jev, t)
  const execution = buildExecution(draft.execution, t)
  const review = buildReview(draft.review, t)
  const errors: FieldErrors = { ...jev.errors, ...execution.errors, ...review.errors }
  if (Object.keys(errors).length > 0) return { patch: null, errors }
  return {
    patch: {
      jev: jev.patch,
      execution: execution.patch,
      review: review.patch,
      planning: { mode: draft.planning.mode },
      editor: { default: draft.editor.default },
    },
    errors,
  }
}
