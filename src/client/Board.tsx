/**
 * Board surface: run banner (request, routing, stats, pipeline, final gate),
 * the six-column Kanban, task cards, and the empty/onboarding state.
 */
import { useEffect, type ReactNode } from 'react'
import type { OrchestratorState, Review, Run, Task, TaskId } from '../core/types.ts'
import { BrandMark, Icon, type IconName } from './icons.tsx'
import {
  COLUMN_DEFS,
  buildPipeline,
  clip,
  columnLabelKey,
  confidencePercent,
  countFindings,
  finalGateOutcome,
  finalGateState,
  finalGateSummaryKey,
  formatClock,
  formatDuration,
  latestReview,
  playbookFor,
  roleView,
  routingInfo,
  runElapsedMs,
  runStats,
  skillName,
  summarizeChecks,
  taskDependencies,
  taskHintKey,
  taskStatusKey,
  type ColumnId,
  type PipelineStage,
  type StageState,
} from './model.ts'
import { stageLabel, type Lang, type StringKey, type Translate } from './strings.ts'
import { CancelRunButton, ReviewBody, RoleLabel, RunStatusPill, StatusPill, VerdictPill } from './ui.tsx'

const STAGE_STATE_KEY: Record<StageState, StringKey> = {
  done: 'pipeline.stageDone',
  active: 'pipeline.stageActive',
  attention: 'pipeline.stageBlocked',
  changes: 'pipeline.stageChanges',
  pending: 'pipeline.stagePending',
}

const STAGE_ICON: Record<StageState, IconName> = {
  done: 'check',
  active: 'play',
  attention: 'alert',
  changes: 'rotate',
  pending: 'circle',
}

const FINAL_ICON: Record<StageState, IconName> = {
  done: 'check',
  active: 'play',
  attention: 'alert',
  changes: 'rotate',
  pending: 'shield',
}

const ROUTE_ICON: Record<string, IconName> = {
  jev: 'zap',
  heuristic: 'activity',
  user: 'edit',
  'llm-router': 'sparkles',
}

// ---------------------------------------------------------------------------
// Run banner
// ---------------------------------------------------------------------------

function stageCountLabel(stage: PipelineStage, run: Run, t: Translate): string {
  if (stage.kind === 'final') {
    const outcome = finalGateOutcome(run)
    if (outcome === 'pass') return t('card.verdict.pass')
    if (outcome === 'revise') return t('card.verdict.revise')
    if (outcome === 'reject') return t('card.verdict.reject')
    if (outcome === 'escalate') return t('run.finalGateEscalate')
    if (run.status === 'completed') return t('card.verdict.pass')
    return t('pipeline.stagePending')
  }
  if (stage.total === 0) return t('pipeline.stageEmpty')
  return t('pipeline.stageCount', { done: stage.done, total: stage.total })
}

