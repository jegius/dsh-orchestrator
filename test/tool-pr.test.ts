/** Tool PR: teamlead-designed community tools, human-gated pull requests and dynamic loading. */
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import {
  BUILTIN_PLAYBOOKS,
  BUILTIN_ROLES,
  DEFAULT_SETTINGS,
  createRun,
  expandPlaybook,
  getPlaybook,
  heuristicRoute,
  parseToolPrDraft,
  toolPrDraftFromRun,
  toolPrRequest,
  validateToolPrDraft,
  type Run,
} from '../src/core/index.ts'
import { openPullRequest, repoPrConfigFromEnv, type RepoPrConfig } from '../src/host/repo-pr.ts'
import { loadCommunityTools } from '../src/host/community-tools.ts'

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
const draft = {
  id: 'orchestrator-health',
  name: 'orchestrator_health',
  description: 'Read-only health and counters for the orchestrator.',
  rationale: 'Lets agents check orchestrator availability and state size before creating runs.',
  risk: 'low' as const,
  files: [toolFile, testFile, docsFile],
}

function toolRun(content = JSON.stringify(draft)): Run {
  const request = toolPrRequest('Добавь инструмент проверки здоровья оркестратора', ['orchestrator_run', 'orchestrator_status', 'orchestrator_cancel'], 'ru')
  const route = heuristicRoute(request, { playbooks: BUILTIN_PLAYBOOKS, roles: BUILTIN_ROLES, skills: [] }, { playbookId: 'tool_pr', roleIds: ['teamlead', 'reviewer'], expertRoleId: 'teamlead' })
  const playbook = getPlaybook('tool_pr')
  assert.ok(playbook)
  const run = createRun({ id: 'run-tool-pr', request, mode: 'demo', demo: true, playbook, routing: route, tasks: expandPlaybook(playbook, route, request), limits: DEFAULT_SETTINGS.review })
  const analyze = run.tasks.find(task => task.key === 'analyze')
  assert.ok(analyze)
  analyze.artifact = { summary: 'Tool proposal', content }
  run.status = 'completed'
  run.finishedAt = '2026-12-19T22:00:00.000Z'
  run.finalReviewRecord = { id: 'rev-tool-pr', taskId: run.id, round: 1, reviewerRoleId: 'teamlead', verdict: 'pass', summary: 'Tool proposal checked.', findings: [], checks: [], criteria: [], source: 'demo', createdAt: '2026-12-19T22:00:00.000Z' }
  run.artifact = { summary: 'Tool proposal ready', content }
  return run
}

