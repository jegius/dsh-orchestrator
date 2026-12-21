/** Test helpers for small-PR git integration: temp repos, coding runs, tasks and git inspection. */
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { BUILTIN_PLAYBOOKS } from '../src/core/playbooks-catalog.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import { createRun, expandPlaybook, getPlaybook, heuristicRoute } from '../src/core/index.ts'
import type { Run, Task } from '../src/core/types.ts'

const execFileAsync = promisify(execFile)
const catalog = { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills: [] as never[] }
const LIMITS = { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 }

export async function git(cwd: string, args: readonly string[]): Promise<string> {
  const result = await execFileAsync('git', ['-C', cwd, ...args], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
  return result.stdout
}

export async function initRepo(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-small-pr-'))
  await git(root, ['init'])
  await git(root, ['checkout', '-b', 'main'])
  await git(root, ['config', 'user.email', 'test@example.com'])
  await git(root, ['config', 'user.name', 'Test'])
  await mkdir(path.join(root, 'server'), { recursive: true })
  await mkdir(path.join(root, 'test'), { recursive: true })
  await writeFile(path.join(root, 'README.md'), '# app\n')
  await writeFile(path.join(root, 'server', 'app.js'), 'export function app() { return 1 }\n')
  await writeFile(path.join(root, 'test', 'app.test.js'), '// existing test\n')
  await git(root, ['add', '-A'])
  await git(root, ['commit', '-m', 'initial commit'])
  return root
}

export async function put(root: string, rel: string, content: string): Promise<void> {
  const file = path.join(root, rel)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, content)
}

export async function show(root: string, ref: string, rel: string): Promise<string> {
  return await git(root, ['show', ref + ':' + rel])
}

export function codingRun(cwd: string, humanGate = true): Run {
  const playbook = getPlaybook('coding')
  if (playbook === undefined) throw new Error('missing coding playbook')
  const request = 'Implement a rate limiter for the public API'
  const route = heuristicRoute(request, catalog, { playbookId: 'coding' })
  const run = createRun({ id: 'run-prtest', request, mode: 'live', demo: false, cwd, playbook, routing: route, tasks: expandPlaybook(playbook, route, request), limits: LIMITS })
  run.cwd = cwd
  run.delivery = { humanGate, prs: [] }
  return run
}

export function taskOf(run: Run, key: string): Task {
  const found = run.tasks.find(task => task.key === key)
  if (found === undefined) throw new Error('missing task ' + key)
  return found
}

export function markAllDone(run: Run): void {
  for (const task of run.tasks) task.status = 'done'
}

export function setArtifact(run: Run, summary: string, content: string): void {
  run.artifact = { summary, content }
}

export interface Recorder {
  events: { type: string; message: string; data?: Record<string, unknown> }[]
  emit: (type: string, message: string, data?: Record<string, unknown>) => void
  persisted: () => number
  persist: () => Promise<void>
}

export function recorder(): Recorder {
  const events: { type: string; message: string; data?: Record<string, unknown> }[] = []
  let persisted = 0
  return {
    events,
    emit: (type, message, data) => { events.push({ type, message, ...(data !== undefined ? { data } : {}) }) },
    persisted: () => persisted,
    persist: () => { persisted += 1; return Promise.resolve() },
  }
}
