/** Jev connection test action for the settings tab. */
import { useState } from 'react'
import type { JevStatus, OrchestratorState } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { describeError } from './model.ts'
import type { SettingsDraft } from './settings-draft.ts'
import type { Translate } from './strings.ts'

export interface SettingsJevTestInput {
  jev: SettingsDraft['jev']
  client: OrchestratorClient
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
}

export interface SettingsJevTestState {
  testing: boolean
  testResult: JevStatus | null
  testError: string | null
  runJevTest: () => Promise<void>
}

export function useSettingsJevTest({ jev, client, t, onSnapshot }: SettingsJevTestInput): SettingsJevTestState {
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<JevStatus | null>(null)
  const [testError, setTestError] = useState<string | null>(null)

  const runJevTest = async (): Promise<void> => {
    if (testing) return
    setTesting(true)
    setTestError(null)
    try {
      const baseUrl = jev.baseUrl.trim()
      const result = await client.testJev({
        mode: jev.mode,
        ...(baseUrl !== '' ? { baseUrl } : {}),
      })
      setTestResult(result.status)
      onSnapshot(result.state)
    } catch (error: unknown) {
      setTestError(t('settings.jev.testError', { message: describeError(t, error) }))
    } finally {
      setTesting(false)
    }
  }

  return { testing, testResult, testError, runJevTest }
}