function PipelineStrip({ state, run, t, lang }: { state: OrchestratorState; run: Run; t: Translate; lang: Lang }) {
  const stages = buildPipeline(state, run)
  return (
    <div className="orch-pipeline">
      <div className="orch-pipeline-head">
        <Icon name="gitBranch" size={11} />
        {t('pipeline.label')}
      </div>
      <div className="orch-pipeline-track" role="list" aria-label={t('pipeline.aria')}>
        {stages.map((stage, index) => {
          const name = stage.kind === 'final' ? t('pipeline.finalStage') : stage.rawStage !== undefined
            ? stageLabel(t, stage.rawStage)
            : stage.key
          const count = stageCountLabel(stage, run, t)
          const stateLabel = t(STAGE_STATE_KEY[stage.state])
          return (
            <div key={stage.key} style={{ display: 'contents' }} role="listitem">
              {index > 0 ? (
                <span className="orch-stage-arrow" aria-hidden="true">
                  <Icon name="chevronRight" size={12} />
                </span>
              ) : null}
              <div
                className="orch-stage"
                data-state={stage.state}
                data-kind={stage.kind}
                role="group"
                aria-label={`${name} — ${stateLabel}${stage.kind === 'stage' && stage.total > 0 ? ` — ${count}` : ''}`}
                title={`${name} — ${stateLabel}`}
              >
                <span className="orch-stage-icon">
                  <Icon name={stage.kind === 'final' ? FINAL_ICON[stage.state] : STAGE_ICON[stage.state]} size={11} />
                </span>
                <span className="orch-stage-body">
                  <span className="orch-stage-name">{name}</span>
                  <span className="orch-stage-count">{count}</span>
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export interface RunBannerProps {
  state: OrchestratorState
  run: Run
  t: Translate
  lang: Lang
  nowMs: number
  onCancelRun: () => Promise<boolean>
}

export function RunBanner({ state, run, t, lang, nowMs, onCancelRun }: RunBannerProps) {
  const playbook = playbookFor(state, run)
  const stats = runStats(run)
  const route = routingInfo(run)
  const elapsed = runElapsedMs(run, nowMs)
  const routeTitle = [
    t(route.labelKey),
    route.confidence !== undefined ? t('route.confidence', { n: confidencePercent(route.confidence) }) : '',
    route.rationale ?? '',
    route.overridden ? t('run.overrideNote') : '',
  ].filter(Boolean).join(' · ')
  const depthKey = `depth.${run.routing.reviewDepth}` as StringKey
  const needsHuman = run.status === 'needs_human'
  return (
    <section className="orch-banner" aria-label={t('run.selection')}>
      <div className="orch-banner-main">
        <div className="orch-banner-lead">
          <div className="orch-banner-kicker">
            <span className="orch-run-id" title={run.id}>{clip(run.id, 24)}</span>
            <RunStatusPill run={run} t={t} />
            <span className="orch-chip" data-tone="accent" title={`${t('run.playbook')}: ${playbook.title}`}>
              <Icon name="briefcase" size={10} />
              {playbook.title || playbook.id}
            </span>
            <span className="orch-chip" title={`${t('run.reviewDepth')}: ${t(depthKey)}`}>
              <Icon name="shield" size={10} />
              {t(depthKey)}
            </span>
            <span className="orch-chip" title={routeTitle}>
              <Icon name={ROUTE_ICON[route.source] ?? 'sparkles'} size={10} />
              {t(route.labelKey)}
              {route.confidence !== undefined ? ` · ${confidencePercent(route.confidence)}%` : ''}
            </span>
            {route.fallbackReason !== undefined ? (
              <span className="orch-pill orch-pill-xs" data-tone="warn" title={routeTitle}>
                <Icon name="alert" size={9} />
                {route.fallbackReason}
              </span>
            ) : null}
          </div>
          <h2 className="orch-banner-request" title={run.request}>{run.request}</h2>
          <div className="orch-banner-meta">
            <span className="orch-banner-meta-item">
              <Icon name="clock" size={11} />
              {t('run.started', { time: formatClock(run.startedAt ?? run.createdAt, lang, true) })}
            </span>
            {elapsed !== undefined ? (
              <span className="orch-banner-meta-item">
                <Icon name="activity" size={11} />
                {t('run.elapsed', { duration: formatDuration(elapsed, lang) })}
              </span>
            ) : null}
            <span className="orch-banner-meta-item">
              <Icon name="refresh" size={11} />
              {t('run.updated', { time: formatClock(run.updatedAt, lang) })}
            </span>
          </div>
        </div>
        <div className="orch-banner-side">
          <div className="orch-progress-row">
            <div className="orch-progress-text">
              <strong>{stats.done}/{stats.total}</strong>
              <span>{t('stats.done')}</span>
              <span className="orch-progress-pct">{stats.percent}%</span>
            </div>
            <CancelRunButton run={run} t={t} onCancel={onCancelRun} />
          </div>
          <div
            className="orch-progress-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={stats.percent}
            aria-label={t('stats.progressAria', { percent: stats.percent, done: stats.done, total: stats.total })}
          >
            <span
              className="orch-progress-fill"
              data-active={run.status === 'planning' || run.status === 'running' ? 'true' : undefined}
              style={{ width: `${stats.percent}%` }}
            />
          </div>
          <div className="orch-stats">
            <span className="orch-stat">
              <Icon name="eye" size={11} />
              {t('stats.reviewRounds')}
              <strong>{stats.reviewRounds}</strong>
            </span>
            <span className="orch-stat">
              <Icon name="rotate" size={11} />
              {t('stats.revisions')}
              <strong>{stats.revisions}</strong>
            </span>
            <span className="orch-stat" data-tone={stats.blockingFindings > 0 ? 'danger' : undefined}>
              <Icon name="flag" size={11} />
              {t('stats.blockingFindings')}
              <strong>{stats.blockingFindings}</strong>
            </span>
            {stats.blocked + stats.failed > 0 ? (
              <span className="orch-stat" data-tone="warn">
                <Icon name="block" size={11} />
                {t('stats.blocked')}
                <strong>{stats.blocked + stats.failed}</strong>
              </span>
            ) : null}
            {stats.cancelled > 0 ? (
              <span className="orch-stat">
                <Icon name="block" size={11} />
                {t('stats.cancelled')}
                <strong>{stats.cancelled}</strong>
              </span>
            ) : null}
            {elapsed !== undefined ? (
              <span className="orch-stat">
                <Icon name="clock" size={11} />
                {t('stats.elapsed')}
                <strong>{formatDuration(elapsed, lang)}</strong>
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {run.error !== undefined && run.error !== '' ? (
        <div className="orch-banner-note" data-tone="danger" role="alert">
          <Icon name="alert" size={13} />
          <span><strong>{t('run.error')}:</strong> {run.error}</span>
        </div>
      ) : null}
      {run.statusReason !== undefined && run.statusReason !== '' ? (
        <div className="orch-banner-note" data-tone={run.status === 'failed' ? 'danger' : 'info'}>
          <Icon name="info" size={13} />
          <span><strong>{t('run.statusReason')}:</strong> {run.statusReason}</span>
        </div>
      ) : null}
      {needsHuman && (run.statusReason === undefined || run.statusReason === '') ? (
        <div className="orch-banner-note" data-tone="info" role="status">
          <Icon name="alert" size={13} />
          <span>{t('run.needsHumanNote')}</span>
        </div>
      ) : null}

      <PipelineStrip state={state} run={run} t={t} lang={lang} />
    </section>
  )
}

// ---------------------------------------------------------------------------
// Final gate card
// ---------------------------------------------------------------------------

function FinalGateCard({ state, run, t, lang }: { state: OrchestratorState; run: Run; t: Translate; lang: Lang }) {
  const review: Review | undefined = run.finalReviewRecord
  const decision = run.finalReviewDecision
  if (!review && !decision) return null
  const stateName = finalGateState(run)
  const summary = review?.summary ?? decision?.reasons.join(' ') ?? ''
  return (
    <details className="orch-final" data-state={stateName}>
      <summary className="orch-final-summary">
        <span className="orch-final-icon"><Icon name={FINAL_ICON[stateName]} size={13} /></span>
        <span className="orch-final-text">
          <span>{t(finalGateSummaryKey(run))}</span>
          <small title={summary}>{summary !== '' ? summary : t('run.finalGatePendingHint')}</small>
        </span>
        <span className="orch-final-chevron"><Icon name="chevronRight" size={14} /></span>
      </summary>
      <div className="orch-final-body">
        {decision ? (
          <div className="orch-final-blockers">
            <div>
              <strong>{t('run.finalGateDecision')}:</strong>{' '}
              {decision.reasons.length > 0 ? decision.reasons.join(' ') : t(finalGateSummaryKey(run))}
            </div>
            {decision.blockingFindingIds.length > 0 ? (
              <div>{t('run.finalGateBlocking', { n: decision.blockingFindingIds.length })}</div>
            ) : null}
          </div>
        ) : null}
        {review ? <ReviewBody review={review} state={state} t={t} lang={lang} showCriteria /> : null}
      </div>
    </details>
  )
}

// ---------------------------------------------------------------------------
// Task card
// ---------------------------------------------------------------------------

interface TaskCardProps {
  task: Task
  run: Run
  state: OrchestratorState
  t: Translate
  lang: Lang
  selected: boolean
  onSelect: (taskId: TaskId) => void
}

function TaskCard({ task, run, state, t, lang, selected, onSelect }: TaskCardProps) {
  const role = roleView(state, task.roleId)
  const review = latestReview(task)
  const counts = countFindings(review)
  const checks = summarizeChecks(review)
  const deps = taskDependencies(run, task)
  const skillNames = task.skillIds.map(skillId => skillName(state, skillId))
  const shownSkills = skillNames.slice(0, 3)
  const extraSkills = skillNames.length - shownSkills.length
  const inReview = task.status === 'in_review'
  const fixPreview = (() => {
    if (!review) return undefined
    const withFix = review.findings.find(finding => finding.requiredFix !== undefined && finding.requiredFix !== '')
    if (withFix?.requiredFix !== undefined) return withFix.requiredFix
    const first = review.findings[0]
    if (first !== undefined) return first.title
    return review.summary
  })()
  const noteText = (() => {
    if (task.status === 'blocked' || task.status === 'failed') {
      return task.blockedReason ?? task.error ?? t('card.blockedNoReason')
    }
    if (task.status === 'changes_requested' && fixPreview !== undefined && fixPreview !== '') return fixPreview
    return undefined
  })()
  const noteTone = task.status === 'changes_requested' ? 'warn' : 'danger'
  const skillsTitle = skillNames.length > 0 ? t('card.skillsAria', { names: skillNames.join(', ') }) : undefined
  const depLabel = deps.length > 0 ? t('card.depsAria', { keys: deps.map(dep => dep.key).join(', ') }) : undefined
  const reviewTitlePieces: string[] = []
  if (review) {
    reviewTitlePieces.push(t('card.reviewRound', { n: review.round }))
    reviewTitlePieces.push(t('detail.severitySummary', { blocker: counts.blocker, major: counts.major, minor: counts.minor, nit: counts.nit }))
  }
  if (inReview) reviewTitlePieces.unshift(t('card.reviewInProgress', { n: task.reviewRound > 0 ? task.reviewRound : 1 }))
  const reviewTitle = reviewTitlePieces.join(' · ')

  return (
    <button
      type="button"
      id={`orch-card-${task.id}`}
      className="orch-card"
      data-task-id={task.id}
      data-status={task.status}
      data-selected={selected ? 'true' : undefined}
      aria-current={selected ? 'true' : undefined}
      title={t('card.open')}
      onClick={() => onSelect(task.id)}
    >
      <span className="orch-card-top">
        <span className="orch-card-key" title={task.key}>{clip(task.key, 18)}</span>
        <RoleLabel role={role} />
        <span className="orch-card-stage" title={t('card.stage', { stage: stageLabel(t, task.stage) })}>{stageLabel(t, task.stage)}</span>
      </span>
      <span className="orch-card-title">{task.title}</span>
      <span className="orch-card-statusrow">
        <StatusPill status={task.status} t={t} small />
        {review ? <VerdictPill review={review} t={t} small /> : null}
        {review || inReview ? (
          <span className="orch-pill orch-pill-xs" data-tone="neutral" title={reviewTitle || t('card.reviewRound', { n: task.reviewRound > 0 ? task.reviewRound : 1 })}>
            <Icon name="eye" size={10} />
            {t('card.roundShort', { n: review ? review.round : Math.max(1, task.reviewRound) })}
          </span>
        ) : null}
        {counts.blocker > 0 ? (
          <span className="orch-pill orch-pill-xs" data-tone="danger" title={reviewTitle}>
            <span className="orch-pill-dot" aria-hidden="true" />
            {counts.blocker} {t('severity.blocker')}
          </span>
        ) : null}
        {counts.major > 0 ? (
          <span className="orch-pill orch-pill-xs" data-tone="warn" title={reviewTitle}>
            <span className="orch-pill-dot" aria-hidden="true" />
            {counts.major} {t('severity.major')}
          </span>
        ) : null}
        {counts.minor > 0 && counts.blocker === 0 && counts.major === 0 ? (
          <span className="orch-pill orch-pill-xs" data-tone="info" title={reviewTitle}>
            <span className="orch-pill-dot" aria-hidden="true" />
            {counts.minor} {t('severity.minor')}
          </span>
        ) : null}
      </span>
      {noteText !== undefined && noteText !== '' ? (
        <span className="orch-card-note" data-tone={noteTone}>
          {task.status === 'changes_requested' ? <span className="orch-note-label">{t('detail.findingFix')}: </span> : null}
          {clip(noteText, 128)}
        </span>
      ) : null}
      {shownSkills.length > 0 ? (
        <span className="orch-card-chips" title={skillsTitle}>
          {shownSkills.map(name => (
            <span className="orch-chip" key={name}>{clip(name, 22)}</span>
          ))}
          {extraSkills > 0 ? <span className="orch-chip" data-tone="accent">{t('card.skillsMore', { n: extraSkills })}</span> : null}
        </span>
      ) : null}
      <span className="orch-card-foot">
        {deps.length > 0 ? (
          <span className="orch-card-foot-item orch-card-deps" title={depLabel}>
            <Icon name="gitBranch" size={11} />
            {deps.map((dep, index) => (
              <span key={dep.id} className={dep.done ? undefined : 'orch-dep-wait'} title={dep.done ? `${dep.key}: ${t('card.depDone')}` : `${dep.key}: ${t('card.depWaiting')}`}>
                {dep.key}{index < deps.length - 1 ? ',' : ''}
              </span>
            ))}
          </span>
        ) : null}
        {checks.total > 0 ? (
          <span
            className="orch-card-foot-item"
            data-tone={checks.failed > 0 ? 'danger' : undefined}
            title={checks.failed > 0 ? t('card.checksFailed', { failed: checks.failed }) : undefined}
          >
            <Icon name="listChecks" size={11} />
            {t('card.checks', { passed: checks.passed, total: checks.total })}
          </span>
        ) : null}
        <span className="orch-card-foot-spacer" />
        {task.attempts > 1 || inReview || task.status === 'in_progress' ? (
          <span className="orch-card-foot-item" title={t('detail.attempts')}>
            <Icon name="rotate" size={11} />
            {t('card.attempts', { n: task.attempts })}
          </span>
        ) : null}
        {task.status === 'done' && review?.source === 'manual' ? (
          <span className="orch-card-foot-item" title={t('card.manualAccepted')}>
            <Icon name="edit" size={11} />
            {t('card.manualAccepted')}
          </span>
        ) : null}
      </span>
      <span className="orch-sr-only">{t(taskStatusKey(task.status))}. {t(taskHintKey(task.status))}</span>
    </button>
  )
}

// ---------------------------------------------------------------------------
// Board view
// ---------------------------------------------------------------------------

export interface BoardViewProps {
  state: OrchestratorState
  run: Run
  t: Translate
  lang: Lang
  nowMs: number
  selectedTaskId: TaskId | null
  onSelectTask: (taskId: TaskId) => void
  onCancelRun: () => Promise<boolean>
  detailOpen: boolean
  onCloseDetail: () => void
  inspector?: ReactNode
}

export function BoardView({
  state,
  run,
  t,
  lang,
  nowMs,
  selectedTaskId,
  onSelectTask,
  onCancelRun,
  detailOpen,
  onCloseDetail,
  inspector,
}: BoardViewProps) {
  // When the inspector opens on a desktop-width board, the scroll region shrinks
  // (see .orch-board-region[data-detail] CSS) and the selected card is brought
  // into view, so the card and its neighbours stay usable beside the inspector.
  useEffect(() => {
    if (!detailOpen || selectedTaskId === null) return
    const frame = window.requestAnimationFrame(() => {
      const card = document.getElementById(`orch-card-${selectedTaskId}`)
      if (card === null) return
      const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      card.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [detailOpen, selectedTaskId])

  return (
    <div className="orch-board-view">
      <RunBanner state={state} run={run} t={t} lang={lang} nowMs={nowMs} onCancelRun={onCancelRun} />
      <FinalGateCard state={state} run={run} t={t} lang={lang} />
      {run.tasks.length === 0 ? (
        <div className="orch-board-empty" role="status">
          <Icon name="layers" size={22} />
          <div className="orch-board-empty-title">{t('board.emptyRun')}</div>
          <div className="orch-board-empty-sub">{t('board.emptyRunHint')}</div>
        </div>
      ) : (
        <div className="orch-board-region" data-detail={detailOpen ? 'true' : undefined}>
          <div className="orch-board-scroll">
            <div className="orch-board" role="group" aria-label={t('board.aria')}>
              {COLUMN_DEFS.map(column => (
                <BoardColumn
                  key={column.id}
                  column={column.id}
                  run={run}
                  state={state}
                  t={t}
                  lang={lang}
                  selectedTaskId={selectedTaskId}
                  onSelectTask={onSelectTask}
                />
              ))}
            </div>
          </div>
          {detailOpen ? (
            <button
              type="button"
              className="orch-inspector-backdrop"
              aria-label={t('detail.close')}
              tabIndex={-1}
              onClick={onCloseDetail}
            />
          ) : null}
          {inspector}
        </div>
      )}
    </div>
  )
}

function BoardColumn({
  column,
  run,
  state,
  t,
  lang,
  selectedTaskId,
  onSelectTask,
}: {
  column: ColumnId
  run: Run
  state: OrchestratorState
  t: Translate
  lang: Lang
  selectedTaskId: TaskId | null
  onSelectTask: (taskId: TaskId) => void
}) {
  const def = COLUMN_DEFS.find(entry => entry.id === column)
  if (!def) return null
  const tasks = run.tasks.filter(task => def.statuses.includes(task.status))
  const label = t(columnLabelKey(column))
  return (
    <section className="orch-col" data-col={column} aria-label={t('col.aria', { column: label, count: tasks.length })}>
      <header className="orch-col-head">
        <span className="orch-col-icon"><Icon name={def.icon} size={13} /></span>
        <span className="orch-col-title">{label}</span>
        <span className="orch-col-count" aria-hidden="true">{tasks.length}</span>
      </header>
      <div className="orch-col-body">
        {tasks.length === 0 ? (
          <div className="orch-col-empty">{t('col.empty')}</div>
        ) : (
          tasks.map(task => (
            <TaskCard
              key={`${task.id}:${task.status}`}
              task={task}
              run={run}
              state={state}
              t={t}
              lang={lang}
              selected={task.id === selectedTaskId}
              onSelect={onSelectTask}
            />
          ))
        )}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------

export interface EmptyStateProps {
  t: Translate
  starting: boolean
  error?: string
  onStartDemo: () => void
  onNewRun: () => void
}

export function EmptyState({ t, starting, error, onStartDemo, onNewRun }: EmptyStateProps) {
  return (
    <div className="orch-empty">
      <div className="orch-empty-card">
        <div className="orch-empty-head">
          <BrandMark size={52} />
          <div>
            <div className="orch-empty-kicker">{t('app.eyebrow')}</div>
            <h1 className="orch-empty-title">{t('empty.title')}</h1>
          </div>
        </div>
        <p className="orch-empty-copy">{t('empty.copy')}</p>
        <div className="orch-empty-actions">
          <button type="button" className="orch-btn orch-btn-primary" onClick={onStartDemo} disabled={starting}>
            <Icon name={starting ? 'rotate' : 'play'} size={14} className={starting ? 'orch-spin' : undefined} />
            {starting ? t('empty.starting') : t('empty.demo')}
          </button>
          <button type="button" className="orch-btn orch-btn-secondary" onClick={onNewRun}>
            <Icon name="plus" size={14} />
            {t('empty.new')}
          </button>
        </div>
        {error !== undefined && error !== '' ? (
          <div className="orch-note orch-empty-error" data-tone="danger" role="alert">
            <Icon name="alert" size={13} />
            <span>{error}</span>
          </div>
        ) : (
          <div className="orch-empty-hint">
            <Icon name="info" size={12} />
            {t('empty.demoHint')}
          </div>
        )}
        <div className="orch-empty-points">
          <div className="orch-empty-point">
            <span className="orch-empty-point-icon"><Icon name="gitBranch" size={14} /></span>
            <div>
              <div className="orch-empty-point-title">{t('empty.point1.title')}</div>
              <div className="orch-empty-point-body">{t('empty.point1.body')}</div>
            </div>
          </div>
          <div className="orch-empty-point">
            <span className="orch-empty-point-icon"><Icon name="shield" size={14} /></span>
            <div>
              <div className="orch-empty-point-title">{t('empty.point2.title')}</div>
              <div className="orch-empty-point-body">{t('empty.point2.body')}</div>
            </div>
          </div>
          <div className="orch-empty-point">
            <span className="orch-empty-point-icon"><Icon name="zap" size={14} /></span>
            <div>
              <div className="orch-empty-point-title">{t('empty.point3.title')}</div>
              <div className="orch-empty-point-body">{t('empty.point3.body')}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}