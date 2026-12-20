/** Teamlead chat business logic: draft, mode, send flow and derived overview. */
import { useCallback, useMemo, useRef, useState, type RefObject } from 'react'
import type { OrchestratorState, RunMode } from '../../core/types.ts'
import type { OrchestratorClient } from '../api.ts'
import type { Translate } from '../strings.ts'
import { deriveChatOverview, type ChatOverview } from './chat-selectors.ts'

export interface ChatControllerInput {
  state: OrchestratorState
  client: OrchestratorClient
  lang: 'ru' | 'en'
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
  inputRef: RefObject<HTMLTextAreaElement | null>
  onRunLinked?: (runId: string | undefined) => void
}

export interface ChatController {
  input: string
  mode: RunMode
  sending: boolean
  error: string | null
  overview: ChatOverview
  setInput: (value: string) => void
  setMode: (mode: RunMode) => void
  submit: () => Promise<void>
  resetDraft: () => void
  focusInput: () => void
}

export function useChatController({ state, client, t, lang, onSnapshot, notify, inputRef, onRunLinked }: ChatControllerInput): ChatController {
  const [input, setInputValue] = useState('')
  const [mode, setMode] = useState<RunMode>(state.capabilities.liveExecution ? 'live' : 'demo')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sendingRef = useRef(false)
  const overview = useMemo(() => deriveChatOverview(state, lang), [state, lang])
  const { busy } = overview

  const focusInput = useCallback((): void => { inputRef.current?.focus() }, [inputRef])
  const setInput = useCallback((value: string): void => {
    setInputValue(value)
    setError(null)
  }, [])
  const resetDraft = useCallback((): void => {
    setInputValue('')
    setError(null)
    focusInput()
  }, [focusInput])

  const submit = useCallback((): Promise<void> => {
    if (sendingRef.current || busy) return Promise.resolve()
    const message = input.trim()
    if (message === '') {
      setError(t('chat.messageRequired'))
      focusInput()
      return Promise.resolve()
    }
    sendingRef.current = true
    setSending(true)
    setError(null)
    return client.sendChatMessage({ message, mode })
      .then(result => {
        onSnapshot(result.state)
        setInputValue('')
        onRunLinked?.(result.run.id)
      })
      .catch((caught: unknown) => {
        const text = t('chat.sendError', { message: caught instanceof Error ? caught.message : String(caught) })
        setError(text)
        notify('error', text)
      })
      .finally(() => {
        sendingRef.current = false
        setSending(false)
      })
  }, [busy, client, focusInput, input, mode, notify, onSnapshot, onRunLinked, t])

  return { input, mode, sending, error, overview, setInput, setMode, submit, resetDraft, focusInput }
}
