/** JEV-9B /decide: compact playbook options fit the 256-token bucket; tooLong retries compact. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BUILTIN_PLAYBOOKS, BUILTIN_ROLES, type RouterCatalog } from '../src/core/index.ts'
import { buildJevRequest } from '../src/core/router.ts'
import { loadBuiltinSkills } from '../src/host/skills.ts'
import { JevClient } from '../src/host/jev-client.ts'
import { buildDecideRequest, postDecideWithCompaction, type DecidePostResult, type DecideRequest } from '../src/host/jev-decide.ts'
import { normalizeDecideAnswers } from '../src/host/jev-client.ts'

const REQUEST = 'Объясни простыми словами, как работают замыкания в JavaScript'

async function catalog(): Promise<RouterCatalog> {
  const skills = await loadBuiltinSkills(new URL('../skills', import.meta.url).pathname)
  return { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES.map(role => ({ ...role, enabled: true })), skills }
}

function decisionsFor(questions: Record<string, unknown>[]): Record<string, unknown>[] {
  return questions.map(question => {
    const options = Array.isArray(question['options']) ? question['options'].map(String) : []
    if (question['kind'] === 'choice') {
      const text = typeof question['text'] === 'string' ? question['text'] : ''
      const wanted = text.includes('review gate') ? Math.max(0, options.findIndex(option => option.startsWith('standard'))) : 0
      return { options, probabilities: options.map((_, index) => index === wanted ? 0.9 : 0.02), choice: options[wanted] }
    }
    if (question['kind'] === 'noul') return { options: ['false', 'true'], probabilities: [0.9, 0.1], choice: 'false', yes: 0.1 }
    return { options: ['0', '1', '2', '3', '4', '5'], probabilities: [0.1, 0.2, 0.3, 0.2, 0.1, 0.1], choice: '1', expected_score: 1 }
  })
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
}

function urlOf(input: string | URL | Request): string {
  if (typeof input === 'string') return input
  return input instanceof URL ? input.href : input.url
}

function bodyOf(init: RequestInit | undefined): string {
  return typeof init?.body === 'string' ? init.body : '{}'
}

function fetchFake(calls: Record<string, unknown>[], decideResponse: (sent: { state: string; questions: Record<string, unknown>[] }) => Record<string, unknown>): typeof fetch {
  return (input, init) => {
    const url = urlOf(input)
    if (url.endsWith('/health')) return Promise.resolve(jsonResponse({ ok: true, ready: true, model: 'JEV-9B-CoreML', bucket: 256, compute: 'gpu' }))
    if (url.endsWith('/decide') && (init?.method ?? 'GET').toUpperCase() === 'POST') {
      const sent = JSON.parse(bodyOf(init)) as { state: string; questions: Record<string, unknown>[] }
      calls.push(sent)
      return Promise.resolve(jsonResponse(decideResponse(sent)))
    }
    return Promise.resolve(new Response('not found', { status: 404 }))
  }
}

await test('buildDecideRequest: playbook labels are short id — title without descriptions and state is bounded', async () => {
  const payload = buildJevRequest(REQUEST, await catalog())
  const built = buildDecideRequest(payload)
  const playbook = built.questions[0] as { text: string; options: string[] }
  assert.equal(playbook.options.length, BUILTIN_PLAYBOOKS.length + 1, 'every playbook + abstain is offered')
  assert.equal(playbook.options[playbook.options.length - 1], 'abstain — none fits')
  for (const item of BUILTIN_PLAYBOOKS) {
    const label = playbook.options.find(option => option.startsWith(item.id + ' — '))
    assert.ok(label !== undefined, 'playbook ' + item.id + ' has an option')
    assert.equal(label, item.id + ' — ' + (item.title.length > 20 ? item.title.slice(0, 19) + '…' : item.title))
    assert.ok(label.length <= 40, 'label stays short: ' + label)
    assert.equal(label.includes(item.description.slice(0, 20)), false, 'playbook descriptions are not repeated inside the 256-token bucket')
  }
  assert.ok(built.state.length <= 220, 'state is compact')
  assert.ok(built.state.includes('User request: ' + REQUEST))
  const compact = buildDecideRequest(payload, { compact: true })
  const compactPlaybook = compact.questions[0] as { options: string[] }
  assert.deepEqual(compactPlaybook.options, payload.questions[0]?.choices, 'compact fallback uses bare ids only')
  assert.ok(compact.state.length < built.state.length)
  assert.deepEqual(built.plan.map(entry => entry.id), payload.questions.map(question => question.id))
})

await test('normalizeDecideAnswers: accepts full option labels returned by /decide (id — short title)', async () => {
  const payload = buildJevRequest(REQUEST, await catalog())
  const built = buildDecideRequest(payload)
  const answers = normalizeDecideAnswers({ ok: true, decisions: decisionsFor(built.questions) }, built.plan)
  assert.ok(answers)
  assert.equal(answers['playbook']?.choice, 'quick_answer')
  assert.equal(answers['playbook']?.confidence, 0.9)
  assert.equal(answers['needs_code']?.noul, false)
  assert.equal(answers['risk']?.score, 0.2)
})

async function compactionScenario(): Promise<{ sent: DecideRequest[]; outcome: Awaited<ReturnType<typeof postDecideWithCompaction>> }> {
  const payload = buildJevRequest(REQUEST, await catalog())
  const sent: DecideRequest[] = []
  const post = (request: { state: string; questions: Record<string, unknown>[] }): Promise<DecidePostResult> => {
    sent.push({ ...request, plan: [] })
    const result: DecidePostResult = sent.length === 1
      ? { transportOk: true, status: 200, body: { ok: false, error: 'decision failed: tooLong(tokens: 288, bucket: 256)' } }
      : { transportOk: true, status: 200, body: { ok: true, model: 'JEV-9B-CoreML', decisions: decisionsFor(request.questions) } }
    return Promise.resolve(result)
  }
  return { sent, outcome: await postDecideWithCompaction(payload, post) }
}

await test('postDecideWithCompaction: tooLong retries once and yields a usable decision', async () => {
  const { sent, outcome } = await compactionScenario()
  assert.equal(outcome.retriedCompact, true)
  assert.equal(outcome.transportOk, true)
  assert.equal(outcome.body?.['ok'], true)
  assert.equal(sent.length, 2)
  const answers = normalizeDecideAnswers(outcome.body, outcome.built.plan)
  assert.equal(answers?.['playbook']?.choice, 'quick_answer')
})

await test('postDecideWithCompaction: retry payload drops titles and shortens the state', async () => {
  const payload = buildJevRequest(REQUEST, await catalog())
  const { sent } = await compactionScenario()
  const firstOptions = (sent[0]?.questions[0] as { options: string[] }).options
  const secondOptions = (sent[1]?.questions[0] as { options: string[] }).options
  assert.ok(firstOptions.some(option => option.includes(' — ')), 'first attempt keeps short titles')
  assert.deepEqual(secondOptions, payload.questions[0]?.choices, 'retry sends bare ids')
  assert.ok((sent[1]?.state.length ?? 0) < (sent[0]?.state.length ?? 0), 'retry shortens the state')
})

await test('JevClient /decide: retries compactly on tooLong and returns a usable decision', async () => {
  const payloadCatalog = await catalog()
  const calls: Record<string, unknown>[] = []
  const fetchImpl = fetchFake(calls, sent => calls.length === 1
    ? { ok: false, error: 'decision failed: tooLong(tokens: 288, bucket: 256)' }
    : { ok: true, model: 'JEV-9B-CoreML', decisions: decisionsFor(sent.questions) })
  const client = new JevClient({
    config: () => ({ enabled: true, mode: 'auto', baseUrl: 'http://100.69.142.107:8011', systemOnePath: '/v1/systemone', model: 'JEV-9B-CoreML', apiKeyEnv: '', timeoutMs: 5000, confidenceThreshold: 0.7 }),
    fetchImpl,
  })
  const attempt = await client.decide(REQUEST, payloadCatalog)
  assert.equal(attempt.ok, true, attempt.error)
  assert.equal(attempt.mode, 'decide')
  assert.equal(attempt.answers?.['playbook']?.choice, 'quick_answer')
  assert.equal(calls.length, 2, 'first tooLong response triggered one compact retry')
  const secondOptions = (calls[1]?.['questions'] as { options: string[] }[])[0]?.options ?? []
  assert.deepEqual(secondOptions, ['quick_answer', 'research', 'design', 'bugfix', 'coding', 'fullstack', 'review_only', 'skill_review', 'role_design', 'tool_pr', 'abstain'])
})
