/** Skills library wrapper around the shared SkillLibraryList sidebar. */
import type { ReactElement } from 'react'
import type { OrchestratorState, SkillRecord } from '../core/types.ts'
import type { TrustFilter } from './model.ts'
import { SkillLibraryList } from './SkillLibraryList.tsx'
import type { Translate } from './strings.ts'

export interface SkillsLibraryProps {
  state: OrchestratorState
  filtered: readonly SkillRecord[]
  counts: Record<TrustFilter, number>
  query: string
  trust: TrustFilter
  editing: string | null
  t: Translate
  onQuery: (value: string) => void
  onTrust: (value: TrustFilter) => void
  onSelect: (skill: SkillRecord) => void
}

export function SkillsLibrary(props: SkillsLibraryProps): ReactElement {
  return <SkillLibraryList {...props} />
}
