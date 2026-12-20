/** Settings/config validation and Jev connection-test operations for OrchestratorService. */
import type { JevConfig, JevStatus, ModelBinding, OrchestratorSettings, RunMode } from '../core/types.ts'
import type { JevTestRequest, SettingsPatch } from '../core/protocol.ts'
import { DEFAULT_SETTINGS, mergeSettings } from '../core/index.ts'
import { JevClient } from './jev-client.ts'
import { badRequest } from './errors.ts'
import type { StateStore } from './store.ts'
export interface Config {
  stateDir?: string
  execution?: {
    defaultMode?: RunMode
    memberProvider?: string
    maxConcurrentTasks?: number
    demoDelayMs?: number
  }
  review?: Partial<OrchestratorSettings['review']>
  jev?: Partial<JevConfig>
  planning?: Partial<OrchestratorSettings['planning']>
  editor?: Partial<OrchestratorSettings['editor']>
}
function executionFromConfig(execution: Config['execution']): OrchestratorSettings['execution'] | undefined {
  if (execution === undefined || execution === null) return undefined
  const partial = {
    ...(execution.defaultMode !== undefined ? { defaultMode: execution.defaultMode } : {}),
    ...(execution.memberProvider !== undefined ? { memberProvider: execution.memberProvider } : {}),
    ...(execution.maxConcurrentTasks !== undefined ? { maxConcurrentTasks: execution.maxConcurrentTasks } : {}),
    ...(execution.demoDelayMs !== undefined ? { demoDelayMs: execution.demoDelayMs } : {}),
  }
  if (Object.keys(partial).length === 0) return undefined
  return { ...DEFAULT_SETTINGS.execution, ...partial }
}
export function settingsFromConfig(config: Config): Partial<OrchestratorSettings> {
  const execution = executionFromConfig(config.execution)
  return {
    ...(execution !== undefined ? { execution } : {}),
    ...(config.review !== undefined ? { review: { ...DEFAULT_SETTINGS.review, ...config.review } } : {}),
    ...(config.jev !== undefined ? { jev: { ...DEFAULT_SETTINGS.jev, ...config.jev } } : {}),
    ...(config.planning !== undefined ? { planning: { ...DEFAULT_SETTINGS.planning, ...config.planning } } : {}),
    ...(config.editor !== undefined ? { editor: { ...DEFAULT_SETTINGS.editor, ...config.editor } } : {}),
  }
}
export function initialJevStatus(settings: OrchestratorSettings): JevStatus {
  return {
    configured: settings.jev.enabled && settings.jev.mode !== 'heuristic',
    reachable: false,
    mode: settings.jev.mode,
    ...(settings.jev.baseUrl ? { endpoint: settings.jev.baseUrl } : {}),
    detail: 'not checked yet',
  }
}
function assertFiniteInt(name: string, value: unknown, min: number, max: number): void {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw badRequest(name + ' must be an integer between ' + String(min) + ' and ' + String(max) + '.')
  }
}
function assertHttpUrl(value: string, label: string): void {
  let parsed: URL
  try {
    parsed = new URL(value.trim())
  } catch {
    throw badRequest(label + ' must be a valid http(s) URL.')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw badRequest(label + ' must use http or https.')
}
function assertDefaultMode(mode: string): void {
  if (mode !== 'demo' && mode !== 'live') throw badRequest('execution.defaultMode must be demo or live.')
}
function assertMemberProvider(value: unknown): void {
  if (typeof value !== 'string' || value.trim().length === 0) throw badRequest('execution.memberProvider must be a non-empty string.')
}
function validateExecutionPatch(execution: NonNullable<SettingsPatch['execution']>): void {
  if (execution.defaultMode !== undefined) assertDefaultMode(execution.defaultMode)
  if (execution.maxConcurrentTasks !== undefined) assertFiniteInt('execution.maxConcurrentTasks', execution.maxConcurrentTasks, 1, 16)
  if (execution.demoDelayMs !== undefined) assertFiniteInt('execution.demoDelayMs', execution.demoDelayMs, 0, 10_000)
  if (execution.memberProvider !== undefined) assertMemberProvider(execution.memberProvider)
}
function validateEditorPatch(editor: NonNullable<SettingsPatch['editor']>): void {
  if (editor.default !== undefined && editor.default !== 'vscode' && editor.default !== 'idea') throw badRequest('editor.default must be vscode or idea.')
}
function validateReviewPatch(review: NonNullable<SettingsPatch['review']>): void {
  if (review.maxRevisionsPerTask !== undefined) assertFiniteInt('review.maxRevisionsPerTask', review.maxRevisionsPerTask, 0, 10)
  if (review.maxRevisionsPerRun !== undefined) assertFiniteInt('review.maxRevisionsPerRun', review.maxRevisionsPerRun, 0, 100)
  if (review.maxTasksPerRun !== undefined) assertFiniteInt('review.maxTasksPerRun', review.maxTasksPerRun, 1, 200)
  if (review.reviewerTimeoutMs !== undefined) assertFiniteInt('review.reviewerTimeoutMs', review.reviewerTimeoutMs, 5_000, 3_600_000)
  if (review.taskTimeoutMs !== undefined) assertFiniteInt('review.taskTimeoutMs', review.taskTimeoutMs, 5_000, 7_200_000)
}
const JEV_MODES: ReadonlySet<string> = new Set(['auto', 'systemone', 'decide', 'openai', 'heuristic'])
function assertJevMode(mode: string): void {
  if (!JEV_MODES.has(mode)) throw badRequest('jev.mode must be auto, systemone, decide, openai or heuristic.')
}
function assertJevApiKeyEnv(apiKeyEnv: string): void {
  if (apiKeyEnv.trim() !== '' && !/^(JEV|JEVSTYLE|TYPESAFE|AUTOJEV|KEV)_[A-Z0-9_]*$/i.test(apiKeyEnv.trim())) {
    throw badRequest('jev.apiKeyEnv must name a Jev-dedicated environment variable (JEV_*, JEVSTYLE_*, TYPESAFE_*, AUTOJEV_*, KEV_*). Do not reuse model-provider keys.')
  }
}
function assertConfidenceThreshold(value: unknown): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) throw badRequest('jev.confidenceThreshold must be between 0 and 1.')
}
function validateJevPatch(jev: NonNullable<SettingsPatch['jev']>): void {
  if (jev.mode !== undefined) assertJevMode(jev.mode)
  if (jev.timeoutMs !== undefined) assertFiniteInt('jev.timeoutMs', jev.timeoutMs, 200, 60_000)
  if (jev.apiKeyEnv !== undefined) assertJevApiKeyEnv(jev.apiKeyEnv)
  if (jev.confidenceThreshold !== undefined) assertConfidenceThreshold(jev.confidenceThreshold)
  if (jev.baseUrl !== undefined && jev.baseUrl.trim() !== '') assertHttpUrl(jev.baseUrl, 'jev.baseUrl')
}
export function validateSettingsPatch(patch: SettingsPatch): void {
  if (patch.execution) validateExecutionPatch(patch.execution)
  if (patch.editor) validateEditorPatch(patch.editor)
  if (patch.review) validateReviewPatch(patch.review)
  if (patch.jev) validateJevPatch(patch.jev)
}
function assertDshBinding(binding: ModelBinding & { kind: 'dsh' }): void {
  if (typeof binding.provider !== 'string' || binding.provider.trim() === '') throw badRequest('model.provider is required for a DSH route.')
  if (typeof binding.model !== 'string' || binding.model.trim() === '') throw badRequest('model.model is required for a DSH route.')
}
function assertOpenAiBinding(binding: ModelBinding & { kind: 'openai' }): void {
  if (typeof binding.baseUrl !== 'string' || binding.baseUrl.trim() === '') throw badRequest('model.baseUrl is required for an OpenAI-compatible route.')
  assertHttpUrl(binding.baseUrl, 'model.baseUrl')
  if (typeof binding.model !== 'string' || binding.model.trim() === '') throw badRequest('model.model is required.')
}
export function validateModelBinding(binding: ModelBinding): void {
  if (binding === null || typeof binding !== 'object') throw badRequest('model must be an object.')
  if (binding.kind === 'dsh') {
    assertDshBinding(binding)
    return
  }
  if (binding.kind === 'openai') {
    assertOpenAiBinding(binding)
    return
  }
  throw badRequest('model.kind must be dsh or openai.')
}
/** Validate, merge and persist a settings patch (the caller bumps state revision and refreshes Jev). */
export async function applySettingsPatch(store: StateStore, patch: SettingsPatch): Promise<void> {
  if (patch === null || typeof patch !== 'object') throw badRequest('Expected a JSON object.')
  validateSettingsPatch(patch)
  const current = store.getSettings()
  const merged = mergeSettings(current, patch)
  await store.updateSettings(merged)
}
function validateTestBaseUrl(raw: string): void {
  try {
    const parsed = new URL(raw.trim())
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('bad protocol')
  } catch {
    throw badRequest('baseUrl must be a valid http(s) URL.')
  }
}
function validateTestMode(mode: string): void {
  if (!JEV_MODES.has(mode)) throw badRequest('mode must be auto, systemone, decide, openai or heuristic.')
}
/** Probe a candidate Jev config without persisting it; the caller applies the returned status. */
export async function runJevTest(store: StateStore, input: JevTestRequest = {}): Promise<JevStatus> {
  const current = store.getSettings().jev
  if (input.baseUrl !== undefined && input.baseUrl.trim() !== '') validateTestBaseUrl(input.baseUrl)
  if (input.mode !== undefined) validateTestMode(input.mode)
  const merged: JevConfig = {
    ...current,
    ...(input.baseUrl !== undefined ? { baseUrl: input.baseUrl.trim() } : {}),
    ...(input.mode !== undefined ? { mode: input.mode } : {}),
  }
  const client = new JevClient({ config: () => merged, env: process.env })
  return client.check()
}
