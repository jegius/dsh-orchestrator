/** Chat transcript for the active thread: request + lead bubble + runtime comment bubbles. */
import type { ReactElement } from 'react'
import type { InputRequest } from '../../core/input-requests.ts'
import type { ChatTurn, OrchestratorState, Run } from '../../core/types.ts'
import { Icon } from '../icons.tsx'
import { formatClock } from '../model.ts'
import type { Lang, StringKey, Translate } from '../strings.ts'
import { CHAT_SUGGESTIONS } from './chat-selectors.ts'
import { ChatEmptyState } from './ChatEmptyState.tsx'
import { ChatInputRequest } from './ChatInputRequest.tsx'
import { ChatLeadMessage } from './ChatLeadMessage.tsx'

export interface ChatThreadProps {
  state: OrchestratorState
  run: Run | undefined
  request: ChatTurn | undefined
  comments: ChatTurn[]
  requests: InputRequest[]
  draft: boolean
  leadTitle: string
  existingRun: Run | undefined
  t: Translate
  lang: Lang
  onSuggestion: (key: StringKey) => void
  onOpenRun: (runId: string) => void
  onOpenArtifact: (runId: string, file?: string) => void
  onAnswer?: (answer: string) => void
  sending?: boolean
}

function ModeLabel({ mode, t }: { mode: ChatTurn['mode']; t: Translate }): ReactElement {
  const demo = mode === 'demo'
  return (
    <span className="orch-pill orch-pill-xs orch-chat-user-mode" data-tone={demo ? 'neutral' : 'success'}>
      <span className="orch-chat-live-dot" data-mode={demo ? 'demo' : 'live'} aria-hidden="true" />
      {demo ? t('chat.mode.demo') : t('chat.mode.live')}
    </span>
  )
}

function UserMessage({ turn, t, lang }: { turn: ChatTurn; t: Translate; lang: Lang }): ReactElement {
  const comment = turn.kind === 'comment'
  return (
    <div className="orch-chat-msg orch-chat-msg-user" data-kind={comment ? 'comment' : 'request'}>
      <div className="orch-chat-bubble orch-chat-bubble-user">
        <div className="orch-chat-user-text">{turn.text}</div>
        <div className="orch-chat-user-meta">
          {comment ? (
            <span className="orch-pill orch-pill-xs orch-chat-user-tag" data-tone="violet"><Icon name="message" size={9} />{t('chat.commentLabel')}</span>
          ) : (
            <span className="orch-pill orch-pill-xs orch-chat-user-tag" data-tone="neutral">{t('chat.you')}</span>
          )}
          <ModeLabel mode={turn.mode} t={t} />
          <span className="orch-chat-time orch-chat-user-time">{formatClock(turn.createdAt, lang, true)}</span>
        </div>
      </div>
    </div>
  )
}

function CommentBubble({ comment, running, t, lang }: { comment: ChatTurn; running: boolean; t: Translate; lang: Lang }): ReactElement {
  return (
    <div className="orch-chat-exchange orch-chat-comment" key={comment.id}>
      <UserMessage turn={comment} t={t} lang={lang} />
      <div className="orch-chat-comment-note" role="status">
        <Icon name="check" size={11} />
        <span>{running ? t('chat.commentRecordedActive') : t('chat.commentRecorded')}</span>
      </div>
    </div>
  )
}

interface TimelineItem { key: string; at: string; comment?: ChatTurn; request?: InputRequest }

function chatTimeline(comments: readonly ChatTurn[], requests: readonly InputRequest[]): TimelineItem[] {
  return [
    ...comments.map(comment => ({ key: comment.id, at: comment.createdAt, comment })),
    ...requests.map(item => ({ key: item.id, at: item.askedAt, request: item })),
  ].sort((a, b) => a.at.localeCompare(b.at))
}

export function ChatThread({ state, run, request, comments, requests, draft, leadTitle, existingRun, t, lang, onSuggestion, onOpenRun, onOpenArtifact, onAnswer, sending = false }: ChatThreadProps): ReactElement {
  if (run === undefined) {
    return <ChatEmptyState t={t} suggestions={CHAT_SUGGESTIONS} existingRun={existingRun} onSuggestion={onSuggestion} onOpenRun={onOpenRun} onOpenArtifact={onOpenArtifact} />
  }
  const requestTurn: ChatTurn = request ?? {
    id: 'request-' + run.id, roleId: 'teamlead', text: run.request, runId: run.id, mode: run.mode, createdAt: run.startedAt ?? run.createdAt, kind: 'request',
  }
  const running = run.status === 'planning' || run.status === 'running' || requests.some(item => item.status === 'pending')
  return (
    <div className="orch-chat-thread" role="log" aria-live="polite" aria-relevant="additions" data-draft={draft ? 'true' : undefined}>
      <div className="orch-chat-exchange" key={run.id}>
        <UserMessage turn={requestTurn} t={t} lang={lang} />
        <ChatLeadMessage state={state} run={run} comments={comments} createdAt={requestTurn.createdAt} t={t} lang={lang} leadTitle={leadTitle} onOpenRun={onOpenRun} onOpenArtifact={onOpenArtifact} />
      </div>
      {chatTimeline(comments, requests).map(item => item.request !== undefined ? (
        <ChatInputRequest key={item.key} request={item.request} state={state} run={run} leadTitle={leadTitle} t={t} lang={lang} {...(onAnswer !== undefined ? { onAnswer } : {})} sending={sending} />
      ) : item.comment !== undefined ? (
        <CommentBubble key={item.key} comment={item.comment} running={running} t={t} lang={lang} />
      ) : null)}
    </div>
  )
}
