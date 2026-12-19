/** Assembles the public OrchestratorState snapshot outside the (oversized) service class. */
import type {
  ChatSessionSummary,
  ChatTurn,
  IsoDate,
  JevStatus,
  OrchestratorSettings,
  OrchestratorState,
  PlaybookSummary,
  RoleConfig,
  Run,
  RunId,
  SkillRecord,
} from '../core/types.ts'
import { BUILTIN_PLAYBOOKS } from '../core/index.ts'
import { nowIso } from './service-helpers.ts'

export interface StateViewInput {
  version: string
  revision: number
  settings: OrchestratorSettings
  roles: RoleConfig[]
  skills: SkillRecord[]
  playbooks: PlaybookSummary[]
  runs: Run[]
  activeRunId?: RunId | undefined
  chat: ChatTurn[]
  chatSessions?: ChatSessionSummary[] | undefined
  activeChatSessionId?: string | undefined
  jev: JevStatus
  generatedAt?: IsoDate
}

export function buildOrchestratorState(input: StateViewInput): OrchestratorState {
  return {
    version: input.version,
    revision: input.revision,
    generatedAt: input.generatedAt ?? nowIso(),
    settings: input.settings,
    roles: input.roles,
    skills: input.skills,
    playbooks: input.playbooks,
    runs: input.runs,
    ...(input.activeRunId !== undefined ? { activeRunId: input.activeRunId } : {}),
    chat: input.chat,
    ...(input.chatSessions !== undefined ? { chatSessions: input.chatSessions } : {}),
    ...(input.activeChatSessionId !== undefined ? { activeChatSessionId: input.activeChatSessionId } : {}),
    jev: input.jev,
    capabilities: { demo: true, liveExecution: true, remoteWorkers: false, skillImport: true, skillScout: true },
  }
}

/** Public summaries of the built-in playbooks for the New Run picker. */
export function playbookSummaries(): PlaybookSummary[] {
  return BUILTIN_PLAYBOOKS.map(p => ({
    id: p.id,
    title: p.title,
    description: p.description,
    whenToUse: p.whenToUse,
    stages: [...p.stages],
    reviewDepth: p.reviewDepth,
    finalReviewRequired: p.finalReview.required,
  }))
}
