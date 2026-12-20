/** Tab, modal and overlay navigation for the App shell (no rendering). */
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { OrchestratorState, Run } from '../core/types.ts'
import type { AppSelection } from './useRunSelection.ts'

export type TabId = 'chat' | 'board' | 'team' | 'skills' | 'settings'

export interface TabDef {
  id: TabId
  icon: 'message' | 'board' | 'users' | 'book' | 'sliders'
  labelKey: 'tab.chat' | 'tab.board' | 'tab.team' | 'tab.skills' | 'tab.settings'
  count?: number
}

export interface AppNavigation {
  tab: TabId
  newRunOpen: boolean
  artifactOpen: boolean
  tabs: TabDef[]
  setTab: (tab: TabId) => void
  linkChatRun: (runId: string | undefined) => void
  onTabKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => void
  selectRun: (runId: string) => void
  openRun: (runId: string) => void
  openArtifact: (runId: string) => void
  showRun: (runId: string) => void
  closeArtifact: () => void
  openNewRun: () => void
  closeNewRun: () => void
  onRevisionStarted: (runId: string) => void
}

const TAB_ORDER: readonly TabId[] = ['chat', 'board', 'team', 'skills', 'settings']

function buildTabs(state: OrchestratorState, selectedRun: Run | undefined): TabDef[] {
  return [
    { id: 'chat', icon: 'message', labelKey: 'tab.chat', ...((state.chat?.length ?? 0) > 0 ? { count: state.chat?.length ?? 0 } : {}) },
    { id: 'board', icon: 'board', labelKey: 'tab.board', ...(selectedRun !== undefined ? { count: selectedRun.tasks.length } : {}) },
    { id: 'team', icon: 'users', labelKey: 'tab.team', count: state.roles.length },
    { id: 'skills', icon: 'book', labelKey: 'tab.skills', count: state.skills.length },
    { id: 'settings', icon: 'sliders', labelKey: 'tab.settings' },
  ]
}

function focusTab(next: TabId): void {
  const element = document.querySelector('#orch-tab-' + next)
  if (element instanceof HTMLElement) element.focus()
}

function nextTabIndex(key: string, index: number): number | undefined {
  if (key === 'ArrowRight') return (index + 1) % TAB_ORDER.length
  if (key === 'ArrowLeft') return (index - 1 + TAB_ORDER.length) % TAB_ORDER.length
  if (key === 'Home') return 0
  if (key === 'End') return TAB_ORDER.length - 1
  return undefined
}

/**
 * Owns tabs, overlays and keyboard navigation. Artifact visibility is derived
 * from the run id it was opened for, so run switches/deletions hide it without
 * any state-syncing effects.
 */
export function useAppNavigation(state: OrchestratorState | null, selection: AppSelection, chatRunId: string | undefined): AppNavigation {
  const [tab, setTabState] = useState<TabId>('chat')
  const [newRunOpen, setNewRunOpen] = useState(false)
  const [artifactRunId, setArtifactRunId] = useState<string | null>(null)
  const { selectedRun, selectedTask, closeDetail, selectRun: selectRunInternal } = selection

  const tabs = useMemo(() => (state === null ? [] : buildTabs(state, selectedRun)), [state, selectedRun])

  const effectiveArtifactOpen = artifactRunId !== null && artifactRunId === selectedRun?.id && selectedRun.artifact !== undefined

  useEffect(() => {
    if (selectedTask === undefined || tab !== 'board' || newRunOpen) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      closeDetail()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown) }
  }, [selectedTask, tab, newRunOpen, closeDetail])

  const selectRun = useCallback((runId: string): void => {
    selectRunInternal(runId)
    setArtifactRunId(null)
  }, [selectRunInternal])
  const openRun = useCallback((runId: string): void => {
    selectRunInternal(runId)
    setArtifactRunId(null)
    setTabState('board')
  }, [selectRunInternal])
  const applyTab = useCallback((next: TabId): void => {
    setTabState(next)
    if (next === 'board' && chatRunId !== undefined) {
      selectRunInternal(chatRunId)
      setArtifactRunId(null)
    }
  }, [chatRunId, selectRunInternal])
  const linkChatRun = useCallback((runId: string | undefined): void => {
    if (runId === undefined) return
    selectRunInternal(runId)
    setArtifactRunId(null)
  }, [selectRunInternal])

  const openArtifact = useCallback((runId: string): void => {
    selectRunInternal(runId)
    setArtifactRunId(runId)
  }, [selectRunInternal])
  const showRun = useCallback((runId: string): void => {
    selectRunInternal(runId)
    setArtifactRunId(null)
  }, [selectRunInternal])

  const onTabKeyDown = useCallback((event: ReactKeyboardEvent<HTMLButtonElement>, index: number): void => {
    const next = nextTabIndex(event.key, index)
    if (next === undefined) return
    event.preventDefault()
    const target = TAB_ORDER[next]
    if (target === undefined) return
    applyTab(target)
    focusTab(target)
  }, [applyTab])

  return {
    tab, newRunOpen, artifactOpen: effectiveArtifactOpen, tabs, setTab: applyTab, linkChatRun, onTabKeyDown,
    selectRun, openRun, openArtifact, showRun, closeArtifact: () => { setArtifactRunId(null) },
    openNewRun: () => { setNewRunOpen(true) }, closeNewRun: () => { setNewRunOpen(false) }, onRevisionStarted: showRun,
  }
}
