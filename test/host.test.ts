import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import {
  API_ROUTES,
  BUILTIN_PLAYBOOKS,
  BUILTIN_ROLES,
  DEFAULT_DEMO_REQUEST,
  beginTask,
  buildReviewFromPayload,
  createRun,
  expandPlaybook,
  findRunnableTasks,
  getPlaybook,
  heuristicRoute,
  promoteReadyTasks,
  routeFromJev,
  recordFinalReview,
  recordReview,
  submitArtifact,
} from '../src/core/index.ts'
import type { ReviewLimits, SkillRecord } from '../src/core/index.ts'
import { SKILL_REVIEW_ROUTES } from '../src/core/skill-review.ts'
import { ROLE_DESIGN_ROUTES } from '../src/core/role-design.ts'
import { TOOL_PR_ROUTES } from '../src/core/tool-pr.ts'
import { DemoAdapter } from '../src/host/runner.ts'
import { JevClient } from '../src/host/jev-client.ts'
import { modelCandidates } from '../src/host/runner-dsh.ts'
import { StateStore } from '../src/host/store.ts'
import { createRoutes } from '../src/host/routes.ts'
import type { OrchestratorService } from '../src/host/service.ts'
import { loadBuiltinSkills } from '../src/host/skills.ts'
const root = resolve(import.meta.dirname, '..')
const skills: SkillRecord[] = await loadBuiltinSkills(resolve(root, 'skills'))
const catalog = { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills }
const LIMITS: ReviewLimits = { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 30_000, taskTimeoutMs: 60_000 }
async function tempDir(prefix: string): Promise<string> {
  return await mkdtemp(join(tmpdir(), prefix))
}
test('store: built-in skills, role/settings updates, user skills, run persistence and active run restore', async () => {
  const dir = await tempDir('orch-store-')
  try {
    const store = new StateStore({ rootDir: dir, packageRoot: root, builtinSkillsDir: resolve(root, 'skills') })
    await store.init()
    assert.equal(store.getSkills(true).length, 15)
    assert.ok(store.getSkills(false).every(skill => skill.trust !== 'quarantined'))
    assert.equal(store.getRoles().length, 9)
    assert.equal(store.getSettings().execution.defaultMode, 'demo')

    const role = await store.updateRole('reviewer', { title: 'Reviewer (custom)', model: { kind: 'dsh', provider: 'qwen-station', model: 'Qwen3.8' }, enabled: true })
    assert.equal(role.title, 'Reviewer (custom)')
    assert.equal(role.id, 'reviewer')
    const settings = await store.updateSettings({ review: { maxRevisionsPerTask: 3 }, execution: { defaultMode: 'live' } })
    assert.equal(settings.review.maxRevisionsPerTask, 3)
    assert.equal(settings.execution.defaultMode, 'live')

    const skill = await store.upsertSkill({ name: 'My custom skill', description: 'Custom guidance', content: 'Do the thing carefully.', roles: ['backend-dev'], tags: ['custom'] })
    assert.equal(skill.source, 'user')
    assert.equal(skill.trust, 'community')
    assert.equal(skill.id, 'my-custom-skill')
    assert.equal(store.getSkill('my-custom-skill')?.name, 'My custom skill')

    const imported = await store.importSkill({ url: 'https://example.org/SKILL.md', raw: '---\nname: Imported skill\ndescription: From the web\n---\nBody instructions.', roleIds: ['tester'], tags: ['web'] })
    assert.equal(imported.quarantine, true)
    assert.equal(imported.skill.trust, 'quarantined')
    assert.equal(store.getSkills(false).some(item => item.id === imported.skill.id), false)
    assert.equal(store.getSkills(true).some(item => item.id === imported.skill.id), true)

    const route = heuristicRoute('Implement a rate limiter for the public API', catalog)
    const playbook = getPlaybook(route.playbookId)!
    const run = createRun({ id: 'run-persist', request: 'Implement a rate limiter for the public API', mode: 'demo', demo: true, playbook, routing: route, tasks: expandPlaybook(playbook, route, 'Implement a rate limiter for the public API'), limits: LIMITS })
    await store.saveRun(run)
    const runFile = await readFile(join(dir, 'runs', 'run-persist', 'run.json'), 'utf8')
    assert.match(runFile, /run-persist/)
    const events = await readFile(join(dir, 'runs', 'run-persist', 'events.ndjson'), 'utf8')
    assert.match(events, /run.created/)

    const reloaded = new StateStore({ rootDir: dir, packageRoot: root, builtinSkillsDir: resolve(root, 'skills') })
    await reloaded.init()
    assert.equal(reloaded.getRun('run-persist')?.request, 'Implement a rate limiter for the public API')
    assert.equal(reloaded.getRole('reviewer')?.title, 'Reviewer (custom)')
    assert.equal(reloaded.getSettings().review.maxRevisionsPerTask, 3)
    assert.equal(reloaded.getActiveRunId(), 'run-persist')
    assert.equal(reloaded.getSkill('my-custom-skill')?.content, 'Do the thing carefully.')
    assert.equal(reloaded.getSkills(false).some(item => item.id === imported.skill.id), false)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
test('store: corrupt run files are skipped without failing startup', async () => {
  const dir = await tempDir('orch-corrupt-')
  try {
    const store = new StateStore({ rootDir: dir, packageRoot: root, builtinSkillsDir: resolve(root, 'skills') })
    await store.init()
    const { mkdir, writeFile } = await import('node:fs/promises')
    await mkdir(join(dir, 'runs', 'broken'), { recursive: true })
    await writeFile(join(dir, 'runs', 'broken', 'run.json'), '{not json', 'utf8')
    const reloaded = new StateStore({ rootDir: dir, packageRoot: root, builtinSkillsDir: resolve(root, 'skills'), warn: () => undefined })
    await reloaded.init()
    assert.equal(reloaded.getRun('broken'), undefined)
    assert.equal(reloaded.getRuns().length, 0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
}
test('Jev client: auto-probes System One candidates and maps normalized answers', async () => {
  const calls: { url: string; init?: RequestInit }[] = []
  const fetchImpl: typeof fetch = async (input, init) => {
    await Promise.resolve()
    const url = String(input)
    calls.push({ url, ...(init ? { init } : {}) })
    if (url.includes(':8765')) return new Response('not found', { status: 404 })
    if (url.includes(':8009') && url.endsWith('/v1/models')) return jsonResponse({ models: [{ id: 'kev-0.8b' }] })
    if (url.includes(':8009') && url.endsWith('/v1/systemone')) {
      return jsonResponse({
        model: 'kev-0.8b',
        answers: {
          playbook: { type: 'choice', choice: 'coding', probabilities: { coding: 0.71, research: 0.2, quick_answer: 0.09 }, confidence: 0.88 },
          needs_code: { type: 'noul', noul: 0.96 },
          role_frontend: { type: 'noul', noul: 0.2 },
        },
        latency_ms: 21,
      })
    }
    return new Response('not found', { status: 404 })
  }
  const client = new JevClient({
    config: () => ({ enabled: true, mode: 'auto', baseUrl: '', systemOnePath: '/v1/systemone', model: 'kev-latest', apiKeyEnv: 'TEST_JEV_KEY', timeoutMs: 1500, confidenceThreshold: 0.65 }),
    fetchImpl,
    env: { TEST_JEV_KEY: 'secret-key' },
    candidates: ['http://127.0.0.1:8765', 'http://127.0.0.1:8009'],
  })
  const status = await client.check()
  assert.equal(status.reachable, true)
  assert.equal(status.mode, 'systemone')
  assert.equal(status.endpoint, 'http://127.0.0.1:8009/v1/systemone')
  assert.equal(status.configured, true)
  assert.ok(calls.every(call => !call.url.includes(':9527')), 'auto mode must not probe AutoJev as System One')

  const attempt = await client.decide(DEFAULT_DEMO_REQUEST, catalog)
  assert.equal(attempt.ok, true)
  assert.equal(attempt.mode, 'systemone')
  assert.equal(attempt.answers?.['playbook']?.choice, 'coding')
  assert.equal(attempt.answers?.['playbook']?.confidence, 0.71, 'confidence is the chosen option probability, not peakedness or max probability')
  assert.equal(attempt.answers?.['needs_code']?.noul, true)
  assert.equal(attempt.answers?.['needs_code']?.confidence, 0.96)
  assert.equal(attempt.answers?.['role_frontend']?.noul, false)
  const post = calls.find(call => call.url.endsWith('/v1/systemone') && call.init?.method === 'POST')
  assert.ok(post)
  const body = JSON.parse(String(post.init?.body)) as { model: string; state: unknown; questions: Record<string, { type: string; instructions: string; criteria?: unknown }> }
  assert.equal(body.model, 'kev-latest')
  assert.equal(body.questions['playbook']?.type, 'choice')
  assert.ok(Array.isArray((body.questions['playbook']?.criteria as Record<string, unknown> | undefined) ? Object.keys(body.questions['playbook']?.criteria as Record<string, unknown>) : []))
  assert.equal(body.questions['needs_code']?.type, 'noul')
  assert.equal(body.questions['risk']?.type, 'score')
  const auth = new Headers(post.init?.headers)
  assert.equal(auth.get('authorization'), null, 'a key is never sent to an auto-discovered host')
})
test('Jev client: auto mode ignores AutoJev 9527 and falls back; explicit openai mode uses the LLM gateway', async () => {
  const urls: string[] = []
  const fetchImpl: typeof fetch = async (input) => {
    const url = String(input)
    urls.push(url)
    if (url.includes(':9527') && url.endsWith('/v1/models')) return jsonResponse({ data: [{ id: 'autojev/quality' }] })
    if (url.includes(':9527') && url.endsWith('/v1/chat/completions')) {
      return jsonResponse({ choices: [{ message: { content: '{"playbook":{"choice":"research","confidence":0.86},"needs_research":{"noul":true,"confidence":0.9}}' } }] })
    }
    return new Response('not found', { status: 404 })
  }
  const env = { TEST_JEV_KEY: 'secret-key' }
  const autoClient = new JevClient({
    config: () => ({ enabled: true, mode: 'auto', baseUrl: 'http://127.0.0.1:9527/v1', systemOnePath: '/v1/systemone', model: 'autojev/quality', apiKeyEnv: 'TEST_JEV_KEY', timeoutMs: 1500, confidenceThreshold: 0.65 }),
    fetchImpl,
    env,
    candidates: ['http://127.0.0.1:8765', 'http://127.0.0.1:8009'],
  })
  const autoStatus = await autoClient.check()
  assert.equal(autoStatus.reachable, false)
  assert.match(autoStatus.detail ?? '', /AutoJev|LLM router/i)
  assert.equal(urls.some(url => url.includes(':9527') && url.includes('systemone')), false)
  const autoAttempt = await autoClient.decide(DEFAULT_DEMO_REQUEST, catalog)
  assert.equal(autoAttempt.ok, false)

  const urls2: string[] = []
  const openaiClient = new JevClient({
    config: () => ({ enabled: true, mode: 'openai', baseUrl: 'http://127.0.0.1:9527/v1', systemOnePath: '/v1/systemone', model: 'autojev/quality', apiKeyEnv: 'TEST_JEV_KEY', timeoutMs: 1500, confidenceThreshold: 0.65 }),
    fetchImpl: async (input, init) => { urls2.push(String(input)); return fetchImpl(input, init) },
    env,
  })
  const openaiAttempt = await openaiClient.decide('Compare the top three vector databases', catalog)
  assert.equal(openaiAttempt.ok, true)
  assert.equal(openaiAttempt.mode, 'openai')
  assert.equal(openaiAttempt.llmRouter, true)
  assert.equal(openaiAttempt.answers?.['playbook']?.choice, 'research')
  assert.ok(urls2.some(url => url.endsWith('/v1/chat/completions')))
  const chatCall = urls2.find(url => url.endsWith('/v1/chat/completions'))
  assert.ok(chatCall)
  const openaiClient2 = new JevClient({
    config: () => ({ enabled: true, mode: 'openai', baseUrl: 'http://127.0.0.1:9527/v1', systemOnePath: '/v1/systemone', model: 'autojev/quality', apiKeyEnv: 'TEST_JEV_KEY', timeoutMs: 1500, confidenceThreshold: 0.65 }),
    fetchImpl: async (input, init) => {
      const headers = new Headers(init?.headers)
      if (String(input).endsWith('/v1/chat/completions')) return jsonResponse({ choices: [{ message: { content: '{"playbook":{"choice":"research","confidence":0.86}}' } }] }, 200, { 'x-seen-auth': headers.get('authorization') ?? '' })
      return fetchImpl(input, init)
    },
    env,
  })
  const authAttempt = await openaiClient2.decide('Compare X', catalog)
  assert.equal(authAttempt.ok, true)
})

test('Jev client: connection failures and invalid answers resolve to an attempt error, never throw', async () => {
  const failing = new JevClient({
    config: () => ({ enabled: true, mode: 'systemone', baseUrl: 'http://127.0.0.1:8765', systemOnePath: '/v1/systemone', model: 'jev-latest', apiKeyEnv: '', timeoutMs: 300, confidenceThreshold: 0.65 }),
    fetchImpl: async () => { throw new Error('connect ECONNREFUSED') },
  })
  const attempt = await failing.decide(DEFAULT_DEMO_REQUEST, catalog)
  assert.equal(attempt.ok, false)
  assert.ok(attempt.error)
  assert.equal(attempt.status.reachable, false)

  const garbage = new JevClient({
    config: () => ({ enabled: true, mode: 'systemone', baseUrl: 'http://127.0.0.1:8765', systemOnePath: '/v1/systemone', model: 'jev-latest', apiKeyEnv: '', timeoutMs: 300, confidenceThreshold: 0.65 }),
    fetchImpl: async (input) => String(input).includes('systemone') ? jsonResponse({ nope: true }) : new Response('not found', { status: 404 }),
  })
  const bad = await garbage.decide(DEFAULT_DEMO_REQUEST, catalog)
  assert.equal(bad.ok, false)
  assert.match(bad.error ?? '', /invalid-answer-shape/)
})

test('DemoAdapter + engine: host adapter output satisfies the review and final gates', async () => {
  const route = heuristicRoute(DEFAULT_DEMO_REQUEST, catalog)
  const playbook = getPlaybook(route.playbookId)!
  const run = createRun({ id: 'run-adapter', request: DEFAULT_DEMO_REQUEST, mode: 'demo', demo: true, playbook, routing: route, tasks: expandPlaybook(playbook, route, DEFAULT_DEMO_REQUEST), limits: LIMITS })
  const adapter = new DemoAdapter(0)
  const signal = new AbortController().signal
  let guard = 0
  while (run.status === 'running' && guard++ < 100) {
    promoteReadyTasks(run)
    const runnable = findRunnableTasks(run)
    if (runnable.length === 0) {
      const role = BUILTIN_ROLES.find(candidate => candidate.id === 'teamlead')!
      const out = await adapter.reviewFinal({ run, role, skills: [], signal })
      assert.ok(out.review)
      const decision = recordFinalReview(run, out.review)
      assert.equal(decision.outcome, 'pass', decision.reasons.join('; '))
      break
    }
    for (const task of runnable) {
      const role = BUILTIN_ROLES.find(candidate => candidate.id === task.roleId)!
      const reviewer = BUILTIN_ROLES.find(candidate => candidate.id === task.review.reviewerRoleId)!
      beginTask(run, task.id)
      const artifact = await adapter.executeTask({ run, task, role, skills: [], signal })
      submitArtifact(run, task.id, artifact)
      const round = task.reviews.length + 1
      const out = await adapter.reviewTask({ run, task, artifact, role: reviewer, skills: [], priorReviews: task.reviews, round, signal })
      assert.ok(out.review, 'demo adapter returns a built review')
      const decision = recordReview(run, task.id, out.review)
      if (decision.outcome === 'revise') assert.equal(task.status, 'changes_requested')
      if (decision.outcome === 'pass') assert.equal(task.status, 'done')
    }
  }
  assert.equal(run.status, 'completed')
  assert.ok(run.tasks.every(task => task.status === 'done'))
  assert.equal(run.finalReviewRecord?.verdict, 'pass')
  const fromPayload = buildReviewFromPayload({ verdict: 'pass', summary: 'x', findings: [], checks: [{ name: 'tests', status: 'passed', required: true, evidence: 'ok' }], criteria: [] }, { taskId: 't1', round: 1, reviewerRoleId: 'reviewer', source: 'dsh' })
  assert.equal(fromPayload.ok, true)
})

function makeFakeService() {
  const state = { revision: 7, generatedAt: '2026-12-19T00:00:00.000Z', version: '0.1.0' } as unknown as import('../src/core/index.ts').OrchestratorState
  const calls: string[] = []
  const fake = {
    calls,
    health: async () => ({ ok: true, plugin: 'dsh-orchestrator', version: '0.1.0', now: '2026-12-19T00:00:00.000Z', jev: { configured: false, reachable: false, mode: 'heuristic' }, execution: { defaultMode: 'demo', liveExecution: true } }),
    getState: () => state,
    listModels: async () => { calls.push('listModels'); return { providers: [{ id: 'alfagen', name: 'ALFAGEN', models: [{ provider: 'alfagen', id: 'VIP-EVC-DeepSeek-V4.1-Flash', name: 'DeepSeek 4.1 Flash' }] }], fetchedAt: '2026-12-19T00:00:00.000Z' } },
    createRun: async (body: { request: string }) => { calls.push('createRun'); return { run: { id: 'run-1', request: body.request }, state } },
    startDemo: async () => { calls.push('startDemo'); return { run: { id: 'run-demo' }, state } },
    runAction: async (runId: string, input: { action: string }) => { calls.push('runAction:' + runId + ':' + input.action); return { run: { id: runId }, state } },
    updateRole: async (roleId: string, patch: { title?: string }) => { calls.push('updateRole:' + roleId); return { role: { id: roleId, ...patch }, state } },
    upsertSkill: async (input: { name: string }) => { calls.push('upsertSkill'); return { skill: { id: 's1', ...input }, state } },
    importSkill: async () => { calls.push('importSkill'); return { skill: { id: 's1' }, quarantine: true, state } },
    scoutSkills: async (input: { query: string }) => { calls.push('scoutSkills'); return { query: input.query, analysis: 'heuristic', candidates: [], imported: 0, report: 'none', state } },
    readArtifact: async (input: { runId: string }) => { calls.push('readArtifact'); return { runId: input.runId, title: 'README.md', kind: 'artifact-text', content: '# Final answer', truncated: false, files: [], revisions: [] } },
    openArtifact: async (input: { runId: string; editor?: string }) => { calls.push('openArtifact:' + (input.editor ?? 'default')); return { runId: input.runId, editor: input.editor ?? 'vscode', app: 'Visual Studio Code', path: '/tmp/readme.md', opened: true, materialized: true } },
    requestArtifactRevision: async (input: { runId: string }) => { calls.push('requestArtifactRevision'); return { revision: { id: 'rev-1', sourceRunId: input.runId, revisionRunId: 'run-rev', comments: [], createdAt: '2026-12-19T00:00:00.000Z', status: 'running', planSource: 'heuristic', plannedRoleId: 'backend-dev', plannedSkillIds: [], planRationale: 'test', taskTitle: 'Revise' }, run: { id: 'run-rev', status: 'running' }, sourceRun: { id: input.runId }, state } },
    sendChatMessage: async (input: { message: string; mode?: string }) => { calls.push('sendChatMessage'); return { turn: { id: 'chat-1', roleId: 'teamlead', text: input.message, runId: 'run-chat', mode: input.mode ?? 'live', createdAt: '2026-12-19T00:00:00.000Z' }, run: { id: 'run-chat', status: 'running' }, state } },
    deleteChatSession: async (input: { sessionId: string }) => { calls.push('deleteChatSession:' + input.sessionId); return { state } },
    updateSettings: async () => { calls.push('updateSettings'); return { state } },
    testJev: async () => { calls.push('testJev'); return { status: { configured: true, reachable: false, mode: 'auto' }, state } },
  }
  return fake as unknown as OrchestratorService & { calls: string[] }
}

test('routes: exact paths, GET/POST only, JSON validation and dispatch', async () => {
  const fake = makeFakeService()
  const routes = createRoutes(fake)
  const byPath = new Map(routes.map(route => [route.path, route]))
  assert.deepEqual([...byPath.keys()].sort(), [...Object.values(API_ROUTES), ...Object.values(SKILL_REVIEW_ROUTES), ...Object.values(ROLE_DESIGN_ROUTES), ...Object.values(TOOL_PR_ROUTES)].sort())
  for (const [path, route] of byPath) {
    assert.ok(path.startsWith('/api/'), path)
    for (const segment of path.slice('/api/'.length).split('/')) assert.match(segment, /^[A-Za-z0-9_$.-]+$/)
    assert.equal(route.requestBody, 'buffered')
    assert.ok(route.methods.every(method => method === 'GET' || method === 'POST'), 'only GET/POST are legal')
  }
  assert.deepEqual(byPath.get(API_ROUTES.state)?.methods, ['GET'])
  assert.deepEqual(byPath.get(API_ROUTES.models)?.methods, ['GET'])
  assert.deepEqual(byPath.get(API_ROUTES.runs)?.methods, ['POST'])

  const request = (path: string, init?: RequestInit) => byPath.get(path)!.fetch(new Request('http://dsh.internal' + path, init))
  const stateResponse = await request(API_ROUTES.state)
  assert.equal(stateResponse.status, 200)
  assert.equal(stateResponse.headers.get('cache-control'), 'no-store')
  assert.equal((await stateResponse.json()).revision, 7)
  const health = await request(API_ROUTES.health)
  assert.equal(health.status, 200)
  assert.equal((await health.json()).plugin, 'dsh-orchestrator')
  const models = await request(API_ROUTES.models)
  assert.equal(models.status, 200)
  assert.equal((await models.json()).providers[0].models[0].id, 'VIP-EVC-DeepSeek-V4.1-Flash')
  assert.ok(fake.calls.includes('listModels'))

  const badJson = await request(API_ROUTES.runs, { method: 'POST', body: '{bad' })
  assert.equal(badJson.status, 400)
  assert.equal((await badJson.json()).error.code, 'bad_request')

  const created = await request(API_ROUTES.runs, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ request: 'do work' }) })
  assert.equal(created.status, 201)
  const createdBody = await created.json()
  assert.equal(createdBody.run.id, 'run-1')
  assert.ok(fake.calls.includes('createRun'))

  const actionMissing = await request(API_ROUTES.actions, { method: 'POST', body: JSON.stringify({ action: 'cancel' }) })
  assert.equal(actionMissing.status, 400)
  const actionOk = await request(API_ROUTES.actions, { method: 'POST', body: JSON.stringify({ runId: 'run-1', action: 'cancel', reason: 'stop' }) })
  assert.equal(actionOk.status, 200)
  assert.ok(fake.calls.includes('runAction:run-1:cancel'))

  const roleMissing = await request(API_ROUTES.roles, { method: 'POST', body: JSON.stringify({ title: 'x' }) })
  assert.equal(roleMissing.status, 400)
  const roleOk = await request(API_ROUTES.roles, { method: 'POST', body: JSON.stringify({ roleId: 'reviewer', title: 'New title' }) })
  assert.equal(roleOk.status, 200)
  assert.equal((await roleOk.json()).role.id, 'reviewer')
  assert.ok(fake.calls.includes('updateRole:reviewer'))

  const skill = await request(API_ROUTES.skills, { method: 'POST', body: JSON.stringify({ name: 's', description: 'd', content: 'c' }) })
  assert.equal(skill.status, 201)
  const imported = await request(API_ROUTES.skillsImport, { method: 'POST', body: JSON.stringify({ url: 'https://example.org/SKILL.md' }) })
  assert.equal(imported.status, 201)
  assert.equal((await imported.json()).quarantine, true)
  const scouted = await request(API_ROUTES.skillsScout, { method: 'POST', body: JSON.stringify({ query: 'react accessibility' }) })
  assert.equal(scouted.status, 200)
  assert.equal((await scouted.json()).query, 'react accessibility')
  assert.ok(fake.calls.includes('scoutSkills'))
  const artifactRead = await request(API_ROUTES.artifactRead, { method: 'POST', body: JSON.stringify({ runId: 'run-1' }) })
  assert.equal(artifactRead.status, 200)
  assert.equal((await artifactRead.json()).title, 'README.md')
  const artifactOpen = await request(API_ROUTES.artifactOpen, { method: 'POST', body: JSON.stringify({ runId: 'run-1', editor: 'idea' }) })
  assert.equal(artifactOpen.status, 200)
  assert.equal((await artifactOpen.json()).editor, 'idea')
  assert.ok(fake.calls.includes('openArtifact:idea'))
  const revised = await request(API_ROUTES.artifactRevisions, { method: 'POST', body: JSON.stringify({ runId: 'run-1', comments: [{ text: 'Fix it', line: 2 }] }) })
  assert.equal(revised.status, 201)
  assert.equal((await revised.json()).run.id, 'run-rev')
  assert.ok(fake.calls.includes('requestArtifactRevision'))
  const chat = await request(API_ROUTES.chat, { method: 'POST', body: JSON.stringify({ message: 'Hello teamlead', mode: 'live' }) })
  assert.equal(chat.status, 201)
  const chatBody = await chat.json()
  assert.equal(chatBody.turn.text, 'Hello teamlead')
  assert.equal(chatBody.turn.roleId, 'teamlead')
  assert.equal(chatBody.run.id, 'run-chat')
  assert.ok(fake.calls.includes('sendChatMessage'))
  const chatDelete = await request(API_ROUTES.chatSessionDelete, { method: 'POST', body: JSON.stringify({ sessionId: 'chat-1' }) })
  assert.equal(chatDelete.status, 200); assert.ok(fake.calls.includes('deleteChatSession:chat-1'))
  const settings = await request(API_ROUTES.settings, { method: 'POST', body: JSON.stringify({ jev: { mode: 'heuristic' } }) })
  assert.equal(settings.status, 200)
  const jev = await request(API_ROUTES.jevTest, { method: 'POST', body: JSON.stringify({}) })
  assert.equal(jev.status, 200)
  assert.equal((await jev.json()).status.mode, 'auto')
})
test('Jev client: auto-detects JEV-9B CoreML /decide and maps ordered decisions', async () => {
  const calls: { url: string; method: string; body?: string }[] = []
  const health = { ok: true, ready: true, model: 'JEV-9B-CoreML', bucket: 256, compute: 'gpu' }
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input)
    const method = (init?.method ?? 'GET').toUpperCase()
    calls.push({ url, method, ...(typeof init?.body === 'string' ? { body: init.body } : {}) })
    if (url.endsWith('/health')) return jsonResponse(health)
    if (url.endsWith('/decide') && method === 'POST') {
      const body = JSON.parse(String(init?.body ?? '{}')) as { questions?: Record<string, unknown>[] }
      const questions = body.questions ?? []
      const decisions = questions.map(question => {
        if (question['kind'] === 'choice') {
          const options = question['options'] as string[]
          const wanted = String(question['text']).toLowerCase().includes('review gate')
            ? options.findIndex(option => option.startsWith('standard'))
            : 0
          const probabilities = options.map((_, index) => index === wanted ? 0.91 : 0.03)
          return { options, probabilities, choice: options[wanted] }
        }
        if (question['kind'] === 'noul') return { options: ['false', 'true'], probabilities: [0.9, 0.1], choice: 'false', yes: 0.1 }
        return { options: ['0', '1', '2', '3', '4', '5'], probabilities: [0.1, 0.2, 0.3, 0.2, 0.1, 0.1], choice: '1', expected_score: 1 }
      })
      return jsonResponse({ ok: true, model: 'JEV-9B-CoreML', decisions, total_ms: 12 })
    }
    return new Response('not found', { status: 404 })
  }
  const client = new JevClient({
    config: () => ({ enabled: true, mode: 'auto', baseUrl: 'http://127.0.0.1:8011', systemOnePath: '/v1/systemone', model: 'JEV-9B-CoreML', apiKeyEnv: '', timeoutMs: 2000, confidenceThreshold: 0.7 }),
    fetchImpl,
  })
  const status = await client.check()
  assert.equal(status.reachable, true)
  assert.equal(status.mode, 'decide')
  assert.equal(status.endpoint, 'http://127.0.0.1:8011/decide')
  assert.equal(status.detail?.includes('JEV-9B Core ML'), true)

  const request = 'What is a closure in JavaScript? Answer briefly.'
  const attempt = await client.decide(request, catalog)
  assert.equal(attempt.ok, true)
  assert.equal(attempt.mode, 'decide')
  assert.equal(attempt.model, 'JEV-9B-CoreML')
  assert.equal(attempt.answers?.['playbook']?.choice, 'quick_answer')
  assert.equal(attempt.answers?.['playbook']?.confidence, 0.91)
  assert.equal(attempt.answers?.['needs_code']?.noul, false)
  assert.equal(attempt.answers?.['review_depth']?.choice, 'standard')
  assert.equal(attempt.answers?.['risk']?.score, 0.2)

  const decideCall = calls.find(call => call.url.endsWith('/decide') && call.method === 'POST')
  assert.ok(decideCall, 'POST /decide must be called')
  const sent = JSON.parse(decideCall.body ?? '{}') as Record<string, unknown>
  assert.equal(typeof sent['state'], 'string')
  assert.ok(Array.isArray(sent['questions']))
  assert.equal('model' in sent, false, 'JEV-9B /decide is addressed without a model field')

  const route = routeFromJev(attempt.answers, request, catalog, {
    ...(attempt.endpoint !== undefined ? { endpoint: attempt.endpoint } : {}),
    ...(attempt.mode !== undefined ? { mode: attempt.mode } : {}),
    ...(attempt.model !== undefined ? { model: attempt.model } : {}),
    confidenceThreshold: 0.7,
  })
  assert.equal(route?.source, 'jev')
  assert.equal(route?.playbookId, 'quick_answer')
  assert.equal(route?.mode, 'decide')
  assert.equal(route?.endpoint, 'http://127.0.0.1:8011/decide')
  assert.equal(route?.model, 'JEV-9B-CoreML')
})

test('model fallback: roles carry a primary + degraded-mode candidate; identical fallback is skipped', () => {
  const strong = BUILTIN_ROLES.find(role => role.id === 'teamlead')
  assert.ok(strong)
  assert.equal(strong.model.kind, 'dsh')
  assert.equal(strong.model.kind === 'dsh' ? strong.model.provider : undefined, 'alfagen')
  assert.equal(strong.fallbackModel?.kind === 'dsh' ? strong.fallbackModel.provider : undefined, 'deepseek-account')
  assert.deepEqual(modelCandidates(strong).map(item => item.fallback), [false, true])
  const qwen = BUILTIN_ROLES.find(role => role.id === 'backend-dev')
  assert.ok(qwen)
  assert.equal(qwen.model.kind, 'dsh')
  assert.equal(qwen.model.kind === 'dsh' ? qwen.model.provider : undefined, 'qwen-tailscale')
  assert.equal(qwen.fallbackModel?.kind === 'dsh' ? qwen.fallbackModel.provider : undefined, 'deepseek-account')
  const same = modelCandidates({ ...strong, fallbackModel: { ...strong.model } })
  assert.equal(same.length, 1)
})

