/**
 * Orchestrator canvas application.
 *
 * Owns the snapshot, adaptive polling (1s while the selected run is active,
 * 4s idle), the sequence counter that prevents stale overwrites, run
 * selection, the New Run dialog, toasts, and the tab shell. Every mutation
 * returns a fresh state snapshot that is committed immediately.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { OrchestratorState, RunId, TaskId } from '../core/types.ts'
import { HttpOrchestratorClient, isAbortError, type OrchestratorClient } from './api.ts'
import { BoardView, EmptyState } from './Board.tsx'
import { BrandMark, Icon, type IconName } from './icons.tsx'
import {
  clip,
  describeError,
  formatClock,
  isActiveRunStatus,
  jevBadge,
  playbookFor,
  runStats,
} from './model.ts'
import { ArtifactViewer } from './ArtifactViewer.tsx'
import { ChatPanel } from './ChatPanel.tsx'
import { NewRunModal, type NewRunInput } from './NewRunModal.tsx'
import { SettingsPanel } from './SettingsPanel.tsx'
import { SkillsPanel } from './SkillsPanel.tsx'
import { TaskDetail } from './TaskDetail.tsx'
import { TeamPanel } from './TeamPanel.tsx'
import { createTranslator, detectLang, type Lang, type StringKey, type Translate } from './strings.ts'
import { ORCHESTRATOR_CSS } from './styles.ts'
export interface AppProps {
  /** Injectable transport; defaults to the same-origin HTTP client. */
  client?: OrchestratorClient
  /** Force a language (tests/preview); otherwise ?lang= and navigator decide. */
  lang?: Lang
  /** Standalone preview: adds a mock-data badge and a theme toggle when wired. */
  preview?: boolean
  theme?: 'light' | 'dark'
  onToggleTheme?: () => void
}
type TabId = 'chat' | 'board' | 'team' | 'skills' | 'settings'

interface Toast {
  id: number
  kind: 'success' | 'error' | 'info'
  text: string
}

type Connection = 'connecting' | 'online' | 'offline'

const TAB_ORDER: readonly TabId[] = ['chat', 'board', 'team', 'skills', 'settings']

