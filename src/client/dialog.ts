/**
 * Accessible modal/drawer focus management:
 * - moves focus into the dialog (prefers [data-autofocus], else first focusable),
 * - traps Tab/Shift+Tab inside it,
 * - restores focus to the element that opened it on unmount.
 * Escape handling stays with each component (some dialogs guard while submitting).
 */
import { useEffect, type RefObject } from 'react'

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function useDialogFocus(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const node = ref.current
    if (node === null) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const focusables = (): HTMLElement[] => Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(element => {
      if (element.hasAttribute('disabled')) return false
      if (element.getAttribute('aria-hidden') === 'true') return false
      const style = window.getComputedStyle(element)
      return style.visibility !== 'hidden' && style.display !== 'none'
    })
    if (!node.hasAttribute('tabindex')) node.tabIndex = -1
    const target = node.querySelector<HTMLElement>('[data-autofocus]') ?? focusables()[0] ?? node
    target.focus({ preventScroll: true })
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Tab') return
      const list = focusables()
      if (list.length === 0) {
        event.preventDefault()
        node.focus({ preventScroll: true })
        return
      }
      const first = list[0]!
      const last = list[list.length - 1]!
      const active = document.activeElement
      const inside = active instanceof Node && node.contains(active)
      if (event.shiftKey) {
        if (!inside || active === first || active === node) {
          event.preventDefault()
          last.focus({ preventScroll: true })
        }
      } else if (!inside || active === last) {
        event.preventDefault()
        first.focus({ preventScroll: true })
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      if (previous !== null && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [ref])
}
