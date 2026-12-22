/** Remote PR API for small-PR human review (GitHub/GitVerse): config/token resolution, open/find, fetch, reviews, close. */
import { compareUrl, parseRemoteRepo, remotePullUrl, remoteRepoFor, type RemoteComment, type RemoteProvider, type RemoteRepoRef, type RemoteReview } from '../core/remote-pr.ts'
import { originUrl } from './git-push.ts'
import { execFileAsync } from './service-helpers.ts'

export interface RemotePrConfig {
  repo: RemoteRepoRef
  token: string
  apiBase: string
}

export interface RemotePrDeps {
  env?: Record<string, string | undefined>
  fetchImpl?: typeof fetch
  ghToken?: () => Promise<string | undefined>
}

export interface RemotePrConfigResult {
  config?: RemotePrConfig
  repo?: RemoteRepoRef
  error?: string
}

export type RemotePullState = 'open' | 'merged' | 'closed'

export interface RemotePullInfo {
  url: string
  number: number
  state: RemotePullState
}

export interface OpenRemotePullInput {
  title: string
  body: string
  head: string
  base: string
}

export interface ApiResponse {
  ok: boolean
  status: number
  data: unknown
  message: string
}

const API_TIMEOUT_MS = 12_000
let ghTokenPromise: Promise<string | undefined> | undefined

async function ghAuthToken(): Promise<string | undefined> {
  ghTokenPromise ??= execFileAsync('gh', ['auth', 'token'], { timeout: 5000, encoding: 'utf8' })
    .then(result => {
      const token = (result.stdout ?? '').trim()
      return token === '' ? undefined : token
    })
    .catch(() => undefined)
  return await ghTokenPromise
}

function envText(env: Record<string, string | undefined>, key: string): string {
  return env[key]?.trim() ?? ''
}

function firstText(...values: string[]): string {
  return values.find(value => value !== '') ?? ''
}

function envOf(deps: RemotePrDeps): Record<string, string | undefined> {
  return deps.env ?? process.env
}

function providerFromEnv(env: Record<string, string | undefined>): RemoteProvider {
  return env['ORCHESTRATOR_REPO_PROVIDER']?.trim() === 'gitverse' ? 'gitverse' : 'github'
}

function overrideRepo(env: Record<string, string | undefined>): RemoteRepoRef | undefined {
  const raw = env['ORCHESTRATOR_PR_REPO']?.trim() ?? ''
  if (raw === '') return undefined
  const parts = raw.split('/').filter(part => part !== '')
  if (parts.length < 2) return undefined
  return remoteRepoFor(providerFromEnv(env), parts[0] ?? '', parts.slice(1).join('/'))
}

async function repoFromOrigin(root: string): Promise<RemoteRepoRef | undefined> {
  return parseRemoteRepo(await originUrl(root))
}

async function resolveToken(provider: RemoteProvider, deps: RemotePrDeps, env: Record<string, string | undefined>): Promise<string | undefined> {
  const gitverse = envText(env, 'GITVERSE_TOKEN')
  if (provider === 'gitverse') return gitverse === '' ? undefined : gitverse
  const envToken = firstText(envText(env, 'GITHUB_TOKEN'), envText(env, 'GH_TOKEN'))
  if (envToken !== '') return envToken
  return await (deps.ghToken ?? ghAuthToken)()
}

function tokenHint(provider: RemoteProvider): string {
  return provider === 'gitverse' ? 'set GITVERSE_TOKEN' : 'set GITHUB_TOKEN/GH_TOKEN or login with gh'
}

/**
 * Resolve remote PR API config for a run workspace. Repository comes from ORCHESTRATOR_PR_REPO override or origin;
 * token from provider env vars (GitHub falls back to gh auth token); API base can be overridden by ORCHESTRATOR_API_BASE.
 */
export async function remotePrConfigForRoot(root: string, deps: RemotePrDeps = {}): Promise<RemotePrConfigResult> {
  const env = envOf(deps)
  const repo = overrideRepo(env) ?? await repoFromOrigin(root)
  if (repo === undefined) return { error: 'origin remote is not GitHub/GitVerse (set ORCHESTRATOR_PR_REPO=owner/repo to enable remote PRs)' }
  const token = await resolveToken(repo.provider, deps, env)
  if (token === undefined || token === '') return { repo, error: 'no ' + (repo.provider === 'gitverse' ? 'GitVerse' : 'GitHub') + ' token (' + tokenHint(repo.provider) + ')' }
  const apiBaseOverride = envText(env, 'ORCHESTRATOR_API_BASE')
  const apiBase = (apiBaseOverride === '' ? repo.apiBase : apiBaseOverride).replace(/\/+$/, '')
  return { repo, config: { repo, token, apiBase } }
}

