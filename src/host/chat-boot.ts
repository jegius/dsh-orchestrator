/** Boot-time chat/run alignment: every run gets a bound thread; the active thread and active run stay in sync. */
import type { ChatStore } from './chat-store.ts'
import type { StateStore } from './store.ts'

export interface ChatBootDeps {
  chatStore: ChatStore
  store: StateStore
  activeRunId: string | undefined
}

/**
 * Ensure a bound thread for every run. If the active thread is a run thread, that run becomes active; if the active
 * thread is an empty draft while runs exist, switch to the active/newest run so header, board and chat agree on load.
 */
export async function syncChatOnBoot(deps: ChatBootDeps): Promise<string | undefined> {
  const { chatStore, store } = deps
  await chatStore.ensureRunSessions(store.getRuns())
  const active = chatStore.activeSession()
  if (active.runId !== undefined) {
    await store.setActiveRun(active.runId)
    return active.runId
  }
  if (chatStore.activeTurns().length > 0) return deps.activeRunId
  const first = store.getRun(deps.activeRunId ?? '') ?? store.getRuns()[0]
  if (first === undefined) return undefined
  const session = await chatStore.ensureRunSession(first)
  await chatStore.selectSession(session.id)
  await store.setActiveRun(first.id)
  return first.id
}
