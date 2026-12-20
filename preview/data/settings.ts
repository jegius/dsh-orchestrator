/**
 * Preview settings, initial Jev status, and simulated Jev test results.
 */
import type { JevMode, JevStatus, OrchestratorSettings } from '../../src/core/types.ts'
import { iso } from './shared.ts'

export function buildSettings(): OrchestratorSettings {
  return {
    execution: { defaultMode: 'demo', memberProvider: 'spawn', maxConcurrentTasks: 4, demoDelayMs: 420 },
    review: { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 },
    jev: {
      enabled: true,
      mode: 'auto',
      baseUrl: 'http://127.0.0.1:8765',
      systemOnePath: '/v1/systemone',
      model: 'autojev/quality',
      apiKeyEnv: 'JEV_API_KEY',
      timeoutMs: 3000,
      confidenceThreshold: 0.65,
    },
    planning: { mode: 'template' },
    editor: { default: 'vscode' },
  }
}

export function buildInitialJev(now: number): JevStatus {
  return {
    configured: true,
    reachable: false,
    mode: 'auto',
    endpoint: 'http://127.0.0.1:8765/v1/systemone',
    model: 'autojev/quality',
    checkedAt: iso(now - 45_000),
    detail: 'probe timed out after 3000 ms — heuristic fallback active',
  }
}

export function simulateJevTest(input: { baseUrl?: string; mode?: JevMode }, settings: OrchestratorSettings, now: number): JevStatus {
  const mode: JevMode = input.mode ?? settings.jev.mode
  const baseUrl = (input.baseUrl ?? settings.jev.baseUrl).trim()
  const checkedAt = iso(now)
  const modelPart = settings.jev.model !== '' ? { model: settings.jev.model } : {}
  if (mode === 'heuristic') {
    return { configured: false, reachable: false, mode, checkedAt, detail: 'Heuristic mode selected: Jev is not called; routing is deterministic.' }
  }
  if (baseUrl === '') {
    return {
      configured: false,
      reachable: false,
      mode,
      checkedAt,
      detail: mode === 'auto'
        ? 'No base URL configured and no probe endpoint answered — heuristic fallback active.'
        : 'No base URL configured for this Jev mode.',
    }
  }
  const endpoint = baseUrl.replace(/\/+$/, '') + (mode === 'openai' ? '/v1/chat/completions' : (settings.jev.systemOnePath !== '' ? settings.jev.systemOnePath : '/v1/systemone'))
  const local = /(^https?:\/\/)?(127\.0\.0\.1|localhost|\[::1\])(:|\/|$)/i.test(baseUrl)
  if (local) {
    return {
      configured: true,
      reachable: true,
      mode,
      endpoint,
      ...modelPart,
      latencyMs: 38 + (baseUrl.length % 9),
      checkedAt,
      detail: 'Simulated preview response: System One ready (no real network request was made).',
    }
  }
  return {
    configured: true,
    reachable: false,
    mode,
    endpoint,
    ...modelPart,
    checkedAt,
    detail: 'Simulated preview: connection refused for a non-local URL — heuristic fallback active.',
  }
}
