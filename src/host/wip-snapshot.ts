/** Best-effort git snapshots of the shared working tree before recovery/supersede/retry; never mutates the working tree or real index. */
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import type { Run } from '../core/types.ts'

const exec = promisify(execFile)

export interface WipSnapshot {
  ref: string
  commit: string
}

export interface SnapshotOptions {
  runId: string
  label: string
  now: string
}

export interface SnapshotEmitter {
  emit: (run: Run, ...args: [type: string, message: string, taskId?: string, data?: Record<string, unknown>]) => void
}

function safeName(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'x'
}

function safeBranch(branch: string): string {
  return branch.split('/').map(safeName).join('/')
}

function stamp(now: string): string {
  const date = new Date(now)
  const valid = Number.isNaN(date.getTime()) ? new Date() : date
  return valid.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
}

function isGitRepo(cwd: string | undefined): cwd is string {
  return cwd !== undefined && existsSync(cwd) && existsSync(path.join(cwd, '.git'))
}

async function git(cwd: string, args: readonly string[], env?: Record<string, string>): Promise<string> {
  const { stdout } = await exec('git', ['-C', cwd, ...args], { env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024, timeout: 30_000 })
  return stdout.trim()
}

function identity(): Record<string, string> {
  return {
    GIT_AUTHOR_NAME: process.env['GIT_AUTHOR_NAME'] ?? 'DSH Orchestrator',
    GIT_AUTHOR_EMAIL: process.env['GIT_AUTHOR_EMAIL'] ?? 'orchestrator@local',
    GIT_COMMITTER_NAME: process.env['GIT_COMMITTER_NAME'] ?? 'DSH Orchestrator',
    GIT_COMMITTER_EMAIL: process.env['GIT_COMMITTER_EMAIL'] ?? 'orchestrator@local',
  }
}

/** Snapshot tracked modifications, deletions and untracked files into a git commit reachable from refs/orchestrator/wip/... without touching the working tree or index. */
export async function snapshotWorkingTree(cwd: string | undefined, options: SnapshotOptions): Promise<WipSnapshot | undefined> {
  if (!isGitRepo(cwd)) return undefined
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-wip-'))
  try {
    const head = await git(cwd, ['rev-parse', '--verify', 'HEAD'])
    const env = { GIT_INDEX_FILE: path.join(dir, 'index') }
    await git(cwd, ['read-tree', 'HEAD'], env)
    await git(cwd, ['add', '-A'], env)
    const tree = await git(cwd, ['write-tree'], env)
    const message = 'wip snapshot ' + options.runId + ' ' + options.label + ' @ ' + options.now + '\n\nTracked + untracked working-tree snapshot (ignored files excluded); taken by the orchestrator before a recovery/supersede/retry action.'
    const commit = await git(cwd, ['commit-tree', tree, '-p', head, '-m', message], identity())
    const ref = 'refs/orchestrator/wip/' + safeName(options.runId) + '/' + stamp(options.now) + '-' + safeName(options.label) + '-' + randomUUID().slice(0, 6)
    await git(cwd, ['update-ref', ref, commit])
    return { ref, commit }
  } catch {
    return undefined
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}


async function resolveBranchCommit(cwd: string, candidates: readonly string[]): Promise<string | undefined> {
  const [first, ...rest] = candidates
  if (first === undefined) return undefined
  try {
    return await git(cwd, ['rev-parse', '--verify', first + '^{commit}'])
  } catch {
    return await resolveBranchCommit(cwd, rest)
  }
}

/** Keep a branch reachable under refs/orchestrator/backup/... before deleting it (e.g. stale PR branches after supersede). */
export async function backupBranch(cwd: string | undefined, branch: string, options: SnapshotOptions): Promise<WipSnapshot | undefined> {
  if (!isGitRepo(cwd)) return undefined
  try {
    const commit = await resolveBranchCommit(cwd, [branch, 'origin/' + branch, 'refs/remotes/origin/' + branch])
    if (commit === undefined) return undefined
    const ref = 'refs/orchestrator/backup/' + safeName(options.runId) + '/' + stamp(options.now) + '-' + safeName(options.label) + '/' + safeBranch(branch)
    await git(cwd, ['update-ref', ref, commit])
    return { ref, commit }
  } catch {
    return undefined
  }
}

/** Snapshot before a manual run action (retry/replan/cancel) when blocked work exists; best effort, emits git.wip_snapshot. */
export async function snapshotAction(run: Run, action: string, deps: SnapshotEmitter): Promise<void> {
  if (!['retry_task', 'replan', 'cancel'].includes(action)) return
  if (!run.tasks.some(task => task.status === 'blocked' || task.status === 'changes_requested')) return
  const snapshot = await snapshotWorkingTree(run.cwd, { runId: run.id, label: 'before-' + action, now: new Date().toISOString() })
  if (snapshot !== undefined) deps.emit(run, 'git.wip_snapshot', 'WIP snapshot before ' + action + ': ' + snapshot.commit.slice(0, 8) + ' @ ' + snapshot.ref, undefined, { ...snapshot, action })
}
