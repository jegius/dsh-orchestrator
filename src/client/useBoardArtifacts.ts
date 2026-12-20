/** Board artifacts modal state: open on all artifacts or on a specific task artifact; derive entries from the run. */
import { useCallback, useMemo, useState } from 'react'
import type { Run, RunId, TaskId } from '../core/types.ts'
import { boardArtifactEntries, type BoardArtifactEntry } from './board-artifacts-model.ts'

export interface BoardArtifactsState {
  open: boolean
  entries: BoardArtifactEntry[]
  selectedKey: string | null
  selected: BoardArtifactEntry | undefined
  openAll: () => void
  openTask: (taskId: TaskId) => void
  select: (key: string) => void
  close: () => void
}

export function useBoardArtifacts(run: Run | undefined): BoardArtifactsState {
  const [anchor, setAnchor] = useState<{ runId: RunId; key: string } | null>(null)
  const entries = useMemo(() => (run === undefined ? [] : boardArtifactEntries(run)), [run])
  const active = anchor !== null && anchor.runId === run?.id ? anchor : null
  const selectedKey = active === null ? null : (entries.some(entry => entry.key === active.key) ? active.key : (entries[0]?.key ?? null))
  const selected = entries.find(entry => entry.key === selectedKey)

  const openAll = useCallback((): void => {
    if (run === undefined) return
    const first = boardArtifactEntries(run)[0]
    if (first !== undefined) setAnchor({ runId: run.id, key: first.key })
  }, [run])
  const openTask = useCallback((taskId: TaskId): void => {
    if (run === undefined) return
    const list = boardArtifactEntries(run)
    const target = list.find(entry => entry.taskId === taskId) ?? list[0]
    if (target !== undefined) setAnchor({ runId: run.id, key: target.key })
  }, [run])
  const select = useCallback((key: string): void => {
    if (run !== undefined) setAnchor({ runId: run.id, key })
  }, [run])
  const close = useCallback((): void => { setAnchor(null) }, [])

  return { open: active !== null, entries, selectedKey, selected, openAll, openTask, select, close }
}
