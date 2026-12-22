/** Remote PR human review: GitHub/GitVerse config, remote PR open/idempotency, approval detection, auto-merge and close. */
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import type { Run, RunEvent } from '../src/core/types.ts'
import { appendEvent } from '../src/core/run.ts'
import { remotePrConfigForRoot } from '../src/host/pr-remote-api.ts'
import { executeRunAction, type RunActionDeps } from '../src/host/run-actions.ts'
import { initRunDelivery, prepareTaskPullRequests } from '../src/host/pr-delivery.ts'
import { completeDeliveryAfterGate } from '../src/host/pr-merge.ts'
import { codingRun, git, initRepo, markAllDone, put, recorder, setArtifact, taskOf } from './pr-test-helpers.ts'

process.env['ORCHESTRATOR_LANGUAGE'] = 'en'
const NOW = '2026-12-22T21:00:00.000Z'

interface MockReview { user: { login: string }; state: string; submitted_at?: string }

interface MockApiState {
  state: 'open' | 'closed' | 'merged'
  reviews: MockReview[]
  requests: { method: string; path: string; body?: unknown }[]
  issueComments: { user: { login: string }; body: string; author_association: string }[]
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

async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
  const raw = Buffer.concat(chunks).toString('utf8')
  if (raw === '') return undefined
  try { return JSON.parse(raw) as unknown } catch { return raw }
}

async function startMockApi(): Promise<{ url: string; state: MockApiState; close: () => Promise<void> }> {
  const state: MockApiState = { state: 'open', reviews: [], issueComments: [], requests: [], comments: [], closed: [], number: 7 }
  const server = createServer((request: IncomingMessage, response: ServerResponse) => { void handleMockRequest(state, request, response) })
  await new Promise<void>(resolve => { server.listen(0, '127.0.0.1', () => { resolve() }) })
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  return { url: 'http://127.0.0.1:' + String(port), state, close: () => new Promise<void>(resolve => { server.close(() => { resolve() }) }) }
}

interface Held {
  repo: string
  remote: string
  run: Run
  events: RunEvent[]
  persisted: () => number
}

