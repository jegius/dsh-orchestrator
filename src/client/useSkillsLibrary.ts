/** Skills library view: search query, trust filter, counts and filtered list. */
import { useMemo, useState } from 'react'
import type { OrchestratorState, SkillRecord } from '../core/types.ts'
import { filterSkills, trustCounts, type TrustFilter } from './skills-draft.ts'

export interface SkillsLibraryState {
  query: string
  trust: TrustFilter
  counts: Record<TrustFilter, number>
  filtered: SkillRecord[]
  setQuery: (value: string) => void
  setTrust: (value: TrustFilter) => void
}

export function useSkillsLibrary(state: OrchestratorState): SkillsLibraryState {
  const [query, setQuery] = useState('')
  const [trust, setTrust] = useState<TrustFilter>('all')
  const counts = useMemo(() => trustCounts(state.skills), [state.skills])
  const filtered = useMemo(() => filterSkills(state.skills, query, trust), [state.skills, query, trust])
  return { query, trust, counts, filtered, setQuery, setTrust }
}
