/** Dynamic loader for human-merged community tools under src/host/community-tools (PR-gated additions). */
import { readdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import type { OrchestratorService } from './service.ts'

type Registrar = (ctx: Context, service: OrchestratorService) => void

interface LoadContext {
  ctx: Context
  service: OrchestratorService
  dir: URL
  entries: readonly string[]
}

async function loadAt(load: LoadContext, index: number): Promise<number> {
  const { ctx, service, dir, entries } = load
  const entry = entries[index]
  if (entry === undefined) return 0
  let loaded = 0
  try {
    const imported: unknown = await import(pathToFileURL(new URL(entry, dir).pathname).href)
    const registrar = imported !== null && typeof imported === 'object' ? (imported as { default?: unknown }).default : undefined
    if (typeof registrar === 'function') {
      ;(registrar as Registrar)(ctx, service)
      loaded = 1
    }
  } catch {
    // A broken community tool must not break plugin startup; CI/PR review catches it.
  }
  return loaded + await loadAt(load, index + 1)
}

/**
 * Import every community tool module and call its default registrar. Missing
 * directory is fine (no community tools yet); broken modules are skipped so a
 * bad merge cannot take the whole plugin down.
 */
export async function loadCommunityTools(ctx: Context, service: OrchestratorService, dirOverride?: URL): Promise<number> {
  const dir = dirOverride ?? new URL('community-tools/', import.meta.url)
  let entries: string[]
  try {
    entries = await readdir(dir)
  } catch {
    return 0
  }
  const modules = entries
    .filter(entry => /\.(?:js|mjs|ts)$/.test(entry) && !entry.endsWith('.d.ts') && !entry.endsWith('.test.ts') && !entry.endsWith('.test.js'))
    .sort()
  return loadAt({ ctx, service, dir, entries: modules }, 0)
}
