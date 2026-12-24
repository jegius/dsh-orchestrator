/** Main tab panel composition and offline connection banner. */
import type { ReactElement } from 'react'
import type { OrchestratorState, Run, Task, TaskId } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { BoardTab } from './BoardTab.tsx'
import { ChatTab } from './ChatTab.tsx'
import { Icon } from './icons.tsx'
import { describeError } from './model.ts'
import { SettingsPanel } from './SettingsPanel.tsx'
import { SkillsPanel } from './SkillsPanel.tsx'
import type { Lang, Translate } from './strings.ts'
import { TeamPanel } from './TeamPanel.tsx'
import type { Connection } from './useAppPolling.ts'
import type { TabId } from './useAppNavigation.ts'
import type { FinalGateActions } from './useFinalGateActions.ts'

export interface AppPanelsProps {
  tab: TabId
  state: OrchestratorState
  selectedRun: Run | undefined
  selectedTask: Task | undefined
  client: OrchestratorClient
  t: Translate
  lang: Lang
  connection: Connection
  pollError: unknown
  demoPending: boolean
  demoError: string | null
  nowMs: number
  onSnapshot: (state: OrchestratorState) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
  onOpenRun: (runId: string) => void
  onOpenArtifact: (runId: string, file?: string) => void
  onSelectTask: (taskId: TaskId | null) => void
  onCloseDetail: () => void
  onCancelRun: () => Promise<boolean>
  finalGate: FinalGateActions
  onRetry: (taskId: TaskId) => Promise<{ ok: boolean; error?: string }>
  onManualAccept: (taskId: TaskId, reason?: string) => Promise<{ ok: boolean; error?: string }>
  onStartDemo: () => void
  onNewRun: () => void
  onRefresh: () => void
  onOpenChat: () => void
  onFollowChatRun: () => void
  onChatRunLinked: (runId: string | undefined) => void
  draft: boolean
}

function ConnectionBanner({ t, pollError, onRefresh }: { t: Translate; pollError: unknown; onRefresh: () => void }): ReactElement {
  return (
    <div className="orch-conn-banner" role="status">
      <Icon name="wifiOff" size={14} />
      <span title={pollError !== null ? describeError(t, pollError) : undefined}>{t('app.connection.lostBanner')}</span>
      <button type="button" className="orch-btn orch-btn-ghost orch-btn-sm" onClick={onRefresh}>
        <Icon name="refresh" size={12} />
        {t('app.retry')}
      </button>
    </div>
  )
}

function PanelBody(props: AppPanelsProps): ReactElement | null {
  const { tab, state, selectedRun, selectedTask, client, t, lang, nowMs, onSnapshot, notify, onOpenRun, onOpenArtifact } = props
  if (tab === 'chat') return <ChatTab state={state} client={client} t={t} lang={lang} onSnapshot={onSnapshot} notify={notify} onOpenRun={onOpenRun} onOpenArtifact={onOpenArtifact} onOpenBoard={props.onFollowChatRun} onChatRunLinked={props.onChatRunLinked} />
  if (tab === 'board') {
    return (
      <BoardTab
        state={state} client={client} run={selectedRun} selectedTask={selectedTask} t={t} lang={lang} nowMs={nowMs}
        starting={props.demoPending} startError={props.demoError}
        onSelectTask={props.onSelectTask} onCloseDetail={props.onCloseDetail} onCancelRun={props.onCancelRun} finalGate={props.finalGate} onOpenArtifact={props.onOpenArtifact}
        onRetry={props.onRetry} onManualAccept={props.onManualAccept} onStartDemo={props.onStartDemo} onNewRun={props.onNewRun}
        onOpenChat={props.onOpenChat} onFollowChatRun={props.onFollowChatRun} draft={props.draft}
      />
    )
  }
  if (tab === 'team') return <div className="orch-panel-view"><TeamPanel state={state} client={client} t={t} onSnapshot={onSnapshot} notify={notify} /></div>
  if (tab === 'skills') return <div className="orch-panel-view"><SkillsPanel state={state} client={client} t={t} onSnapshot={onSnapshot} notify={notify} /></div>
  return <div className="orch-panel-view"><SettingsPanel state={state} client={client} t={t} lang={lang} onSnapshot={onSnapshot} notify={notify} /></div>
}

export function AppPanels(props: AppPanelsProps): ReactElement {
  const { tab, t, connection, pollError, onRefresh } = props
  return (
    <main className="orch-main">
      {connection === 'offline' ? <ConnectionBanner t={t} pollError={pollError} onRefresh={onRefresh} /> : null}
      <div className="orch-tabpanel" id={'orch-panel-' + tab} role="tabpanel" aria-labelledby={'orch-tab-' + tab}>
        <PanelBody {...props} />
      </div>
    </main>
  )
}
