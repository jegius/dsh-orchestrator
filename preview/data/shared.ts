/**
 * Shared preview fixture constants, hash/slug utilities, and run context.
 */
export const PREVIEW_DEFAULT_REQUEST = 'Add CSV export for the orders report with date-range and status filters'
export const REVIEWER_MODEL = 'autojev/quality'
export const REVIEWER_ID = 'reviewer'

export const iso = (ms: number): string => new Date(ms).toISOString()

export function hashOf(text: string): string {
  let h1 = 2166136261
  let h2 = 0x9E3779B9
  let index = 0
  while (index < text.length) {
    const code = text.slice(index, index + 1).codePointAt(0) ?? 0
    h1 = Math.imul(h1 ^ code, 16777619) >>> 0
    h2 = Math.imul(h2 ^ (code + index), 2246822519) >>> 0
    index += 1
  }
  const chunk = (seed: number): string => seed.toString(16).padStart(8, '0')
  return (chunk(h1) + chunk(h2) + chunk(h1 ^ 0x5BD1E995) + chunk(h2 ^ 0x1B873593) + chunk(h1 + 0x27D4EB2F) + chunk(h2 + 0x165667B1) + chunk(h1 ^ h2) + chunk((h1 + h2) >>> 0)).slice(0, 64)
}

export function slugify(text: string): string {
  const value = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 42)
  return value !== '' ? value : 'run'
}

/** Clock and id helpers shared by the seeded runs; keeps timestamps relative to `now`. */
export interface RunContext {
  runId: string
  minutes: (m: number) => string
  taskId: (key: string) => string
}

export function createRunContext(now: number, runId: string): RunContext {
  return {
    runId,
    minutes: m => iso(now - m * 60_000),
    taskId: key => runId + '-' + key,
  }
}
