/** Teamlead bubble for one chat turn: derives the run view, renders pure parts. */
import type { ReactElement } from 'react'
import type { ChatTurn, OrchestratorState } from '../../core/types.ts'
import { ChatActions, ChatGenerating } from '../ChatArtifactStatus.tsx'
import { Icon } from '../icons.tsx'
import type { Lang, Translate } from '../strings.ts'
import { deriveChatLeadView } from './chat-selectors.ts'
import { LeadHead, LeadPlan, LeadProgress, LeadResult } from './ChatLeadParts.tsx'

export interface ChatLeadMessageProps {
  state: OrchestratorState
  turn: ChatTurn
  t: Translate
  lang: Lang
  leadTitle: string
  onOpenRun: (runId: string) => void
  onOpenArtifact: (runId: string) => void
}

function UnknownRun({ leadTitle, t }: { leadTitle: string; t: Translate }): ReactElement {
  return (
    <div className="orch-chat-msg orch-chat-msg-lead">
      <div className="orch-chat-avatar" aria-hidden="true"><Icon name="users" size={15} /></div>
      <div className="orch-chat-bubble orch-chat-bubble-lead">
        <div className="orch-chat-bubble-head">
          <strong>{leadTitle}</strong>
          <span className="orch-pill orch-pill-xs" data-tone="violet">{t('chat.orchestrator')}</span>
        </div>
        <div className="orch-hint">{t('chat.unknownRun')}</div>
      </div>
    </div>
  )
}

export function ChatLeadMessage({ state, turn, t, lang, leadTitle, onOpenRun, onOpenArtifact }: ChatLeadMessageProps): ReactElement {
  const view = deriveChatLeadView(state, turn, leadTitle)
  const { run, viewRun } = view
  if (run === undefined || viewRun === undefined) return <UnknownRun leadTitle={leadTitle} t={t} />
  return (
    <div className="orch-chat-msg orch-chat-msg-lead">
      <div className="orch-chat-avatar" aria-hidden="true"><Icon name="users" size={15} /></div>
      <div className="orch-chat-bubble orch-chat-bubble-lead" data-status={viewRun.status}>
        <LeadHead viewRun={viewRun} leadTitle={leadTitle} t={t} lang={lang} createdAt={turn.createdAt} />
        <LeadPlan state={state} run={run} view={view} leadTitle={leadTitle} t={t} />
        {view.running ? <LeadProgress viewRun={viewRun} stats={view.stats} currentTask={view.currentTask} isRevisionView={view.isRevisionView} t={t} /> : null}
        <ChatGenerating lang={lang} hasArtifact={view.artifactRun !== undefined} running={view.running} revision={view.isRevisionView} />
        <LeadResult viewRun={viewRun} isRevisionView={view.isRevisionView} t={t} />
        <ChatActions
          t={t} lang={lang} mode={run.mode} viewRunId={viewRun.id} artifactRun={view.artifactRun} running={view.running}
          isRevisionView={view.isRevisionView} revisionsCount={view.revisions.length}
          onOpenRun={onOpenRun} onOpenArtifact={onOpenArtifact}
        />
      </div>
    </div>
  )
}
