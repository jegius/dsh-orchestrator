/** Remote PR review orchestration for the human gate: open PRs, detect approvals, close PRs after local merge. */
import { renderPrMarkdown } from '../core/pr-docs.ts'
import { remotePrCopy, type RemotePrCopy } from '../core/pr-remote-text.ts'
import { reviewStateFor, type RemoteProvider, type RemoteReviewState } from '../core/remote-pr.ts'
import type { PullRequest } from '../core/delivery.ts'
import type { Run } from '../core/types.ts'
import { clip, errorMessage } from './service-helpers.ts'
import type { DeliveryEmit } from './pr-delivery.ts'
import { closeRemotePull, compareFallbackUrl, fetchRemoteIssueComments, fetchRemotePull, fetchRemoteReviews, openOrFindRemotePull, remotePrConfigForRoot, type RemotePrConfig, type RemotePrDeps } from './pr-remote-api.ts'

export interface RemoteOpsOptions {
  fetchImpl?: typeof fetch
  env?: Record<string, string | undefined>
  ghToken?: () => Promise<string | undefined>
}

export interface RemoteOpsDeps extends RemoteOpsOptions {
  run: Run
  now: string
  emit: DeliveryEmit
}

export interface PrApprovalSyncResult {
  remoteReady: boolean
  allApproved: boolean
  note?: string
  error?: string
}

function apiDeps(options: RemoteOpsOptions): RemotePrDeps {
  return {
    ...(options.fetchImpl !== undefined ? { fetchImpl: options.fetchImpl } : {}),
    ...(options.env !== undefined ? { env: options.env } : {}),
    ...(options.ghToken !== undefined ? { ghToken: options.ghToken } : {}),
  }
}

function providerLabel(copy: RemotePrCopy, provider: RemoteProvider | undefined): string {
  return copy.providerLabel(provider)
}

function formatUsers(users: readonly string[]): string {
  return users.map(user => user.startsWith('@') ? user : '@' + user).join(', ')
}

function remotePrBody(pr: PullRequest, run: Run, copy: RemotePrCopy): string {
  const header = ['## ' + pr.id + ': ' + pr.title, '', copy.bodyNote, '', '- Task: ' + pr.taskKey + ' (' + pr.roleId + ' · ' + pr.stage + ')', '- Branch: ' + pr.branch + ' → ' + pr.baseBranch, '- Run: ' + run.id, ''].join('\n')
  return clip(header + '\n' + renderPrMarkdown(pr, run), 24_000)
}

function fallbackFor(pr: PullRequest, repo: Parameters<typeof compareFallbackUrl>[0], error: string | undefined): void {
  if (pr.reviewUrl === undefined && repo !== undefined) {
    const fallback = compareFallbackUrl(repo, pr.baseBranch, pr.branch)
    if (fallback !== undefined) pr.reviewUrl = fallback
  }
  if (repo !== undefined) pr.remoteProvider = repo.provider
  if (error !== undefined && error !== '') pr.remoteError = error
}

async function ensureOne(deps: RemoteOpsDeps, pr: PullRequest, config: RemotePrConfig, copy: RemotePrCopy): Promise<void> {
  const previousError = pr.remoteError
  try {
    const opened = await openOrFindRemotePull(config, { title: pr.title + ' [' + pr.id + ']', body: remotePrBody(pr, deps.run, copy), head: pr.branch, base: pr.baseBranch }, deps.fetchImpl)
    Object.assign(pr, {
      remoteNumber: opened.number,
      reviewUrl: opened.url,
      remoteProvider: config.repo.provider,
      reviewState: opened.state === 'merged' ? 'merged' : opened.state === 'closed' ? 'closed' : 'pending',
      remoteError: undefined,
    })
    deps.emit('pr.remote_created', copy.events.remoteCreated(pr.id, '#' + String(opened.number)), { prId: pr.id, url: opened.url, number: opened.number, provider: config.repo.provider })
  } catch (error) {
    const message = clip(errorMessage(error), 200)
    pr.remoteError = message
    pr.remoteProvider = config.repo.provider
    if (pr.reviewUrl === undefined) {
      const fallback = compareFallbackUrl(config.repo, pr.baseBranch, pr.branch)
      if (fallback !== undefined) pr.reviewUrl = fallback
    }
    if (previousError !== message) deps.emit('pr.remote_error', copy.events.remoteError(pr.id, message), { prId: pr.id, error: message })
  }
}

function ensureCandidates(run: Run): PullRequest[] {
  const delivery = run.delivery
  if (delivery === undefined || !delivery.humanGate || delivery.baseline?.eligible !== true) return []
  return delivery.prs.filter(pr => pr.status !== 'merged' && pr.pushedAt !== undefined)
}

