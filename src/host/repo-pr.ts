/**
 * Human-gated tool PRs against the plugin repository (GitHub or GitVerse).
 * Creates a branch, commits the proposed files and opens a pull request.
 * It intentionally has no merge operation: merging is the human gate.
 */
export type RepoProvider = 'github' | 'gitverse'

export interface RepoPrConfig {
  provider: RepoProvider
  /** owner/repo */
  repo: string
  token: string
  baseBranch: string
  apiBase: string
}

export interface RepoPrFile {
  path: string
  content: string
}

export interface OpenPrInput {
  title: string
  body: string
  branch: string
  files: readonly RepoPrFile[]
}

export interface OpenPrResult {
  url: string
  number?: number
  branch: string
}

const API_BASE: Record<RepoProvider, string> = {
  github: 'https://api.github.com',
  gitverse: 'https://api.gitverse.ru',
}

function envText(env: Record<string, string | undefined>, key: string): string {
  return env[key]?.trim() ?? ''
}

function tokenFor(provider: RepoProvider, env: Record<string, string | undefined>): string {
  return provider === 'gitverse' ? envText(env, 'GITVERSE_TOKEN') : (envText(env, 'GITHUB_TOKEN') === '' ? envText(env, 'GH_TOKEN') : envText(env, 'GITHUB_TOKEN'))
}

/** Read repo PR configuration from env; undefined when the repository/token is not configured. */
export function repoPrConfigFromEnv(env: Record<string, string | undefined>): RepoPrConfig | undefined {
  const repo = envText(env, 'ORCHESTRATOR_REPO')
  if (repo === '') return undefined
  const provider: RepoProvider = envText(env, 'ORCHESTRATOR_REPO_PROVIDER') === 'gitverse' ? 'gitverse' : 'github'
  const token = tokenFor(provider, env)
  if (token === '') return undefined
  const baseBranch = envText(env, 'ORCHESTRATOR_BASE_BRANCH')
  const apiBase = envText(env, 'ORCHESTRATOR_API_BASE')
  return {
    provider,
    repo,
    token,
    baseBranch: baseBranch === '' ? 'main' : baseBranch,
    apiBase: apiBase === '' ? API_BASE[provider] : apiBase,
  }
}

function headers(config: RepoPrConfig): Record<string, string> {
  return {
    Authorization: 'Bearer ' + config.token,
    Accept: config.provider === 'gitverse' ? 'application/vnd.gitverse.object+json;version=1' : 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': 'dsh-orchestrator',
  }
}

interface ApiContext {
  config: RepoPrConfig
  fetchImpl: typeof fetch
}

async function api(ctx: ApiContext, method: 'GET' | 'POST' | 'PUT', path: string, body: unknown): Promise<Record<string, unknown>> {
  const { config, fetchImpl } = ctx
  const response = await fetchImpl(config.apiBase + path, {
    method,
    headers: headers(config),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
  const text = await response.text()
  let parsed: unknown
  try {
    parsed = text === '' ? {} : (JSON.parse(text) as unknown)
  } catch {
    parsed = { message: text.slice(0, 300) }
  }
  const record = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
  if (!response.ok) {
    const message = typeof record['message'] === 'string' ? record['message'] : text.slice(0, 200)
    throw new Error('Repository API ' + method + ' ' + path + ' failed (' + String(response.status) + '): ' + message)
  }
  return record
}

function base64(content: string): string {
  return Buffer.from(content, 'utf8').toString('base64')
}

function shaOf(record: Record<string, unknown>): string | undefined {
  const object = record['object']
  if (object !== null && typeof object === 'object' && !Array.isArray(object)) {
    const sha = (object as Record<string, unknown>)['sha']
    if (typeof sha === 'string') return sha
  }
  return typeof record['sha'] === 'string' ? record['sha'] : undefined
}

interface CommitContext {
  config: RepoPrConfig
  branch: string
  message: string
  files: readonly RepoPrFile[]
  fetchImpl: typeof fetch
}

async function commitFiles(ctx: CommitContext, index: number): Promise<void> {
  const file = ctx.files[index]
  if (file === undefined) return
  await api({ config: ctx.config, fetchImpl: ctx.fetchImpl }, 'PUT', '/repos/' + ctx.config.repo + '/contents/' + file.path.split('/').map(encodeURIComponent).join('/'), {
    message: ctx.message + ': ' + file.path,
    content: base64(file.content),
    branch: ctx.branch,
  })
  await commitFiles(ctx, index + 1)
}

/** Create a branch with the proposed files and open a pull request. Never merges. */
export async function openPullRequest(config: RepoPrConfig, input: OpenPrInput, fetchImpl: typeof fetch = fetch): Promise<OpenPrResult> {
  const repoPath = '/repos/' + config.repo
  const ctx: ApiContext = { config, fetchImpl }
  const baseRef = await api(ctx, 'GET', repoPath + '/git/ref/heads/' + encodeURIComponent(config.baseBranch), undefined)
  const baseSha = shaOf(baseRef)
  if (baseSha === undefined) throw new Error('Could not resolve base branch ' + config.baseBranch + ' of ' + config.repo)
  await api(ctx, 'POST', repoPath + '/git/refs', { ref: 'refs/heads/' + input.branch, sha: baseSha })
  await commitFiles({ config, branch: input.branch, message: input.title, files: input.files, fetchImpl }, 0)
  const pr = await api(ctx, 'POST', repoPath + '/pulls', {
    title: input.title,
    head: input.branch,
    base: config.baseBranch,
    body: input.body,
  })
  const url = typeof pr['html_url'] === 'string' ? pr['html_url'] : typeof pr['web_url'] === 'string' ? pr['web_url'] : typeof pr['url'] === 'string' ? pr['url'] : ''
  if (url === '') throw new Error('Repository API created a pull request without a URL.')
  return { url, ...(typeof pr['number'] === 'number' ? { number: pr['number'] } : {}), branch: input.branch }
}
