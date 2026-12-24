/** Teamlead bubble for the run bound to the active chat thread (comments are rendered inside it). */
import type { ReactElement } from 'react'
import type { ChatTurn, OrchestratorState, Run } from '../../core/types.ts'
import { ChatActions, ChatGenerating } from '../ChatArtifactStatus.tsx'
import { Icon } from '../icons.tsx'
import type { Lang, Translate } from '../strings.ts'
import { deriveChatLeadView } from './chat-selectors.ts'
import { LeadComments, LeadHead, LeadPlan, LeadProgress, LeadResult } from './ChatLeadParts.tsx'
import { ChatDeliverables } from './ChatDeliverables.tsx'

export interface ChatLeadMessageProps {
  state: OrchestratorState
  run: Run
  comments: ChatTurn[]
  createdAt: string
  t: Translate
  lang: Lang
  leadTitle: string
  onOpenRun: (runId: string) => void
  onOpenArtifact: (runId: string, file?: string) => void
}

export function ChatLeadMessage({ state, run, comments, createdAt, t, lang, leadTitle, onOpenRun, onOpenArtifact }: ChatLeadMessageProps): ReactElement {
  const view = deriveChatLeadView(state, run, leadTitle, comments.map(comment => comment.text))
  return (
    <div className="orch-chat-msg orch-chat-msg-lead">
      <div className="orch-chat-avatar" aria-hidden="true"><Icon name="users" size={15} /></div>
      <div className="orch-chat-bubble orch-chat-bubble-lead" data-status={run.status}>
        <LeadHead viewRun={run} leadTitle={leadTitle} t={t} lang={lang} createdAt={createdAt} />
        <LeadPlan state={state} run={run} view={view} leadTitle={leadTitle} t={t} />
        <LeadComments view={view} t={t} />
        {view.running ? <LeadProgress viewRun={run} stats={view.stats} currentTask={view.currentTask} isRevisionView={view.isRevisionView} waitingInput={view.waitingInput} t={t} /> : null}
        <ChatGenerating lang={lang} hasArtifact={view.artifactRun !== undefined} running={view.running && !view.waitingInput} revision={view.isRevisionView} />
        <LeadResult viewRun={run} isRevisionView={view.isRevisionView} t={t} />
        <ChatDeliverables run={run} view={view} lang={lang} onOpenArtifact={onOpenArtifact} />
        <ChatActions
          t={t} lang={lang} mode={run.mode} viewRunId={run.id} artifactRun={view.artifactRun} running={view.running}
          isRevisionView={view.isRevisionView} revisionsCount={view.revisions.length}
          onOpenRun={onOpenRun} onOpenArtifact={onOpenArtifact}
        />
      </div>
    </div>
  )
}
