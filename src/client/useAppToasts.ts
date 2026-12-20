/** Ephemeral toast queue (auto-dismiss, bounded to 4 visible items). */
import { useCallback, useRef, useState } from 'react'

export type ToastKind = 'success' | 'error' | 'info'

export interface Toast {
  id: number
  kind: ToastKind
  text: string
}

export interface AppToasts {
  toasts: Toast[]
  pushToast: (kind: ToastKind, text: string) => void
  dismissToast: (id: number) => void
}

export function useAppToasts(): AppToasts {
  const [toasts, setToasts] = useState<Toast[]>([])
  const toastSeqRef = useRef(0)
  const dismissToast = useCallback((id: number): void => {
    setToasts(prev => prev.filter(toast => toast.id !== id))
  }, [])
  const pushToast = useCallback((kind: ToastKind, text: string): void => {
    toastSeqRef.current += 1
    const id = toastSeqRef.current
    setToasts(prev => [...prev.slice(-3), { id, kind, text }])
    window.setTimeout(() => { dismissToast(id) }, 5200)
  }, [dismissToast])
  return { toasts, pushToast, dismissToast }
}
