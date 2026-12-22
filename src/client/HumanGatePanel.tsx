/** Small-PR human gate: PR list with review links, remote approval detection, review note and approve/merge. */
import { useState, type ReactElement } from 'react'
import { SMALL_PR_LIMITS, type PullRequest, type PullRequestStatus } from '../core/delivery.ts'
import type { RemoteReviewState } from '../core/remote-pr.ts'
import type { Run } from '../core/types.ts'
import { finalGateReasonState, type FinalGateModel } from './board-model.ts'
import { Icon, type IconName } from './icons.tsx'
import type { StringKey, Translate } from './strings.ts'
import { CancelRunButton } from './ui.tsx'
import type { FinalGateActions } from './useFinalGateActions.ts'

type PillTone = 'neutral' | 'info' | 'success' | 'warn' | 'danger'

const PR_STATUS_KEY: Record<PullRequestStatus, StringKey> = {
  open: 'run.prStatus.open',
  reviewed: 'run.prStatus.reviewed',
  tested: 'run.prStatus.tested',
  ready_for_merge: 'run.prStatus.ready_for_merge',
  merged: 'run.prStatus.merged',
  blocked: 'run.prStatus.blocked',
  merge_failed: 'run.prStatus.merge_failed',
}

const PR_STATUS_TONE: Record<PullRequestStatus, PillTone> = {
  open: 'info',
  reviewed: 'info',
  tested: 'info',
  ready_for_merge: 'success',
  merged: 'success',
  blocked: 'danger',
  merge_failed: 'danger',
}

function MergeFailureNote({ gate, t }: { gate: FinalGateModel; t: Translate }): ReactElement | null {
  if (gate.humanGateStatus !== 'merge_failed') return null
  const error = gate.mergeError !== undefined && gate.mergeError !== '' ? gate.mergeError + ' ' : ''
  return (
    <div className="orch-note" data-tone="danger" role="alert">
      <Icon name="alert" size={13} />
      <span>
        <strong>{t('run.humanGateMergeFailedTitle')}.</strong> {error}{t('run.humanGateMergeFailedHint')}
      </span>
    </div>
  )
}

function providerLabel(pr: PullRequest): string {
  return pr.remoteProvider === 'gitverse' ? 'GitVerse' : 'GitHub'
}

function formatApprovers(users: readonly string[] | undefined): string {
  return (users ?? []).map(user => user.startsWith('@') ? user : '@' + user).join(', ')
}

function safeHttpUrl(url: string | undefined): string | undefined {
  return url !== undefined && /^https?:\/\//.test(url) ? url : undefined
}

interface ApprovalNote {
  key: StringKey
  params?: Record<string, string>
  tone: PillTone
  icon: IconName
}

function remoteApprovalNote(provider: string, pr: PullRequest): ApprovalNote {
  const users = formatApprovers(pr.approvedBy)
  switch (pr.reviewState) {
    case 'approved':
      return users === ''
        ? { key: 'run.humanGateRemoteApprovedNoUsers', params: { provider }, tone: 'success', icon: 'check' }
        : { key: 'run.humanGateRemoteApproved', params: { provider, users }, tone: 'success', icon: 'check' }
    case 'changes_requested':
      return { key: 'run.humanGateRemoteChanges', params: { provider }, tone: 'warn', icon: 'alert' }
    case 'merged':
      return { key: 'run.humanGateRemoteMerged', params: { provider }, tone: 'warn', icon: 'info' }
    case 'closed':
      return { key: 'run.humanGateRemoteClosed', params: { provider }, tone: 'warn', icon: 'info' }
    case 'unavailable':
      return { key: 'run.humanGateRemoteUnavailable', params: { reason: pr.remoteError ?? 'unknown error' }, tone: 'warn', icon: 'alert' }
    default:
      return { key: 'run.humanGateRemotePending', params: { provider }, tone: 'info', icon: 'clock' }
  }
}

