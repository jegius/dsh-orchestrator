/** Side-effect helpers for OrchestratorService, extracted to keep the service within its size ratchet. */
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import type { EditorChoice, RoleId, Run, RunStatus, SkillId } from '../core/types.ts'

export const execFileAsync = promisify(execFile)

export const EDITOR_APPS: Record<EditorChoice, string[]> = {
  vscode: ['Visual Studio Code', 'Visual Studio Code - Insiders', 'VSCodium'],
  idea: ['IntelliJ IDEA', 'IntelliJ IDEA Ultimate', 'IntelliJ IDEA CE', 'IntelliJ IDEA Community Edition'],
}

export function isPathInside(root: string, target: string): boolean {
  const rel = path.relative(root, target)
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel)
}

export function resolveEditorApp(editor: EditorChoice): string | undefined {
  const roots = ['/Applications', path.join(homedir(), 'Applications')]
  for (const name of EDITOR_APPS[editor]) {
    for (const root of roots) {
      if (existsSync(path.join(root, name + '.app'))) return name
    }
  }
  return undefined
}

export function clipText(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max - 1) + '…'
}

function parseRecord(slice: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(slice)
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined
  } catch {
    return undefined
  }
}

/** Parse the first JSON object from model output (tolerates a fenced block and trailing commas). */
export function extractJsonObject(text: string): Record<string, unknown> | undefined {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end <= start) return undefined
  const slice = cleaned.slice(start, end + 1)
  return parseRecord(slice) ?? parseRecord(slice.replace(/,\s*([}\]])/g, '$1'))
}

export interface RevisionPlan {
  roleId: RoleId
  skillIds: SkillId[]
  title: string
  acceptanceCriteria: string[]
  rationale: string
  source: 'teamlead-llm' | 'heuristic'
}

export const MAX_REQUEST_CHARS = 20_000

const TERMINAL_RUN_STATUSES = new Set<RunStatus>(['completed', 'failed', 'cancelled', 'needs_human'])

export function isTerminal(status: RunStatus): boolean {
  return TERMINAL_RUN_STATUSES.has(status)
}

export function isActive(status: RunStatus): boolean {
  return status === 'planning' || status === 'running'
}

export function isCancelledRun(run: Run): boolean {
  return run.status === 'cancelled'
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function clip(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max - 1) + '…'
}

export function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}
