/** Shared prop contracts for the App header views. */
import type { OrchestratorState, Run } from '../core/types.ts'
import type { Lang, Translate } from './strings.ts'
import type { Connection } from './useAppPolling.ts'
import type { TabDef, TabId } from './useAppNavigation.ts'

export interface AppHeaderProps {
  state: OrchestratorState
  selectedRun: Run | undefined
  tab: TabId
  tabs: TabDef[]
  t: Translate
  lang: Lang
  preview: boolean
  theme: 'light' | 'dark' | undefined
  onToggleTheme: (() => void) | undefined
  connection: Connection
  pollError: unknown
  lastSync: number | null
  refreshing: boolean
  onRefresh: () => void
  onSelectRun: (runId: string) => void
  cancelRun: () => Promise<boolean>
  deleteRun: () => Promise<boolean>
  onOpenArtifact: () => void
  onNewRun: () => void
  onSelectTab: (tab: TabId) => void
  onTabKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => void
}
