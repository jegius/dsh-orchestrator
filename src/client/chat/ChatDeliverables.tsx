/** Lead-chat deliverables: completed-task PRs and code in artifacts, with links to external PRs and in-app review/comments. */
import type { ReactElement } from 'react'
import { runDeliverables } from '../../core/deliverables.ts'
import type { Run } from '../../core/types.ts'
import { chatDeliverablesCopy } from '../chat-deliverables-strings.ts'
import { Icon } from '../icons.tsx'
import type { Lang } from '../strings.ts'
import type { ChatLeadView } from './chat-selectors.ts'

export interface ChatDeliverablesProps {
  run: Run
  view: ChatLeadView
  lang: Lang
  onOpenArtifact: (runId: string, file?: string) => void
}

export function ChatDeliverables({ run, view, lang, onOpenArtifact }: ChatDeliverablesProps): ReactElement | null {
  const { pullRequests, code } = runDeliverables(run)
  if (pullRequests.length === 0 && code.length === 0) return null
  const copy = chatDeliverablesCopy(lang)
  const artifactReady = view.artifactRun !== undefined
  return (
    <div className="orch-chat-deliverables">
      <div className="orch-chat-deliverables-head"><Icon name="layers" size={12} />{copy.title}</div>
      {pullRequests.map(pr => (
        <div className="orch-chat-pr" key={pr.id} data-status={pr.status}>
          <div className="orch-chat-pr-head">
            <span className="orch-pill orch-pill-xs" data-tone="info">{pr.id}</span>
            <strong>{pr.title}</strong>
            <span className="orch-pill orch-pill-xs">{copy.status(pr.status)}</span>
          </div>
          <div className="orch-chat-pr-meta">{pr.taskKey} · {pr.branch} → {pr.baseBranch} · {copy.files(pr.files.length, pr.changedLines)}</div>
          <div className="orch-chat-pr-files">{pr.files.slice(0, 4).map(file => <code key={file}>{file}</code>)}{pr.files.length > 4 ? <span>+{pr.files.length - 4}</span> : null}</div>
          <div className="orch-chat-deliverable-actions">
            {pr.reviewUrl !== undefined ? <a className="orch-btn orch-btn-ghost orch-btn-sm" href={pr.reviewUrl} target="_blank" rel="noreferrer"><Icon name="external" size={11} />{copy.openPr}</a> : null}
            {artifactReady
              ? <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={() => { onOpenArtifact(run.id, pr.file) }}><Icon name="message" size={12} />{copy.commentPr}</button>
              : <span className="orch-hint">{copy.commentsAfterRun}</span>}
          </div>
        </div>
      ))}
      {code.map(item => (
        <div className="orch-chat-code" key={item.key}>
          <div className="orch-chat-pr-head"><Icon name="code" size={12} /><strong>{item.key === 'artifact' ? copy.codeArtifact : item.label}</strong></div>
          <div className="orch-chat-deliverable-actions">
            {artifactReady
              ? <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={() => { onOpenArtifact(run.id, item.file) }}><Icon name="file" size={12} />{copy.openCode}</button>
              : <span className="orch-hint">{copy.commentsAfterRun}</span>}
          </div>
        </div>
      ))}
      <div className="orch-hint">{copy.hint}</div>
    </div>
  )
}
