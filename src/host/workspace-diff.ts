/** Workspace snapshots and attribution helpers for the role guard (full-attempt and trace-window diffing). */
import { readdirSync, statSync, type Dirent } from 'node:fs'
import path from 'node:path'
import type { WriteIntent } from '../core/bash-write-intent.ts'
import { boundaryViolationMessage, isWriteAllowed, matchesScope } from '../core/write-guard.ts'

const EXCLUDED_DIRS: ReadonlySet<string> = new Set([
  '.git', 'node_modules', 'dist', 'lib', 'build', 'coverage', 'test-results', 'playwright-report',
  '.next', '.nuxt', 'target', 'vendor', '__pycache__', '.venv', 'venv', '.cache', '.idea', '.vscode',
  '.dsh', 'data', 'tmp', '.tmp', 'artifacts', 'logs', 'uploads', 'storage', 'test-artifacts',
])
const EXCLUDED_FILE = /\.(?:tsbuildinfo|log|pid|tmp|db|sqlite3?|db-journal|db-wal|db-shm|sqlite-journal)$/
const MAX_FILES = 20_000

interface FileStamp {
  mtimeMs: number
  size: number
}

export type WorkspaceSnapshot = Map<string, FileStamp>

export interface AttributionCtx {
  roleId: string
  stage: string
  allowed: readonly string[]
  ignoreScopes: readonly string[]
}

export interface WindowAttributionCtx extends AttributionCtx {
  intent: WriteIntent
  cwd: string
}

function readEntries(root: string, rel: string): Dirent[] {
  try {
    return readdirSync(path.join(root, rel), { withFileTypes: true })
  } catch {
    return []
  }
}

function recordFile(root: string, rel: string, name: string, out: WorkspaceSnapshot): boolean {
  const childRel = rel === '' ? name : rel + '/' + name
  try {
    const stat = statSync(path.join(root, childRel))
    out.set(childRel, { mtimeMs: stat.mtimeMs, size: stat.size })
  } catch {
    return true
  }
  return out.size <= MAX_FILES
}

function walk(root: string): WorkspaceSnapshot | undefined {
  const out: WorkspaceSnapshot = new Map()
  const stack: string[] = ['']
  while (stack.length > 0) {
    const rel = stack.pop() ?? ''
    for (const entry of readEntries(root, rel)) {
      const childRel = rel === '' ? entry.name : rel + '/' + entry.name
      if (entry.isDirectory()) {
        if (!EXCLUDED_DIRS.has(entry.name)) stack.push(childRel)
        continue
      }
      if (!entry.isFile() || EXCLUDED_FILE.test(entry.name)) continue
      if (!recordFile(root, rel, entry.name, out)) return undefined
    }
  }
  return out
}

export function snapshotWorkspace(cwd: string | undefined): WorkspaceSnapshot | undefined {
  if (cwd === undefined) return undefined
  try {
    return walk(path.resolve(cwd))
  } catch {
    return undefined
  }
}

export function isInside(parent: string, child: string): boolean {
  const rel = path.relative(parent, child)
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel))
}

export function changedPaths(before: WorkspaceSnapshot, after: WorkspaceSnapshot): string[] {
  const changed: string[] = []
  for (const [file, stamp] of after) {
    const prev = before.get(file)
    if (prev?.mtimeMs !== stamp.mtimeMs || prev.size !== stamp.size) changed.push(file)
  }
  for (const file of before.keys()) if (!after.has(file)) changed.push(file)
  return changed.sort()
}

export function outsideChanged(before: WorkspaceSnapshot, after: WorkspaceSnapshot, ctx: Pick<AttributionCtx, 'allowed' | 'ignoreScopes'>): string[] {
  return changedPaths(before, after).filter(file => !isWriteAllowed(file, ctx.allowed) && !ctx.ignoreScopes.some(scope => matchesScope(file, scope)))
}

export function boundaryMessages(ctx: Pick<AttributionCtx, 'roleId' | 'stage' | 'allowed'>, files: readonly string[]): string[] {
  return files.map(file => boundaryViolationMessage({ roleId: ctx.roleId, stage: ctx.stage, file, allowedScopes: ctx.allowed }))
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&')
}

function globPattern(target: string): string {
  return target.split('*').map(part => part.split('?').map(escapeRegExp).join('.')).join('.*')
}

function relativeTarget(rawTarget: string, cwd: string): string | undefined {
  let target = rawTarget.trim().replace(/^['"]|['"]$/g, '').replace(/\/+$/, '')
  if (target === '') return undefined
  if (path.isAbsolute(target)) {
    const rel = path.relative(cwd, target).split(path.sep).join('/')
    if (rel === '' || rel.startsWith('..')) return undefined
    target = rel
  }
  return target.replace(/^\.\//, '')
}

function matchesTarget(file: string, rawTarget: string, cwd: string): boolean {
  const target = relativeTarget(rawTarget, cwd)
  if (target === undefined) return false
  if (target === '.' || target === '..' || target === '*' || target === './') return true
  if (/[*?]/.test(target)) return new RegExp('^' + globPattern(target) + '$').test(file)
  return file === target || file.startsWith(target + '/')
}

export function targetsAllAllowed(targets: readonly string[], cwd: string, ctx: Pick<AttributionCtx, 'allowed' | 'ignoreScopes'>): boolean {
  return targets.every(raw => {
    const target = relativeTarget(raw, cwd)
    if (target === undefined || target === '.' || target === '..') return false
    const prefix = target.split('*')[0]?.replace(/\/+$/, '') ?? ''
    if (prefix === '' || prefix === '.' || prefix === '..') return false
    return isWriteAllowed(prefix, ctx.allowed) || ctx.ignoreScopes.some(scope => matchesScope(prefix, scope))
  })
}

export function windowViolations(before: WorkspaceSnapshot, after: WorkspaceSnapshot, ctx: WindowAttributionCtx): string[] {
  const files = outsideChanged(before, after, ctx)
  const intent = ctx.intent
  if (intent.kind === 'broad') return boundaryMessages(ctx, files)
  if (intent.kind === 'none') return []
  return boundaryMessages(ctx, files.filter(file => intent.targets.some(target => matchesTarget(file, target, ctx.cwd))))
}
