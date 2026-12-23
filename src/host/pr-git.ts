/**
 * Git operations for small pull requests: baseline detection, changed-file collection, PR branch creation
 * (isolated git worktrees) and merging PR branches into the base branch.
 */
import { mkdir, mkdtemp, readFile, realpath, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { SMALL_PR_LIMITS, validatePrFiles, type GitBaseline, type PullRequest, type PullRequestFile } from '../core/delivery.ts'
import { matchesScope } from '../core/write-guard.ts'
import type { Task } from '../core/types.ts'
import { execFileAsync } from './service-helpers.ts'
const EXCLUDED_DIRS: ReadonlySet<string> = new Set(['.git', 'node_modules', 'dist', 'lib', 'build', 'coverage', 'test-results', 'playwright-report', '.next', '.nuxt', 'target', 'vendor', '__pycache__', '.venv', 'venv', '.cache', '.idea', '.vscode', '.dsh', 'data', 'tmp', '.tmp', 'artifacts', '.orchestrator'])
const NON_CODE_PREFIXES: readonly string[] = ['docs/', 'notes/', 'artifacts/', 'test-results/', 'coverage/', 'playwright-report/', '.orchestrator/']
const MAX_GIT_BUFFER = 16 * 1024 * 1024
const locks = new Map<string, Promise<unknown>>()
/** Serialize PR git/state operations per run (parallel backend/frontend tasks share the repo and run state). */
export async function withRunLock<T>(runId: string, operation: () => Promise<T>): Promise<T> {
  const previous = locks.get(runId) ?? Promise.resolve()
  const next = previous.catch(() => undefined).then(operation)
  locks.set(runId, next)
  try {
    return await next
  } finally {
    if (locks.get(runId) === next) locks.delete(runId)
  }
}
interface GitResult {
  ok: boolean
  stdout: string
  stderr: string
}
async function gitRun(cwd: string, args: readonly string[]): Promise<GitResult> {
  try {
    const result = await execFileAsync('git', ['-C', cwd, ...args], { timeout: 60_000, maxBuffer: MAX_GIT_BUFFER, encoding: 'utf8' })
    return { ok: true, stdout: result.stdout ?? '', stderr: result.stderr ?? '' }
  } catch (error) {
    const failure = error as { stdout?: unknown; stderr?: unknown; message?: unknown }
    const stdout = typeof failure.stdout === 'string' ? failure.stdout : ''
    const stderr = typeof failure.stderr === 'string' && failure.stderr !== '' ? failure.stderr : (typeof failure.message === 'string' ? failure.message : 'git failed')
    return { ok: false, stdout, stderr }
  }
}
function gitFailure(args: readonly string[], result: GitResult): Error {
  return new Error('git ' + (args[0] ?? '') + ' failed: ' + result.stderr.trim().replace(/\s+/g, ' ').slice(0, 300))
}
function safeSegment(value: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
  return cleaned === '' ? 'task' : cleaned.slice(0, 40)
}
function isExcludedPath(rel: string): boolean {
  if (rel === '' || rel.startsWith('/') || rel.split('/').includes('..')) return true
  return rel.split('/').some(segment => EXCLUDED_DIRS.has(segment))
}
function isIgnoredDirtyPath(rel: string): boolean {
  return NON_CODE_PREFIXES.some(prefix => rel.startsWith(prefix))
}
function parseDirtyPaths(status: string): string[] {
  return status.split('\n').map(line => line.slice(3).trim().replace(/^"|"$/g, '')).filter(rel => rel !== '' && !isIgnoredDirtyPath(rel))
}
function ineligible(reason: string, root = ''): GitBaseline {
  return { eligible: false, reason, root, baseBranch: '', baseCommit: '' }
}
async function repoRootOf(cwd: string | undefined): Promise<{ root: string; error?: string }> {
  if (cwd === undefined || cwd.trim() === '') return { root: '', error: 'no working directory configured for this run' }
  const realCwd = await realpath(cwd).catch(() => cwd)
  const top = await gitRun(realCwd, ['rev-parse', '--show-toplevel'])
  if (!top.ok) return { root: '', error: 'working directory is not a git repository' }
  const root = await realpath(top.stdout.trim()).catch(() => top.stdout.trim())
  if (root !== realCwd) return { root, error: 'working directory must be the git repository root (' + root + ')' }
  return { root }
}
async function currentBranchOf(root: string): Promise<string | undefined> {
  const out = await gitRun(root, ['symbolic-ref', '--short', 'HEAD'])
  return out.ok && out.stdout.trim() !== '' ? out.stdout.trim() : undefined
}
async function chooseBaseBranch(root: string, current: string): Promise<string> {
  if (current === 'main' || current === 'master') return current
  const main = await gitRun(root, ['show-ref', '--verify', '--quiet', 'refs/heads/main'])
  if (main.ok) return 'main'
  const master = await gitRun(root, ['show-ref', '--verify', '--quiet', 'refs/heads/master'])
  return master.ok ? 'master' : current
}
async function dirtyPathsOf(root: string): Promise<string[] | undefined> {
  const status = await gitRun(root, ['status', '--porcelain', '--untracked-files=all'])
  return status.ok ? parseDirtyPaths(status.stdout) : undefined
}
function dirtyReason(dirty: readonly string[]): string {
  return 'workspace has uncommitted changes outside docs: ' + dirty.slice(0, 5).join(', ') + (dirty.length > 5 ? ' (+' + String(dirty.length - 5) + ' more)' : '')
}
/** Detect whether the run workspace is a clean git repository on main/master (or the base branch). */
export async function captureGitBaseline(cwd: string | undefined): Promise<GitBaseline> {
  const repo = await repoRootOf(cwd)
  if (repo.error !== undefined) return ineligible(repo.error, repo.root)
  const current = await currentBranchOf(repo.root)
  if (current === undefined) return ineligible('detached HEAD; check out main/master first', repo.root)
  const baseBranch = await chooseBaseBranch(repo.root, current)
  if (current !== baseBranch) return ineligible('workspace is on branch ' + current + '; check out base branch ' + baseBranch + ' before a small-PR run', repo.root)
  const dirty = await dirtyPathsOf(repo.root)
  if (dirty === undefined) return ineligible('could not read git status', repo.root)
  if (dirty.length > 0) return ineligible(dirtyReason(dirty), repo.root)
  const base = await gitRun(repo.root, ['rev-parse', '--verify', baseBranch])
  if (!base.ok) return ineligible('could not resolve base branch ' + baseBranch, repo.root)
  return { eligible: true, root: repo.root, baseBranch, baseCommit: base.stdout.trim(), dirty: [] }
}
interface ChangedEntry {
  path: string
  status: 'added' | 'modified' | 'deleted'
}
function inScopes(rel: string, scopes: readonly string[]): boolean {
  return scopes.some(scope => matchesScope(rel, scope))
}
function parseNameStatus(stdout: string): ChangedEntry[] {
  return stdout.split('\n').map(line => line.trim()).filter(line => line !== '').map(line => {
    const parts = line.split(/\s+/)
    const code = parts[0] ?? 'M'
    return { path: parts.slice(1).join(' '), status: code.startsWith('A') ? 'added' : code.startsWith('D') ? 'deleted' : 'modified' }
  })
}
function parseUntracked(stdout: string): ChangedEntry[] {
  return stdout.split('\n').map(line => line.trim()).filter(line => line !== '').map(rel => ({ path: rel, status: 'added' as const }))
}
async function changedEntries(cwd: string, baseCommit: string): Promise<ChangedEntry[]> {
  const diff = await gitRun(cwd, ['diff', '--name-status', '--no-renames', baseCommit])
  if (!diff.ok) throw gitFailure(['diff'], diff)
  const untracked = await gitRun(cwd, ['ls-files', '--others', '--exclude-standard'])
  if (!untracked.ok) throw gitFailure(['ls-files'], untracked)
  return [...parseNameStatus(diff.stdout), ...parseUntracked(untracked.stdout)]
}
function lineCount(content: string): number {
  if (content === '') return 0
  const normalized = content.replace(/\r\n/g, '\n')
  return normalized.split('\n').length - (normalized.endsWith('\n') ? 1 : 0)
}
interface Numstat {
  additions: number
  deletions: number
  binary: boolean
}
async function numstatFor(cwd: string, baseCommit: string, rel: string): Promise<Numstat> {
  const out = await gitRun(cwd, ['diff', '--numstat', '--no-renames', baseCommit, '--', rel])
  const line = out.stdout.split('\n').find(candidate => candidate.trim() !== '') ?? ''
  const parts = line.split('\t')
  if (parts[0] === '-' || parts[1] === '-') return { additions: 0, deletions: 0, binary: true }
  const additions = Number.parseInt(parts[0] ?? '0', 10)
  const deletions = Number.parseInt(parts[1] ?? '0', 10)
  return { additions: Number.isFinite(additions) ? additions : 0, deletions: Number.isFinite(deletions) ? deletions : 0, binary: false }
}
async function deletedRecord(cwd: string, baseline: GitBaseline, rel: string): Promise<{ file: PullRequestFile }> {
  const base = await gitRun(cwd, ['show', baseline.baseCommit + ':' + rel])
  const binary = base.ok && base.stdout.includes('\u0000')
  const lines = base.ok && !binary ? lineCount(base.stdout) : 0
  return { file: { path: rel, status: 'deleted', additions: 0, deletions: lines, changedLines: lines, totalLines: 0, ...(binary ? { binary: true } : {}) } }
}
async function presentRecord(input: { cwd: string; baseline: GitBaseline; entry: ChangedEntry; content: string; binary: boolean }): Promise<{ file: PullRequestFile; content?: Buffer }> {
  const { cwd, baseline, entry, content, binary } = input
  const buffer = Buffer.from(content)
  const totalLines = lineCount(content)
  if (binary) return { file: { path: entry.path, status: entry.status, additions: 0, deletions: 0, changedLines: 0, totalLines: 0, binary: true }, content: buffer }
  if (entry.status === 'added') return { file: { path: entry.path, status: 'added', additions: totalLines, deletions: 0, changedLines: totalLines, totalLines }, content: buffer }
  const stat = await numstatFor(cwd, baseline.baseCommit, entry.path)
  if (stat.binary) return { file: { path: entry.path, status: entry.status, additions: 0, deletions: 0, changedLines: 0, totalLines, binary: true }, content: buffer }
  return { file: { path: entry.path, status: entry.status, additions: stat.additions, deletions: stat.deletions, changedLines: stat.additions + stat.deletions, totalLines }, content: buffer }
}
async function recordFor(cwd: string, baseline: GitBaseline, entry: ChangedEntry): Promise<{ file: PullRequestFile; content?: Buffer }> {
  if (entry.status === 'deleted') return await deletedRecord(cwd, baseline, entry.path)
  const raw = await readFile(path.join(baseline.root, entry.path))
  return await presentRecord({ cwd, baseline, entry, content: raw.toString('utf8'), binary: raw.includes(0) })
}
export interface CollectedChanges {
  files: PullRequestFile[]
  contents: Map<string, Buffer | undefined>
}
/** Collect changed files inside the task write scopes (tracked diff vs base + untracked), with PR-size metadata. */
export async function collectTaskChanges(input: { cwd: string; baseline: GitBaseline; scopes: readonly string[] }): Promise<CollectedChanges> {
  const { cwd, baseline, scopes } = input
  const merged = new Map<string, ChangedEntry>()
  for (const entry of await changedEntries(cwd, baseline.baseCommit)) {
    if (!isExcludedPath(entry.path) && inScopes(entry.path, scopes)) merged.set(entry.path, entry)
  }
  const entries = [...merged.values()].sort((a, b) => a.path.localeCompare(b.path))
  const records = await Promise.all(entries.map(async entry => ({ entry, record: await recordFor(cwd, baseline, entry) })))
  const contents = new Map<string, Buffer | undefined>()
  for (const item of records) contents.set(item.entry.path, item.record.content)
  return { files: records.map(item => item.record.file), contents }
}
export interface CreatedBranch {
  branch: string
  commit: string
  diff: string
  title: string
}
async function materializeFiles(worktree: string, files: readonly PullRequestFile[], contents: ReadonlyMap<string, Buffer | undefined>): Promise<string[]> {
  const root = path.resolve(worktree)
  await Promise.all(files.map(async file => {
    const target = path.resolve(root, file.path)
    if (!target.startsWith(root + path.sep)) throw new Error('unsafe PR path: ' + file.path)
    if (file.status === 'deleted') { await unlink(target).catch(() => undefined); return }
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, contents.get(file.path) ?? Buffer.from(''))
  }))
  return files.map(file => file.path)
}
async function commitWorktree(worktree: string, title: string, taskKey: string, paths: readonly string[]): Promise<string> {
  const stage = await gitRun(worktree, ['add', '-A', '-f', '--', ...paths])
  if (!stage.ok) throw gitFailure(['add'], stage)
  const commit = await gitRun(worktree, ['commit', '-m', title + ' [' + taskKey + ']', '--no-gpg-sign'])
  if (!commit.ok) throw gitFailure(['commit'], commit)
  const head = await gitRun(worktree, ['rev-parse', 'HEAD'])
  return head.stdout.trim()
}
/** Create a branch from the base commit containing exactly the given files, inside an isolated worktree. */
export async function createPrBranch(input: { cwd: string; baseline: GitBaseline; runId: string; task: Task; part: number; parts: number; files: readonly PullRequestFile[]; contents: ReadonlyMap<string, Buffer | undefined> }): Promise<CreatedBranch> {
  const { cwd, baseline, runId, task, part, parts, files, contents } = input
  const title = 'small PR: ' + task.title + (parts > 1 ? ' (part ' + String(part) + '/' + String(parts) + ')' : '')
  const branch = 'orchestrator/' + safeSegment(runId.replace(/^run-/, '')) + '/' + safeSegment(task.key) + '-p' + String(part)
  const tmp = await mkdtemp(path.join(tmpdir(), 'dsh-pr-'))
  try {
    const add = await gitRun(cwd, ['worktree', 'add', '--detach', tmp, baseline.baseCommit])
    if (!add.ok) throw gitFailure(['worktree'], add)
    const paths = await materializeFiles(tmp, files, contents)
    const sha = await commitWorktree(tmp, title, task.key, paths)
    const point = await gitRun(cwd, ['branch', '-f', branch, sha])
    if (!point.ok) throw gitFailure(['branch'], point)
    const diff = await gitRun(cwd, ['diff', '--no-color', '--no-ext-diff', baseline.baseCommit, sha, '--', ...paths])
    if (!diff.ok) throw gitFailure(['diff'], diff)
    return { branch, commit: sha, diff: diff.stdout, title }
  } finally {
    const removed = await gitRun(cwd, ['worktree', 'remove', '--force', tmp])
    if (!removed.ok) await rm(tmp, { recursive: true, force: true }).catch(() => undefined)
  }
}
export async function deletePrBranches(cwd: string, branches: readonly string[]): Promise<void> {
  await Promise.all(branches.map(branch => gitRun(cwd, ['branch', '-D', '--', branch])))
}
async function resetPathsToBase(cwd: string, baseCommit: string, paths: readonly string[]): Promise<void> {
  const checks = await Promise.all(paths.map(async rel => { const found = await gitRun(cwd, ['cat-file', '-e', baseCommit + ':' + rel]); return { rel, inBase: found.ok } }))
  const inBase = checks.filter(item => item.inBase).map(item => item.rel)
  const absent = checks.filter(item => !item.inBase).map(item => item.rel)
  if (inBase.length > 0) await gitRun(cwd, ['checkout', baseCommit, '--', ...inBase])
  if (absent.length > 0) {
    await gitRun(cwd, ['rm', '--cached', '--ignore-unmatch', '--', ...absent])
    await Promise.all(absent.map(async rel => { await unlink(path.join(cwd, rel)).catch(() => undefined) }))
  }
}
export interface MergeFailure {
  branch: string
  error: string
}
interface MergeOutcome {
  merged: { branch: string; mergeCommit: string }[]
  failed?: MergeFailure
}
async function mergeSequential(cwd: string, prs: readonly PullRequest[], merged: readonly { branch: string; mergeCommit: string }[]): Promise<MergeOutcome> {
  const pr = prs[0]
  if (pr === undefined) return { merged: [...merged] }
  const merge = await gitRun(cwd, ['merge', '--no-ff', '--no-edit', '-m', 'Merge ' + pr.id + ': ' + pr.title, pr.branch])
  if (!merge.ok) {
    await gitRun(cwd, ['merge', '--abort'])
    return { merged: [...merged], failed: { branch: pr.branch, error: merge.stderr.trim().replace(/\s+/g, ' ').slice(0, 300) || 'merge failed' } }
  }
  const head = await gitRun(cwd, ['rev-parse', 'HEAD'])
  return await mergeSequential(cwd, prs.slice(1), [...merged, { branch: pr.branch, mergeCommit: head.stdout.trim() }])
}
/** Reset PR file paths to base, then merge each PR branch into the base branch in order. */
export async function mergePrBranches(input: { cwd: string; baseBranch: string; baseCommit: string; prs: readonly PullRequest[] }): Promise<MergeOutcome> {
  const { cwd, baseBranch, baseCommit, prs } = input
  const current = await gitRun(cwd, ['symbolic-ref', '--short', 'HEAD'])
  const currentName = current.ok ? current.stdout.trim() : ''
  if (currentName !== baseBranch) return { merged: [], failed: { branch: baseBranch, error: 'workspace is on ' + (currentName || 'detached HEAD') + '; expected base branch ' + baseBranch } }
  const paths = [...new Set(prs.flatMap(pr => pr.files.map(file => file.path)))]
  await resetPathsToBase(cwd, baseCommit, paths)
  return await mergeSequential(cwd, prs, [])
}
/** Validate the collected files; returns actionable errors for oversized/unsupported PRs. */
export function validateCollectedFiles(files: readonly PullRequestFile[]): string[] {
  const errors: string[] = []
  for (const file of files) {
    if (file.changedLines > SMALL_PR_LIMITS.maxChangedLinesPerFile) errors.push(file.path + ': ' + String(file.changedLines) + ' changed lines exceeds ' + String(SMALL_PR_LIMITS.maxChangedLinesPerFile) + ' per file; split/refactor it into smaller files or smaller changes.')
    if (file.binary === true) errors.push(file.path + ': binary files are not reviewable as a small PR; split or avoid binary changes.')
  }
  return errors
}
/** PR validation for already-chunked parts (kept for callers that build PR records directly). */
export function validatePrChunks(chunks: readonly (readonly PullRequestFile[])[]): string[] {
  return chunks.flatMap(chunk => validatePrFiles(chunk))
}
