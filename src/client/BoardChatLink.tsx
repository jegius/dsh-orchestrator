/** Board context bar: which chat the board follows and how to jump back to the chat board. */
import type { ReactElement } from 'react'
import { hasPendingInputRequest } from '../core/input-requests.ts'
import type { OrchestratorState, Run } from '../core/types.ts'
import { chatBoardLink, runIsInChat, type ChatBoardLink } from './chat/chat-board.ts'
import { Icon } from './icons.tsx'
import { clip } from './model.ts'
import { chatSessionCopy } from './chat-session-strings.ts'
import type { Lang, Translate } from './strings.ts'
import { RunStatusPill } from './ui.tsx'

export interface BoardChatLinkProps {
  state: OrchestratorState
  run: Run | undefined
  t: Translate
  lang: Lang
  onFollowChatRun: () => void
  onOpenChat: () => void
}

function LinkStatus({ link, run, t }: { link: ChatBoardLink; run: Run | undefined; t: Translate }): ReactElement {
  const latest = link.latestRun
  if (latest === undefined) return <span className="orch-board-chat-link-note">{t('board.chatNoRuns')}</span>
  const inChat = runIsInChat(link, run?.id)
  if (!inChat) {
    return (
      <>
        <span className="orch-board-chat-link-note">{t('board.chatForeignRun')}</span>
        <RunStatusPill run={latest} t={t} />
      </>
    )
  }
  const isLatest = run?.id === latest.id
  return (
    <>
      <span className="orch-chip"><Icon name="check" size={11} />{isLatest ? t('board.chatLinked') : t('board.chatOlderRun')}</span>
      <RunStatusPill run={latest} t={t} />
    </>
  )
}

function FollowButton({ link, run, t, onFollow }: { link: ChatBoardLink; run: Run | undefined; t: Translate; onFollow: () => void }): ReactElement | null {
  if (link.latestRunId === undefined || run?.id === link.latestRunId) return null
  return (
    <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={onFollow}>
      <Icon name="board" size={12} />{t('board.chatFollow')}
    </button>
  )
}

export function BoardChatLink({ state, run, t, lang, onFollowChatRun, onOpenChat }: BoardChatLinkProps): ReactElement | null {
  const link = chatBoardLink(state)
  if (link.latestRunId === undefined && link.sessionTitle.trim() === '') return null
  const title = link.sessionTitle.trim() !== '' ? clip(link.sessionTitle.trim(), 52) : chatSessionCopy(lang).untitled
  const linked = runIsInChat(link, run?.id)
  const waiting = run !== undefined && hasPendingInputRequest(run)
  return (
    <div className="orch-board-chat-link" data-linked={linked ? 'true' : 'false'} data-waiting={waiting ? 'true' : undefined}>
      <Icon name="message" size={13} />
      <span className="orch-board-chat-link-title">{t('board.chatLink')}: <strong>{title}</strong></span>
      <LinkStatus link={link} run={run} t={t} />
      <span className="orch-action-row-spacer" />
      {waiting ? <button type="button" className="orch-btn orch-btn-primary orch-btn-sm" data-answer-lead="true" onClick={onOpenChat}><Icon name="message" size={12} />{t('chat.answerLead')}</button> : null}
      <FollowButton link={link} run={run} t={t} onFollow={onFollowChatRun} />
      <button type="button" className="orch-btn orch-btn-ghost orch-btn-sm" onClick={onOpenChat}>
        <Icon name="message" size={12} />{t('board.chatOpen')}
      </button>
    </div>
  )
}
