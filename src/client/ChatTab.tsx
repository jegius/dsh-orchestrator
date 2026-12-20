/** Chat tab wrapper for the App shell. */
import type { ReactElement } from 'react'
import type { OrchestratorState } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { ChatPanel } from './ChatPanel.tsx'
import { ChatBoardLinkBar } from './ChatBoardLinkBar.tsx'
import type { Lang, Translate } from './strings.ts'

export interface ChatTabProps {
  state: OrchestratorState
  client: OrchestratorClient
  t: Translate
  lang: Lang
  onSnapshot: (state: OrchestratorState) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
  onOpenRun: (runId: string) => void
  onOpenArtifact: (runId: string) => void
  onOpenBoard: () => void
  onChatRunLinked: (runId: string | undefined) => void
}

export function ChatTab(props: ChatTabProps): ReactElement {
  const { state, client, t, lang, onSnapshot, notify, onOpenRun, onOpenArtifact, onOpenBoard, onChatRunLinked } = props
  return (
    <div className="orch-panel-view orch-panel-view-chat">
      <ChatBoardLinkBar state={state} t={t} onOpenBoard={onOpenBoard} />
      <ChatPanel state={state} client={client} t={t} lang={lang} onSnapshot={onSnapshot} notify={notify} onOpenRun={onOpenRun} onOpenArtifact={onOpenArtifact} onOpenBoard={onOpenBoard} onChatRunLinked={onChatRunLinked} />
    </div>
  )
}