function approvalNoteOf(pr: PullRequest): ApprovalNote | undefined {
  if (pr.remoteNumber !== undefined) return remoteApprovalNote(providerLabel(pr), pr)
  if (pr.remoteError !== undefined && pr.remoteError !== '') return { key: 'run.humanGateRemoteUnavailable', params: { reason: pr.remoteError }, tone: 'warn', icon: 'alert' }
  return undefined
}

function PrLink({ pr, t }: { pr: PullRequest; t: Translate }): ReactElement | null {
  const href = safeHttpUrl(pr.reviewUrl)
  if (href === undefined) return null
  return (
    <a className="orch-btn orch-btn-secondary orch-btn-sm" href={href} target="_blank" rel="noopener noreferrer" data-pr-link={pr.id}>
      <Icon name="external" size={12} />
      {t(pr.remoteNumber !== undefined ? 'run.humanGateOpenPr' : 'run.humanGateOpenPrCompare')}
    </a>
  )
}

function ApprovalNoteLine({ pr, t }: { pr: PullRequest; t: Translate }): ReactElement | null {
  const note = approvalNoteOf(pr)
  if (note === undefined) return null
  const state: RemoteReviewState | 'none' = pr.reviewState ?? 'none'
  return (
    <div className="orch-hint" data-pr-approval={state} data-tone={note.tone}>
      <Icon name={note.icon} size={11} />
      <span>{t(note.key, note.params)}</span>
    </div>
  )
}

function PrItem({ pr, t }: { pr: PullRequest; t: Translate }): ReactElement {
  return (
    <div className="orch-note">
      <Icon name="gitBranch" size={13} />
      <div>
        <div>
          <span className="orch-pill orch-pill-xs" data-tone="neutral">{pr.id}</span>{' '}
          <span className="orch-pill orch-pill-xs" data-tone={PR_STATUS_TONE[pr.status]}>{t(PR_STATUS_KEY[pr.status])}</span>{' '}
          {pr.remoteNumber !== undefined ? <span className="orch-pill orch-pill-xs" data-tone="info">{t('run.humanGatePrNumber', { number: pr.remoteNumber })}</span> : null}{' '}
          <strong>{pr.title}</strong>
        </div>
        <div className="orch-hint">
          {pr.branch} → {pr.baseBranch} · {t('run.humanGatePrMeta', { files: pr.files.length, maxFiles: SMALL_PR_LIMITS.maxFilesPerPr, lines: pr.changedLines })}
        </div>
        <div className="orch-scope-list">
          {pr.files.map(file => (
            <span className="orch-chip" key={file.path} title={file.path}>
              <Icon name="file" size={10} />
              {t('run.humanGatePrFile', { path: file.path, changed: file.changedLines })}
            </span>
          ))}
        </div>
        <ApprovalNoteLine pr={pr} t={t} />
        {pr.blockedReason !== undefined && pr.blockedReason !== '' ? (
          <div className="orch-error-text" role="status">
            <Icon name="alert" size={11} />
            <span>{t('run.humanGateBlockedPr', { reason: pr.blockedReason })}</span>
          </div>
        ) : null}
        <PrLink pr={pr} t={t} />
      </div>
    </div>
  )
}

function detectState(gate: FinalGateModel, t: Translate): { canDetect: boolean; hint: string | undefined } {
  const remote = gate.prs.filter(pr => pr.remoteNumber !== undefined)
  const first = remote[0]
  const provider = first === undefined ? 'GitHub' : providerLabel(first)
  const canDetect = remote.length > 0 || gate.prs.some(pr => pr.reviewUrl !== undefined && pr.pushedAt !== undefined)
  const firstError = gate.prs.find(pr => pr.remoteError !== undefined && pr.remoteError !== '')?.remoteError
  if (canDetect) return { canDetect, hint: t('run.humanGateDetectHint', { provider, base: gate.baseBranch }) }
  if (firstError !== undefined) return { canDetect, hint: t('run.humanGateRemoteUnavailable', { reason: firstError }) }
  return { canDetect, hint: undefined }
}

