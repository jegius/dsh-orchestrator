/** DSH-style custom chat-session picker: 32px trigger + popover listbox with keyboard support. */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactElement } from 'react'
import type { ChatSessionSummary } from '../core/types.ts'
import { Icon } from './icons.tsx'
import { clip } from './model.ts'
import { chatMessagesLabel, type ChatSessionCopy } from './chat-session-strings.ts'
import type { Lang } from './strings.ts'
import { CHAT_SESSION_CSS } from './chat-session-styles.ts'

export interface ChatSessionPickerProps {
  sessions: readonly ChatSessionSummary[]
  activeId: string
  activeTitle: string
  copy: ChatSessionCopy
  lang: Lang
  disabled: boolean
  onSelect: (sessionId: string) => void
}

function titleOf(session: ChatSessionSummary, fallback: string): string {
  return session.title.trim() === '' ? fallback : clip(session.title.trim(), 48)
}

function SessionMenu({
  sessions,
  activeId,
  copy,
  lang,
  disabled,
  onKeyDown,
  onSelect,
}: {
  sessions: readonly ChatSessionSummary[]
  activeId: string
  copy: ChatSessionCopy
  lang: Lang
  disabled: boolean
  onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void
  onSelect: (sessionId: string) => void
}): ReactElement {
  return (
    <div id="orch-chat-session-menu" className="orch-chat-session-menu" role="listbox" aria-label={copy.aria} tabIndex={-1} onKeyDown={onKeyDown}>
      {sessions.map(session => {
        const title = titleOf(session, copy.untitled)
        const selected = session.id === activeId
        return (
          <button
            key={session.id}
            type="button"
            role="option"
            aria-selected={selected}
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
        )
      })}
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
export function ChatSessionPicker({ sessions, activeId, activeTitle, copy, lang, disabled, onSelect }: ChatSessionPickerProps): ReactElement {
  const [open, setOpen] = useState(false)
  const [focusOnOpen, setFocusOnOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const openMenu = (focus: boolean): void => {
    if (disabled) return
    setFocusOnOpen(focus)
    setOpen(true)
  }
  const closeMenu = (restoreFocus: boolean): void => {
    setOpen(false)
    setFocusOnOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent): void => {
      if (event.target instanceof Node && rootRef.current?.contains(event.target) === true) return
      closeMenu(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      closeMenu(true)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])
  useEffect(() => {
    if (!open || !focusOnOpen) return
    const frame = window.requestAnimationFrame(() => {
      rootRef.current?.querySelector<HTMLButtonElement>('.orch-chat-session-option[aria-selected="true"]')?.focus()
    })
    return () => { window.cancelAnimationFrame(frame) }
  }, [open, focusOnOpen])
  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const options = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('.orch-chat-session-option:not([disabled])')]
    if (options.length === 0) return
    const current = options.indexOf(document.activeElement as HTMLButtonElement)
    const focusAt = (index: number): void => { options[((index % options.length) + options.length) % options.length]?.focus() }
    switch (event.key) {
      case 'ArrowDown': event.preventDefault(); focusAt(current + 1); break
      case 'ArrowUp': event.preventDefault(); focusAt(current - 1); break
      case 'Home': event.preventDefault(); focusAt(0); break
      case 'End': event.preventDefault(); focusAt(options.length - 1); break
      case 'Escape': event.preventDefault(); closeMenu(true); break
      default: break
    }
  }
  return (
    <div className="orch-chat-session-picker" ref={rootRef}>
      <style>{CHAT_SESSION_CSS}</style>
      <SessionTrigger
        open={open}
        title={activeTitle}
        copy={copy}
        disabled={disabled}
        setTrigger={element => { triggerRef.current = element }}
        onClick={() => { if (open) closeMenu(false); else openMenu(false) }}
        onOpen={() => { openMenu(true) }}
      />
      {open ? (
        <SessionMenu
          sessions={sessions}
          activeId={activeId}
          copy={copy}
          lang={lang}
          disabled={disabled}
          onKeyDown={onMenuKeyDown}
          onSelect={sessionId => { closeMenu(false); if (sessionId !== activeId) onSelect(sessionId) }}
        />
      ) : null}
    </div>
  )
}
