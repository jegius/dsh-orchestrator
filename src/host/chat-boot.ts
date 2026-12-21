/** Boot/activation: every run gets a bound thread; the active run and active chat thread stay in sync. */
import type { ChatStore } from './chat-store.ts'
import type { StateStore } from './store.ts'
import type { Run } from '../core/types.ts'

export interface ChatBootDeps {
  chatStore: ChatStore
  store: StateStore
  activeRunId: string | undefined
}

/** Ensure the run has a bound thread and make it the active chat thread (used when a run is created or selected). */
export async function selectRunThread(chatStore: ChatStore, run: Pick<Run, 'id' | 'request' | 'createdAt'>): Promise<string> {
  const session = await chatStore.ensureRunSession(run)
  if (chatStore.activeSessionId() !== session.id) await chatStore.selectSession(session.id)
  return run.id
}

/**
 * Boot: ensure a thread for every run. The persisted active run is authoritative and repairs a stale or missing chat
 * selection; without one, the chat thread, then the newest run, decides. Draft threads never win over existing runs.
 */
export async function syncChatOnBoot(deps: ChatBootDeps): Promise<string | undefined> {
  const { chatStore, store } = deps
  await chatStore.ensureRunSessions(store.getRuns())
  const preferredId = deps.activeRunId ?? store.getActiveRunId()
  const preferred = preferredId !== undefined ? store.getRun(preferredId) : undefined
  if (preferred !== undefined) {
    await store.setActiveRun(preferred.id)
    return selectRunThread(chatStore, preferred)
  }
  const active = chatStore.activeSession()
  const bound = active.runId !== undefined ? store.getRun(active.runId) : undefined
  if (bound !== undefined) {
    await store.setActiveRun(bound.id)
    return selectRunThread(chatStore, bound)
  }
  if (chatStore.activeTurns().length > 0) return preferredId
  const first = store.getRuns()[0]
  if (first === undefined) return undefined
  await store.setActiveRun(first.id)
  return selectRunThread(chatStore, first)
}
