/**
 * Teamlead chat surface — composition only: active thread = one run (or a draft new chat).
 */
import { useRef, type ReactElement } from 'react'
import type { OrchestratorState } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { ChatSessionBar } from './ChatSessionBar.tsx'
import { CHAT_ARTIFACT_CSS } from './chat-artifact-styles.ts'
import { ChatComposer } from './chat/ChatComposer.tsx'
import { ChatThread } from './chat/ChatThread.tsx'
import { useChatController } from './chat/useChatController.ts'
import { useChatScroll } from './chat/useChatScroll.ts'
import type { Lang, Translate } from './strings.ts'

export interface ChatPanelProps {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  lang: Lang
  onSnapshot: (state: OrchestratorState) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
  onOpenRun: (runId: string) => void
  onOpenArtifact: (runId: string, file?: string) => void
  onChatRunLinked: (runId: string | undefined) => void
}

export function ChatPanel({ state, client, t, lang, onSnapshot, notify, onOpenRun, onOpenArtifact, onChatRunLinked }: ChatPanelProps): ReactElement {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const controller = useChatController({ state, client, lang, t, onSnapshot, notify, inputRef, onRunLinked: onChatRunLinked })
  const { overview } = controller
  const scroll = useChatScroll(scrollRef, overview.turns.length, overview.lastProgress, state.activeChatSessionId)
  return (
    <div className="orch-chat">
      <style>{CHAT_ARTIFACT_CSS}</style>
      <ChatSessionBar state={state} client={client} t={t} lang={lang} onSnapshot={onSnapshot} notify={notify} onSessionSwitched={controller.resetDraft} onRunLinked={onChatRunLinked} />
      <div className="orch-chat-scroll" ref={scrollRef} onScroll={scroll.onScroll}>
        <ChatThread
          state={state} run={overview.run} request={overview.request} comments={overview.comments} requests={overview.requests} draft={overview.draft}
          leadTitle={overview.leadTitle} existingRun={overview.existingRun} t={t} lang={lang}
          sending={controller.sending} onAnswer={answer => { void controller.answer(answer) }}
          onSuggestion={key => { controller.setInput(t(key)); controller.focusInput() }} onOpenRun={onOpenRun} onOpenArtifact={onOpenArtifact}
        />
      </div>
      <ChatComposer
        t={t} input={controller.input} mode={controller.mode} sending={controller.sending}
        commentMode={overview.run !== undefined} commentRunning={overview.busy} waitingInput={overview.waitingInput} error={controller.error}
        inputRef={element => { inputRef.current = element }}
        onInputChange={controller.setInput} onModeChange={controller.setMode} onSubmit={() => { void controller.submit() }}
      />
    </div>
  )
}
