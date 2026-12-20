/** Skill Scout: topic/role form state, validation, search call and result. */
import { useState } from 'react'
import type { OrchestratorState } from '../core/types.ts'
import type { SkillScoutResponse } from '../core/protocol.ts'
import type { OrchestratorClient } from './api.ts'
import { describeError } from './model.ts'
import type { SkillsNotify } from './skills-draft.ts'
import type { Translate } from './strings.ts'

export interface SkillsScoutInput {
  client: OrchestratorClient
  t: Translate
  onSnapshot: (state: OrchestratorState) => void
  notify: SkillsNotify
}

export interface SkillsScoutState {
  scoutQuery: string
  scoutRole: string
  scouting: boolean
  scoutError: string | null
  scoutResult: SkillScoutResponse | null
  changeScoutQuery: (value: string) => void
  changeScoutRole: (value: string) => void
  submitScout: () => Promise<void>
}

export function useSkillsScout({ client, t, onSnapshot, notify }: SkillsScoutInput): SkillsScoutState {
  const [scoutQuery, setScoutQuery] = useState('')
  const [scoutRole, setScoutRole] = useState('')
  const [scouting, setScouting] = useState(false)
  const [scoutError, setScoutError] = useState<string | null>(null)
  const [scoutResult, setScoutResult] = useState<SkillScoutResponse | null>(null)

  const changeScoutQuery = (value: string): void => {
    setScoutQuery(value)
    if (scoutError !== null) setScoutError(null)
  }

  const changeScoutRole = (value: string): void => {
    setScoutRole(value)
  }

  const submitScout = async (): Promise<void> => {
    if (scouting) return
    const query = scoutQuery.trim()
    if (query.length < 3) {
      setScoutError(t('skills.scoutQueryRequired'))
      return
    }
    setScouting(true)
    setScoutError(null)
    setScoutResult(null)
    try {
      const result = await client.scoutSkills({
        query,
        ...(scoutRole !== '' ? { roles: [scoutRole] } : {}),
        limit: 3,
      })
      setScoutResult(result)
      onSnapshot(result.state)
      notify(result.imported > 0 ? 'success' : 'info', t('skills.scoutDone', { n: result.imported }))
    } catch (err: unknown) {
      const text = t('skills.scoutFailed', { message: describeError(t, err) })
      setScoutError(text)
      notify('error', text)
    } finally {
      setScouting(false)
    }
  }

  return { scoutQuery, scoutRole, scouting, scoutError, scoutResult, changeScoutQuery, changeScoutRole, submitScout }
}
