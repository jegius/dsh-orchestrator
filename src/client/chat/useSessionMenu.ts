/** Session popover logic: open/close, outside click, Escape, keyboard focus and delete confirmation. */
import { useCallback, useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'

export interface SessionMenuInput {
  rootRef: { current: HTMLDivElement | null }
  triggerRef: { current: HTMLButtonElement | null }
  disabled: boolean
  activeId: string
  onSelect: (sessionId: string) => void
  onDelete: (sessionId: string) => void
}

export interface SessionMenuController {
  open: boolean
  confirmId: string | null
  setTrigger: (element: HTMLButtonElement | null) => void
  toggle: () => void
  openWithFocus: () => void
  onMenuKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void
  select: (sessionId: string) => void
  askDelete: (sessionId: string) => void
  cancelDelete: () => void
  confirmDelete: (sessionId: string) => void
}

export function useSessionMenu({ rootRef, triggerRef, disabled, activeId, onSelect, onDelete }: SessionMenuInput): SessionMenuController {
  const [open, setOpen] = useState(false)
  const [focusOnOpen, setFocusOnOpen] = useState(false)
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const closeMenu = useCallback((restoreFocus: boolean): void => {
    setOpen(false)
    setFocusOnOpen(false)
    setConfirmId(null)
    if (restoreFocus) triggerRef.current?.focus()
  }, [triggerRef])
  const openMenu = useCallback((focus: boolean): void => {
    if (disabled) return
    setConfirmId(null)
    setFocusOnOpen(focus)
    setOpen(true)
  }, [disabled])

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
  }, [open, closeMenu, rootRef])

  useEffect(() => {
    if (!open || !focusOnOpen) return
    const frame = window.requestAnimationFrame(() => {
      rootRef.current?.querySelector<HTMLButtonElement>('.orch-chat-session-option[aria-selected="true"]')?.focus()
    })
    return () => { window.cancelAnimationFrame(frame) }
  }, [open, focusOnOpen, rootRef])

  const onMenuKeyDown = useCallback((event: ReactKeyboardEvent<HTMLDivElement>): void => {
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
  }, [closeMenu])

  const select = useCallback((sessionId: string): void => {
    closeMenu(false)
    if (sessionId !== activeId) onSelect(sessionId)
  }, [activeId, closeMenu, onSelect])
  const askDelete = useCallback((sessionId: string): void => { setConfirmId(sessionId) }, [])
  const cancelDelete = useCallback((): void => { setConfirmId(null) }, [])
  const confirmDelete = useCallback((sessionId: string): void => {
    setConfirmId(null)
    onDelete(sessionId)
  }, [onDelete])
  const setTrigger = useCallback((element: HTMLButtonElement | null): void => { triggerRef.current = element }, [triggerRef])
  const toggle = useCallback((): void => { if (open) closeMenu(false); else openMenu(false) }, [closeMenu, open, openMenu])
  const openWithFocus = useCallback((): void => { openMenu(true) }, [openMenu])

  return { open, confirmId, setTrigger, toggle, openWithFocus, onMenuKeyDown, select, askDelete, cancelDelete, confirmDelete }
}
