/** Connection/Jev badges and global top-bar actions (refresh, theme, artifact, new run). */
import type { ReactElement } from 'react'
import type { OrchestratorState, Run } from '../core/types.ts'
import { Icon } from './icons.tsx'
import { describeError, formatClock, jevBadge } from './model.ts'
import type { Lang, StringKey, Translate } from './strings.ts'
import type { Connection } from './useAppPolling.ts'

export interface AppTopbarActionsProps {
  state: OrchestratorState
  selectedRun: Run | undefined
  t: Translate
  lang: Lang
  connection: Connection
  pollError: unknown
  lastSync: number | null
  refreshing: boolean
  theme: 'light' | 'dark' | undefined
  onToggleTheme: (() => void) | undefined
  onRefresh: () => void
  onOpenArtifact: () => void
  onNewRun: () => void
}

function connectionView(connection: Connection, t: Translate, pollError: unknown): { label: string; title: string } {
  if (connection === 'offline') {
    return {
      label: t('app.connection.offline'),
      title: pollError !== null ? t('app.connection.offlineHint') + ' ' + describeError(t, pollError) : t('app.connection.offlineHint'),
    }
  }
  if (connection === 'online') return { label: t('app.connection.online'), title: t('app.connection.onlineHint') }
  return { label: t('app.connection.connecting'), title: t('app.connection.connecting') }
}

function JevBadge({ state, t }: { state: OrchestratorState; t: Translate }): ReactElement | null {
  const jev = jevBadge(state)
  if (jev === null) return null
  const labelKey: StringKey = jev.state === 'connected' ? 'jev.connected' : jev.state === 'fallback' ? 'jev.fallback' : 'jev.unknown'
  return (
    <span className="orch-jev" data-state={jev.state} title={t(jev.hintKey, jev.hintParams)} role="status" aria-label={t('jev.badgeAria', { status: t(labelKey) })}>
      <span className="orch-jev-dot" aria-hidden="true" />
      {t(labelKey)}
    </span>
  )
}

function ConnectionBadge({ connection, t, pollError }: { connection: Connection; t: Translate; pollError: unknown }): ReactElement {
  const view = connectionView(connection, t, pollError)
  return (
    <span className="orch-conn" data-state={connection} title={view.title} role="status" aria-live="polite">
      <span className="orch-conn-dot" aria-hidden="true" />
      {view.label}
    </span>
  )
}

function ThemeButton({ t, theme, onToggleTheme }: { t: Translate; theme: 'light' | 'dark' | undefined; onToggleTheme: (() => void) | undefined }): ReactElement | null {
  if (onToggleTheme === undefined) return null
  return (
    <button type="button" className="orch-icon-btn" onClick={onToggleTheme} aria-label={t('app.toggleTheme')} title={theme === 'dark' ? t('app.themeToLight') : t('app.themeToDark')}>
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />
    </button>
  )
}

export function AppTopbarActions(props: AppTopbarActionsProps): ReactElement {
  const { state, t, lang, connection, pollError, lastSync, refreshing, theme, onToggleTheme, onRefresh, onOpenArtifact, onNewRun } = props
  return (
    <div className="orch-topbar-actions">
      <JevBadge state={state} t={t} />
      <ConnectionBadge connection={connection} t={t} pollError={pollError} />
      <RefreshButton t={t} lang={lang} refreshing={refreshing} lastSync={lastSync} onRefresh={onRefresh} />
      <ThemeButton t={t} theme={theme} onToggleTheme={onToggleTheme} />
      {selectedRunArtifact(props) ? (
        <button type="button" className="orch-btn orch-btn-secondary" onClick={onOpenArtifact}>
          <Icon name="file" size={14} />
          {t('artifact.openButton')}
        </button>
      ) : null}
      <button type="button" className="orch-btn orch-btn-primary" onClick={onNewRun}>
        <Icon name="plus" size={15} />
        {t('run.new')}
      </button>
    </div>
  )
}

function selectedRunArtifact(props: AppTopbarActionsProps): boolean {
  return props.selectedRun?.artifact !== undefined
}

function RefreshButton({ t, lang, refreshing, lastSync, onRefresh }: { t: Translate; lang: Lang; refreshing: boolean; lastSync: number | null; onRefresh: () => void }): ReactElement {
  const title = lastSync !== null
    ? t('app.refresh') + ' · ' + t('app.connection.updated', { time: formatClock(new Date(lastSync).toISOString(), lang, true) })
    : t('app.refresh')
  return (
    <button type="button" className="orch-icon-btn" data-spinning={refreshing ? 'true' : undefined} onClick={onRefresh} aria-label={t('app.refresh')} title={title}>
      <Icon name="refresh" size={15} />
    </button>
  )
}
