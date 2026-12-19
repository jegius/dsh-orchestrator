/** Chat header with DSH-style session picker: new session resets the visible context; old sessions stay available. */
import { useState, type ReactElement } from 'react'
import type { ChatSessionSummary, OrchestratorState } from '../core/types.ts'
import { errorMessage, type OrchestratorClient } from './api.ts'
import { Icon } from './icons.tsx'
import type { Lang, Translate } from './strings.ts'
import { chatSessionCopy } from './chat-session-strings.ts'
import { ChatSessionPicker } from './ChatSessionPicker.tsx'

export interface ChatSessionBarProps {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  lang: Lang
  onSnapshot: (state: OrchestratorState) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
  onSessionSwitched: () => void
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

/** Teamlead chat header: title, session picker and "New chat" (context reset). */
export function ChatSessionBar({ state, client, t, lang, onSnapshot, notify, onSessionSwitched }: ChatSessionBarProps): ReactElement {
  const copy = chatSessionCopy(lang)
  const [busy, setBusy] = useState<'new' | 'select' | null>(null)
  const { sessions, activeId, activeTitle, turns } = resolveChatState(state, copy.untitled)
  const createSession = async (): Promise<void> => {
    if (busy !== null) return
    setBusy('new')
    try {
      const result = await client.createChatSession({})
      onSnapshot(result.state)
      onSessionSwitched()
      notify('success', copy.created)
    } catch (error) {
      notify('error', copy.error + ': ' + errorMessage(error))
    } finally {
      setBusy(null)
    }
  }
  const selectSession = async (sessionId: string): Promise<void> => {
    if (busy !== null || sessionId === activeId) return
    setBusy('select')
    try {
      const result = await client.selectChatSession({ sessionId })
      onSnapshot(result.state)
      onSessionSwitched()
    } catch (error) {
      notify('error', copy.error + ': ' + errorMessage(error))
    } finally {
      setBusy(null)
    }
  }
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
          onSelect={sessionId => { void selectSession(sessionId) }}
        />
        <button
          type="button"
          className="orch-btn orch-btn-secondary orch-btn-sm orch-chat-new"
          onClick={() => { void createSession() }}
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
