/** Runtime/UI record types split from types.ts to keep the core type file within its size ratchet. */
import type { IsoDate, RoleId, RunId, RunMode, SkillId } from './types.ts'

/** One user message sent to the teamlead chat; the run carries the lead's work. */
export interface ChatTurn {
  id: string
  /** Default interlocutor: teamlead. */
  roleId: RoleId
  text: string
  runId: RunId
  mode: RunMode
  createdAt: IsoDate
  /** request = initial task message that created the run; comment = runtime follow-up to the lead (1:1 chat thread per run). */
  kind?: 'request' | 'comment'
}

/** A named teamlead chat transcript; creating one resets the visible chat context. */
export interface ChatSession {
  id: string
  /** Empty until the first user message (UI shows a localized fallback). */
  title: string
  createdAt: IsoDate
  updatedAt: IsoDate
  turns: ChatTurn[]
  /** Bound run: a chat thread belongs to exactly one run; unbound sessions are drafts (new chat). */
  runId?: RunId
}

export interface ChatSessionSummary {
  id: string
  title: string
  createdAt: IsoDate
  updatedAt: IsoDate
  turnCount: number
  runId?: RunId
}

export type EditorChoice = 'vscode' | 'idea'

/** Default editor used by the artifact viewer's “Open in editor” action. */
export interface EditorSettings {
  default: EditorChoice
}

/** One pinpoint comment left on a final artifact (quote/line anchored). */
export interface ArtifactComment {
  id: string
  text: string
  quote?: string
  line?: number
  file?: string
  createdAt: IsoDate
}

export type ArtifactRevisionStatus = 'queued' | 'running' | 'completed' | 'needs_human' | 'failed' | 'cancelled'

/** Owner request to revise a final artifact; links the source run to the revision run. */
export interface ArtifactRevision {
  id: string
  sourceRunId: RunId
  revisionRunId: RunId
  comments: ArtifactComment[]
  note?: string
  createdAt: IsoDate
  status: ArtifactRevisionStatus
  /** Who selected the revision subagent/skills: teamlead LLM or deterministic fallback. */
  planSource: 'teamlead-llm' | 'heuristic'
  plannedRoleId: RoleId
  plannedSkillIds: SkillId[]
  planRationale: string
  taskTitle: string
}

/** Lease metadata reserved for remote workers; unused in local M0/M1. */
export interface TaskLease {
  leaseId: string
  workerId: string
  attempt: number
  expiresAt: IsoDate
  heartbeatAt?: IsoDate
}
