/** Localized text for remote small-PR review links, approval detection, events and auto-approval notes. */
import { systemLanguage, type SystemLanguage } from './human-gate-text.ts'
import type { RemoteProvider, RemoteReviewState } from './remote-pr.ts'

export interface RemotePrCopy {
  providerLabel: (provider: RemoteProvider | undefined) => string
  bodyNote: string
  pending: (provider: string) => string
  approved: (provider: string, users: string) => string
  changesRequested: (provider: string) => string
  merged: (provider: string) => string
  closed: (provider: string) => string
  unavailable: (reason: string) => string
  approvalNote: (provider: string, refs: string, users: string) => string
  stateText: (provider: string, state: RemoteReviewState, detail: { users?: string; reason?: string }) => string
  events: {
    remoteCreated: (id: string, ref: string) => string
    remoteError: (id: string, error: string) => string
    approval: (id: string, state: string) => string
    remoteClosed: (id: string, ref: string) => string
  }
}

function labelOf(provider: RemoteProvider | undefined): string {
  if (provider === 'gitverse') return 'GitVerse'
  return 'GitHub'
}

const EN: Omit<RemotePrCopy, 'providerLabel'> = {
  bodyNote: 'Human gate: review and approve this PR (do not merge it manually on the provider). The orchestrator detects approval from PR reviews (or an owner/collaborator `/approve` comment if the PR is under your own account) and merges the PRs into the base branch locally, then pushes the base.',
  pending: provider => 'Awaiting approval on ' + provider,
  approved: (provider, users) => 'Approved on ' + provider + (users === '' ? '' : ' by ' + users),
  changesRequested: provider => 'Changes requested on ' + provider,
  merged: provider => 'PR already merged on ' + provider + ' — sync the base branch manually',
  closed: provider => 'PR closed on ' + provider + ' without approval',
  unavailable: reason => 'Approval detection unavailable: ' + reason,
  approvalNote: (provider, refs, users) => 'Approved via ' + provider + ' PR review' + (refs === '' ? '' : ' (' + refs + ')') + (users === '' ? '' : ' by ' + users),
  stateText: (provider, state, detail) => state === 'approved' ? EN.approved(provider, detail.users ?? '') : state === 'changes_requested' ? EN.changesRequested(provider) : state === 'merged' ? EN.merged(provider) : state === 'closed' ? EN.closed(provider) : state === 'unavailable' ? EN.unavailable(detail.reason ?? 'unknown error') : EN.pending(provider),
  events: {
    remoteCreated: (id, ref) => id + ' remote PR ' + ref + ' opened for human review',
    remoteError: (id, error) => id + ' remote PR could not be opened: ' + error,
    approval: (id, state) => id + ' approval check: ' + state,
    remoteClosed: (id, ref) => id + ' remote PR ' + ref + ' closed after local merge',
  },
}

const RU: Omit<RemotePrCopy, 'providerLabel'> = {
  bodyNote: 'Human gate: проверьте и одобрьте этот PR (не мержите его вручную на провайдере). Оркестратор определяет апрув по ревью PR (или по комментарию `/approve` от владельца/коллаборатора, если PR под вашим аккаунтом), смержит PR в базовую ветку локально и запушит базу.',
  pending: provider => 'Ожидает одобрения на ' + provider,
  approved: (provider, users) => 'Одобрено на ' + provider + (users === '' ? '' : ': ' + users),
  changesRequested: provider => 'На ' + provider + ' запрошены изменения',
  merged: provider => 'PR уже смержен на ' + provider + ' — синхронизируйте базовую ветку вручную',
  closed: provider => 'PR закрыт на ' + provider + ' без одобрения',
  unavailable: reason => 'Детект апрува недоступен: ' + reason,
  approvalNote: (provider, refs, users) => 'Одобрено через ревью PR на ' + provider + (refs === '' ? '' : ' (' + refs + ')') + (users === '' ? '' : ': ' + users),
  stateText: (provider, state, detail) => state === 'approved' ? RU.approved(provider, detail.users ?? '') : state === 'changes_requested' ? RU.changesRequested(provider) : state === 'merged' ? RU.merged(provider) : state === 'closed' ? RU.closed(provider) : state === 'unavailable' ? RU.unavailable(detail.reason ?? 'неизвестная ошибка') : RU.pending(provider),
  events: {
    remoteCreated: (id, ref) => id + ': удалённый PR ' + ref + ' открыт для ревью человеком',
    remoteError: (id, error) => id + ': не удалось открыть удалённый PR — ' + error,
    approval: (id, state) => id + ': проверка апрува — ' + state,
    remoteClosed: (id, ref) => id + ': удалённый PR ' + ref + ' закрыт после локального мержа',
  },
}

/** Localized remote-review copy for the system/default or given language. */
export function remotePrCopy(language: SystemLanguage = systemLanguage()): RemotePrCopy {
  return { providerLabel: labelOf, ...(language.code === 'ru' ? RU : EN) }
}