export function App({ client: providedClient, lang: forcedLang, preview = false, theme, onToggleTheme }: AppProps) {
  const lang = useMemo<Lang>(() => forcedLang ?? detectLang(), [forcedLang])
  const t = useMemo<Translate>(() => createTranslator(lang), [lang])
  const client = useMemo<OrchestratorClient>(() => providedClient ?? new HttpOrchestratorClient(), [providedClient])

  const [state, setState] = useState<OrchestratorState | null>(null)
  const [connection, setConnection] = useState<Connection>('connecting')
  const [lastSync, setLastSync] = useState<number | null>(null)
  const [pollError, setPollError] = useState<unknown>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshNonce, setRefreshNonce] = useState(0)
  const [tab, setTab] = useState<TabId>('chat')
  const [selectedRunId, setSelectedRunId] = useState<RunId | null>(null)
  const [selectedTaskId, setSelectedTaskId] = useState<TaskId | null>(null)
  const [newRunOpen, setNewRunOpen] = useState(false)
  const [artifactOpen, setArtifactOpen] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [demoPending, setDemoPending] = useState(false)
  const [demoError, setDemoError] = useState<string | null>(null)

  // Request sequencing: a poll response is only applied when its start
  // sequence is newer than the last committed snapshot. Mutations commit their
  // returned state with a fresh sequence, so an older in-flight poll can never
  // overwrite it. Polls started while a mutation is in flight are likewise
  // discarded when they resolve after the mutation's state was committed.
  const requestSeqRef = useRef(0)
  const appliedSeqRef = useRef(0)
  const toastSeqRef = useRef(0)
  const lastRunIdRef = useRef<RunId | null>(null)

  const selectedRun = useMemo(() => {
    if (state === null) return undefined
    const byId = selectedRunId !== null ? state.runs.find(run => run.id === selectedRunId) : undefined
    if (byId) return byId
    const active = state.activeRunId !== undefined ? state.runs.find(run => run.id === state.activeRunId) : undefined
    return active ?? state.runs[0]
  }, [state, selectedRunId])
  const selectedRunIsActive = selectedRun !== undefined && isActiveRunStatus(selectedRun.status)
  const anyRunActive = state !== null && state.runs.some(run => isActiveRunStatus(run.status))
  const selectedTask = selectedRun !== undefined && selectedTaskId !== null
    ? selectedRun.tasks.find(task => task.id === selectedTaskId)
    : undefined

  // Keep the selection valid as runs appear/disappear.
  useEffect(() => {
    if (state === null) return
    setSelectedRunId(prev => {
      if (prev !== null && state.runs.some(run => run.id === prev)) return prev
      if (state.activeRunId !== undefined && state.runs.some(run => run.id === state.activeRunId)) return state.activeRunId
      return state.runs[0]?.id ?? null
    })
  }, [state])

  // Close the artifact viewer if the selected run disappears or has no artifact.
  useEffect(() => {
    if (selectedRun?.artifact === undefined) setArtifactOpen(false)
  }, [selectedRun?.artifact])

  // Close the inspector when the selected run changes.
  useEffect(() => {
    const runId = selectedRun?.id ?? null
    if (lastRunIdRef.current !== runId) {
      lastRunIdRef.current = runId
      setSelectedTaskId(null)
    }
  }, [selectedRun?.id])

  const commitSnapshot = useCallback((next: OrchestratorState) => {
    appliedSeqRef.current = ++requestSeqRef.current
    setState(next)
    setConnection('online')
    setLastSync(Date.now())
    setPollError(null)
  }, [])

  // Adaptive polling. Local in-flight flag + AbortController + sequence guard.
  useEffect(() => {
    let cancelled = false
    let timer: number | undefined
    let inFlight = false
    let controller: AbortController | null = null
    // Poll fast while any run is active so the teamlead chat and board stay live
    // even when the selected run is an older completed one.
    const interval = selectedRunIsActive || anyRunActive ? 1000 : 4000
    const tick = async () => {
      if (cancelled || inFlight) return
      inFlight = true
      const seq = ++requestSeqRef.current
      controller = new AbortController()
      try {
        const next = await client.getState(controller.signal)
        if (cancelled) return
        if (seq < appliedSeqRef.current) return
        appliedSeqRef.current = seq
        setState(next)
        setConnection('online')
        setLastSync(Date.now())
        setPollError(null)
      } catch (error: unknown) {
        if (cancelled || isAbortError(error)) return
        setConnection('offline')
        setPollError(error)
      } finally {
        inFlight = false
        controller = null
        if (!cancelled) {
          setRefreshing(false)
          timer = window.setTimeout(() => { void tick() }, interval)
        }
      }
    }
    void tick()
    return () => {
      cancelled = true
      if (timer !== undefined) window.clearTimeout(timer)
      controller?.abort()
    }
  }, [client, selectedRunIsActive, anyRunActive, refreshNonce])

  const refresh = useCallback(() => {
    setRefreshing(true)
    setRefreshNonce(nonce => nonce + 1)
  }, [])

  const pushToast = useCallback((kind: Toast['kind'], text: string) => {
    const id = ++toastSeqRef.current
    setToasts(prev => [...prev.slice(-3), { id, kind, text }])
    window.setTimeout(() => {
      setToasts(prev => prev.filter(toast => toast.id !== id))
    }, 5200)
  }, [])

  const dismissToast = useCallback((id: number) => {
    setToasts(prev => prev.filter(toast => toast.id !== id))
  }, [])

  const notify = pushToast

  const selectRun = useCallback((runId: string) => {
    setSelectedRunId(runId === '' ? null : runId)
    setSelectedTaskId(null)
    setArtifactOpen(false)
  }, [])

  const closeDetail = useCallback(() => {
    const id = selectedTaskId
    setSelectedTaskId(null)
    if (id !== null) {
      window.requestAnimationFrame(() => {
        const element = document.getElementById(`orch-card-${id}`)
        if (element instanceof HTMLElement) element.focus({ preventScroll: true })
      })
    }
  }, [selectedTaskId])

  // Escape closes the detail drawer and restores focus to the originating card.
  useEffect(() => {
    if (selectedTask === undefined || tab !== 'board' || newRunOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeDetail()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown); }
  }, [selectedTask, tab, newRunOpen, closeDetail])

  const launchRun = useCallback(async (input: NewRunInput): Promise<{ ok: boolean; error?: string }> => {
    const playbookId = input.playbookId !== undefined && input.playbookId !== '' ? input.playbookId : undefined
    const cwd = input.cwd !== undefined && input.cwd.trim() !== '' ? input.cwd.trim() : undefined
    try {
      const result = input.mode === 'demo'
        ? await client.startDemo({
            request: input.request,
            ...(playbookId !== undefined ? { playbookId } : {}),
            ...(cwd !== undefined ? { cwd } : {}),
          })
        : await client.createRun({
            request: input.request,
            mode: 'live',
            ...(playbookId !== undefined ? { playbookId } : {}),
            ...(cwd !== undefined ? { cwd } : {}),
            ...(input.leadModel !== undefined ? { overrides: { leadModel: input.leadModel } } : {}),
          })
      commitSnapshot(result.state)
      setSelectedRunId(result.run.id)
      setSelectedTaskId(null)
      setTab('board')
      pushToast('success', t('newRun.success'))
      return { ok: true }
    } catch (error: unknown) {
      return { ok: false, error: describeError(t, error) }
    }
  }, [client, commitSnapshot, pushToast, t])

  const handleNewRunSubmit = useCallback(async (input: NewRunInput) => {
    const result = await launchRun(input)
    if (result.ok) setNewRunOpen(false)
    return result
  }, [launchRun])

  const startDemoFromEmpty = useCallback(async () => {
    if (demoPending) return
    setDemoPending(true)
    setDemoError(null)
    const result = await launchRun({ request: t('newRun.sampleRequest'), mode: 'demo' })
    if (!result.ok) setDemoError(t('empty.demoError', { message: result.error ?? t('error.unknown') }))
    setDemoPending(false)
  }, [demoPending, launchRun, t])

  const handleTaskAction = useCallback(async (
    action: 'retry_task' | 'manual_accept',
    taskId: TaskId,
    reason?: string,
  ): Promise<{ ok: boolean; error?: string }> => {
    const runId = selectedRun?.id
    if (runId === undefined) return { ok: false, error: t('run.empty') }
    try {
      const response = await client.runAction(runId, {
        action,
        taskId,
        ...(reason !== undefined && reason !== '' ? { reason } : {}),
      })
      commitSnapshot(response.state)
      setSelectedRunId(response.run.id)
      pushToast('success', action === 'manual_accept' ? t('detail.manualAcceptDone') : t('detail.retryDone'))
      return { ok: true }
    } catch (error: unknown) {
      const message = describeError(t, error)
      pushToast('error', t('detail.actionError', { message }))
      return { ok: false, error: message }
    }
  }, [client, selectedRun?.id, commitSnapshot, pushToast, t])

  const cancelRun = useCallback(async (): Promise<boolean> => {
    const runId = selectedRun?.id
    if (runId === undefined) return false
    try {
      const response = await client.runAction(runId, { action: 'cancel' })
      commitSnapshot(response.state)
      setSelectedRunId(response.run.id)
      // The host may answer with an unchanged run when it already finished
      // (e.g. the run completed between render and click): report what happened.
      if (response.run.status === 'cancelled') {
        pushToast('success', t('run.cancelledToast'))
        return true
      }
      pushToast('info', t('run.cancelNoop'))
      return false
    } catch (error: unknown) {
      pushToast('error', t('run.cancelError', { message: describeError(t, error) }))
      return false
    }
  }, [client, selectedRun?.id, commitSnapshot, pushToast, t])

  const jev = useMemo(() => (state !== null ? jevBadge(state) : null), [state])
  const jevLabelKey: StringKey = jev?.state === 'connected' ? 'jev.connected' : jev?.state === 'fallback' ? 'jev.fallback' : 'jev.unknown'
  const jevTitle = jev !== null ? t(jev.hintKey, jev.hintParams) : ''
  const connectionLabel = connection === 'online' ? t('app.connection.online') : connection === 'offline' ? t('app.connection.offline') : t('app.connection.connecting')
  const connectionTitle = connection === 'offline'
    ? (pollError !== null ? `${t('app.connection.offlineHint')} ${describeError(t, pollError)}` : t('app.connection.offlineHint'))
    : connection === 'online'
      ? t('app.connection.onlineHint')
      : t('app.connection.connecting')

  const tabs = useMemo(() => {
    const defs: { id: TabId; icon: IconName; labelKey: StringKey; count?: number }[] = [
      { id: 'chat', icon: 'message', labelKey: 'tab.chat', ...(state !== null && (state.chat?.length ?? 0) > 0 ? { count: state.chat?.length ?? 0 } : {}) },
      { id: 'board', icon: 'board', labelKey: 'tab.board', ...(selectedRun !== undefined ? { count: runStats(selectedRun).total } : {}) },
      { id: 'team', icon: 'users', labelKey: 'tab.team', ...(state !== null ? { count: state.roles.length } : {}) },
      { id: 'skills', icon: 'book', labelKey: 'tab.skills', ...(state !== null ? { count: state.skills.length } : {}) },
      { id: 'settings', icon: 'sliders', labelKey: 'tab.settings' },
    ]
    return defs
  }, [selectedRun, state])

  const onTabKeyDown = useCallback((event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex = -1
    switch (event.key) {
    case 'ArrowRight': {
    nextIndex = (index + 1) % TAB_ORDER.length
    break;
    }
    case 'ArrowLeft': {
    nextIndex = (index - 1 + TAB_ORDER.length) % TAB_ORDER.length
    break;
    }
    case 'Home': {
    nextIndex = 0
    break;
    }
    case 'End': {
    nextIndex = TAB_ORDER.length - 1
    // No default
    }
    break;
    }
    if (nextIndex === -1) return
    event.preventDefault()
    const next = TAB_ORDER[nextIndex]
    if (next === undefined) return
    setTab(next)
    const element = document.getElementById(`orch-tab-${next}`)
    if (element instanceof HTMLElement) element.focus()
  }, [])

  const style = <style data-plugin="dsh-orchestrator">{ORCHESTRATOR_CSS}</style>

  if (state === null) {
    return (
      <div className="orch-root">
        {style}
        {pollError !== null ? (
          <div className="orch-fatal" role="alert">
            <div className="orch-fatal-card">
              <span className="orch-fatal-icon"><Icon name="wifiOff" size={20} /></span>
              <h1 className="orch-fatal-title">{t('app.loadErrorTitle')}</h1>
              <p className="orch-fatal-body">{t('app.loadErrorBody')}</p>
              <div className="orch-fatal-detail">{describeError(t, pollError)}</div>
              <button type="button" className="orch-btn orch-btn-primary" onClick={refresh}>
                <Icon name="refresh" size={14} />
                {t('app.retry')}
              </button>
            </div>
          </div>
        ) : (
          <div className="orch-boot" role="status" aria-live="polite">
            <BrandMark size={46} />
            <div className="orch-boot-title">{t('app.loading')}</div>
            <div className="orch-boot-bar" aria-hidden="true" />
          </div>
        )}
      </div>
    )
  }

  const playbookTitle = selectedRun !== undefined ? playbookFor(state, selectedRun).title : ''
  const requestLineDepth = selectedRun !== undefined ? t(`depth.${selectedRun.routing.reviewDepth}` as StringKey) : ''

  return (
    <div className="orch-root">
      {style}
      <header className="orch-header">
        <div className="orch-topbar">
          <div className="orch-brand">
            <BrandMark size={36} />
            <div className="orch-brand-text">
              <span className="orch-eyebrow">{t('app.eyebrow')}</span>
              <div className="orch-title-row">
                <h1 className="orch-title">{t('app.title')}</h1>
                {preview ? (
                  <span className="orch-preview-badge">
                    <Icon name="info" size={10} />
                    {t('app.preview')}
                  </span>
                ) : null}
              </div>
              <span className="orch-subtitle">{t('app.subtitle')}</span>
            </div>
          </div>

          <div className="orch-run-picker">
            <span className="orch-run-picker-icon" aria-hidden="true"><Icon name="layers" size={15} /></span>
            <span className="orch-select-shell">
              <select
                className="orch-select"
                value={selectedRun?.id ?? ''}
                onChange={event => { selectRun(event.target.value); }}
                aria-label={t('run.selectorAria')}
                title={selectedRun?.request}
                disabled={state.runs.length === 0}
              >
                {state.runs.length === 0 ? (
                  <option value="">{t('run.selectorEmpty')}</option>
                ) : (
                  state.runs.map(run => (
                    <option key={run.id} value={run.id}>
                      {clip(run.request, 48)}
                    </option>
                  ))
                )}
              </select>
              <span className="orch-select-chevron" aria-hidden="true"><Icon name="chevronDown" size={13} /></span>
            </span>
            {selectedRun !== undefined ? (
              <span
                className="orch-mode-badge"
                data-mode={selectedRun.mode}
                title={selectedRun.mode === 'demo' ? t('run.mode.demoHint') : t('run.mode.liveHint')}
                aria-label={t('run.mode.aria', { mode: selectedRun.mode === 'demo' ? t('run.mode.demo') : t('run.mode.live') })}
              >
                <Icon name={selectedRun.mode === 'demo' ? 'play' : 'zap'} size={11} />
                {selectedRun.mode === 'demo' ? t('run.mode.demo') : t('run.mode.live')}
              </span>
            ) : null}
          </div>

          <div className="orch-topbar-actions">
            {jev !== null ? (
              <span
                className="orch-jev"
                data-state={jev.state}
                title={jevTitle}
                role="status"
                aria-label={t('jev.badgeAria', { status: t(jevLabelKey) })}
              >
                <span className="orch-jev-dot" aria-hidden="true" />
                {t(jevLabelKey)}
              </span>
            ) : null}
            <span
              className="orch-conn"
              data-state={connection}
              title={connectionTitle}
              role="status"
              aria-live="polite"
            >
              <span className="orch-conn-dot" aria-hidden="true" />
              {connectionLabel}
            </span>
            <button
              type="button"
              className="orch-icon-btn"
              data-spinning={refreshing ? 'true' : undefined}
              onClick={refresh}
              aria-label={t('app.refresh')}
              title={lastSync !== null ? `${t('app.refresh')} · ${t('app.connection.updated', { time: formatClock(new Date(lastSync).toISOString(), lang, true) })}` : t('app.refresh')}
            >
              <Icon name="refresh" size={15} />
            </button>
            {onToggleTheme !== undefined ? (
              <button
                type="button"
                className="orch-icon-btn"
                onClick={onToggleTheme}
                aria-label={t('app.toggleTheme')}
                title={theme === 'dark' ? t('app.themeToLight') : t('app.themeToDark')}
              >
                <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />
              </button>
            ) : null}
            {selectedRun?.artifact !== undefined ? (
              <button type="button" className="orch-btn orch-btn-secondary" onClick={() => { setArtifactOpen(true); }}>
                <Icon name="file" size={14} />
                {t('artifact.openButton')}
              </button>
            ) : null}
            <button type="button" className="orch-btn orch-btn-primary" onClick={() => { setNewRunOpen(true); }}>
              <Icon name="plus" size={15} />
              {t('run.new')}
            </button>
          </div>
        </div>

        <div className="orch-tabbar">
          <nav className="orch-tabs" role="tablist" aria-label={t('tabs.aria')}>
            {tabs.map((tabDef, index) => (
              <button
                key={tabDef.id}
                id={`orch-tab-${tabDef.id}`}
                type="button"
                role="tab"
                className="orch-tab"
                aria-selected={tab === tabDef.id}
                aria-controls={`orch-panel-${tabDef.id}`}
                tabIndex={tab === tabDef.id ? 0 : -1}
                onClick={() => { setTab(tabDef.id); }}
                onKeyDown={event => { onTabKeyDown(event, index); }}
              >
                <Icon name={tabDef.icon} size={14} />
                {t(tabDef.labelKey)}
                {tabDef.count !== undefined ? <span className="orch-tab-count">{tabDef.count}</span> : null}
              </button>
            ))}
          </nav>
          {selectedRun !== undefined && tab !== 'board' && tab !== 'chat' ? (
            <div className="orch-request-line">
              <span className="orch-request-label">{t('run.requestLabel')}</span>
              <span className="orch-request-text" title={selectedRun.request}>“{selectedRun.request}”</span>
              <span className="orch-request-meta">
                <span className="orch-chip"><Icon name="briefcase" size={10} />{playbookTitle}</span>
                <span className="orch-chip"><Icon name="shield" size={10} />{requestLineDepth}</span>
              </span>
            </div>
          ) : null}
        </div>
      </header>

      <main className="orch-main">
        {connection === 'offline' ? (
          <div className="orch-conn-banner" role="status">
            <Icon name="wifiOff" size={14} />
            <span title={pollError !== null ? describeError(t, pollError) : undefined}>{t('app.connection.lostBanner')}</span>
            <button type="button" className="orch-btn orch-btn-ghost orch-btn-sm" onClick={refresh}>
              <Icon name="refresh" size={12} />
              {t('app.retry')}
            </button>
          </div>
        ) : null}

        <div className="orch-tabpanel" id={`orch-panel-${tab}`} role="tabpanel" aria-labelledby={`orch-tab-${tab}`}>
          {tab === 'chat' ? (
            <div className="orch-panel-view orch-panel-view-chat">
              <ChatPanel
                state={state}
                client={client}
                t={t}
                lang={lang}
                onSnapshot={commitSnapshot}
                notify={notify}
                onOpenRun={runId => { selectRun(runId); setTab('board') }}
                onOpenArtifact={runId => { setSelectedRunId(runId); setArtifactOpen(true) }}
              />
            </div>
          ) : null}
          {tab === 'board' ? (
            selectedRun !== undefined ? (
              <BoardView
                state={state}
                run={selectedRun}
                t={t}
                lang={lang}
                nowMs={Date.now()}
                selectedTaskId={selectedTaskId}
                onSelectTask={setSelectedTaskId}
                onCancelRun={cancelRun}
                detailOpen={selectedTask !== undefined}
                onCloseDetail={closeDetail}
                inspector={selectedTask !== undefined ? (
                  <TaskDetail
                    key={selectedTask.id}
                    state={state}
                    run={selectedRun}
                    task={selectedTask}
                    t={t}
                    lang={lang}
                    onClose={closeDetail}
                    onRetry={taskId => handleTaskAction('retry_task', taskId)}
                    onManualAccept={(taskId, reason) => handleTaskAction('manual_accept', taskId, reason)}
                    onCancelRun={cancelRun}
                  />
                ) : undefined}
              />
            ) : (
              <EmptyState
                t={t}
                starting={demoPending}
                error={demoError ?? undefined}
                onStartDemo={() => { void startDemoFromEmpty() }}
                onNewRun={() => { setNewRunOpen(true); }}
              />
            )
          ) : null}
          {tab === 'team' ? (
            <div className="orch-panel-view">
              <TeamPanel state={state} client={client} t={t} onSnapshot={commitSnapshot} notify={notify} />
            </div>
          ) : null}
          {tab === 'skills' ? (
            <div className="orch-panel-view">
              <SkillsPanel state={state} client={client} t={t} onSnapshot={commitSnapshot} notify={notify} />
            </div>
          ) : null}
          {tab === 'settings' ? (
            <div className="orch-panel-view">
              <SettingsPanel state={state} client={client} t={t} lang={lang} onSnapshot={commitSnapshot} notify={notify} />
            </div>
          ) : null}
        </div>
      </main>

      <div className="orch-toasts" aria-live="polite">
        {toasts.map(toast => (
          <div
            key={toast.id}
            className="orch-toast"
            data-kind={toast.kind}
            role={toast.kind === 'error' ? 'alert' : 'status'}
          >
            <span className="orch-toast-icon">
              <Icon name={toast.kind === 'success' ? 'check' : toast.kind === 'error' ? 'alert' : 'info'} size={14} />
            </span>
            <span className="orch-toast-text">{toast.text}</span>
            <button
              type="button"
              className="orch-toast-close"
              onClick={() => { dismissToast(toast.id); }}
              aria-label={t('toast.dismiss')}
            >
              <Icon name="x" size={12} />
            </button>
          </div>
        ))}
      </div>

      {artifactOpen && selectedRun?.artifact !== undefined ? (
        <ArtifactViewer
          state={state}
          run={selectedRun}
          client={client}
          t={t}
          lang={lang}
          onClose={() => { setArtifactOpen(false); }}
          onSnapshot={commitSnapshot}
          onOpenRun={runId => { selectRun(runId); setTab('board') }}
          onRevisionStarted={runId => { setSelectedRunId(runId); setArtifactOpen(false) }}
          notify={notify}
        />
      ) : null}

      {newRunOpen ? (
        <NewRunModal
          t={t}
          client={client}
          playbooks={state.playbooks}
          defaultMode={state.settings.execution.defaultMode}
          liveUnavailable={!state.capabilities.liveExecution}
          onClose={() => { setNewRunOpen(false); }}
          onSubmit={handleNewRunSubmit}
        />
      ) : null}
    </div>
  )
}
