/** Shared mock GitHub API + run/action harness for remote PR tests. */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Run, RunEvent } from '../src/core/types.ts'
import { appendEvent } from '../src/core/run.ts'
import type { RunActionDeps } from '../src/host/run-actions.ts'
import { initRunDelivery, prepareTaskPullRequests } from '../src/host/pr-delivery.ts'
import { completeDeliveryAfterGate } from '../src/host/pr-merge.ts'
import { codingRun, git, initRepo, markAllDone, put, recorder, setArtifact, taskOf } from './pr-test-helpers.ts'

export const NOW = '2026-12-22T21:00:00.000Z'

export interface MockReview { user: { login: string }; state: string; submitted_at?: string }

export interface MockApiState {
  state: 'open' | 'closed' | 'merged'
  reviews: MockReview[]
  issueComments: { user: { login: string }; body: string; author_association: string }[]
  requests: { method: string; path: string; body?: unknown }[]
  comments: string[]
  closed: number[]
  number: number
}

function mockGet(state: MockApiState, pathText: string): { status: number; body: unknown } | undefined {
  const pr = { number: state.number, html_url: 'https://github.com/acme/app/pull/' + String(state.number), state: state.state, merged: state.state === 'merged' }
  if (pathText.startsWith('/repos/acme/app/pulls?')) return { status: 200, body: [] }
  if (pathText === '/repos/acme/app/pulls/' + String(state.number)) return { status: 200, body: pr }
  if (pathText === '/repos/acme/app/pulls/' + String(state.number) + '/reviews?per_page=100') return { status: 200, body: state.reviews }
  if (pathText === '/repos/acme/app/issues/' + String(state.number) + '/comments?per_page=100') return { status: 200, body: state.issueComments }
  return undefined
}

function mockPost(state: MockApiState, pathText: string): { status: number; body: unknown } | undefined {
  if (pathText === '/repos/acme/app/pulls') return { status: 201, body: { number: state.number, html_url: 'https://github.com/acme/app/pull/' + String(state.number), state: 'open' } }
  if (pathText === '/repos/acme/app/issues/' + String(state.number) + '/comments') return { status: 201, body: {} }
  return undefined
}

function mockPatch(state: MockApiState, pathText: string): { status: number; body: unknown } | undefined {
  if (pathText !== '/repos/acme/app/pulls/' + String(state.number)) return undefined
  state.state = 'closed'
  state.closed.push(state.number)
  return { status: 200, body: { number: state.number, state: 'closed' } }
}

function mockBodyOf(state: MockApiState, method: string, pathText: string): { status: number; body: unknown } {
  const reply = method === 'GET' ? mockGet(state, pathText) : method === 'POST' ? mockPost(state, pathText) : method === 'PATCH' ? mockPatch(state, pathText) : undefined
  return reply ?? { status: 404, body: { message: 'mock route not found' } }
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
  const raw = Buffer.concat(chunks).toString('utf8')
  if (raw === '') return undefined
  try { return JSON.parse(raw) as unknown } catch { return raw }
}

function recordComment(state: MockApiState, method: string, pathText: string, body: unknown): void {
  if (method !== 'POST' || !pathText.endsWith('/comments') || typeof body !== 'object' || body === null) return
  const record = body as Record<string, unknown>
  if (typeof record['body'] === 'string') state.comments.push(record['body'])
}

async function handleMockRequest(state: MockApiState, request: IncomingMessage, response: ServerResponse): Promise<void> {
  const body = await readBody(request)
  const pathText = request.url ?? '/'
  const method = request.method ?? 'GET'
  if (body !== undefined && pathText !== '') state.requests.push({ method, path: pathText, body })
  recordComment(state, method, pathText, body)
  const reply = mockBodyOf(state, method, pathText)
  response.writeHead(reply.status, { 'content-type': 'application/json' })
  response.end(JSON.stringify(reply.body))
}

export async function startMockApi(): Promise<{ url: string; state: MockApiState; close: () => Promise<void> }> {
  const state: MockApiState = { state: 'open', reviews: [], issueComments: [], requests: [], comments: [], closed: [], number: 7 }
  const server = createServer((request: IncomingMessage, response: ServerResponse) => { void handleMockRequest(state, request, response) })
  await new Promise<void>(resolve => { server.listen(0, '127.0.0.1', () => { resolve() }) })
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  return { url: 'http://127.0.0.1:' + String(port), state, close: () => new Promise<void>(resolve => { server.close(() => { resolve() }) }) }
}

export interface Held {
  repo: string
  remote: string
  run: Run
  events: RunEvent[]
  persisted: () => number
}

export async function heldWithRemote(apiUrl: string): Promise<Held> {
  process.env['ORCHESTRATOR_PR_REPO'] = 'acme/app'
  process.env['ORCHESTRATOR_API_BASE'] = apiUrl
  process.env['GITHUB_TOKEN'] = 'test-token'
  const repo = await initRepo()
  const remote = await mkdtemp(path.join(tmpdir(), 'dsh-remote-'))
  await git(remote, ['init', '--bare'])
  await git(repo, ['remote', 'add', 'origin', remote])
  const run = codingRun(repo, true)
  const rec = recorder()
  await initRunDelivery({ run, now: NOW, emit: rec.emit, persist: rec.persist })
  await put(repo, 'server/app.js', 'export function app() { return 42 }\n')
  await prepareTaskPullRequests({ run, task: taskOf(run, 'impl-backend'), now: NOW, emit: rec.emit, persist: rec.persist })
  markAllDone(run)
  setArtifact(run, 'All tasks passed', '# Result\n')
  await completeDeliveryAfterGate({ run, now: NOW, emit: rec.emit, persist: rec.persist })
  const events: RunEvent[] = []
  for (const event of rec.events) events.push(appendEvent(run, event.type, event.message, event.data !== undefined ? { data: event.data } : {}))
  return { repo, remote, run, events, persisted: rec.persisted }
}

export function actionHarness(run: Run): { deps: RunActionDeps; events: RunEvent[]; released: () => number; notified: () => number } {
  const events: RunEvent[] = []
  let released = 0
  let notified = 0
  const deps: RunActionDeps = {
    store: { getRun: (id: string) => (id === run.id ? run : undefined) } as never,
    chatStore: {} as never,
    drivers: new Map(),
    emit: (...args) => {
      const [targetRun, type, message, taskId, data] = args
      const event = appendEvent(targetRun, type, message, { ...(taskId !== undefined ? { taskId } : {}), ...(data !== undefined ? { data } : {}) })
      events.push(event)
      return event
    },
    persist: () => Promise.resolve(),
    releaseRunner: () => { released += 1 },
    blockTask: () => Promise.resolve(),
    syncRevisionStatus: () => Promise.resolve(),
    drive: () => undefined,
    notifyWaiters: () => { notified += 1 },
    setActiveRunId: () => undefined,
    bumpRevision: () => undefined,
  }
  return { deps, events, released: () => released, notified: () => notified }
}

export async function cleanup(held: Held): Promise<void> {
  delete process.env['ORCHESTRATOR_PR_REPO']
  delete process.env['ORCHESTRATOR_API_BASE']
  delete process.env['GITHUB_TOKEN']
  const { rm } = await import('node:fs/promises')
  await rm(held.repo, { recursive: true, force: true })
  await rm(held.remote, { recursive: true, force: true })
}
