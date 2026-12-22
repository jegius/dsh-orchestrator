/** Remote review links and approval summarization for small PRs (GitHub / GitVerse). Pure helpers. */
export type RemoteProvider = 'github' | 'gitverse'

export type RemoteReviewState = 'pending' | 'approved' | 'changes_requested' | 'merged' | 'closed' | 'unavailable'

export interface RemoteRepoRef {
  provider: RemoteProvider
  host: string
  owner: string
  repo: string
  fullName: string
  htmlBase: string
  apiBase: string
}

export interface RemoteReview {
  reviewer: string
  state: string
  submittedAt?: string
}

export interface RemoteComment {
  author: string
  body: string
  association?: string
  createdAt?: string
}

const APPROVER_ASSOCIATIONS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR', 'ADMIN', 'MAINTAINER'])

export interface ApprovalSummary {
  state: 'pending' | 'approved' | 'changes_requested'
  approvers: string[]
  changesRequestedBy: string[]
}

const HOSTS: Record<string, { provider: RemoteProvider; htmlBase: string; apiBase: string }> = {
  'github.com': { provider: 'github', htmlBase: 'https://github.com', apiBase: 'https://api.github.com' },
  'gitverse.ru': { provider: 'gitverse', htmlBase: 'https://gitverse.ru', apiBase: 'https://api.gitverse.ru' },
}

/** Build a repo reference for a known provider and owner/repo (e.g. ORCHESTRATOR_PR_REPO override). */
export function remoteRepoFor(provider: RemoteProvider, owner: string, repo: string): RemoteRepoRef | undefined {
  const host = Object.values(HOSTS).find(item => item.provider === provider)
  if (host === undefined) return undefined
  return repoRef(new URL(host.htmlBase).hostname, owner, repo)
}

function repoRef(hostKey: string, owner: string, repo: string): RemoteRepoRef | undefined {
  const host = HOSTS[hostKey.toLowerCase()]
  if (host === undefined || owner === '' || repo === '') return undefined
  const clean = repo.replace(/\.git$/, '')
  return { provider: host.provider, host: hostKey.toLowerCase(), owner, repo: clean, fullName: owner + '/' + clean, htmlBase: host.htmlBase, apiBase: host.apiBase }
}

function remoteParts(raw: string): { host: string; pathText: string } | undefined {
  const scp = /^(?:[^@/]+@)?([^:/]+):([^/]+)\/(.+?)(?:\.git)?\/?$/.exec(raw)
  if (scp !== null && !raw.includes('://')) return { host: scp[1] ?? '', pathText: (scp[2] ?? '') + '/' + (scp[3] ?? '') }
  try {
    const url = new URL(raw)
    return { host: url.hostname, pathText: url.pathname.replace(/^\/+/, '') }
  } catch {
    return undefined
  }
}

/** Parse a git remote URL (https, ssh://, scp-like) into a GitHub/GitVerse repo reference; undefined for other remotes. */
export function parseRemoteRepo(remoteUrl: string | undefined): RemoteRepoRef | undefined {
  const raw = (remoteUrl ?? '').trim()
  if (raw === '') return undefined
  const parts = remoteParts(raw)
  if (parts === undefined) return undefined
  const pathParts = parts.pathText.replace(/\.git$/, '').split('/').filter(part => part !== '')
  if (pathParts.length < 2) return undefined
  return repoRef(parts.host, pathParts[0] ?? '', pathParts.slice(1).join('/'))
}

function slugPath(branch: string): string {
  return branch.split('/').map(segment => encodeURIComponent(segment)).join('/')
}

/** GitHub compare/new-PR URL (fallback when the API token is not available; not an existing PR page). */
export function compareUrl(repo: RemoteRepoRef, base: string, branch: string): string | undefined {
  if (repo.provider !== 'github') return undefined
  return repo.htmlBase + '/' + repo.owner + '/' + repo.repo + '/compare/' + slugPath(base) + '...' + slugPath(branch) + '?expand=1'
}

/** Canonical PR URL when a provider returns only a number. */
export function remotePullUrl(repo: RemoteRepoRef, number: number): string | undefined {
  if (repo.provider === 'github') return repo.htmlBase + '/' + repo.owner + '/' + repo.repo + '/pull/' + String(number)
  return undefined
}

const DECISIVE = new Set(['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'])

function decisiveByReviewer(reviews: readonly RemoteReview[]): RemoteReview[] {
  const latest = new Map<string, RemoteReview>()
  for (const review of reviews) {
    const reviewer = review.reviewer.trim()
    const state = review.state.trim().toUpperCase()
    if (reviewer === '' || !DECISIVE.has(state)) continue
    const previous = latest.get(reviewer)
    if (previous === undefined || (review.submittedAt ?? '') >= (previous.submittedAt ?? '')) latest.set(reviewer, { reviewer, state, ...(review.submittedAt !== undefined ? { submittedAt: review.submittedAt } : {}) })
  }
  return [...latest.values()]
}

/**
 * Summarize provider reviews: latest decisive review per reviewer (APPROVED/CHANGES_REQUESTED/DISMISSED).
 * Approved only when at least one reviewer approved and no reviewer's latest decisive state requests changes.
 */
export function summarizeReviews(reviews: readonly RemoteReview[]): ApprovalSummary {
  const decisive = decisiveByReviewer(reviews)
  const approvers = decisive.filter(review => review.state === 'APPROVED').map(review => review.reviewer).sort()
  const changesRequestedBy = decisive.filter(review => review.state === 'CHANGES_REQUESTED').map(review => review.reviewer).sort()
  if (changesRequestedBy.length > 0) return { state: 'changes_requested', approvers, changesRequestedBy }
  if (approvers.length > 0) return { state: 'approved', approvers, changesRequestedBy }
  return { state: 'pending', approvers, changesRequestedBy }
}

/** Review state for a PR given its remote PR state (open/merged/closed) and submitted reviews. */
/** Explicit owner/collaborator `/approve` PR comments (used when GitHub forbids self-approval of one's own PR). */
export function commentApprovers(comments: readonly RemoteComment[]): string[] {
  const users = new Set<string>()
  for (const comment of comments) {
    if (!/^\/approve(?:\s|$)/i.test(comment.body.trim())) continue
    const association = (comment.association ?? '').trim().toUpperCase()
    if (!APPROVER_ASSOCIATIONS.has(association)) continue
    const author = comment.author.trim()
    if (author !== '') users.add(author)
  }
  return [...users].sort()
}

function withCommentApprovals(summary: ApprovalSummary, comments: readonly RemoteComment[]): ApprovalSummary {
  const commenters = commentApprovers(comments)
  if (commenters.length === 0) return summary
  if (summary.state === 'changes_requested') return summary
  return { state: 'approved', approvers: [...new Set([...summary.approvers, ...commenters])].sort(), changesRequestedBy: [] }
}

/** Review state for a PR given its remote PR state, submitted reviews and `/approve` comments. */
export function reviewStateFor(remoteState: 'open' | 'merged' | 'closed', reviews: readonly RemoteReview[], comments: readonly RemoteComment[] = []): Pick<ApprovalSummary, 'approvers' | 'changesRequestedBy'> & { state: RemoteReviewState } {
  const summary = summarizeReviews(reviews)
  if (remoteState === 'merged') return { state: 'merged', approvers: summary.approvers, changesRequestedBy: summary.changesRequestedBy }
  if (remoteState === 'closed') return { state: 'closed', approvers: summary.approvers, changesRequestedBy: summary.changesRequestedBy }
  return withCommentApprovals(summary, comments)
}
