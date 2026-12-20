/** DSH-style custom chat-session picker: 32px trigger + popover listbox with keyboard support and per-chat delete. */
import { useRef, type ReactElement } from 'react'
import type { ChatSessionSummary } from '../core/types.ts'
import { Icon } from './icons.tsx'
import { clip } from './model.ts'
import { chatMessagesLabel, type ChatSessionCopy } from './chat-session-strings.ts'
import { useSessionMenu } from './chat/useSessionMenu.ts'
import type { Lang } from './strings.ts'
import { CHAT_SESSION_CSS } from './chat-session-styles.ts'

export interface ChatSessionPickerProps {
  sessions: readonly ChatSessionSummary[]
  activeId: string
  activeTitle: string
  copy: ChatSessionCopy
  lang: Lang
  disabled: boolean
  deleting: boolean
  onSelect: (sessionId: string) => void
  onDelete: (sessionId: string) => void
}

interface SessionRowProps {
  session: ChatSessionSummary
  activeId: string
  copy: ChatSessionCopy
  lang: Lang
  disabled: boolean
  deleting: boolean
  canDelete: boolean
  confirming: boolean
  onSelect: (sessionId: string) => void
  onAskDelete: (sessionId: string) => void
  onCancelDelete: () => void
  onConfirmDelete: (sessionId: string) => void
}

function titleOf(session: ChatSessionSummary, fallback: string): string {
  return session.title.trim() === '' ? fallback : clip(session.title.trim(), 48)
}

function SessionConfirm({ copy, deleting, onCancel, onConfirm }: { copy: ChatSessionCopy; deleting: boolean; onCancel: () => void; onConfirm: () => void }): ReactElement {
  return (
    <div className="orch-chat-session-confirm" role="group" aria-label={copy.deleteConfirm}>
      <span className="orch-chat-session-confirm-text">{copy.deleteConfirm}</span>
      <span className="orch-chat-session-confirm-actions">
        <button type="button" className="orch-btn orch-btn-danger orch-btn-sm" disabled={deleting} onClick={onConfirm}>
          {deleting ? copy.deleting : copy.deleteYes}
        </button>
        <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" disabled={deleting} onClick={onCancel}>
          {copy.deleteNo}
        </button>
      </span>
    </div>
  )
}

function SessionRow(props: SessionRowProps): ReactElement {
  const { session, activeId, copy, lang, disabled, deleting, canDelete, confirming, onSelect, onAskDelete, onCancelDelete, onConfirmDelete } = props
  const title = titleOf(session, copy.untitled)
  if (confirming) {
    return (
      <div className="orch-chat-session-row" role="presentation">
        <SessionConfirm copy={copy} deleting={deleting} onCancel={onCancelDelete} onConfirm={() => { onConfirmDelete(session.id) }} />
      </div>
    )
  }
  return (
    <div className="orch-chat-session-row" role="presentation">
      <button
        type="button"
        role="option"
        aria-selected={session.id === activeId}
        className="orch-chat-session-option"
        disabled={disabled}
        title={title}
        onClick={() => { onSelect(session.id) }}
      >
        <span className="orch-chat-session-option-body">
          <span className="orch-chat-session-option-title">{title}</span>
          <span className="orch-chat-session-option-meta">{chatMessagesLabel(lang, session.turnCount)}</span>
        </span>
        <Icon name="check" size={13} className="orch-chat-session-option-check" />
      </button>
      {canDelete ? (
        <button
          type="button"
          className="orch-chat-session-delete"
          aria-label={copy.deleteAria + ': ' + title}
          title={copy.deleteAria}
          disabled={disabled || deleting}
          onClick={() => { onAskDelete(session.id) }}
        >
          <Icon name="x" size={13} />
        </button>
      ) : null}
    </div>
  )
}

function SessionMenu({
  sessions,
  activeId,
  copy,
  lang,
  disabled,
  deleting,
  confirmId,
  onKeyDown,
  onSelect,
  onAskDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  sessions: readonly ChatSessionSummary[]
  activeId: string
  copy: ChatSessionCopy
  lang: Lang
  disabled: boolean
  deleting: boolean
  confirmId: string | null
  onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void
  onSelect: (sessionId: string) => void
  onAskDelete: (sessionId: string) => void
  onCancelDelete: () => void
  onConfirmDelete: (sessionId: string) => void
}): ReactElement {
  const canDelete = sessions.length > 1
  return (
    <div id="orch-chat-session-menu" className="orch-chat-session-menu" role="listbox" aria-label={copy.aria} tabIndex={-1} onKeyDown={onKeyDown}>
      {sessions.map(session => (
        <SessionRow
          key={session.id}
          session={session}
          activeId={activeId}
          copy={copy}
          lang={lang}
          disabled={disabled}
          deleting={deleting}
          canDelete={canDelete}
          confirming={confirmId === session.id}
          onSelect={onSelect}
          onAskDelete={onAskDelete}
          onCancelDelete={onCancelDelete}
          onConfirmDelete={onConfirmDelete}
        />
      ))}
    </div>
  )
}

function SessionTrigger(props: {
  open: boolean
  title: string
  copy: ChatSessionCopy
  disabled: boolean
  setTrigger: (element: HTMLButtonElement | null) => void
  onClick: () => void
  onOpen: () => void
}): ReactElement {
  const { open, title, copy, disabled, setTrigger, onClick, onOpen } = props
  return (
    <button
      ref={setTrigger}
      type="button"
      className="orch-chat-session-trigger"
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls="orch-chat-session-menu"
      aria-label={copy.aria + ': ' + title}
      title={title}
      disabled={disabled}
      onClick={onClick}
      onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); onOpen() } }}
    >
      <Icon name="layers" size={11} />
      <span className="orch-chat-session-label">{copy.label}</span>
      <span className="orch-chat-session-current">{title}</span>
      <Icon name="chevronDown" size={12} className="orch-chat-session-chevron" />
    </button>
  )
}

/** Trigger + popover; closes on outside click/Escape and restores trigger focus. */
export function ChatSessionPicker({ sessions, activeId, activeTitle, copy, lang, disabled, deleting, onSelect, onDelete }: ChatSessionPickerProps): ReactElement {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menu = useSessionMenu({ rootRef, triggerRef, disabled, activeId, onSelect, onDelete })
  return (
    <div className="orch-chat-session-picker" ref={rootRef}>
      <style>{CHAT_SESSION_CSS}</style>
      <SessionTrigger
        open={menu.open}
        title={activeTitle}
        copy={copy}
        disabled={disabled}
        setTrigger={menu.setTrigger}
        onClick={menu.toggle}
        onOpen={menu.openWithFocus}
      />
      {menu.open ? (
        <SessionMenu
          sessions={sessions}
          activeId={activeId}
          copy={copy}
          lang={lang}
          disabled={disabled}
          deleting={deleting}
          confirmId={menu.confirmId}
          onKeyDown={menu.onMenuKeyDown}
          onSelect={menu.select}
          onAskDelete={menu.askDelete}
          onCancelDelete={menu.cancelDelete}
          onConfirmDelete={menu.confirmDelete}
        />
      ) : null}
    </div>
  )
}
