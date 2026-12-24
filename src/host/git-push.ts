/** Host-owned git commit+push for task changes, PR branches and the base branch (never pushes from agent prompts). */
import { execFileAsync } from './service-helpers.ts'

const MAX_BUFFER = 8 * 1024 * 1024
const GIT_TIMEOUT_MS = 60_000

export interface GitCommandResult {
  ok: boolean
  stdout: string
  stderr: string
}

export interface GitRepoInfo {
  root?: string
  error?: string
}

export interface GitPushOutcome {
  /** True when an origin remote is configured. */
  remote: boolean
  /** True when the push succeeded (or was skipped because there is no remote). */
  pushed: boolean
  /** Set when there was nothing to push or no remote is configured. */
  skipped?: 'no-remote' | 'no-changes'
  branch?: string
  commit?: string
  error?: string
}

async function runGit(cwd: string, args: readonly string[]): Promise<GitCommandResult> {
  try {
    const result = await execFileAsync('git', ['-C', cwd, ...args], { timeout: GIT_TIMEOUT_MS, maxBuffer: MAX_BUFFER, encoding: 'utf8' })
    return { ok: true, stdout: result.stdout ?? '', stderr: result.stderr ?? '' }
  } catch (error) {
    const failure = error as { stdout?: unknown; stderr?: unknown; message?: unknown }
    return {
      ok: false,
      stdout: typeof failure.stdout === 'string' ? failure.stdout : '',
      stderr: typeof failure.stderr === 'string' && failure.stderr !== '' ? failure.stderr : (typeof failure.message === 'string' ? failure.message : 'git failed'),
    }
  }
}

function cleanError(result: GitCommandResult): string {
  return result.stderr.trim().replace(/\s+/g, ' ').slice(0, 300) || 'git failed'
}

/** Resolve the git repository root for a workspace, or an error when it is not a git repository. */
export async function gitRepoInfo(cwd: string | undefined): Promise<GitRepoInfo> {
  if (cwd === undefined || cwd.trim() === '') return { error: 'no working directory' }
  const top = await runGit(cwd, ['rev-parse', '--show-toplevel'])
  if (!top.ok) return { error: 'workspace is not a git repository' }
  return { root: top.stdout.trim() }
}


/** Initialize a fresh git repository at cwd for an explicit create-repository request (main branch when supported). */
export async function initGitRepository(cwd: string): Promise<GitCommandResult> {
  if (cwd.trim() === '') return { ok: false, stdout: '', stderr: 'no working directory' }
  const main = await runGit(cwd, ['init', '-b', 'main'])
  return main.ok ? main : await runGit(cwd, ['init'])
}

export async function originUrl(root: string): Promise<string | undefined> {
  const result = await runGit(root, ['remote', 'get-url', 'origin'])
  const url = result.ok ? result.stdout.trim() : ''
  return url === '' ? undefined : url
}

export async function currentBranch(root: string): Promise<string | undefined> {
  const result = await runGit(root, ['symbolic-ref', '--short', 'HEAD'])
  const branch = result.ok ? result.stdout.trim() : ''
  return branch === '' ? undefined : branch
}

/** Push one branch to origin; no remote -> skipped (no-remote), failure -> error. */
export async function pushBranchToOrigin(root: string, branch: string, options?: { force?: boolean }): Promise<GitPushOutcome> {
  const remote = await originUrl(root)
  if (remote === undefined) return { remote: false, pushed: false, skipped: 'no-remote', branch }
  const args = options?.force === true ? ['push', '--force', 'origin', branch] : ['push', 'origin', branch]
  const result = await runGit(root, args)
  return result.ok ? { remote: true, pushed: true, branch } : { remote: true, pushed: false, branch, error: cleanError(result) }
}

