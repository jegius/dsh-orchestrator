/**
 * Task inspector: the right-hand detail drawer. Shows the artifact, the full
 * latest review (findings with evidence and required fixes, checks, criteria
 * trace), earlier rounds, attempts/budget, dependencies, activity, and the
 * human actions (retry, manual accept with a recorded reason, cancel run).
 */
import { useEffect, useRef, useState } from 'react'
import { useDialogFocus } from './dialog.ts'
import type { EvidenceItem, OrchestratorState, Run, Task, TaskId } from '../core/types.ts'
import { Icon, type IconName } from './icons.tsx'
import {
  canCancelRun,
  canManuallyAcceptTask,
  canRetryTask,
  criteriaTrace,
  earlierReviews,
  eventTone,
  formatClock,
  formatDateTime,
  latestReview,
  modelLabel,
  roleView,
  skillName,
  taskDependencies,
  taskEvents,
  taskMaxAttempts,
} from './model.ts'
import { type Lang, stageLabel, type StringKey, type Translate } from './strings.ts'
import { CancelRunButton, ReviewBody, RoleLabel, StatusPill, VerdictPill, criterionIcon } from './ui.tsx'
import { TaskUsagePanel } from './TaskUsagePanel.tsx'
export interface TaskActionHandlers {
  onRetry: (taskId: TaskId) => Promise<{ ok: boolean; error?: string }>
  onManualAccept: (taskId: TaskId, reason: string) => Promise<{ ok: boolean; error?: string }>
  onCancelRun: () => Promise<boolean>
}
export interface TaskDetailProps extends TaskActionHandlers {
  state: OrchestratorState
  run: Run
  task: Task
  t: Translate
  lang: Lang
  onClose: () => void
}
const EVIDENCE_ICON: Record<EvidenceItem['kind'], IconName> = {
  command: 'terminal',
  file: 'file',
  url: 'link',
  quote: 'message',
  note: 'info',
}

