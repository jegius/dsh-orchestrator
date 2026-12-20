/** Presentational run banner: routing, request, stats, progress, notices and pipeline. */
import type { ReactElement } from 'react'
import type { OrchestratorState, Run } from '../core/types.ts'
import { boardArtifactCount } from './board-artifacts-model.ts'
import { ROUTE_ICON, runBannerView, type RunBannerModel } from './board-model.ts'
import { BoardPipelineStrip } from './BoardPipelineStrip.tsx'
import { Icon } from './icons.tsx'
import { clip, confidencePercent, formatClock, formatDuration } from './model.ts'
import type { Lang, Translate } from './strings.ts'
import { CancelRunButton, RunStatusPill } from './ui.tsx'

export interface RunBannerProps {
  state: OrchestratorState
  run: Run
  t: Translate
  lang: Lang
  nowMs: number
  onCancelRun: () => Promise<boolean>
  onOpenArtifacts: () => void
}

function BannerKicker({ run, view, t }: { run: Run; view: RunBannerModel; t: Translate }): ReactElement {
  const { playbook, route, routeTitle, depthKey } = view
  return (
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
        {route.confidence !== undefined ? ` · ${String(confidencePercent(route.confidence))}%` : ''}
      </span>
      {route.fallbackReason !== undefined ? (
        <span className="orch-pill orch-pill-xs" data-tone="warn" title={routeTitle}>
          <Icon name="alert" size={9} />
          {route.fallbackReason}
        </span>
      ) : null}
    </div>
  )
}

function BannerMeta({ run, view, t, lang }: { run: Run; view: RunBannerModel; t: Translate; lang: Lang }): ReactElement {
  return (
    <div className="orch-banner-meta">
      <span className="orch-banner-meta-item">
        <Icon name="clock" size={11} />
        {t('run.started', { time: formatClock(run.startedAt ?? run.createdAt, lang, true) })}
      </span>
      {view.elapsed !== undefined ? (
        <span className="orch-banner-meta-item">
          <Icon name="activity" size={11} />
          {t('run.elapsed', { duration: formatDuration(view.elapsed, lang) })}
        </span>
      ) : null}
      <span className="orch-banner-meta-item">
        <Icon name="refresh" size={11} />
        {t('run.updated', { time: formatClock(run.updatedAt, lang) })}
      </span>
    </div>
  )
}

function BannerTeam({ state, t }: { state: OrchestratorState; t: Translate }): ReactElement {
  const enabled = state.roles.filter(role => role.enabled)
  const lead = enabled.find(role => role.id === 'teamlead')
  const rest = enabled.filter(role => role.id !== 'teamlead')
  const roles = [...(lead !== undefined ? [lead] : []), ...rest]
  return (
    <div className="orch-banner-team" title={t('run.team')}>
      <span className="orch-banner-team-label">{t('run.team')}:</span>
      {roles.map(role => <span key={role.id} className="orch-chip">{role.title || role.id}</span>)}
    </div>
  )
}

function BannerLead({ state, run, view, t, lang }: { state: OrchestratorState; run: Run; view: RunBannerModel; t: Translate; lang: Lang }): ReactElement {
  return (
    <div className="orch-banner-lead">
      <BannerKicker run={run} view={view} t={t} />
      <h2 className="orch-banner-request" title={run.request}>{run.request}</h2>
      <BannerMeta run={run} view={view} t={t} lang={lang} />
      <BannerTeam state={state} t={t} />
    </div>
  )
}

function BannerProgress({ run, view, t, onCancelRun, onOpenArtifacts }: { run: Run; view: RunBannerModel; t: Translate; onCancelRun: () => Promise<boolean>; onOpenArtifacts: () => void }): ReactElement {
  const { stats } = view
  const active = run.status === 'planning' || run.status === 'running'
  const artifactCount = boardArtifactCount(run)
  return (
    <>
      <div className="orch-progress-row">
        <div className="orch-progress-text">
          <strong>{stats.done}/{stats.total}</strong>
          <span>{t('stats.done')}</span>
          <span className="orch-progress-pct">{stats.percent}%</span>
        </div>
        <div className="orch-banner-actions">
          <button
            type="button"
            className="orch-btn orch-btn-secondary orch-btn-sm"
            onClick={onOpenArtifacts}
            disabled={artifactCount === 0}
            title={artifactCount === 0 ? t('board.artifacts.noneHint') : t('board.artifacts.listAria')}
          >
            <Icon name="file" size={12} />{t('board.artifacts.button', { n: artifactCount })}
          </button>
          <CancelRunButton run={run} t={t} onCancel={onCancelRun} />
        </div>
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
          data-active={active ? 'true' : undefined}
          style={{ width: `${String(stats.percent)}%` }}
        />
      </div>
    </>
  )
}

function BannerStats({ view, t, lang }: { view: RunBannerModel; t: Translate; lang: Lang }): ReactElement {
  const { stats } = view
  return (
    <div className="orch-stats">
      <span className="orch-stat"><Icon name="eye" size={11} />{t('stats.reviewRounds')}<strong>{stats.reviewRounds}</strong></span>
      <span className="orch-stat"><Icon name="rotate" size={11} />{t('stats.revisions')}<strong>{stats.revisions}</strong></span>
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
      {view.elapsed !== undefined ? (
        <span className="orch-stat">
          <Icon name="clock" size={11} />
          {t('stats.elapsed')}
          <strong>{formatDuration(view.elapsed, lang)}</strong>
        </span>
      ) : null}
    </div>
  )
}

function BannerSide({ run, view, t, lang, onCancelRun, onOpenArtifacts }: { run: Run; view: RunBannerModel; t: Translate; lang: Lang; onCancelRun: () => Promise<boolean>; onOpenArtifacts: () => void }): ReactElement {
  return (
    <div className="orch-banner-side">
      <BannerProgress run={run} view={view} t={t} onCancelRun={onCancelRun} onOpenArtifacts={onOpenArtifacts} />
      <BannerStats view={view} t={t} lang={lang} />
    </div>
  )
}

function BannerNotes({ run, view, t }: { run: Run; view: RunBannerModel; t: Translate }): ReactElement {
  return (
    <>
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
      {view.needsHuman && (run.statusReason === undefined || run.statusReason === '') ? (
        <div className="orch-banner-note" data-tone="info" role="status">
          <Icon name="alert" size={13} />
          <span>{t('run.needsHumanNote')}</span>
        </div>
      ) : null}
    </>
  )
}

export function RunBanner({ state, run, t, lang, nowMs, onCancelRun, onOpenArtifacts }: RunBannerProps): ReactElement {
  const view = runBannerView({ state, run, t, nowMs })
  return (
    <section className="orch-banner" aria-label={t('run.selection')}>
      <div className="orch-banner-main">
        <BannerLead state={state} run={run} view={view} t={t} lang={lang} />
        <BannerSide run={run} view={view} t={t} lang={lang} onCancelRun={onCancelRun} onOpenArtifacts={onOpenArtifacts} />
      </div>
      <BannerNotes run={run} view={view} t={t} />
      <BoardPipelineStrip stages={view.pipeline} t={t} />
    </section>
  )
}
