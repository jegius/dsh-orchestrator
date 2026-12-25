/** Adaptive snapshot polling + request sequencing (business logic for the App shell). */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { OrchestratorState } from '../core/types.ts'
import type { OrchestratorClient } from './api.ts'
import { isActiveRunStatus } from './model.ts'

export type Connection = 'connecting' | 'online' | 'offline'

export interface AppPolling {
  state: OrchestratorState | null
  connection: Connection
  lastSync: number | null
  pollError: unknown
  refreshing: boolean
  refresh: () => void
  commitSnapshot: (next: OrchestratorState) => void
}

/**
 * Owns the snapshot, adaptive polling (1s while any run is active, 4s idle) and
 * the sequence counter that prevents stale polls from overwriting mutations.
 */
export function useAppPolling(client: OrchestratorClient): AppPolling {
  const [state, setState] = useState<OrchestratorState | null>(null)
  const [connection, setConnection] = useState<Connection>('connecting')
  const [lastSync, setLastSync] = useState<number | null>(null)
  const [pollError, setPollError] = useState<unknown>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshNonce, setRefreshNonce] = useState(0)
  const requestSeqRef = useRef(0)
  const appliedSeqRef = useRef(0)
  const anyRunActive = (state?.runs.some(run => isActiveRunStatus(run.status))) ?? false

  // Never leave the boot screen spinning forever: if the first snapshot does not arrive, show a retryable error.
  useEffect(() => {
    if (state !== null) return
    const timer = window.setTimeout(() => {
      setPollError((previous: unknown) => previous ?? new Error('The orchestrator state did not load within 15 seconds. Check the host and retry.'))
    }, 15_000)
    return () => { window.clearTimeout(timer) }
  }, [state])

  const commitSnapshot = useCallback((next: OrchestratorState): void => {
    requestSeqRef.current += 1
    appliedSeqRef.current = requestSeqRef.current
    setState(next)
    setConnection('online')
    setLastSync(Date.now())
    setPollError(null)
  }, [])

  const refresh = useCallback((): void => {
    setRefreshing(true)
    setRefreshNonce(nonce => nonce + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    let timer: number | undefined
    const gate = { inFlight: false, controller: null as AbortController | null }
    const interval = anyRunActive ? 1000 : 4000
    const schedule = (): void => {
      if (cancelled) return
      setRefreshing(false)
      timer = window.setTimeout(tick, interval)
    }
    const onSnapshot = (next: OrchestratorState, seq: number): void => {
      if (cancelled || seq < appliedSeqRef.current) return
      appliedSeqRef.current = seq
      setState(next)
      setConnection('online')
      setLastSync(Date.now())
      setPollError(null)
    }
    const onFailure = (error: unknown): void => {
      if (cancelled) return
      setConnection('offline')
      setPollError(error)
    }
    const tick = (): void => {
      if (cancelled || gate.inFlight) return
      gate.inFlight = true
      requestSeqRef.current += 1
      const seq = requestSeqRef.current
      gate.controller = new AbortController()
      void client.getState(gate.controller.signal)
        .then(next => { onSnapshot(next, seq) })
        .catch((error: unknown) => { onFailure(error) })
        .finally(() => {
          gate.inFlight = false
          gate.controller = null
          schedule()
        })
    }
    tick()
    return () => {
      cancelled = true
      if (timer !== undefined) window.clearTimeout(timer)
      gate.controller?.abort()
    }
  }, [client, anyRunActive, refreshNonce])

  return { state, connection, lastSync, pollError, refreshing, refresh, commitSnapshot }
}
