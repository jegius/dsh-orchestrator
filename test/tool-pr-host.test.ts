/** Host tool PR flow: human-gated PR creation, idempotency, skips and validation failures. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  BUILTIN_PLAYBOOKS,
  BUILTIN_ROLES,
  DEFAULT_SETTINGS,
  createRun,
  expandPlaybook,
  getPlaybook,
  heuristicRoute,
  toolPrRequest,
  type Run,
} from '../src/core/index.ts'
import { openToolPrForRun, toolPrBody, type ToolPrService } from '../src/host/tool-pr.ts'
import type { RepoPrConfig } from '../src/host/repo-pr.ts'

const toolFile = {
  path: 'src/host/community-tools/orchestrator-health.ts',
  content: [
    "import type { Context } from '@deepseek-ai/cordis'",
    "import { defineTool } from '@deepseek-ai/dsh-tools'",
    "import type { OrchestratorService } from '../service.ts'",
    '',
    'export default function registerHealthTool(ctx: Context, service: OrchestratorService): void {',
    '  ctx.tools.register(defineTool({',
    "    name: 'orchestrator_health',",
    "    description: 'Return orchestrator health and counters.',",
    '    parameters: {},',
    '    async execute() { return { runs: service.getState().runs.length } },',
    '  }))',
    '}',
    '',
  ].join('\n'),
}
const testFile = {
  path: 'test/community-tool-orchestrator-health.test.ts',
  content: [
    "import assert from 'node:assert/strict'",
    "import { test } from 'node:test'",
    "import registerHealthTool from '../src/host/community-tools/orchestrator-health.ts'",
    '',
    "await test('registers', () => {",
    '  const names: string[] = []',
    '  registerHealthTool({ tools: { register: (tool: { name: string }) => { names.push(tool.name) } } } as never, {} as never)',
    "  assert.deepEqual(names, ['orchestrator_health'])",
    '})',
    '',
  ].join('\n'),
}
const docsFile = { path: 'docs/tools/orchestrator-health.md', content: '# orchestrator_health\n\nRead-only health summary of the orchestrator state and counters.\n' }
const draft = { id: 'orchestrator-health', name: 'orchestrator_health', description: 'Read-only health and counters.', rationale: 'Agents can check availability before creating runs.', risk: 'low' as const, files: [toolFile, testFile, docsFile] }

function toolRun(content = JSON.stringify(draft), status: Run['status'] = 'completed'): Run {
  const request = toolPrRequest('Добавь инструмент проверки здоровья оркестратора', ['orchestrator_run', 'orchestrator_status', 'orchestrator_cancel'], 'ru')
  const route = heuristicRoute(request, { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills: [] }, { playbookId: 'tool_pr', roleIds: ['teamlead', 'reviewer'], expertRoleId: 'teamlead' })
  const playbook = getPlaybook('tool_pr')
  assert.ok(playbook)
  const run = createRun({ id: 'run-tool-pr-1', request, mode: 'demo', demo: true, playbook, routing: route, tasks: expandPlaybook(playbook, route, request), limits: DEFAULT_SETTINGS.review })
  const analyze = run.tasks.find(task => task.key === 'analyze')
  assert.ok(analyze)
  analyze.artifact = { summary: 'Tool proposal', content }
  run.status = status
  run.finishedAt = '2026-12-19T22:00:00.000Z'
  run.finalReviewRecord = { id: 'rev-tool-pr', taskId: run.id, round: 1, reviewerRoleId: 'teamlead', verdict: 'pass', summary: 'checked', findings: [], checks: [], criteria: [], source: 'demo', createdAt: '2026-12-19T22:00:00.000Z' }
  run.artifact = { summary: 'Tool proposal ready', content }
  return run
}

interface Fixture { service: ToolPrService; run: Run; saved: number }

function fixture(run: Run): Fixture {
  const holder: Fixture = { run, saved: 0, service: undefined as never }
  holder.service = {
    getRun: runId => (runId === holder.run.id ? holder.run : undefined),
    saveRun: next => { holder.run = next; holder.saved += 1; return Promise.resolve() },
  }
  return holder
}

const config: RepoPrConfig = { provider: 'github', repo: 'jegius/dsh-orchestrator', token: 'tok', baseBranch: 'main', apiBase: 'https://api.github.com' }

interface Recorded { method: string; url: string; body?: Record<string, unknown> }

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
}

function urlOf(input: string | URL | Request): string {
  if (typeof input === 'string') return input
  return input instanceof URL ? input.href : input.url
}

function fakeRepo(recorded: Recorded[]): typeof fetch {
  const hits = [
    { method: 'GET', suffix: '/git/ref/heads/main', body: { object: { sha: 'base-sha' } }, status: 200 },
    { method: 'POST', suffix: '/git/refs', body: { ref: 'refs/heads/branch' }, status: 201 },
    { method: 'PUT', suffix: '/contents/', body: { content: { sha: 'c' } }, status: 201 },
    { method: 'POST', suffix: '/pulls', body: { number: 12, html_url: 'https://github.com/jegius/dsh-orchestrator/pull/12' }, status: 201 },
  ]
  const impl = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = urlOf(input)
    const method = init?.method ?? 'GET'
    const raw = init?.body
    const body = typeof raw === 'string' ? (JSON.parse(raw) as Record<string, unknown>) : undefined
    recorded.push({ method, url, ...(body !== undefined ? { body } : {}) })
    const hit = hits.find(entry => entry.method === method && (entry.suffix === '/contents/' ? url.includes(entry.suffix) : url.endsWith(entry.suffix)))
    return Promise.resolve(hit === undefined ? jsonResponse({ message: 'not found' }, 404) : jsonResponse(hit.body, hit.status))
  }
  return impl
}

await test('openToolPrForRun opens a human-gated PR for a completed verified run and records it idempotently', async () => {
  const fix = fixture(toolRun())
  const recorded: Recorded[] = []
  const outcome = await openToolPrForRun(fix.service, fix.run.id, { config, fetchImpl: fakeRepo(recorded) })
  assert.deepEqual(outcome, { status: 'created', url: 'https://github.com/jegius/dsh-orchestrator/pull/12' })
  assert.equal(fix.saved, 1)
  const event = fix.run.events.find(item => item.type === 'tool_pr.created')
  assert.ok(event)
  assert.match(event.message, /human review and merge required/i)
  assert.ok((fix.run.artifact?.summary ?? '').includes('Tool PR (human gate): https://github.com/jegius/dsh-orchestrator/pull/12'))
  const prCall = recorded.find(entry => entry.url.endsWith('/pulls'))
  assert.ok(prCall)
  assert.match(String(prCall.body?.['body']), /Human gate \(mandatory\)/)
  assert.match(String(prCall.body?.['body']), /only opened this PR|cannot merge/i)
  assert.equal(recorded.some(entry => entry.url.includes('/merge')), false, 'host has no merge call')
  const again = await openToolPrForRun(fix.service, fix.run.id, { config, fetchImpl: fakeRepo(recorded) })
  assert.deepEqual(again, { status: 'already', reason: 'A tool PR was already created for this run.' })
  assert.equal(fix.saved, 1, 'idempotent: no second PR, no extra save')
  assert.equal(recorded.filter(entry => entry.url.endsWith('/pulls')).length, 1)
})

await test('openToolPrForRun skips without repo config, never merges, and reports the reason in the run', async () => {
  const fix = fixture(toolRun())
  const outcome = await openToolPrForRun(fix.service, fix.run.id, { env: {} })
  assert.equal(outcome.status, 'skipped')
  assert.match(outcome.reason ?? '', /ORCHESTRATOR_REPO/)
  assert.equal(fix.saved, 1)
  assert.ok(fix.run.events.some(item => item.type === 'tool_pr.skipped'))
  assert.ok((fix.run.artifact?.summary ?? '').includes('Tool PR not opened'))
  const retry = await openToolPrForRun(fix.service, fix.run.id, { config, fetchImpl: fakeRepo([]) })
  assert.equal(retry.status, 'created', 'a skipped run can be retried once the repo is configured')
})

await test('openToolPrForRun refuses unparsed, unsafe or unverified proposals and non-tool runs', async () => {
  const unparsed = fixture(toolRun('just prose'))
  const a = await openToolPrForRun(unparsed.service, unparsed.run.id, { config, fetchImpl: fakeRepo([]) })
  assert.equal(a.status, 'failed')
  assert.ok(unparsed.run.events.some(item => item.type === 'tool_pr.invalid'))

  const unsafeDraft = { ...draft, files: [{ ...toolFile, content: toolFile.content + '\nconst secret = process.env.TOKEN;\n' }, testFile, docsFile] }
  const unsafe = fixture(toolRun(JSON.stringify(unsafeDraft)))
  const b = await openToolPrForRun(unsafe.service, unsafe.run.id, { config, fetchImpl: fakeRepo([]) })
  assert.equal(b.status, 'failed')
  assert.match(b.reason ?? '', /Forbidden pattern/i)
  assert.equal(unsafe.saved, 1)

  const unverified = fixture(toolRun())
  delete unverified.run.finalReviewRecord
  const c = await openToolPrForRun(unverified.service, unverified.run.id, { config, fetchImpl: fakeRepo([]) })
  assert.equal(c.status, 'noop')
  assert.equal(unverified.saved, 0)

  const other = fixture(toolRun())
  other.run.playbookId = 'quick_answer'
  const d = await openToolPrForRun(other.service, other.run.id, { config, fetchImpl: fakeRepo([]) })
  assert.equal(d.status, 'noop')
})

await test('toolPrBody contains rationale, risk, files and the mandatory human checklist', () => {
  const run = toolRun()
  const body = toolPrBody(draft, run)
  assert.match(body, /Teamlead tool proposal: orchestrator_health/)
  assert.match(body, /Human gate \(mandatory\)/)
  assert.match(body, /- \[ \] Human reviewed/)
  assert.match(body, /- \[ \] CI/)
  assert.ok(body.includes('cannot merge'))
  assert.ok(body.includes('docs/tools/orchestrator-health.md'))
  assert.ok(body.includes('run-tool-pr-1'))
})