async function heldWithRemote(apiUrl: string): Promise<Held> {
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

function actionHarness(run: Run): { deps: RunActionDeps; events: RunEvent[]; released: () => number; notified: () => number } {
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

async function cleanup(held: Held): Promise<void> {
  delete process.env['ORCHESTRATOR_PR_REPO']
  delete process.env['ORCHESTRATOR_API_BASE']
  delete process.env['GITHUB_TOKEN']
  await rm(held.repo, { recursive: true, force: true })
  await rm(held.remote, { recursive: true, force: true })
}

await test('remote config: env override + token, gh token fallback, missing token error; local origin is unsupported', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-remote-cfg-'))
  try {
    await git(dir, ['init'])
    await git(dir, ['remote', 'add', 'origin', 'https://github.com/acme/app.git'])
    const viaEnv = await remotePrConfigForRoot(dir, { env: { GITHUB_TOKEN: 't', ORCHESTRATOR_API_BASE: 'http://127.0.0.1:1' }, ghToken: () => Promise.resolve(undefined) })
    assert.equal(viaEnv.config?.repo.fullName, 'acme/app')
    assert.equal(viaEnv.config?.apiBase, 'http://127.0.0.1:1')
    const viaGh = await remotePrConfigForRoot(dir, { env: {}, ghToken: () => Promise.resolve('gh-token') })
    assert.equal(viaGh.config?.token, 'gh-token')
    const missing = await remotePrConfigForRoot(dir, { env: {}, ghToken: () => Promise.resolve(undefined) })
    assert.equal(missing.config, undefined)
    assert.match(missing.error ?? '', /no GitHub token/)
    await git(dir, ['remote', 'set-url', 'origin', '/tmp/local-remote.git'])
    const local = await remotePrConfigForRoot(dir, { env: { GITHUB_TOKEN: 't' }, ghToken: () => Promise.resolve(undefined) })
    assert.equal(local.config, undefined)
    assert.match(local.error ?? '', /not GitHub\/GitVerse/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

await test('hold: remote PR is opened once for a pushed small PR; review link is stored and shown in PR docs', async () => {
  const api = await startMockApi()
  const held = await heldWithRemote(api.url)
  try {
    assert.equal(held.run.status, 'needs_human')
    const pr = held.run.delivery?.prs[0]
    assert.ok(pr !== undefined)
    assert.equal(pr.remoteNumber, 7)
    assert.equal(pr.reviewUrl, 'https://github.com/acme/app/pull/7')
    assert.equal(pr.reviewState, 'pending')
    assert.equal(pr.remoteProvider, 'github')
    assert.match(String(held.run.artifact?.content), /PR: https:\/\/github\.com\/acme\/app\/pull\/7/)
    assert.ok(held.events.some(event => event.type === 'pr.remote_created'))
    const create = api.state.requests.find(request => request.method === 'POST' && request.path === '/repos/acme/app/pulls')
    assert.ok(create !== undefined)
    assert.match(JSON.stringify(create.body), /Add orders export endpoint|impl-backend/)
    assert.equal(api.state.state, 'open')
  } finally {
    await cleanup(held)
    await api.close()
  }
})

await test('detect pending: no approvals -> run stays needs_human, PR stays pending and check time is recorded', async () => {
  const api = await startMockApi()
  const held = await heldWithRemote(api.url)
  try {
    const h = actionHarness(held.run)
    const result = await executeRunAction(h.deps, held.run.id, { runId: held.run.id, action: 'detect_pr_approval' })
    assert.equal(result.status, 'needs_human')
    assert.equal(held.run.delivery?.humanGateStatus, 'pending')
    assert.equal(held.run.delivery?.prs[0]?.reviewState, 'pending')
    assert.ok(held.run.delivery?.prs[0]?.approvalCheckedAt !== undefined)
    assert.equal(held.run.delivery?.prs[0]?.status, 'ready_for_merge')
    assert.equal(h.events.some(event => event.type === 'run.human_gate_approved'), false)
  } finally {
    await cleanup(held)
    await api.close()
  }
})

await test('detect approved: all PRs approved remotely -> auto-approve with reviewer note, merge, push base and close remote PR', async () => {
  const api = await startMockApi()
  const held = await heldWithRemote(api.url)
  try {
    api.state.reviews = [{ user: { login: 'alice' }, state: 'APPROVED', submitted_at: '2026-12-22T21:05:00Z' }]
    const h = actionHarness(held.run)
    const result = await executeRunAction(h.deps, held.run.id, { runId: held.run.id, action: 'detect_pr_approval' })
    assert.equal(result.status, 'completed')
    assert.equal(held.run.delivery?.humanGateStatus, 'approved')
    assert.match(held.run.delivery?.humanReviewNote ?? '', /Approved via GitHub PR review \(#7\) by @alice/)
    assert.equal(held.run.delivery?.prs[0]?.status, 'merged')
    assert.equal(held.run.delivery?.prs[0]?.reviewState, 'approved')
    assert.match(await git(held.repo, ['show', 'main:server/app.js']), /return 42/)
    assert.match(await git(held.remote, ['show', 'main:server/app.js']), /return 42/, 'base branch pushed to origin')
    assert.ok(api.state.closed.includes(7), 'remote PR closed after local merge')
    assert.ok(api.state.comments.some(comment => comment.includes('closed after local merge')))
    assert.ok(h.events.some(event => event.type === 'pr.approval'))
    assert.ok(h.events.some(event => event.type === 'run.human_gate_approved'))
    assert.ok(h.events.some(event => event.type === 'pr.merged'))
    assert.ok(h.events.some(event => event.type === 'run.completed'))
    assert.equal(h.released(), 1)
    assert.equal(h.notified(), 1)
  } finally {
    await cleanup(held)
    await api.close()
  }
})

await test('detect changes_requested: blocks auto-merge; later approval by the same reviewer completes the gate', async () => {
  const api = await startMockApi()
  const held = await heldWithRemote(api.url)
  try {
    api.state.reviews = [{ user: { login: 'bob' }, state: 'CHANGES_REQUESTED', submitted_at: '2026-12-22T21:05:00Z' }]
    const h = actionHarness(held.run)
    await executeRunAction(h.deps, held.run.id, { runId: held.run.id, action: 'detect_pr_approval' })
    assert.equal(held.run.status, 'needs_human')
    assert.equal(held.run.delivery?.prs[0]?.reviewState, 'changes_requested')
    assert.equal(held.run.delivery?.humanGateStatus, 'pending')
    assert.equal(held.run.delivery?.prs[0]?.status, 'ready_for_merge')
    assert.ok(h.events.some(event => event.type === 'pr.approval'))
    api.state.reviews = [{ user: { login: 'bob' }, state: 'CHANGES_REQUESTED', submitted_at: '2026-12-22T21:05:00Z' }, { user: { login: 'bob' }, state: 'APPROVED', submitted_at: '2026-12-22T21:06:00Z' }]
    const result = await executeRunAction(h.deps, held.run.id, { runId: held.run.id, action: 'detect_pr_approval' })
    assert.equal(result.status, 'completed')
    assert.match(held.run.delivery?.humanReviewNote ?? '', /by @bob/)
  } finally {
    await cleanup(held)
    await api.close()
  }
})

await test('detect /approve comment: owner comment approves an own PR when a review approval is impossible', async () => {
  const api = await startMockApi()
  const held = await heldWithRemote(api.url)
  try {
    api.state.issueComments = [{ user: { login: 'jegius' }, body: '/approve', author_association: 'OWNER' }]
    const h = actionHarness(held.run)
    const result = await executeRunAction(h.deps, held.run.id, { runId: held.run.id, action: 'detect_pr_approval' })
    assert.equal(result.status, 'completed')
    assert.equal(held.run.delivery?.humanGateStatus, 'approved')
    assert.match(held.run.delivery?.humanReviewNote ?? '', /Approved via GitHub PR review \(#7\) by @jegius/)
    assert.deepEqual(held.run.delivery?.prs[0]?.approvedBy, ['jegius'])
    assert.equal(held.run.delivery?.prs[0]?.status, 'merged')
    assert.ok(h.events.some(event => event.type === 'run.human_gate_approved'))
  } finally {
    await cleanup(held)
    await api.close()
  }
})
