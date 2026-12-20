/** Chat transcript: empty state or exchanges with user + lead messages. */
import type { ReactElement } from 'react'
import type { ChatTurn, OrchestratorState, Run } from '../../core/types.ts'
import { formatClock } from '../model.ts'
import type { Lang, StringKey, Translate } from '../strings.ts'
import { CHAT_SUGGESTIONS } from './chat-selectors.ts'
import { ChatEmptyState } from './ChatEmptyState.tsx'
import { ChatLeadMessage } from './ChatLeadMessage.tsx'

export interface ChatThreadProps {
  state: OrchestratorState
  turns: ChatTurn[]
  leadTitle: string
  existingRun: Run | undefined
  t: Translate
  lang: Lang
  onSuggestion: (key: StringKey) => void
  onOpenRun: (runId: string) => void
  onOpenArtifact: (runId: string) => void
}

function UserMessage({ turn, t, lang }: { turn: ChatTurn; t: Translate; lang: Lang }): ReactElement {
  return (
    <div className="orch-chat-msg orch-chat-msg-user">
      <div className="orch-chat-bubble orch-chat-bubble-user">
        <div className="orch-chat-user-text">{turn.text}</div>
        <div className="orch-chat-user-meta">
          <span>{t('chat.you')}</span>
          <span>{turn.mode === 'demo' ? t('chat.mode.demo') : t('chat.mode.live')}</span>
          <span>{formatClock(turn.createdAt, lang, true)}</span>
        </div>
      </div>
    </div>
  )
}

export function ChatThread({ state, turns, leadTitle, existingRun, t, lang, onSuggestion, onOpenRun, onOpenArtifact }: ChatThreadProps): ReactElement {
  if (turns.length === 0) {
    return <ChatEmptyState t={t} suggestions={CHAT_SUGGESTIONS} existingRun={existingRun} onSuggestion={onSuggestion} onOpenRun={onOpenRun} onOpenArtifact={onOpenArtifact} />
  }
  return (
    <div className="orch-chat-thread" role="log" aria-live="polite" aria-relevant="additions">
      {turns.map(turn => (
        <div className="orch-chat-exchange" key={turn.id}>
          <UserMessage turn={turn} t={t} lang={lang} />
          <ChatLeadMessage state={state} turn={turn} t={t} lang={lang} leadTitle={leadTitle} onOpenRun={onOpenRun} onOpenArtifact={onOpenArtifact} />
        </div>
      ))}
    </div>
  )
}
