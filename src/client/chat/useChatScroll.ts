/** Chat scroll pinning: follow new output only while the user is at the bottom. */
import { useEffect, useRef, type RefObject, type UIEvent } from 'react'

export interface ChatScroll {
  onScroll: (event: UIEvent<HTMLDivElement>) => void
}

export function useChatScroll(scrollRef: RefObject<HTMLDivElement | null>, turnsLength: number, lastProgress: string, activeSessionId: string | undefined): ChatScroll {
  const pinnedRef = useRef(true)
  const prevTurnsRef = useRef(turnsLength)

  useEffect(() => {
    const element = scrollRef.current
    if (element === null) return
    const newTurn = turnsLength !== prevTurnsRef.current
    prevTurnsRef.current = turnsLength
    if (newTurn || pinnedRef.current) element.scrollTop = element.scrollHeight
  }, [scrollRef, turnsLength, lastProgress])

  useEffect(() => {
    pinnedRef.current = true
    const element = scrollRef.current
    if (element !== null) element.scrollTop = element.scrollHeight
  }, [scrollRef, activeSessionId])

  return {
    onScroll: event => {
      const element = event.currentTarget
      pinnedRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80
    },
  }
}