function headersFor(config: RemotePrConfig, hasBody: boolean): Record<string, string> {
  const base: Record<string, string> = {
    Authorization: 'Bearer ' + config.token,
    Accept: config.repo.provider === 'gitverse' ? 'application/vnd.gitverse.object+json;version=1' : 'application/vnd.github+json',
    'User-Agent': 'dsh-orchestrator',
  }
  return hasBody ? { ...base, 'Content-Type': 'application/json' } : base
}

function parseApiData(text: string): unknown {
  if (text === '') return {}
  try {
    return JSON.parse(text) as unknown
  } catch {
    return { message: text.slice(0, 300) }
  }
}

function apiMessage(record: Record<string, unknown> | undefined, text: string, status: number): string {
  const message = typeof record?.['message'] === 'string' ? record['message'] : (typeof record?.['error'] === 'string' ? record['error'] : '')
  if (message !== '') return message
  return text === '' ? 'HTTP ' + String(status) : text.slice(0, 200)
}

async function toApiResponse(response: Response): Promise<ApiResponse> {
  const text = await response.text()
  const data = parseApiData(text)
  return { ok: response.ok, status: response.status, data, message: apiMessage(asRecord(data), text, response.status) }
}

/** Low-level provider API request; never throws for HTTP errors (callers inspect ok/status). */
export async function remoteApiRequest(input: { config: RemotePrConfig; method: 'GET' | 'POST' | 'PATCH'; path: string; body?: unknown; fetchImpl?: typeof fetch }): Promise<ApiResponse> {
  const { config, method, path, body } = input
  const fetchImpl = input.fetchImpl ?? fetch
  try {
    const response = await fetchImpl(config.apiBase + path, {
      method,
      headers: headersFor(config, body !== undefined),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    })
    return await toApiResponse(response)
  } catch (error) {
    return { ok: false, status: 0, data: undefined, message: error instanceof Error ? error.message : 'network error' }
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined
}

function textField(record: Record<string, unknown>, key: string): string {
  const value = record[key]
  return typeof value === 'string' ? value : ''
}

function pullState(record: Record<string, unknown>): RemotePullState {
  if (record['merged'] === true || typeof record['merged_at'] === 'string') return 'merged'
  return textField(record, 'state').toLowerCase() === 'closed' ? 'closed' : 'open'
}

function pullUrl(record: Record<string, unknown>, repo: RemoteRepoRef, number: number): string {
  const candidates = [record['html_url'], record['web_url'], record['url']]
  const found = candidates.find(candidate => typeof candidate === 'string' && /^https?:\/\//.test(candidate))
  if (typeof found === 'string') return found
  return remotePullUrl(repo, number) ?? ''
}

function parsePull(record: Record<string, unknown>, repo: RemoteRepoRef): RemotePullInfo | undefined {
  const number = typeof record['number'] === 'number' ? record['number'] : (typeof record['iid'] === 'number' ? record['iid'] : undefined)
  if (number === undefined) return undefined
  const url = pullUrl(record, repo, number)
  if (url === '') return undefined
  return { url, number, state: pullState(record) }
}

async function findPullByBranch(config: RemotePrConfig, input: { head: string; base: string; fetchImpl?: typeof fetch }): Promise<RemotePullInfo | undefined> {
  const query = new URLSearchParams({ state: 'all', head: config.repo.owner + ':' + input.head, base: input.base, per_page: '20' })
  const response = await remoteApiRequest({ config, method: 'GET', path: '/repos/' + config.repo.fullName + '/pulls?' + query.toString(), ...(input.fetchImpl !== undefined ? { fetchImpl: input.fetchImpl } : {}) })
  if (!response.ok || !Array.isArray(response.data)) return undefined
  for (const item of response.data) {
    const record = asRecord(item)
    if (record === undefined) continue
    const parsed = parsePull(record, config.repo)
    if (parsed !== undefined) return parsed
  }
  return undefined
}

/** Open a PR for an already-pushed branch, or reuse the existing PR for the same head/base (idempotent). */
export async function openOrFindRemotePull(config: RemotePrConfig, input: OpenRemotePullInput, fetchImpl?: typeof fetch): Promise<RemotePullInfo> {
  const options = fetchImpl !== undefined ? { fetchImpl } : {}
  const found = await findPullByBranch(config, { head: input.head, base: input.base, ...options })
  if (found !== undefined) return found
  const created = await remoteApiRequest({ config, method: 'POST', path: '/repos/' + config.repo.fullName + '/pulls', body: { title: input.title, body: input.body, head: input.head, base: input.base }, ...options })
  if (created.ok) {
    const parsed = parsePull(asRecord(created.data) ?? {}, config.repo)
    if (parsed !== undefined) return parsed
    throw new Error('provider created a PR without a URL/number')
  }
  if (created.status === 422) {
    const existing = await findPullByBranch(config, { head: input.head, base: input.base, ...options })
    if (existing !== undefined) return existing
  }
  throw new Error('could not open PR (' + String(created.status) + '): ' + created.message)
}

/** Fetch one remote PR's state and URL. */
export async function fetchRemotePull(config: RemotePrConfig, number: number, fetchImpl?: typeof fetch): Promise<RemotePullInfo> {
  const response = await remoteApiRequest({ config, method: 'GET', path: '/repos/' + config.repo.fullName + '/pulls/' + String(number), ...(fetchImpl !== undefined ? { fetchImpl } : {}) })
  if (!response.ok) throw new Error('could not read PR #' + String(number) + ': ' + response.message)
  const parsed = parsePull(asRecord(response.data) ?? {}, config.repo)
  if (parsed === undefined) throw new Error('provider returned an invalid PR #' + String(number))
  return parsed
}

function parseReview(item: unknown): RemoteReview | undefined {
  const record = asRecord(item)
  if (record === undefined) return undefined
  const user = asRecord(record['user']) ?? asRecord(record['author'])
  const reviewer = typeof user?.['login'] === 'string' ? user['login'] : textField(record, 'reviewer')
  const state = textField(record, 'state')
  if (reviewer === '' || state === '') return undefined
  const submittedAt = textField(record, 'submitted_at')
  return { reviewer, state, ...(submittedAt !== '' ? { submittedAt } : {}) }
}

/** Fetch submitted reviews for a remote PR (latest decisive review per reviewer is summarized in core/remote-pr). */
export async function fetchRemoteReviews(config: RemotePrConfig, number: number, fetchImpl?: typeof fetch): Promise<RemoteReview[]> {
  const response = await remoteApiRequest({ config, method: 'GET', path: '/repos/' + config.repo.fullName + '/pulls/' + String(number) + '/reviews?per_page=100', ...(fetchImpl !== undefined ? { fetchImpl } : {}) })
  if (!response.ok) throw new Error('could not read PR #' + String(number) + ' reviews: ' + response.message)
  if (!Array.isArray(response.data)) return []
  return response.data.map(parseReview).filter((review): review is RemoteReview => review !== undefined)
}

function parseIssueComment(item: unknown): RemoteComment | undefined {
  const record = asRecord(item)
  if (record === undefined) return undefined
  const user = asRecord(record['user']) ?? asRecord(record['author'])
  const author = typeof user?.['login'] === 'string' ? user['login'] : textField(record, 'author')
  const body = textField(record, 'body')
  if (author === '' || body === '') return undefined
  const association = textField(record, 'author_association')
  const createdAt = textField(record, 'created_at')
  return { author, body, ...(association !== '' ? { association } : {}), ...(createdAt !== '' ? { createdAt } : {}) }
}

/** Fetch PR issue comments (used for explicit owner/collaborator `/approve` fallback approval). */
export async function fetchRemoteIssueComments(config: RemotePrConfig, number: number, fetchImpl?: typeof fetch): Promise<RemoteComment[]> {
  const response = await remoteApiRequest({ config, method: 'GET', path: '/repos/' + config.repo.fullName + '/issues/' + String(number) + '/comments?per_page=100', ...(fetchImpl !== undefined ? { fetchImpl } : {}) })
  if (!response.ok) throw new Error('could not read PR #' + String(number) + ' comments: ' + response.message)
  if (!Array.isArray(response.data)) return []
  return response.data.map(parseIssueComment).filter((comment): comment is RemoteComment => comment !== undefined)
}

/** Close a remote PR after the local human-gate merge (best-effort comment + close). */
export async function closeRemotePull(config: RemotePrConfig, input: { number: number; comment: string }, fetchImpl?: typeof fetch): Promise<void> {
  const options = fetchImpl !== undefined ? { fetchImpl } : {}
  await remoteApiRequest({ config, method: 'POST', path: '/repos/' + config.repo.fullName + '/issues/' + String(input.number) + '/comments', body: { body: input.comment }, ...options })
  const closed = await remoteApiRequest({ config, method: 'PATCH', path: '/repos/' + config.repo.fullName + '/pulls/' + String(input.number), body: { state: 'closed' }, ...options })
  if (!closed.ok) throw new Error('could not close PR #' + String(input.number) + ': ' + closed.message)
}

/** GitHub compare/new-PR fallback URL for the branch (undefined for non-GitHub or unsupported remotes). */
export function compareFallbackUrl(repo: RemoteRepoRef | undefined, base: string, branch: string): string | undefined {
  return repo === undefined ? undefined : compareUrl(repo, base, branch)
}
