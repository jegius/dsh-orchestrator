/** Chat header with session switcher: new session resets the visible context; old sessions stay available. */
import { useState, type ReactElement } from 'react'
import type { ChatSessionSummary, OrchestratorState } from '../core/types.ts'
import { errorMessage, type OrchestratorClient } from './api.ts'
import { Icon } from './icons.tsx'
import { clip } from './model.ts'
import type { Lang, Translate } from './strings.ts'
import { chatSessionCopy } from './chat-session-strings.ts'
import { CHAT_SESSION_CSS } from './chat-session-styles.ts'

export interface ChatSessionBarProps {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  lang: Lang
  onSnapshot: (state: OrchestratorState) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
  onSessionSwitched: () => void
}

function sessionTitle(session: ChatSessionSummary, fallback: string): string {
  return session.title.trim() === '' ? fallback : clip(session.title.trim(), 42)
}

function sessionList(state: OrchestratorState): ChatSessionSummary[] {
  if (state.chatSessions !== undefined && state.chatSessions.length > 0) return state.chatSessions
  const id = state.activeChatSessionId ?? 'chat-main'
  return [{ id, title: '', createdAt: '', updatedAt: '', turnCount: state.chat?.length ?? 0 }]
}

/** Teamlead chat header: title, active session selector and "New chat" (context reset). */
export function ChatSessionBar({ state, client, t, lang, onSnapshot, notify, onSessionSwitched }: ChatSessionBarProps): ReactElement {
  const copy = chatSessionCopy(lang)
  const [busy, setBusy] = useState<'new' | 'select' | null>(null)
  const sessions = sessionList(state)
  const activeId = state.activeChatSessionId ?? sessions[sessions.length - 1]?.id ?? 'chat-main'
  const turns = state.chat ?? []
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
      <style>{CHAT_SESSION_CSS}</style>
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
        {turns.length > 0 ? <span className="orch-chip"><Icon name="message" size={11} />{t('chat.turns', { n: turns.length })}</span> : null}
        <label className="orch-chat-session">
          <Icon name="layers" size={11} />
          <span className="orch-chat-session-label">{copy.label}</span>
          <select
            className="orch-chat-session-select"
            aria-label={copy.aria}
            value={activeId}
            disabled={busy !== null}
            onChange={event => { void selectSession(event.target.value) }}
          >
            {sessions.map(session => (
              <option key={session.id} value={session.id}>
                {sessionTitle(session, copy.untitled)}{session.turnCount > 0 ? ' · ' + String(session.turnCount) : ''}
              </option>
            ))}
          </select>
        </label>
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
