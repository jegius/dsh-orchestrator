/** Chat header with DSH-style session picker: sessions are deletable (with their runs); new session resets context. */
import type { ReactElement } from 'react'
import type { ChatSessionSummary, OrchestratorState } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { Icon } from './icons.tsx'
import type { Lang, Translate } from './strings.ts'
import { chatSessionCopy } from './chat-session-strings.ts'
import { ChatSessionPicker } from './ChatSessionPicker.tsx'
import { useChatSessionActions } from './useChatSessionActions.ts'

export interface ChatSessionBarProps {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  lang: Lang
  onSnapshot: (state: OrchestratorState) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
  onSessionSwitched: () => void
  onRunLinked: (runId: string | undefined) => void
}

function sessionList(state: OrchestratorState): ChatSessionSummary[] {
  if (state.chatSessions !== undefined && state.chatSessions.length > 0) return state.chatSessions
  const id = state.activeChatSessionId ?? 'chat-main'
  return [{ id, title: '', createdAt: '', updatedAt: '', turnCount: state.chat?.length ?? 0 }]
}

function clipTitle(text: string, fallback: string): string {
  const clean = text.trim()
  if (clean === '') return fallback
  return clean.length <= 42 ? clean : clean.slice(0, 41) + '…'
}

function resolveChatState(state: OrchestratorState, fallbackTitle: string): { sessions: ChatSessionSummary[]; activeId: string; activeTitle: string; turns: number } {
  const sessions = sessionList(state)
  const activeId = state.activeChatSessionId ?? sessions[sessions.length - 1]?.id ?? 'chat-main'
  const active = sessions.find(session => session.id === activeId) ?? sessions[0]
  return { sessions, activeId, activeTitle: clipTitle(active?.title ?? '', fallbackTitle), turns: state.chat?.length ?? 0 }
}

/** Teamlead chat header: title, session picker, "New chat" (context reset) and per-chat delete. */
export function ChatSessionBar({ state, client, t, lang, onSnapshot, notify, onSessionSwitched, onRunLinked }: ChatSessionBarProps): ReactElement {
  const copy = chatSessionCopy(lang)
  const { sessions, activeId, activeTitle, turns } = resolveChatState(state, copy.untitled)
  const { busy, createSession, selectSession, deleteSession } = useChatSessionActions({ client, activeId, copy, onSnapshot, notify, onSessionSwitched, onRunLinked })
  return (
    <div className="orch-chat-head">
      <div className="orch-chat-head-main">
        <span className="orch-chat-head-avatar" aria-hidden="true"><Icon name="users" size={17} /></span>
        <div>
          <div className="orch-chat-head-title">
            {t('chat.title')}
            <span className="orch-pill orch-pill-xs" data-tone="violet">{t('chat.leadRole')}</span>
          </div>
          <div className="orch-chat-head-sub">{t('chat.subtitle')}</div>
        </div>
      </div>
      <div className="orch-chat-head-tools">
        {turns > 0 ? <span className="orch-chip"><Icon name="message" size={11} />{t('chat.turns', { n: turns })}</span> : null}
        <ChatSessionPicker
          sessions={sessions}
          activeId={activeId}
          activeTitle={activeTitle}
          copy={copy}
          lang={lang}
          disabled={busy !== null}
          deleting={busy === 'delete'}
          onSelect={selectSession}
          onDelete={deleteSession}
        />
        <button
          type="button"
          className="orch-btn orch-btn-secondary orch-btn-sm orch-chat-new"
          onClick={createSession}
          disabled={busy !== null}
          title={copy.newHint}
        >
          <Icon name={busy === 'new' ? 'rotate' : 'plus'} size={12} className={busy === 'new' ? 'orch-spin' : undefined} />
          {copy.newChat}
        </button>
      </div>
    </div>
  )
}
