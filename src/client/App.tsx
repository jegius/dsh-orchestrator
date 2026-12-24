/**
 * Orchestrator canvas application — composition root only.
 *
 * Business logic lives in focused hooks (polling, toasts, run/task selection,
 * navigation, run launcher, task actions, run lifecycle); this file wires them
 * to pure header/panel/overlay views and renders the shell.
 */
import { useMemo } from 'react'
import type { TaskId } from '../core/types.ts'
import { HttpOrchestratorClient, type OrchestratorClient } from './api.ts'
import { AppBoot } from './AppBoot.tsx'
import { AppHeader } from './AppHeader.tsx'
import { AppOverlays } from './AppOverlays.tsx'
import { AppPanels } from './AppPanels.tsx'
import { AppToasts } from './AppToasts.tsx'
import type { AppHeaderProps } from './app-header-types.ts'
import { describeError } from './model.ts'
import { createTranslator, detectLang, type Lang, type Translate } from './strings.ts'
import { ORCHESTRATOR_CSS } from './styles.ts'
import { UI_OVERRIDES_CSS } from './ui-overrides-styles.ts'
import { useAppNavigation } from './useAppNavigation.ts'
import { useAppPolling } from './useAppPolling.ts'
import { useAppToasts } from './useAppToasts.ts'
import { useChatRunSync } from './useChatRunSync.ts'
import { useFinalGateActions } from './useFinalGateActions.ts'
import { usePrApprovalWatcher } from './usePrApprovalWatcher.ts'
import { useRunLauncher } from './useRunLauncher.ts'
import { useRunLifecycle } from './useRunLifecycle.ts'
import { useRunSelection } from './useRunSelection.ts'
import { useTaskActions } from './useTaskActions.ts'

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

export function App({ client: providedClient, lang: forcedLang, preview = false, theme, onToggleTheme }: AppProps): React.ReactElement {
  const lang = useMemo<Lang>(() => forcedLang ?? detectLang(), [forcedLang])
  const t = useMemo<Translate>(() => createTranslator(lang), [lang])
  const client = useMemo<OrchestratorClient>(() => providedClient ?? new HttpOrchestratorClient(), [providedClient])
  const polling = useAppPolling(client)
  const toasts = useAppToasts()
  const selection = useRunSelection(polling.state)
  const syncRunChat = useChatRunSync({ client, commitSnapshot: polling.commitSnapshot, pushToast: toasts.pushToast, t })
  const nav = useAppNavigation(polling.state, selection, syncRunChat)
  const launcher = useRunLauncher({
    client, t, commitSnapshot: polling.commitSnapshot, pushToast: toasts.pushToast, onRunCreated: nav.openRun, onCloseNewRun: nav.closeNewRun,
  })
  const taskActions = useTaskActions({
    client, t, selectedRunId: selection.selectedRun?.id, commitSnapshot: polling.commitSnapshot, pushToast: toasts.pushToast, setSelectedRunId: selection.setSelectedRunId,
  })
  const onOpenChat = (): void => { nav.setTab('chat') }
  const onFollowChatRun = (): void => { nav.setTab('board') }
  const onChatRunLinked = (runId: string | undefined): void => { selection.selectChatRun(runId); nav.closeArtifact() }
  const finalGate = useFinalGateActions({ client, t, runId: selection.selectedRun?.id, commitSnapshot: polling.commitSnapshot, pushToast: toasts.pushToast })
  usePrApprovalWatcher({ client, state: polling.state, commitSnapshot: polling.commitSnapshot, pushToast: toasts.pushToast, t })
  const { cancelRun, deleteRun } = useRunLifecycle({
    client, selectedRunId: selection.selectedRun?.id, lang, t, commitSnapshot: polling.commitSnapshot, pushToast: toasts.pushToast,
    setSelectedRunId: selection.setSelectedRunId, onDeleted: () => { nav.closeArtifact(); selection.clearTask() },
  })
  const style = <style data-plugin="dsh-orchestrator">{ORCHESTRATOR_CSS}</style>
  if (polling.state === null) {
    return <AppBoot t={t} errorText={polling.pollError !== null ? describeError(t, polling.pollError) : null} onRetry={polling.refresh} />
  }
  const state = polling.state
  const selectedRun = selection.selectedRun
  const onRetry = (taskId: TaskId): Promise<{ ok: boolean; error?: string }> => taskActions.handleTaskAction('retry_task', taskId)
  const onManualAccept = (taskId: TaskId, reason?: string): Promise<{ ok: boolean; error?: string }> => taskActions.handleTaskAction('manual_accept', taskId, reason)
  const header: AppHeaderProps = {
    state, selectedRun, tab: nav.tab, tabs: nav.tabs, t, lang, preview, theme, onToggleTheme,
    connection: polling.connection, pollError: polling.pollError, lastSync: polling.lastSync, refreshing: polling.refreshing,
    onRefresh: polling.refresh, onSelectRun: nav.selectRun, cancelRun, deleteRun, onOpenArtifact: () => { if (selectedRun !== undefined) nav.openArtifact(selectedRun.id) },
    onNewRun: nav.openNewRun, onSelectTab: nav.setTab, onTabKeyDown: nav.onTabKeyDown,
  }
  return (
    <div className="orch-root">
      {style}
      <style>{UI_OVERRIDES_CSS}</style>
      <AppHeader {...header} />
      <AppPanels
        tab={nav.tab} state={state} selectedRun={selectedRun} selectedTask={selection.selectedTask} client={client} t={t} lang={lang}
        connection={polling.connection} pollError={polling.pollError} demoPending={launcher.demoPending} demoError={launcher.demoError}
        onSnapshot={polling.commitSnapshot} notify={toasts.pushToast} onOpenRun={nav.openRun} onOpenArtifact={nav.openArtifact}
        onSelectTask={selection.selectTask} onCloseDetail={selection.closeDetail} onCancelRun={cancelRun} finalGate={finalGate} onRetry={onRetry} onManualAccept={onManualAccept}
        nowMs={polling.lastSync ?? 0} onStartDemo={() => { void launcher.startDemoFromEmpty() }} onNewRun={nav.openNewRun} onRefresh={polling.refresh}
        onOpenChat={onOpenChat} onFollowChatRun={onFollowChatRun} onChatRunLinked={onChatRunLinked} draft={selection.draft}
      />
      <AppToasts t={t} toasts={toasts.toasts} onDismiss={toasts.dismissToast} />
      <AppOverlays
        state={state} selectedRun={selectedRun} client={client} t={t} lang={lang} artifactOpen={nav.artifactOpen} artifactFile={nav.artifactFile} newRunOpen={nav.newRunOpen}
        onSnapshot={polling.commitSnapshot} notify={toasts.pushToast} onOpenRun={nav.openRun} onRevisionStarted={nav.onRevisionStarted}
        onCloseArtifact={nav.closeArtifact} onCloseNewRun={nav.closeNewRun} onNewRunSubmit={launcher.handleNewRunSubmit}
      />
    </div>
  )
}