export function TaskDetail({ state, run, task, t, lang, onClose, onRetry, onManualAccept, onCancelRun }: TaskDetailProps) {
  const panelRef = useRef<HTMLElement>(null)
  const [manualOpen, setManualOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState<'retry' | 'manual' | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [contentExpanded, setContentExpanded] = useState(false)

  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true })
  }, [])
  // Trap Tab inside the inspector and restore focus to the task card on close.
  useDialogFocus(panelRef)

  const role = roleView(state, task.roleId)
  const review = latestReview(task)
  const earlier = earlierReviews(task)
  const criteria = criteriaTrace(task, review)
  const deps = taskDependencies(run, task)
  const events = taskEvents(run, task.id)
  const maxAttempts = taskMaxAttempts(task, run)
  const currentRound = Math.max(
    task.reviewRound,
    task.reviews.length + (task.status === 'in_review' ? 1 : 0),
    1,
  )
  const roundBudget = Math.max(maxAttempts, currentRound, task.reviews.length + 1)
  const inReview = task.status === 'in_review'
  const artifact = task.artifact
  const content = artifact?.content ?? ''
  const contentLong = content.length > 420
  const actionsAvailable = canRetryTask(task) || canManuallyAcceptTask(task) || canCancelRun(run) || manualOpen || actionError !== null

  const handleRetry = async () => {
    if (pending !== null) return
    setPending('retry')
    setActionError(null)
    const result = await onRetry(task.id)
    if (!result.ok) setActionError(result.error ?? t('detail.actionError', { message: t('error.unknown') }))
    setPending(null)
  }

  const submitManual = async () => {
    if (pending !== null) return
    const trimmed = reason.trim()
    if (trimmed.length < 3) {
      setActionError(t('detail.manualAcceptRequired'))
      return
    }
    setPending('manual')
    setActionError(null)
    const result = await onManualAccept(task.id, trimmed)
    if (result.ok) {
      setManualOpen(false)
      setReason('')
    } else {
      setActionError(result.error ?? t('detail.actionError', { message: t('error.unknown') }))
    }
    setPending(null)
  }

  return (
    <aside
      className="orch-inspector"
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={t('detail.aria')}
      data-task-id={task.id}
    >
      <div className="orch-insp-head">
        <div className="orch-insp-top">
          <span className="orch-card-key" title={task.key}>{task.key}</span>
          <RoleLabel role={role} />
          <span className="orch-chip">{stageLabel(t, task.stage)}</span>
          <button type="button" className="orch-insp-close" onClick={onClose} aria-label={t('detail.close')} title={t('detail.close')} data-autofocus>
            <Icon name="x" size={15} />
          </button>
        </div>
        <h2 className="orch-insp-title">{task.title}</h2>
        <div className="orch-insp-sub">
          <StatusPill status={task.status} t={t} small />
          {review ? <VerdictPill review={review} t={t} small /> : null}
          {inReview ? (
            <span className="orch-pill orch-pill-xs" data-tone="accent" data-pulse="true">
              <span className="orch-pill-dot" aria-hidden="true" />
              {t('card.reviewInProgress', { n: currentRound })}
            </span>
          ) : null}
          <span className="orch-chip">
            <Icon name="rotate" size={10} />
            {t('card.attempts', { n: task.attempts })}
          </span>
        </div>
      </div>

      <div className="orch-insp-scroll">
        {task.status === 'blocked' || task.status === 'failed' ? (
          <div className="orch-section">
            <div className="orch-note" data-tone="danger" role="status">
              <Icon name="block" size={13} />
              <span>
                <strong>{task.error !== undefined && task.error !== '' ? t('detail.error') : t('detail.blocked')}:</strong>{' '}
                {task.error ?? task.blockedReason ?? t('card.blockedNoReason')}
              </span>
            </div>
          </div>
        ) : null}

        {task.revisionFeedback !== undefined && task.revisionFeedback !== '' ? (
          <div className="orch-section">
            <div className="orch-note" data-tone="warn">
              <Icon name="rotate" size={13} />
              <span><strong>{t('detail.revisionFeedback')}:</strong> {task.revisionFeedback}</span>
            </div>
          </div>
        ) : null}

        {task.description !== '' ? (
          <section className="orch-section" aria-label={t('detail.description')}>
            <div className="orch-section-title"><Icon name="message" size={11} />{t('detail.description')}</div>
            <div className="orch-prose orch-pre-wrap">{task.description}</div>
          </section>
        ) : null}

        {task.acceptanceCriteria.length > 0 ? (
          <section className="orch-section" aria-label={t('detail.criteria')}>
            <div className="orch-section-title">
              <Icon name="target" size={11} />
              {t('detail.criteria')}
              <span className="orch-section-note">{t('detail.criteriaHint')}</span>
            </div>
            {review === undefined ? <div className="orch-hint">{t('detail.criteriaNoReview')}</div> : null}
            <ul className="orch-criteria">
              {criteria.map((entry, index) => (
                <li className="orch-criterion" key={`${entry.criterion}-${index}`} data-status={entry.status}>
                  <span className="orch-criterion-icon">
                    <Icon name={entry.status === 'pending' ? 'circle' : criterionIcon(entry.status)} size={13} />
                  </span>
                  <div className="orch-criterion-body">
                    <div className="orch-criterion-text">{entry.criterion}</div>
                    <div className="orch-criterion-meta">
                      <span
                        className="orch-pill orch-pill-xs"
                        data-tone={entry.status === 'met' ? 'success' : entry.status === 'not_met' ? 'danger' : entry.status === 'unverified' ? 'warn' : 'neutral'}
                      >
                        {t(`criterion.${entry.status}` as StringKey)}
                      </span>
                    </div>
                    {entry.evidence !== undefined && entry.evidence !== '' ? (
                      <div className="orch-criterion-evidence">{t('detail.criteriaEvidence')}: {entry.evidence}</div>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <TaskUsagePanel task={task} run={run} t={t} lang={lang} />

        <section className="orch-section" aria-label={t('detail.artifact')}>
          <div className="orch-section-title">
            <Icon name="file" size={11} />
            {t('detail.artifact')}
            {artifact?.demo === true ? (
              <span className="orch-pill orch-pill-xs" data-tone="violet">{t('detail.artifactDemo')}</span>
            ) : null}
          </div>
          {!artifact ? (
            <div className="orch-artifact-empty">{t('detail.artifactEmpty')}</div>
          ) : (
            <div className="orch-artifact">
              {artifact.summary !== '' ? (
                <div className="orch-artifact-block">
                  <div className="orch-artifact-label">{t('detail.artifactSummary')}</div>
                  <div className="orch-prose orch-pre-wrap">{artifact.summary}</div>
                </div>
              ) : null}
              {content !== '' ? (
                <div className="orch-artifact-block">
                  <div className="orch-artifact-label">{t('detail.artifactContent')}</div>
                  <pre className="orch-code" data-expanded={contentExpanded ? 'true' : undefined}>
                    {contentLong && !contentExpanded ? `${content.slice(0, 420).trimEnd()}…` : content}
                  </pre>
                  {contentLong ? (
                    <button type="button" className="orch-toggle-link" onClick={() => { setContentExpanded(v => !v); }} aria-expanded={contentExpanded}>
                      <Icon name={contentExpanded ? 'chevronDown' : 'chevronRight'} size={11} />
                      {contentExpanded ? t('detail.showLess') : t('detail.showMore')}
                    </button>
                  ) : null}
                </div>
              ) : null}
              {artifact.files !== undefined && artifact.files.length > 0 ? (
                <div className="orch-artifact-block">
                  <div className="orch-artifact-label">{t('detail.artifactFiles')}</div>
                  <ul className="orch-file-list">
                    {artifact.files.map(file => (
                      <li className="orch-file-item" key={file}><Icon name="file" size={11} /><span>{file}</span></li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {artifact.links !== undefined && artifact.links.length > 0 ? (
                <div className="orch-artifact-block">
                  <div className="orch-artifact-label">{t('detail.artifactLinks')}</div>
                  <ul className="orch-link-list">
                    {artifact.links.map(link => (
                      <li className="orch-link-item" key={link}>
                        <Icon name="link" size={11} />
                        {/^https?:\/\//i.test(link) ? (
                          <a href={link} target="_blank" rel="noreferrer noopener">{link}</a>
                        ) : (
                          <span>{link}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {artifact.evidence !== undefined && artifact.evidence.length > 0 ? (
                <div className="orch-artifact-block">
                  <div className="orch-artifact-label">{t('detail.evidence')}</div>
                  <div className="orch-evidence">
                    {artifact.evidence.map((item, index) => (
                      <div className="orch-evidence-item" key={`${item.label}-${index}`}>
                        <Icon name={EVIDENCE_ICON[item.kind]} size={12} />
                        <div className="orch-evidence-body">
                          <div className="orch-evidence-label">
                            <span>{item.label}</span>
                            <span className="orch-tag">{t(`detail.evidenceKind.${item.kind}` as StringKey)}</span>
                            {item.passed === true ? (
                              <span className="orch-pill orch-pill-xs" data-tone="success"><Icon name="check" size={9} />{t('detail.evidencePassed')}</span>
                            ) : item.passed === false ? (
                              <span className="orch-pill orch-pill-xs" data-tone="danger"><Icon name="x" size={9} />{t('detail.evidenceFailed')}</span>
                            ) : null}
                          </div>
                          <div className="orch-evidence-value">{item.value}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </section>

        <section className="orch-section" aria-label={t('detail.latestReview')}>
          <div className="orch-section-title">
            <Icon name="shield" size={11} />
            {t('detail.latestReview')}
            {review ? <span className="orch-count-pill">{t('detail.reviewRound', { n: review.round })}</span> : null}
          </div>
          {inReview ? (
            <div className="orch-review-inprogress" role="status">
              <Icon name="eye" size={13} />
              <span>{t('detail.reviewInProgress', { n: currentRound })}</span>
            </div>
          ) : null}
          {review ? (
            <ReviewBody review={review} state={state} t={t} lang={lang} showCriteria={false} />
          ) : (
            <div className="orch-review-empty">
              <strong>{t('detail.noReviewTitle')}</strong>
              <span>{t('detail.noReviewBody')}</span>
            </div>
          )}
        </section>

        <section className="orch-section" aria-label={t('detail.reviewHistory')}>
          <div className="orch-section-title">
            <Icon name="activity" size={11} />
            {t('detail.reviewHistory')}
            <span className="orch-count-pill">{task.reviews.length}</span>
          </div>
          {earlier.length === 0 ? (
            <div className="orch-detail-empty">
              {review ? t('detail.reviewHistoryFirst') : t('detail.reviewHistoryEmpty')}
            </div>
          ) : (
            <>
              <button
                type="button"
                className="orch-toggle-link orch-history-show"
                onClick={() => { setHistoryOpen(v => !v); }}
                aria-expanded={historyOpen}
              >
                <Icon name={historyOpen ? 'chevronDown' : 'chevronRight'} size={11} />
                {historyOpen ? t('detail.reviewHistoryHide') : t('detail.reviewHistoryShow', { n: earlier.length })}
              </button>
              {historyOpen ? (
                <div className="orch-history">
                  {earlier.map(entry => (
                    <details className="orch-history-item" key={entry.id}>
                      <summary>
                        <span className="orch-pill orch-pill-xs" data-tone="neutral">R{entry.round}</span>
                        <VerdictPill review={entry} t={t} small />
                        <span className="orch-history-summary-text">{entry.summary}</span>
                        <Icon name="chevronRight" size={11} />
                      </summary>
                      <div className="orch-history-body">
                        <ReviewBody review={entry} state={state} t={t} lang={lang} showCriteria />
                      </div>
                    </details>
                  ))}
                </div>
              ) : null}
            </>
          )}
        </section>

        <section className="orch-section" aria-label={t('detail.attemptInfo')}>
          <div className="orch-section-title"><Icon name="layers" size={11} />{t('detail.identity')}</div>
          <dl className="orch-kv">
            <dt>{t('detail.role')}</dt>
            <dd>{role.title}</dd>
            <dt>{t('detail.model')}</dt>
            <dd>{modelLabel(role.model)}</dd>
            <dt>{t('detail.attempts')}</dt>
            <dd>{t('detail.attemptValue', { current: task.attempts, max: maxAttempts })}</dd>
            <dt>{t('detail.reviewHistory')}</dt>
            <dd>{t('detail.reviewRoundValue', { n: currentRound, max: roundBudget })}</dd>
            <dt>{t('detail.created')}</dt>
            <dd>{formatDateTime(task.createdAt, lang)}</dd>
            {task.startedAt !== undefined ? (<><dt>{t('detail.started')}</dt><dd>{formatDateTime(task.startedAt, lang)}</dd></>) : null}
            {task.finishedAt !== undefined ? (<><dt>{t('detail.finished')}</dt><dd>{formatDateTime(task.finishedAt, lang)}</dd></>) : null}
            {task.updatedAt !== undefined ? (<><dt>{t('detail.updated')}</dt><dd>{formatDateTime(task.updatedAt, lang)}</dd></>) : null}
          </dl>
          <div className="orch-artifact-block">
            <div className="orch-artifact-label">{t('detail.deps')}</div>
            {deps.length === 0 ? (
              <div className="orch-detail-empty">{t('detail.depsEmpty')}</div>
            ) : (
              <div className="orch-dep-row">
                <Icon name="gitBranch" size={11} />
                {deps.map(dep => (
                  <span className="orch-chip" key={dep.id} title={dep.title}>
                    <Icon name={dep.done ? 'check' : 'clock'} size={9} />
                    {dep.key} · {dep.done ? t('card.depDone') : t('card.depWaiting')}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="orch-artifact-block">
            <div className="orch-artifact-label">{t('detail.skills')}</div>
            {task.skillIds.length === 0 ? (
              <div className="orch-detail-empty">{t('detail.skillsEmpty')}</div>
            ) : (
              <div className="orch-scope-list">
                {task.skillIds.map(skillId => (
                  <span className="orch-chip" key={skillId}>{skillName(state, skillId)}</span>
                ))}
              </div>
            )}
          </div>
          {task.writeScopes.length > 0 ? (
            <div className="orch-artifact-block">
              <div className="orch-artifact-label">{t('detail.writeScopes')}</div>
              <div className="orch-scope-list">
                {task.writeScopes.map(scope => (
                  <span className="orch-chip" key={scope}>{scope}</span>
                ))}
              </div>
            </div>
          ) : null}
        </section>

        <section className="orch-section" aria-label={t('detail.events')}>
          <div className="orch-section-title">
            <Icon name="activity" size={11} />
            {t('detail.events')}
            <span className="orch-count-pill">{events.length}</span>
          </div>
          {events.length === 0 ? (
            <div className="orch-detail-empty">{t('detail.eventsEmpty')}</div>
          ) : (
            <ol className="orch-timeline">
              {events.map(event => (
                <li className="orch-event" key={event.seq} data-tone={eventTone(event.type)}>
                  <span className="orch-event-dot" aria-hidden="true" />
                  <div className="orch-event-body">
                    <div className="orch-event-message">{event.message}</div>
                    <div className="orch-event-meta">
                      <span>{formatClock(event.at, lang, true)}</span>
                      <span className="orch-event-type">{event.type}</span>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      {actionsAvailable ? (
        <div className="orch-insp-foot">
          <div className="orch-insp-foot-title"><Icon name="zap" size={11} />{t('detail.actions')}</div>
          {actionError !== null ? (
            <div className="orch-action-error" role="alert">
              <Icon name="alert" size={12} />
              <span>{actionError}</span>
            </div>
          ) : null}
          {manualOpen ? (
            <div className="orch-manual">
              <div className="orch-manual-head">
                <Icon name="edit" size={13} />
                <div>
                  <strong>{t('detail.manualAcceptTitle')}.</strong> {t('detail.manualAcceptHint')}
                </div>
              </div>
              <textarea
                className="orch-textarea"
                value={reason}
                onChange={event => {
                  setReason(event.target.value)
                  if (actionError !== null) setActionError(null)
                }}
                placeholder={t('detail.manualAcceptPlaceholder')}
                aria-label={t('detail.manualAcceptPlaceholder')}
                aria-invalid={actionError !== null && reason.trim().length < 3 ? 'true' : undefined}
                rows={3}
                disabled={pending === 'manual'}
                autoFocus
              />
              <div className="orch-manual-actions">
                <button
                  type="button"
                  className="orch-btn orch-btn-ghost orch-btn-sm"
                  onClick={() => {
                    setManualOpen(false)
                    setReason('')
                    setActionError(null)
                  }}
                  disabled={pending === 'manual'}
                >
                  {t('detail.manualAcceptCancel')}
                </button>
                <button
                  type="button"
                  className="orch-btn orch-btn-primary orch-btn-sm"
                  onClick={() => { void submitManual() }}
                  disabled={pending !== null || reason.trim().length < 3}
                >
                  <Icon name={pending === 'manual' ? 'rotate' : 'check'} size={12} className={pending === 'manual' ? 'orch-spin' : undefined} />
                  {t('detail.manualAcceptConfirm')}
                </button>
              </div>
              {reason.trim().length > 0 && reason.trim().length < 3 ? (
                <div className="orch-manual-error">{t('detail.manualAcceptRequired')}</div>
              ) : null}
            </div>
          ) : null}
          <div className="orch-action-row">
            {canRetryTask(task) ? (
              <button
                type="button"
                className="orch-btn orch-btn-secondary orch-btn-sm"
                onClick={() => { void handleRetry() }}
                disabled={pending !== null}
                title={t('detail.retryHint')}
              >
                <Icon name="rotate" size={12} className={pending === 'retry' ? 'orch-spin' : undefined} />
                {pending === 'retry' ? t('detail.retrying') : t('detail.retry')}
              </button>
            ) : null}
            {canManuallyAcceptTask(task) && !manualOpen ? (
              <button
                type="button"
                className="orch-btn orch-btn-primary orch-btn-sm"
                onClick={() => {
                  setManualOpen(true)
                  setActionError(null)
                }}
                disabled={pending !== null}
                title={t('detail.manualAcceptHintShort')}
              >
                <Icon name="edit" size={12} />
                {t('detail.manualAccept')}
              </button>
            ) : null}
            <span className="orch-action-row-spacer" />
            <CancelRunButton run={run} t={t} onCancel={onCancelRun} variant="default" />
          </div>
        </div>
      ) : null}
    </aside>
  )
}