/** Filesystem helpers for StateStore (split out to keep store.ts within its size ratchet). */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { homedir } from 'node:os'

export function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export async function readJsonFile<T>(filePath: string, fallback: T): Promise<T> {
  try {
    return safeJsonParse(await readFile(filePath, 'utf8'), fallback)
  } catch {
    return fallback
  }
}

let atomicSeq = 0

export async function atomicWrite(filePath: string, data: string): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true })
  atomicSeq += 1
  // Unique per write: concurrent persists (run save + active-run selection) must not share a temp path.
  const tmp = `${filePath}.${String(process.pid)}.${String(Date.now())}.${String(atomicSeq)}.tmp`
  await writeFile(tmp, data, 'utf8')
  await rename(tmp, filePath)
}

export function defaultStateDir(): string {
  const configured = process.env['DSH_HOME']?.trim()
  const home = configured !== undefined && configured !== '' ? configured : path.join(homedir(), '.dsh')
  return path.join(home, 'orchestrator')
}

export function resolveStateDir(configured: string | undefined): string {
  if (!configured || configured.trim() === '') return defaultStateDir()
  const trimmed = configured.trim()
  if (trimmed === '~') return homedir()
  if (trimmed.startsWith('~/')) return path.join(homedir(), trimmed.slice(2))
  return path.resolve(trimmed)
}
