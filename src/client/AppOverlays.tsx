/** Modal overlays: final artifact viewer and New Run dialog. */
import type { ReactElement } from 'react'
import type { OrchestratorState, Run } from '../core/types.ts'
import { ArtifactViewer } from './ArtifactViewer.tsx'
import type { OrchestratorClient } from './api.ts'
import { NewRunModal, type NewRunInput } from './NewRunModal.tsx'
import type { Lang, Translate } from './strings.ts'

export interface AppOverlaysProps {
  state: OrchestratorState
  selectedRun: Run | undefined
  client: OrchestratorClient
  t: Translate
  lang: Lang
  artifactOpen: boolean
  artifactFile: string | null
  newRunOpen: boolean
  onSnapshot: (state: OrchestratorState) => void
  notify: (kind: 'success' | 'error' | 'info', message: string) => void
  onOpenRun: (runId: string) => void
  onRevisionStarted: (runId: string) => void
  onCloseArtifact: () => void
  onCloseNewRun: () => void
  onNewRunSubmit: (input: NewRunInput) => Promise<{ ok: boolean; error?: string }>
}

export function AppOverlays(props: AppOverlaysProps): ReactElement {
  const { state, selectedRun, client, t, lang, artifactOpen, artifactFile, newRunOpen, onSnapshot, notify, onOpenRun, onRevisionStarted, onCloseArtifact, onCloseNewRun, onNewRunSubmit } = props
  return (
    <>
      {artifactOpen && selectedRun?.artifact !== undefined ? (
        <ArtifactViewer
          state={state} run={selectedRun} client={client} t={t} lang={lang} initialFile={artifactFile ?? undefined}
          onClose={onCloseArtifact} onSnapshot={onSnapshot} onOpenRun={onOpenRun}
          onRevisionStarted={onRevisionStarted} notify={notify}
        />
      ) : null}
      {newRunOpen ? (
        <NewRunModal
          t={t} client={client} playbooks={state.playbooks} defaultMode={state.settings.execution.defaultMode}
          liveUnavailable={!state.capabilities.liveExecution}
          onClose={onCloseNewRun} onSubmit={onNewRunSubmit}
        />
      ) : null}
    </>
  )
}
