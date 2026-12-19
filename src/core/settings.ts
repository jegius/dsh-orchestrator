/** Defaults and merge helpers for orchestrator settings. */
import type { OrchestratorSettings } from './types.ts'

export const DEFAULT_SETTINGS: OrchestratorSettings = {
  execution: {
    defaultMode: 'demo',
    memberProvider: 'spawn',
    maxConcurrentTasks: 2,
    demoDelayMs: 320,
  },
  review: {
    maxRevisionsPerTask: 2,
    maxRevisionsPerRun: 12,
    maxTasksPerRun: 40,
    reviewerTimeoutMs: 180_000,
    taskTimeoutMs: 900_000,
  },
  jev: {
    enabled: true,
    // JEV-9B Core ML on the Qwen Station host (Tailscale); auto detects /decide
    // from /health. If it is down, heuristics take over after the probe fails.
    mode: 'auto',
    baseUrl: 'http://100.69.142.107:8011',
    systemOnePath: '/v1/systemone',
    model: 'JEV-9B-CoreML',
    apiKeyEnv: '',
    timeoutMs: 20_000,
    // JEV-9B policy: choice top probability >= 0.70 is accepted.
    confidenceThreshold: 0.70,
  },
  planning: {
    mode: 'template',
  },
  editor: {
    default: 'vscode',
  },
}

export type SettingsMergePatch = {
  execution?: Partial<OrchestratorSettings['execution']>
  review?: Partial<OrchestratorSettings['review']>
  jev?: Partial<OrchestratorSettings['jev']>
  planning?: Partial<OrchestratorSettings['planning']>
  editor?: Partial<OrchestratorSettings['editor']>
}

function pickNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

function pickInt(value: unknown, fallback: number, min: number, max: number): number {
  return Math.round(pickNumber(value, fallback, min, max))
}

/** Merge a partial settings patch over a base value without mutating either. */
export function mergeSettings(base: OrchestratorSettings, patch?: SettingsMergePatch | Partial<OrchestratorSettings>): OrchestratorSettings {
  const p = (patch ?? {}) as SettingsMergePatch
  const e = p.execution ?? {}
  const r = p.review ?? {}
  const j = p.jev ?? {}
  const pl = p.planning ?? {}
  const ed = p.editor ?? {}
  return {
    execution: {
      defaultMode: e.defaultMode === 'live' || e.defaultMode === 'demo' ? e.defaultMode : base.execution.defaultMode,
      memberProvider: typeof e.memberProvider === 'string' && e.memberProvider.trim() !== '' ? e.memberProvider.trim() : base.execution.memberProvider,
      maxConcurrentTasks: pickInt(e.maxConcurrentTasks, base.execution.maxConcurrentTasks, 1, 16),
      demoDelayMs: pickInt(e.demoDelayMs, base.execution.demoDelayMs, 0, 10_000),
      ...(e.anchorModel !== undefined ? { anchorModel: e.anchorModel } : base.execution.anchorModel !== undefined ? { anchorModel: base.execution.anchorModel } : {}),
    },
    review: {
      maxRevisionsPerTask: pickInt(r.maxRevisionsPerTask, base.review.maxRevisionsPerTask, 0, 10),
      maxRevisionsPerRun: pickInt(r.maxRevisionsPerRun, base.review.maxRevisionsPerRun, 0, 100),
      maxTasksPerRun: pickInt(r.maxTasksPerRun, base.review.maxTasksPerRun, 1, 200),
      reviewerTimeoutMs: pickInt(r.reviewerTimeoutMs, base.review.reviewerTimeoutMs, 5_000, 3_600_000),
      taskTimeoutMs: pickInt(r.taskTimeoutMs, base.review.taskTimeoutMs, 5_000, 7_200_000),
    },
    jev: {
      enabled: typeof j.enabled === 'boolean' ? j.enabled : base.jev.enabled,
      mode: j.mode === 'auto' || j.mode === 'systemone' || j.mode === 'decide' || j.mode === 'openai' || j.mode === 'heuristic' ? j.mode : base.jev.mode,
      baseUrl: typeof j.baseUrl === 'string' ? j.baseUrl.trim() : base.jev.baseUrl,
      systemOnePath: typeof j.systemOnePath === 'string' && j.systemOnePath.trim() !== '' ? j.systemOnePath.trim() : base.jev.systemOnePath,
      model: typeof j.model === 'string' && j.model.trim() !== '' ? j.model.trim() : base.jev.model,
      apiKeyEnv: typeof j.apiKeyEnv === 'string' ? j.apiKeyEnv.trim() : base.jev.apiKeyEnv,
      timeoutMs: pickInt(j.timeoutMs, base.jev.timeoutMs, 200, 60_000),
      confidenceThreshold: pickNumber(j.confidenceThreshold, base.jev.confidenceThreshold, 0, 1),
    },
    planning: {
      mode: pl.mode === 'llm' || pl.mode === 'template' ? pl.mode : base.planning.mode,
    },
    editor: {
      default: ed.default === 'idea' || ed.default === 'vscode' ? ed.default : base.editor.default,
    },
  }
}

/** Structural sanity check used by tests and the host. */
export function validateSettings(settings: OrchestratorSettings): string[] {
  const errors: string[] = []
  if (settings.execution.maxConcurrentTasks < 1) errors.push('execution.maxConcurrentTasks must be >= 1')
  if (settings.review.maxRevisionsPerTask < 0) errors.push('review.maxRevisionsPerTask must be >= 0')
  if (settings.review.maxRevisionsPerRun < 0) errors.push('review.maxRevisionsPerRun must be >= 0')
  if (settings.review.maxTasksPerRun < 1) errors.push('review.maxTasksPerRun must be >= 1')
  if (settings.jev.confidenceThreshold < 0 || settings.jev.confidenceThreshold > 1) errors.push('jev.confidenceThreshold must be in [0, 1]')
  if (!['auto', 'systemone', 'decide', 'openai', 'heuristic'].includes(settings.jev.mode)) errors.push('jev.mode is invalid')
  if (!['demo', 'live'].includes(settings.execution.defaultMode)) errors.push('execution.defaultMode is invalid')
  if (!['template', 'llm'].includes(settings.planning.mode)) errors.push('planning.mode is invalid')
  if (!['vscode', 'idea'].includes(settings.editor.default)) errors.push('editor.default is invalid')
  return errors
}