function GateButtons({ run, t, actions, canDetect, canSubmit, onApprove, onCancelRun }: {
  run: Run
  t: Translate
  actions: FinalGateActions
  canDetect: boolean
  canSubmit: boolean
  onApprove: () => void
  onCancelRun: () => Promise<boolean>
}): ReactElement {
  const pending = actions.pending
  return (
    <div className="orch-final-action-row">
      {canDetect ? (
        <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" data-detect-approval="true" onClick={() => { void actions.detectApproval() }} disabled={pending !== null}>
          <Icon name={pending === 'detect' ? 'rotate' : 'refresh'} size={12} className={pending === 'detect' ? 'orch-spin' : undefined} />
          {pending === 'detect' ? t('run.humanGateDetecting') : t('run.humanGateDetect')}
        </button>
      ) : null}
      <button type="button" className="orch-btn orch-btn-primary orch-btn-sm" onClick={onApprove} disabled={pending !== null || !canSubmit}>
        <Icon name={pending === 'approve' ? 'rotate' : 'check'} size={12} className={pending === 'approve' ? 'orch-spin' : undefined} />
        {pending === 'approve' ? t('run.humanGateApproving') : t('run.humanGateApprove')}
      </button>
      <span className="orch-action-row-spacer" />
      <CancelRunButton run={run} t={t} onCancel={onCancelRun} variant="sm" />
    </div>
  )
}

function HumanGateNotices({ gate, t, actions }: { gate: FinalGateModel; t: Translate; actions: FinalGateActions }): ReactElement {
  return (
    <>
      <MergeFailureNote gate={gate} t={t} />
      {actions.error !== null ? (
        <div className="orch-note" data-tone="danger" role="alert"><Icon name="alert" size={13} /><span>{actions.error}</span></div>
      ) : null}
    </>
  )
}

/** Small-PR human gate: PR list, review links, approval detection, review note and approve & merge action. */
export function HumanGatePanel({ run, gate, t, actions, onCancelRun }: {
  run: Run
  gate: FinalGateModel
  t: Translate
  actions: FinalGateActions
  onCancelRun: () => Promise<boolean>
}): ReactElement {
  const [reason, setReason] = useState('')
  const state = finalGateReasonState(reason)
  const detection = detectState(gate, t)
  return (
    <div className="orch-final-actions">
      <div className="orch-final-actions-head"><Icon name="shield" size={12} />{t('run.humanGateTitle')}</div>
      <p className="orch-hint">{t('run.humanGateHint')}</p>
      <span className="orch-hint">{t('run.humanGateLimits', { files: SMALL_PR_LIMITS.maxFilesPerPr, lines: SMALL_PR_LIMITS.maxChangedLinesPerFile })}</span>
      <HumanGateNotices gate={gate} t={t} actions={actions} />
      <div className="orch-final-blockers">
        {gate.prs.map(pr => <PrItem key={pr.id} pr={pr} t={t} />)}
      </div>
      {detection.hint !== undefined ? <p className="orch-hint" data-detect-hint="true">{detection.hint}</p> : null}
      <textarea
        className="orch-textarea orch-final-reason"
        value={reason}
        onChange={event => { setReason(event.target.value) }}
        placeholder={t('run.humanGateReasonPlaceholder')}
        aria-label={t('run.humanGateReasonPlaceholder')}
        aria-invalid={state.tooShort ? 'true' : undefined}
        rows={3}
        disabled={actions.pending !== null}
      />
      {state.tooShort ? <div className="orch-error-text" role="alert">{t('run.humanGateReasonRequired')}</div> : null}
      <GateButtons run={run} t={t} actions={actions} canDetect={detection.canDetect} canSubmit={state.canSubmit} onApprove={() => { void actions.approveMerge(reason.trim()) }} onCancelRun={onCancelRun} />
    </div>
  )
}
