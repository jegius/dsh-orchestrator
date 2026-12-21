/**
 * Initial preview state assembled from the seed builders.
 */
import type { OrchestratorState, Run } from '../../src/core/types.ts'
import { buildBugfixRun } from './bugfix-run.ts'
import { buildVerboseFinalRun } from './verbose-final-run.ts'
import { buildSimpleCodeRun } from './simple-code-run.ts'
import { buildMainRun } from './main-run.ts'
import { summarizePlaybooks } from './playbooks.ts'
import { buildRoles } from './roles.ts'
import { buildInitialJev, buildSettings } from './settings.ts'
import { iso } from './shared.ts'
import { buildSkills } from './skills.ts'

export function buildInitialState(now: number, options: { empty?: boolean } = {}): OrchestratorState {
  const settings = buildSettings()
  const roles = buildRoles()
  const skills = buildSkills(now)
  const playbooks = summarizePlaybooks()
  const runs: Run[] = options.empty === true ? [] : [buildMainRun(now, settings.review), buildBugfixRun(now, settings.review), buildVerboseFinalRun(now, settings.review), buildSimpleCodeRun(now, settings.review)]
  const state: OrchestratorState = {
    version: '0.1.0-preview',
    revision: 7,
    generatedAt: iso(now),
    settings,
    roles,
    skills,
    playbooks,
    runs,
    chat: [],
    jev: buildInitialJev(now),
    capabilities: { demo: true, liveExecution: true, remoteWorkers: false, skillImport: true, skillScout: false },
  }
  if (options.empty !== true && runs[0] !== undefined) state.activeRunId = runs[0].id
  return state
}