async function ensureWithConfig(deps: RemoteOpsDeps, candidates: readonly PullRequest[], config: RemotePrConfig, copy: RemotePrCopy): Promise<void> {
  const pending = candidates.filter(pr => pr.remoteNumber === undefined && pr.reviewUrl === undefined)
  await Promise.all(pending.map(pr => ensureOne(deps, pr, config, copy)))
}

/** Open (or reuse) remote PRs for pushed small PRs so the human can review/approve them on GitHub/GitVerse. */
export async function ensureRemotePullRequests(deps: RemoteOpsDeps): Promise<void> {
  const candidates = ensureCandidates(deps.run)
  const delivery = deps.run.delivery
  if (candidates.length === 0 || delivery?.baseline?.eligible !== true) return
  const copy = remotePrCopy()
  const resolved = await remotePrConfigForRoot(delivery.baseline.root, apiDeps(deps))
  if (resolved.config === undefined) {
    for (const pr of candidates) if (pr.remoteNumber === undefined && resolved.repo !== undefined) fallbackFor(pr, resolved.repo, resolved.error)
    return
  }
  await ensureWithConfig(deps, candidates, resolved.config, copy)
}

function markUnavailable(input: { deps: RemoteOpsDeps; prs: readonly PullRequest[]; copy: RemotePrCopy; repo: Parameters<typeof compareFallbackUrl>[0]; error: string | undefined }): void {
  const { deps, prs, copy, repo, error } = input
  for (const pr of prs) {
    const previous = pr.reviewState
    if (pr.remoteNumber !== undefined) {
      pr.reviewState = 'unavailable'
      if (error !== undefined) pr.remoteError = error
      if (previous !== 'unavailable') deps.emit('pr.approval', copy.events.approval(pr.id, copy.stateText(providerLabel(copy, pr.remoteProvider), 'unavailable', { reason: error ?? 'not configured' })), { prId: pr.id, reviewState: 'unavailable' })
    } else if (repo !== undefined) {
      fallbackFor(pr, repo, pr.remoteError ?? error)
    }
  }
}

function stateDetail(state: RemoteReviewState, approvers: readonly string[], error: string | undefined): { users?: string; reason?: string } {
  if (state === 'approved' && approvers.length > 0) return { users: formatUsers(approvers) }
  if (state === 'unavailable') return { reason: error ?? 'unknown error' }
  return {}
}

async function syncOne(deps: RemoteOpsDeps, pr: PullRequest, config: RemotePrConfig, copy: RemotePrCopy): Promise<void> {
  const number = pr.remoteNumber
  if (number === undefined) return
  const previous = pr.reviewState
  try {
    const [info, reviews, comments] = await Promise.all([fetchRemotePull(config, number, deps.fetchImpl), fetchRemoteReviews(config, number, deps.fetchImpl), fetchRemoteIssueComments(config, number, deps.fetchImpl)])
    const summary = reviewStateFor(info.state, reviews, comments)
    Object.assign(pr, { reviewUrl: info.url, reviewState: summary.state, approvedBy: [...summary.approvers], approvalCheckedAt: deps.now, remoteError: undefined })
    if (previous !== summary.state) {
      const label = providerLabel(copy, pr.remoteProvider)
      deps.emit('pr.approval', copy.events.approval(pr.id, copy.stateText(label, summary.state, stateDetail(summary.state, summary.approvers, undefined))), { prId: pr.id, reviewState: summary.state, approvers: summary.approvers })
    }
  } catch (error) {
    const message = clip(errorMessage(error), 200)
    Object.assign(pr, { reviewState: 'unavailable', remoteError: message, approvalCheckedAt: deps.now })
    if (previous !== 'unavailable') {
      const label = providerLabel(copy, pr.remoteProvider)
      deps.emit('pr.approval', copy.events.approval(pr.id, copy.stateText(label, 'unavailable', { reason: message })), { prId: pr.id, reviewState: 'unavailable', error: message })
    }
  }
}

function buildApprovalNote(prs: readonly PullRequest[], copy: RemotePrCopy): string {
  const approved = prs.filter(pr => pr.reviewState === 'approved')
  const provider = providerLabel(copy, approved[0]?.remoteProvider)
  const refs = approved.map(pr => '#' + String(pr.remoteNumber ?? '?')).join(', ')
  const users = formatUsers([...new Set(approved.flatMap(pr => pr.approvedBy ?? []))].sort())
  return copy.approvalNote(provider, refs, users)
}

