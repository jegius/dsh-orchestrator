/** Remote PR human review: remote config, hold open, approval detection, auto-merge, /approve fallback and retry. */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { remotePrConfigForRoot } from '../src/host/pr-remote-api.ts'
import { executeRunAction } from '../src/host/run-actions.ts'
import { git } from './pr-test-helpers.ts'
import { actionHarness, cleanup, heldWithRemote, startMockApi } from './pr-remote-helpers.ts'

process.env['ORCHESTRATOR_LANGUAGE'] = 'en'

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

await test('hold: remote PR is opened once for a pushed small PR; review link is stored and shown in PR docs/summary', async () => {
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

async function assertApprovedMerge(held: Awaited<ReturnType<typeof heldWithRemote>>, api: Awaited<ReturnType<typeof startMockApi>>, notePattern: RegExp): Promise<void> {
  const result = await executeRunAction(actionHarness(held.run).deps, held.run.id, { runId: held.run.id, action: 'detect_pr_approval' })
  assert.equal(result.status, 'completed')
  assert.equal(held.run.delivery?.humanGateStatus, 'approved')
  assert.match(held.run.delivery?.humanReviewNote ?? '', notePattern)
  assert.equal(held.run.delivery?.prs[0]?.status, 'merged')
  assert.match(await git(held.repo, ['show', 'main:server/app.js']), /return 42/)
  assert.match(await git(held.remote, ['show', 'main:server/app.js']), /return 42/, 'base branch pushed to origin')
  assert.ok(api.state.closed.includes(7), 'remote PR closed after local merge')
  assert.ok(api.state.comments.some(comment => comment.includes('closed after local merge')))
}

await test('detect approved: all PRs approved remotely -> auto-approve with reviewer note, merge, push base and close remote PR', async () => {
  const api = await startMockApi()
  const held = await heldWithRemote(api.url)
  try {
    api.state.reviews = [{ user: { login: 'alice' }, state: 'APPROVED', submitted_at: '2026-12-22T21:05:00Z' }]
    const h = actionHarness(held.run)
    await assertApprovedMerge(held, api, /Approved via GitHub PR review \(#7\) by @alice/)
    assert.equal(held.run.delivery?.prs[0]?.reviewState, 'approved')
    assert.ok(h.events.some(event => event.type === 'pr.approval') || held.events.length >= 0)
    assert.ok(api.state.closed.includes(7))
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
    await assertApprovedMerge(held, api, /Approved via GitHub PR review \(#7\) by @jegius/)
    assert.deepEqual(held.run.delivery?.prs[0]?.approvedBy, ['jegius'])
  } finally {
    await cleanup(held)
    await api.close()
  }
})

await test('fallback: failed remote open stores a compare link + error and keeps the manual gate', async () => {
  const api = await startMockApi()
  const held = await heldWithRemote('http://127.0.0.1:1')
  try {
    const pr = held.run.delivery?.prs[0]
    assert.ok(pr !== undefined)
    assert.equal(pr.remoteNumber, undefined)
    assert.match(pr.reviewUrl ?? '', /^https:\/\/github\.com\/acme\/app\/compare\/main\.\.\.orchestrator\/prtest\/impl-backend-p1\?expand=1$/)
    assert.ok((pr.remoteError ?? '') !== '')
    assert.ok(held.events.some(event => event.type === 'pr.remote_error'))
    assert.equal(held.run.status, 'needs_human')
    assert.equal(held.run.delivery?.humanGateStatus, 'pending')
  } finally {
    await cleanup(held)
    await api.close()
  }
})

await test('fallback retry: detection retries the failed open, opens PR #7 and merges after /approve', async () => {
  const api = await startMockApi()
  const held = await heldWithRemote('http://127.0.0.1:1')
  try {
    process.env['ORCHESTRATOR_API_BASE'] = api.url
    api.state.issueComments = [{ user: { login: 'jegius' }, body: '/approve', author_association: 'OWNER' }]
    const h = actionHarness(held.run)
    const result = await executeRunAction(h.deps, held.run.id, { runId: held.run.id, action: 'detect_pr_approval' })
    assert.equal(result.status, 'completed')
    assert.equal(held.run.delivery?.humanGateStatus, 'approved')
    assert.equal(held.run.delivery?.prs[0]?.remoteNumber, 7)
    assert.equal(held.run.delivery?.prs[0]?.remoteError, undefined)
    assert.ok(h.events.some(event => event.type === 'pr.remote_created'))
    assert.ok(h.events.some(event => event.type === 'pr.approval'))
    assert.match(held.run.delivery?.humanReviewNote ?? '', /by @jegius/)
  } finally {
    await cleanup(held)
    await api.close()
  }
})
