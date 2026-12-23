/** Presentational building blocks of a teamlead chat bubble. */
import type { ReactElement } from 'react'
import type { OrchestratorState, Run, Task } from '../../core/types.ts'
import { Icon } from '../icons.tsx'
import { RunStatusPill } from '../ui.tsx'
import { clip, formatClock } from '../model.ts'
import type { Lang, StringKey, Translate } from '../strings.ts'
import { roleNameFor, type ChatLeadView } from './chat-selectors.ts'

export interface LeadHeadProps {
  viewRun: Run
  leadTitle: string
  t: Translate
  lang: Lang
  createdAt: string
}

export function LeadHead({ viewRun, leadTitle, t, lang, createdAt }: LeadHeadProps): ReactElement {
  return (
    <div className="orch-chat-bubble-head">
      <strong>{leadTitle}</strong>
      <span className="orch-pill orch-pill-xs" data-tone="violet">{t('chat.orchestrator')}</span>
      <span className="orch-role-head-spacer" />
      <RunStatusPill run={viewRun} t={t} />
      <span className="orch-chat-time">{formatClock(createdAt, lang, true)}</span>
    </div>
  )
}

export interface LeadPlanProps {
  state: OrchestratorState
  run: Run
  view: ChatLeadView
  leadTitle: string
  t: Translate
}

export function LeadPlan({ state, run, view, leadTitle, t }: LeadPlanProps): ReactElement {
  const revision = view.latestRevision
  return (
    <div className="orch-chat-plan">
      <div className="orch-chat-plan-line">
        <span className="orch-chat-plan-label">{t('chat.plan.route')}</span>
        <span className="orch-chat-plan-value">{view.playbookTitle}</span>
      </div>
      <div className="orch-chat-plan-line">
        <span className="orch-chat-plan-label">{t('chat.plan.review')}</span>
        <span className="orch-chat-plan-value">{t(('depth.' + run.routing.reviewDepth) as StringKey)} · {t('chat.plan.tasks', { n: run.tasks.length })}</span>
      </div>
      <div className="orch-chat-plan-line orch-chat-plan-line-full">
        <span className="orch-chat-plan-label">{t('chat.plan.team')}</span>
        <span className="orch-chat-plan-value">{view.roles}</span>
      </div>
      {revision !== undefined ? (
        <div className="orch-chat-plan-line orch-chat-plan-line-full">
          <span className="orch-chat-plan-label">{t('chat.plan.revision')}</span>
          <span className="orch-chat-plan-value">
            {t('chat.revisionMeta', { n: view.revisions.length, role: roleNameFor(state, revision.plannedRoleId, leadTitle) })}
            {revision.plannedSkillIds.length > 0 ? ' · ' + revision.plannedSkillIds.join(', ') : ''}
          </span>
        </div>
      ) : null}
    </div>
  )
}

export function LeadComments({ view, t }: { view: ChatLeadView; t: Translate }): ReactElement | null {
  if (view.comments.length === 0) return null
  return (
    <div className="orch-chat-comments" aria-label={t('chat.commentsLabel')}>
      <div className="orch-chat-plan-label">{t('chat.commentsLabel')} <span className="orch-count-pill">{view.comments.length}</span></div>
      <ol className="orch-chat-comments-list">
        {view.comments.map(comment => <li key={comment} className="orch-chat-comment-text">{comment}</li>)}
      </ol>
      <div className="orch-hint">{view.running ? t('chat.commentsActiveHint') : t('chat.commentsTerminalHint')}</div>
    </div>
  )
}

function progressWidth(stats: ChatLeadView['stats']): string {
  return String(Math.max(4, Math.round((stats.done / Math.max(1, stats.total)) * 100))) + '%'
}

export interface LeadProgressProps {
  viewRun: Run
  stats: ChatLeadView['stats']
  currentTask: Task | undefined
  isRevisionView: boolean
  waitingInput: boolean
  t: Translate
}

export function LeadProgress({ viewRun, stats, currentTask, isRevisionView, waitingInput, t }: LeadProgressProps): ReactElement {
  return (
    <div className="orch-chat-progress">
      <div className="orch-chat-progress-head">
        <span className="orch-chat-progress-title"><Icon name={waitingInput ? 'message' : 'rotate'} size={13} className={waitingInput ? undefined : 'orch-spin'} />{waitingInput ? t('chat.waitingUserTitle') : isRevisionView ? t('chat.runningRevision') : t('chat.runningTitle')}</span>
        <span className="orch-chat-progress-count">{t('chat.progress', { done: stats.done, total: stats.total })}</span>
      </div>
      <div className="orch-chat-bar" aria-hidden="true">
        <span style={{ width: progressWidth(stats) }} />
      </div>
      {viewRun.tasks.length > 0 ? (
        <div className="orch-chat-tasks">
          {viewRun.tasks.slice(0, 6).map(task => (
            <span className="orch-chat-task" key={task.id} data-status={task.status} title={task.title}>
              <span className="orch-chat-task-dot" aria-hidden="true" />
              {clip(task.title, 34)}
            </span>
          ))}
          {viewRun.tasks.length > 6 ? <span className="orch-chat-task orch-chat-task-more">+{viewRun.tasks.length - 6}</span> : null}
        </div>
      ) : null}
      {currentTask !== undefined ? <div className="orch-hint">{t('chat.current', { task: currentTask.title })}</div> : null}
    </div>
  )
}

export interface LeadResultProps {
  viewRun: Run
  isRevisionView: boolean
  t: Translate
}

interface ResultNote { tone: 'warn' | 'danger' | 'neutral'; icon: 'alert' | 'x'; text: string }

function CompletedResult({ viewRun, isRevisionView, t }: { viewRun: Run; isRevisionView: boolean; t: Translate }): ReactElement {
  const content = viewRun.artifact?.content
  return (
    <div className="orch-chat-result" data-tone="success">
      <div className="orch-chat-result-head"><Icon name="check" size={13} />{isRevisionView ? t('chat.doneRevision') : t('chat.done')}</div>
      <div className="orch-chat-result-text">{viewRun.artifact?.summary ?? viewRun.statusReason ?? t('chat.done')}</div>
      {content !== undefined && content.trim() !== '' ? <div className="orch-chat-result-excerpt">{clip(content.trim(), 240)}</div> : null}
    </div>
  )
}

function resultNote(viewRun: Run, t: Translate): ResultNote | undefined {
  if (viewRun.status === 'needs_human') return { tone: 'warn', icon: 'alert', text: t('chat.needsHuman', { reason: clip(viewRun.statusReason ?? '', 180) }) }
  if (viewRun.status === 'failed') return { tone: 'danger', icon: 'alert', text: t('chat.failed', { reason: clip(viewRun.statusReason ?? viewRun.error ?? '', 180) }) }
  if (viewRun.status === 'cancelled') return { tone: 'neutral', icon: 'x', text: t('chat.cancelled') }
  return undefined
}

export function LeadResult({ viewRun, isRevisionView, t }: LeadResultProps): ReactElement | null {
  if (viewRun.status === 'completed') return <CompletedResult viewRun={viewRun} isRevisionView={isRevisionView} t={t} />
  const note = resultNote(viewRun, t)
  if (note === undefined) return null
  return (
    <div className="orch-chat-result" data-tone={note.tone}>
      <div className="orch-chat-result-head"><Icon name={note.icon} size={13} />{note.text}</div>
    </div>
  )
}

