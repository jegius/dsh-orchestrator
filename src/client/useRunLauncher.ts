/** Creating runs from the New Run dialog / empty state (business logic). */
import { useCallback, useState } from 'react'
import type { OrchestratorClient } from './api.ts'
import { describeError } from './model.ts'
import type { NewRunInput } from './NewRunModal.tsx'
import type { Translate } from './strings.ts'
import type { OrchestratorState } from '../core/types.ts'

export interface RunLauncherInput {
  client: OrchestratorClient
  t: Translate
  commitSnapshot: (state: OrchestratorState) => void
  pushToast: (kind: 'success' | 'error' | 'info', text: string) => void
  onRunCreated: (runId: string) => void
  onCloseNewRun: () => void
}

export interface RunLauncher {
  demoPending: boolean
  demoError: string | null
  launchRun: (input: NewRunInput) => Promise<{ ok: boolean; error?: string }>
  handleNewRunSubmit: (input: NewRunInput) => Promise<{ ok: boolean; error?: string }>
  startDemoFromEmpty: () => Promise<void>
}

export function useRunLauncher(input: RunLauncherInput): RunLauncher {
  const { client, t, commitSnapshot, pushToast, onRunCreated, onCloseNewRun } = input
  const [demoPending, setDemoPending] = useState(false)
  const [demoError, setDemoError] = useState<string | null>(null)

  const launchRun = useCallback(async (draft: NewRunInput): Promise<{ ok: boolean; error?: string }> => {
    const playbookId = draft.playbookId !== undefined && draft.playbookId !== '' ? draft.playbookId : undefined
    const cwd = draft.cwd !== undefined && draft.cwd.trim() !== '' ? draft.cwd.trim() : undefined
    try {
      const common = { request: draft.request, ...(playbookId !== undefined ? { playbookId } : {}), ...(cwd !== undefined ? { cwd } : {}) }
      const result = draft.mode === 'demo'
        ? await client.startDemo(common)
        : await client.createRun({ ...common, mode: 'live', humanGate: draft.humanGate, ...(draft.leadModel !== undefined ? { overrides: { leadModel: draft.leadModel } } : {}) })
      commitSnapshot(result.state)
      onRunCreated(result.run.id)
      pushToast('success', t('newRun.success'))
      return { ok: true }
    } catch (error: unknown) {
      return { ok: false, error: describeError(t, error) }
    }
  }, [client, t, commitSnapshot, pushToast, onRunCreated])

  const handleNewRunSubmit = useCallback(async (draft: NewRunInput): Promise<{ ok: boolean; error?: string }> => {
    const result = await launchRun(draft)
    if (result.ok) onCloseNewRun()
    return result
  }, [launchRun, onCloseNewRun])

  const startDemoFromEmpty = useCallback(async (): Promise<void> => {
    if (demoPending) return
    setDemoPending(true)
    setDemoError(null)
    const result = await launchRun({ request: t('newRun.sampleRequest'), mode: 'demo', humanGate: true })
    if (!result.ok) setDemoError(t('empty.demoError', { message: result.error ?? t('error.unknown') }))
    setDemoPending(false)
  }, [demoPending, launchRun, t])

  return { demoPending, demoError, launchRun, handleNewRunSubmit, startDemoFromEmpty }
}
