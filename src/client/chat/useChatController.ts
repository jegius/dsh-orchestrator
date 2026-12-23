/** Teamlead chat business logic: draft, mode, send flow (new run or runtime comment) and derived overview. */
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
  answer: (message: string) => Promise<void>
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

  const sendMessage = useCallback((raw: string, clearInput: boolean): Promise<void> => {
    if (sendingRef.current) return Promise.resolve()
    const message = raw.trim()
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
        if (clearInput) setInputValue('')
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
  }, [client, focusInput, mode, notify, onSnapshot, onRunLinked, t])
  const submit = useCallback((): Promise<void> => sendMessage(input, true), [input, sendMessage])
  const answer = useCallback((message: string): Promise<void> => sendMessage(message, false), [sendMessage])

  return { input, mode, sending, error, overview, setInput, setMode, submit, answer, resetDraft, focusInput }
}