function deliveryReadyForSync(run: Run): boolean {
  const delivery = run.delivery
  return delivery !== undefined && delivery.humanGate && delivery.baseline?.eligible === true && delivery.prs.length > 0
}

function needsRemoteOpen(run: Run): boolean {
  const delivery = run.delivery
  return delivery?.prs.some(pr => pr.status !== 'merged' && pr.pushedAt !== undefined && pr.remoteNumber === undefined && pr.remoteError === undefined) === true
}

function allRemotelyApproved(run: Run, remoteCount: number): boolean {
  const delivery = run.delivery
  return delivery?.prs.length === remoteCount && delivery.prs.every(pr => pr.reviewState === 'approved')
}

function unavailableResult(deps: RemoteOpsDeps, resolved: { config?: RemotePrConfig; repo?: Parameters<typeof compareFallbackUrl>[0]; error?: string }, copy: RemotePrCopy, error: string | undefined): PrApprovalSyncResult {
  const delivery = deps.run.delivery
  if (delivery !== undefined) markUnavailable({ deps, prs: delivery.prs, copy, repo: resolved.repo, error })
  return { remoteReady: false, allApproved: false, ...(error !== undefined ? { error } : {}) }
}

async function syncRemotePrs(deps: RemoteOpsDeps, remotePrs: readonly PullRequest[], config: RemotePrConfig, copy: RemotePrCopy): Promise<void> {
  await Promise.all(remotePrs.map(pr => syncOne(deps, pr, config, copy)))
}

/**
 * Sync remote PR review states for the human gate. Opens missing remote PRs, updates reviewState/approvedBy,
 * emits approval events and returns allApproved + note when every PR is approved.
 */
export async function syncPrApprovals(deps: RemoteOpsDeps): Promise<PrApprovalSyncResult> {
  if (!deliveryReadyForSync(deps.run)) return { remoteReady: false, allApproved: false }
  const delivery = deps.run.delivery
  if (delivery === undefined || delivery.baseline?.eligible !== true) return { remoteReady: false, allApproved: false }
  const copy = remotePrCopy()
  const resolved = await remotePrConfigForRoot(delivery.baseline.root, apiDeps(deps))
  if (resolved.config === undefined) return unavailableResult(deps, resolved, copy, resolved.error)
  if (needsRemoteOpen(deps.run)) await ensureRemotePullRequests(deps)
  const remotePrs = delivery.prs.filter(pr => pr.remoteNumber !== undefined && pr.pushedAt !== undefined && pr.status !== 'merged')
  if (remotePrs.length === 0) return unavailableResult(deps, resolved, copy, 'no remote PRs are available for approval detection')
  await syncRemotePrs(deps, remotePrs, resolved.config, copy)
  if (!allRemotelyApproved(deps.run, remotePrs.length)) return { remoteReady: true, allApproved: false }
  return { remoteReady: true, allApproved: true, note: buildApprovalNote(delivery.prs, copy) }
}

async function closeOne(deps: { run: Run; emit?: DeliveryEmit; fetchImpl?: typeof fetch }, pr: PullRequest, config: RemotePrConfig, copy: RemotePrCopy): Promise<void> {
  const number = pr.remoteNumber
  if (number === undefined) return
  const ref = '#' + String(number)
  try {
    const comment = copy.events.remoteClosed(pr.id, ref)
    await closeRemotePull(config, { number, comment }, deps.fetchImpl)
    deps.emit?.('pr.remote_closed', comment, { prId: pr.id, number, provider: config.repo.provider })
  } catch {
    // Remote PR may already be closed/merged or the token may lack write access; local merge already succeeded.
  }
}

function remoteCloseDeps(deps: { fetchImpl?: typeof fetch; env?: Record<string, string | undefined>; ghToken?: () => Promise<string | undefined> }): RemotePrDeps {
  return apiDeps(deps)
}

/** Close remote PRs after the local human-gate merge; best-effort (never blocks completion). */
export async function closeRemotePullRequests(deps: { run: Run; emit?: DeliveryEmit; fetchImpl?: typeof fetch; env?: Record<string, string | undefined>; ghToken?: () => Promise<string | undefined> }): Promise<void> {
  const delivery = deps.run.delivery
  if (delivery === undefined || !delivery.humanGate || delivery.baseline?.eligible !== true) return
  const remote = delivery.prs.filter(pr => pr.remoteNumber !== undefined)
  if (remote.length === 0 || delivery.baseline.root === undefined) return
  const resolved = await remotePrConfigForRoot(delivery.baseline.root, remoteCloseDeps(deps))
  const config = resolved.config
  if (config === undefined) return
  const copy = remotePrCopy()
  await Promise.all(remote.map(pr => closeOne(deps, pr, config, copy)))
}
