/** Collect workspace files (explicit artifacts/PRs, mentioned paths, recent scoped source) for the artifact bundle. */
import type { Dirent } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import type { Run, Task } from '../core/types.ts'
import { isPathInside } from './service-helpers.ts'

const MAX_FILE_BYTES = 300_000
const MAX_COPIED_FILES = 60
const MAX_SCAN_FILES = 160
const COPY_IGNORED = new Set(['.git', 'node_modules', 'dist', 'lib', 'build', 'coverage', 'test-results', 'tmp', '.tmp', '.dsh', 'artifacts', 'logs', 'uploads', 'storage', 'data', '.next', '.nuxt', 'target', 'vendor', '__pycache__', '.venv', 'venv', '.cache', '.idea', '.vscode', 'playwright-report', 'test-artifacts'])
const CODE_EXT = /\.(?:js|mjs|cjs|ts|tsx|jsx|py|rb|go|rs|java|kt|kts|cs|cpp|cc|cxx|c|h|hpp|php|swift|scala|sh|bash|sql)$/i
const MANIFEST_NAMES = new Set(['package.json', 'tsconfig.json', 'jsconfig.json', 'pyproject.toml', 'requirements.txt', 'go.mod', 'cargo.toml', 'pom.xml', 'build.gradle', 'composer.json', 'gemfile', 'makefile', 'dockerfile'])
const CODE_STAGES = new Set(['implementation', 'fix', 'testing', 'regression', 'reproduce'])
const MENTION_RE = /(?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+\.(?:js|mjs|cjs|ts|tsx|jsx|py|rb|go|rs|java|kt|kts|cs|cpp|cc|cxx|c|h|hpp|php|swift|scala|sh|bash|sql|md|json|ya?ml|toml|xml|gradle|properties)/g

type ArtifactLike = NonNullable<Run['artifact']>

function normalizeRel(file: string): string {
  return file.replace(/\\/g, '/').replace(/^\.?\/+/, '').trim()
}

function ignoredPath(file: string): boolean {
  const rel = normalizeRel(file)
  return rel.split('/').some(part => COPY_IGNORED.has(part)) || (rel.startsWith('docs/') && /\.md$/i.test(rel))
}

function isManifest(file: string): boolean {
  const name = normalizeRel(file).split('/').at(-1)?.toLowerCase() ?? ''
  return MANIFEST_NAMES.has(name) || (/\.(?:json|ya?ml|toml|xml|gradle|properties)$/i.test(name) && !/\.(?:lock|map)$/i.test(name))
}

function isCandidate(file: string): boolean {
  return isManifest(file) || CODE_EXT.test(file) || /\.md$/i.test(file)
}

function artifactTexts(artifact: ArtifactLike | undefined): string[] {
  if (artifact === undefined) return []
  const texts: string[] = [artifact.summary, artifact.content ?? '']
  for (const evidence of artifact.evidence ?? []) texts.push(evidence.value, evidence.label)
  return texts
}

function reviewTexts(task: Task): string[] {
  const texts: string[] = []
  for (const review of task.reviews) {
    texts.push(review.summary)
    for (const finding of review.findings) texts.push(finding.title, finding.evidence, finding.requiredFix ?? '')
  }
  return texts
}

/** Files mentioned in artifact/review text (e.g. solution.js in an implementation handoff). */
function mentionedPaths(run: Run): string[] {
  const texts: string[] = []
  const add = (artifact: ArtifactLike | undefined): void => { texts.push(...artifactTexts(artifact)) }
  add(run.artifact)
  for (const task of run.tasks) {
    add(task.artifact)
    texts.push(...reviewTexts(task))
  }
  const found = new Set<string>()
  for (const match of texts.join('\n').matchAll(MENTION_RE)) found.add(normalizeRel(match[0]))
  return [...found].filter(file => isCandidate(file) && !ignoredPath(file))
}

/** Files explicitly listed by artifacts and PRs. */
function explicitPaths(run: Run): string[] {
  const found = new Set<string>()
  const add = (files: readonly string[] | undefined): void => { for (const file of files ?? []) found.add(normalizeRel(file)) }
  add(run.artifact?.files)
  for (const task of run.tasks) add(task.artifact?.files)
  for (const pr of run.delivery?.prs ?? []) add(pr.files.map(file => file.path))
  return [...found]
}

function entryRel(cwd: string, scopeAbs: string, entry: Dirent & { parentPath?: string }): string {
  return normalizeRel(path.relative(cwd, path.join(entry.parentPath ?? scopeAbs, entry.name)))
}

async function scanScope(cwd: string, scope: string, cutoff: number): Promise<string[]> {
  const scopeAbs = path.join(cwd, scope)
  let entries: (Dirent & { parentPath?: string })[]
  try {
    entries = await readdir(scopeAbs, { recursive: true, withFileTypes: true })
  } catch {
    return []
  }
  const candidates = entries.filter(entry => entry.isFile() && (CODE_EXT.test(entry.name) || isManifest(entry.name))).slice(0, MAX_SCAN_FILES)
  const checks = await Promise.all(candidates.map(async entry => {
    const rel = entryRel(cwd, scopeAbs, entry)
    if (ignoredPath(rel)) return undefined
    try {
      const info = await stat(path.join(cwd, rel))
      return info.mtimeMs >= cutoff && info.size <= MAX_FILE_BYTES ? rel : undefined
    } catch {
      return undefined
    }
  }))
  return checks.filter((file): file is string => file !== undefined)
}

async function recentScopeFiles(run: Run, cwd: string): Promise<string[]> {
  const since = Date.parse(run.startedAt ?? run.createdAt)
  const cutoff = Number.isFinite(since) ? since - 120_000 : 0
  const scopes = [...new Set(run.tasks.filter(task => CODE_STAGES.has(task.stage)).flatMap(task => task.writeScopes.map(scope => normalizeRel(scope).replace(/\/+$/, ''))))]
  const valid = scopes.filter(scope => scope !== '' && scope !== '.' && !scope.includes('..') && !scope.split('/').some(part => COPY_IGNORED.has(part)))
  const lists = await Promise.all(valid.map(async scope => await scanScope(cwd, scope, cutoff)))
  return [...new Set(lists.flat())].slice(0, MAX_SCAN_FILES)
}

async function existingFiles(cwd: string, candidates: readonly string[]): Promise<string[]> {
  const unique = [...new Set(candidates.map(normalizeRel))].filter(rel => rel !== '' && !rel.includes('..')).slice(0, MAX_COPIED_FILES * 2)
  const checks = await Promise.all(unique.map(async rel => {
    const abs = path.resolve(cwd, rel)
    if (!isPathInside(cwd, abs)) return undefined
    try {
      const info = await stat(abs)
      return info.isFile() && info.size <= MAX_FILE_BYTES ? rel : undefined
    } catch {
      return undefined
    }
  }))
  return checks.filter((file): file is string => file !== undefined).slice(0, MAX_COPIED_FILES)
}

/** Explicit files/PRs/mentions first; fall back to recent source under code task scopes when no code was listed. */
export async function collectWorkspaceFiles(run: Run): Promise<string[]> {
  const cwd = run.cwd
  if (cwd === undefined) return []
  const explicit = await existingFiles(cwd, [...explicitPaths(run), ...mentionedPaths(run)])
  if (explicit.some(file => CODE_EXT.test(file))) return explicit
  const recent = await recentScopeFiles(run, cwd)
  const seen = new Set(explicit)
  return [...explicit, ...recent.filter(file => !seen.has(file))].slice(0, MAX_COPIED_FILES)
}