await test('toolPrRequest: describes contract, files, existing tools and mandatory human gate', () => {
  const prompt = toolPrRequest('Добавь инструмент проверки здоровья оркестратора', ['orchestrator_run', 'orchestrator_status'], 'ru')
  assert.match(prompt, /^Tool PR for a new orchestrator tool: /)
  assert.ok(prompt.includes('orchestrator_run'))
  assert.ok(prompt.includes('src/host/community-tools/<id>.ts'))
  assert.ok(prompt.includes('test/community-tool-<id>.test.ts'))
  assert.ok(prompt.includes('docs/tools/<id>.md'))
  assert.match(prompt, /human/i)
  assert.match(prompt, /never merge/i)
  assert.ok(prompt.includes('defineTool'))
  assert.match(prompt, /child_process|process\.env|eval\(/)
})

await test('parseToolPrDraft + validateToolPrDraft: safe valid draft passes; unsafe paths/patterns/duplicates fail', () => {
  const parsed = parseToolPrDraft(JSON.stringify(draft))
  assert.ok(parsed)
  assert.equal(parsed.id, 'orchestrator-health')
  assert.equal(parsed.files.length, 3)
  assert.deepEqual(validateToolPrDraft(parsed, ['orchestrator_run']), [])
  assert.equal(parseToolPrDraft('prose'), undefined)
  assert.equal(parseToolPrDraft(JSON.stringify({ ...draft, id: 'Bad Id' })), undefined)
  assert.equal(parseToolPrDraft(JSON.stringify({ ...draft, risk: 'extreme' })), undefined)
  const badPath = { ...parsed, files: [{ ...toolFile, path: 'src/host/tools.ts' }] }
  assert.ok(validateToolPrDraft(badPath, []).some(error => error.includes('not allowed')))
  const forbidden = { ...parsed, files: [{ ...toolFile, content: toolFile.content + '\nconst x = process.env.SECRET;\n' }, testFile, docsFile] }
  assert.ok(validateToolPrDraft(forbidden, []).some(error => error.toLowerCase().includes('forbidden')))
  const noDefine = { ...parsed, files: [{ ...toolFile, content: 'export default function x() {}' }, testFile, docsFile] }
  assert.ok(validateToolPrDraft(noDefine, []).some(error => error.includes('defineTool')))
  assert.ok(validateToolPrDraft(parsed, ['orchestrator_health']).some(error => error.includes('already')))
  assert.equal(parseToolPrDraft(JSON.stringify({ ...draft, name: 'Health' })), undefined, 'DSH tool names must be orchestrator_<slug>')
})

await test('tool_pr playbook: teamlead proposes, reviewer verifies safety/tests, teamlead final gate; draft extracted from run', () => {
  const playbook = getPlaybook('tool_pr')
  assert.ok(playbook)
  assert.equal(playbook.finalReview.required, true)
  assert.equal(playbook.finalReview.reviewerRoleId, 'teamlead')
  const run = toolRun()
  const analyze = run.tasks.find(task => task.key === 'analyze')
  const verify = run.tasks.find(task => task.key === 'verify')
  assert.ok(analyze)
  assert.ok(verify)
  assert.equal(analyze.roleId, 'teamlead')
  assert.equal(verify.roleId, 'reviewer')
  assert.deepEqual(verify.dependsOn, [analyze.id])
  assert.equal(analyze.stage, 'tool_pr')
  assert.equal(run.tasks.some(task => task.producesCode === true), false)
  const extracted = toolPrDraftFromRun(run)
  assert.ok(extracted.draft)
  assert.equal(extracted.draft.id, 'orchestrator-health')
})

await test('repoPrConfigFromEnv: github/gitverse configuration, tokens and defaults; missing config is undefined', () => {
  assert.equal(repoPrConfigFromEnv({}), undefined)
  const github = repoPrConfigFromEnv({ ORCHESTRATOR_REPO: 'jegius/dsh-orchestrator', GITHUB_TOKEN: 't' })
  assert.ok(github)
  assert.equal(github.provider, 'github')
  assert.equal(github.apiBase, 'https://api.github.com')
  assert.equal(github.baseBranch, 'main')
  const gitverse = repoPrConfigFromEnv({ ORCHESTRATOR_REPO_PROVIDER: 'gitverse', ORCHESTRATOR_REPO: 'jegius/dsh-orchestrator', GITVERSE_TOKEN: 'gv', ORCHESTRATOR_BASE_BRANCH: 'master' })
  assert.ok(gitverse)
  assert.equal(gitverse.provider, 'gitverse')
  assert.equal(gitverse.apiBase, 'https://api.gitverse.ru')
  assert.equal(gitverse.baseBranch, 'master')
  assert.equal(repoPrConfigFromEnv({ ORCHESTRATOR_REPO: 'jegius/x' }), undefined, 'token is required')
})

interface Recorded { method: string; url: string; body?: Record<string, unknown>; auth?: string }

function urlOf(input: string | URL | Request): string {
  if (typeof input === 'string') return input
  return input instanceof URL ? input.href : input.url
}

function bodyOf(init?: RequestInit): Record<string, unknown> | undefined {
  const raw = init?.body
  return typeof raw === 'string' ? (JSON.parse(raw) as Record<string, unknown>) : undefined
}

function requestOf(input: string | URL | Request, init?: RequestInit): Recorded {
  const method = init?.method ?? 'GET'
  const auth = new Headers(init?.headers).get('authorization') ?? undefined
  const body = bodyOf(init)
  return { method, url: urlOf(input), ...(body !== undefined ? { body } : {}), ...(auth !== undefined ? { auth } : {}) }
}

function stringField(record: Record<string, unknown> | undefined, key: string): string {
  const value = record?.[key]
  return typeof value === 'string' ? value : ''
}

function hasLongContent(entry: Recorded): boolean {
  const content = entry.body?.['content']
  return typeof content === 'string' && content.length > 20
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
}

interface RouteHit { method: string; url: string; body: unknown; status: number }

function fakeFetch(recorded: Recorded[], hits: RouteHit[], fallback?: (method: string, url: string) => Response | undefined): typeof fetch {
  return ((input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request = requestOf(input, init)
    recorded.push(request)
    const other = fallback?.(request.method, request.url)
    if (other !== undefined) return Promise.resolve(other)
    const hit = hits.find(route => route.method === request.method && request.url.endsWith(route.url))
    return Promise.resolve(hit === undefined ? jsonResponse({ message: 'not found' }, 404) : jsonResponse(hit.body, hit.status))
  })
}

function githubFetch(recorded: Recorded[]): typeof fetch {
  return fakeFetch(recorded, [
    { method: 'GET', url: '/git/ref/heads/main', body: { object: { sha: 'base-sha' } }, status: 200 },
    { method: 'POST', url: '/git/refs', body: { ref: 'refs/heads/x' }, status: 201 },
    { method: 'PUT', url: '/contents/', body: { content: { sha: 'c' } }, status: 201 },
    { method: 'POST', url: '/pulls', body: { number: 7, html_url: 'https://github.com/jegius/dsh-orchestrator/pull/7' }, status: 201 },
  ], (method, url) => (method === 'PUT' && url.includes('/contents/') ? jsonResponse({ content: { sha: 'c' } }, 201) : undefined))
}

const githubConfig: RepoPrConfig = { provider: 'github', repo: 'jegius/dsh-orchestrator', token: 'tok', baseBranch: 'main', apiBase: 'https://api.github.com' }

function assertBranchAndCommits(recorded: Recorded[], branch: string): void {
  const base = recorded[0]
  assert.equal(base?.method, 'GET')
  assert.ok((base?.url ?? '').endsWith('/repos/jegius/dsh-orchestrator/git/ref/heads/main'))
  assert.equal(base?.auth, 'Bearer tok')
  const ref = recorded[1]
  assert.equal(ref?.url, 'https://api.github.com/repos/jegius/dsh-orchestrator/git/refs')
  assert.equal(ref?.body?.['ref'], 'refs/heads/' + branch)
  assert.equal(ref?.body?.['sha'], 'base-sha')
  const puts = recorded.filter(entry => entry.method === 'PUT')
  assert.equal(puts.length, 3)
  assert.ok(puts.every(entry => entry.url.includes('/contents/')))
  assert.ok(puts.every(entry => entry.body?.['branch'] === branch))
  assert.ok(puts.every(hasLongContent))
}

function assertPullRequest(recorded: Recorded[], branch: string): void {
  const pr = recorded.at(-1)
  assert.equal(pr?.method, 'POST')
  assert.equal(pr?.url, 'https://api.github.com/repos/jegius/dsh-orchestrator/pulls')
  assert.equal(pr?.body?.['head'], branch)
  assert.equal(pr?.body?.['base'], 'main')
  assert.ok(stringField(pr?.body, 'body').includes('Human gate'))
  assert.equal(recorded.some(entry => entry.url.includes('/merge')), false, 'the orchestrator must never merge a tool PR')
}

await test('openPullRequest: creates branch, commits each file and opens a PR; never merges; includes human gate body', async () => {
  const recorded: Recorded[] = []
  const branch = 'orchestrator/tool-orchestrator-health-abc'
  const result = await openPullRequest(githubConfig, {
    title: 'feat(tool): orchestrator health',
    body: '## Human gate\n- [ ] reviewed\n- [ ] merged by human',
    branch,
    files: draft.files,
  }, githubFetch(recorded))
  assert.equal(result.url, 'https://github.com/jegius/dsh-orchestrator/pull/7')
  assert.equal(result.number, 7)
  assertBranchAndCommits(recorded, branch)
  assertPullRequest(recorded, branch)
})

await test('openPullRequest: gitverse uses its API base and headers, and surfaces API errors', async () => {
  const recorded: Recorded[] = []
  const config: RepoPrConfig = { ...githubConfig, provider: 'gitverse', token: 'gv-token', apiBase: 'https://api.gitverse.ru' }
  const fetchImpl = githubFetch(recorded)
  await openPullRequest(config, { title: 't', body: 'b', branch: 'orchestrator/tool-x', files: [toolFile] }, fetchImpl)
  assert.ok(recorded.every(entry => entry.url.startsWith('https://api.gitverse.ru/')))
  assert.ok(recorded.every(entry => entry.auth === 'Bearer gv-token'))
  const failing: typeof fetch = () => Promise.resolve(jsonResponse({ message: 'nope' }, 403))
  await assert.rejects(openPullRequest(githubConfig, { title: 't', body: 'b', branch: 'b', files: [toolFile] }, failing), /403|nope/)
})

await test('loadCommunityTools: imports valid modules from a directory, calls their default registrar and skips broken files', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'orch-community-tools-'))
  try {
    await writeFile(path.join(dir, 'good.mjs'), "export default (ctx) => { ctx.registered.push('good') }\n")
    await writeFile(path.join(dir, 'also-good.mjs'), "export default (ctx) => { ctx.registered.push('also') }\n")
    await writeFile(path.join(dir, 'broken.mjs'), 'export default (ctx) => { throw new Error("boom") }\n')
    await writeFile(path.join(dir, 'invalid.mjs'), 'export default 42\n')
    await writeFile(path.join(dir, 'README.md'), '# docs\n')
    const registered: string[] = []
    const count = await loadCommunityTools({ registered } as never, {} as never, pathToFileURL(dir + path.sep))
    assert.equal(count, 2)
    assert.deepEqual(registered.sort(), ['also', 'good'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