function changedScopedPaths(statusOutput: string, scopes: readonly string[]): string[] {
  const paths: string[] = []
  for (const line of statusOutput.split('\n')) {
    if (line.trim() === '') continue
    const raw = line.slice(3).trim().replace(/^"|"$/g, '')
    const rel = raw.includes(' -> ') ? (raw.split(' -> ').pop() ?? raw) : raw
    if (rel !== '' && scopes.some(scope => rel === scope.replace(/\/$/, '') || rel.startsWith(scope.endsWith('/') ? scope : scope + '/'))) paths.push(rel)
  }
  return [...new Set(paths)]
}

export interface ScopedCommit {
  changed: string[]
  commit?: string
  branch?: string
  error?: string
}

function stagedDeletionPaths(statusOutput: string): Set<string> {
  const out = new Set<string>()
  for (const line of statusOutput.split('\n')) {
    if (!line.startsWith('D  ')) continue
    const raw = line.slice(3).trim().replace(/^"|"$/g, '')
    if (raw !== '') out.add(raw)
  }
  return out
}

/** Stage and commit only files inside the task scopes (never other agents' dirty files). */
export async function commitScopedChanges(root: string, scopes: readonly string[], message: string): Promise<ScopedCommit> {
  if (scopes.length === 0) return { changed: [] }
  const status = await runGit(root, ['status', '--porcelain', '--untracked-files=all', '--', ...scopes])
  if (!status.ok) return { changed: [], error: cleanError(status) }
  const changed = changedScopedPaths(status.stdout, scopes)
  if (changed.length === 0) return { changed: [], ...(await branchAndHead(root)) }
  const stagedDeletions = stagedDeletionPaths(status.stdout)
  const toAdd = changed.filter(path => !stagedDeletions.has(path))
  if (toAdd.length > 0) {
    const add = await runGit(root, ['add', '-A', '-f', '--', ...toAdd])
    if (!add.ok) return { changed, error: cleanError(add) }
  }
  const commit = await runGit(root, ['commit', '-m', message, '--no-gpg-sign', '--', ...changed])
  if (!commit.ok) return { changed, error: cleanError(commit) }
  return { changed, ...(await branchAndHead(root)) }
}

async function branchAndHead(root: string): Promise<{ branch?: string; commit?: string }> {
  const branch = await currentBranch(root)
  const head = await runGit(root, ['rev-parse', 'HEAD'])
  return { ...(branch !== undefined ? { branch } : {}), ...(head.ok && head.stdout.trim() !== '' ? { commit: head.stdout.trim() } : {}) }
}

export interface ScopedPushOutcome extends GitPushOutcome {
  changed: string[]
  commit?: string
}

/** Commit task-scope changes on the current branch and push the branch to origin (if configured). */
export async function deliverScopedChanges(root: string, scopes: readonly string[], message: string): Promise<ScopedPushOutcome> {
  const remote = await originUrl(root)
  const committed = await commitScopedChanges(root, scopes, message)
  if (committed.error !== undefined) return { remote: remote !== undefined, pushed: false, changed: committed.changed, ...(committed.branch !== undefined ? { branch: committed.branch } : {}), error: committed.error }
  const branch = committed.branch ?? await currentBranch(root)
  if (branch === undefined) return { remote: remote !== undefined, pushed: false, changed: committed.changed, error: 'detached HEAD; no branch to push' }
  const base: ScopedPushOutcome = { remote: remote !== undefined, pushed: false, changed: committed.changed, branch, ...(committed.commit !== undefined ? { commit: committed.commit } : {}) }
  if (committed.changed.length === 0) return { ...base, skipped: 'no-changes' }
  if (remote === undefined) return { ...base, skipped: 'no-remote' }
  const push = await pushBranchToOrigin(root, branch)
  if (!push.pushed) return { ...base, error: push.error ?? 'git push failed' }
  return { ...base, pushed: true }
}

/** Best-effort delete of run-owned remote branches (superseded PRs); errors are ignored. */
export async function deleteRemoteBranches(root: string, branches: readonly string[]): Promise<void> {
  if (branches.length === 0) return
  if ((await originUrl(root)) === undefined) return
  await Promise.all(branches.map(async branch => { await runGit(root, ['push', 'origin', '--delete', branch]) }))
}
