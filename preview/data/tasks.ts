/**
 * Seed-task and event builders shared by the seeded preview runs.
 */
import type { Artifact, Review, RunEvent, Task, TaskStatus } from '../../src/core/types.ts'
import type { AgentTrace } from '../../src/core/agent-trace.ts'
import { REVIEWER_ID, iso } from './shared.ts'

export interface SeedTask {
  key: string
  title: string
  description: string
  roleId: string
  stage: string
  status: TaskStatus
  deps?: string[]
  skills: string[]
  criteria: string[]
  scopes: string[]
  attempts: number
  reviewRound: number
  artifact?: Artifact
  agentTrace?: AgentTrace
  reviews: Review[]
  latestReviewId?: string
  revisionFeedback?: string
  blockedReason?: string
  error?: string
  createdAt: string
  startedAt?: string
  finishedAt?: string
  updatedAt: string
  producesCode?: boolean
}

export function buildRunTasks(runId: string, seeds: SeedTask[], limits: { maxRevisionsPerTask: number }): Task[] {
  const tasks: Task[] = seeds.map(seed => ({
    id: runId + '-' + seed.key,
    runId,
    key: seed.key,
    title: seed.title,
    description: seed.description,
    roleId: seed.roleId,
    stage: seed.stage,
    status: seed.status,
    dependsOn: [],
    skillIds: seed.skills,
    acceptanceCriteria: seed.criteria,
    writeScopes: seed.scopes,
    review: {
      required: true,
      depth: 'strict',
      reviewerRoleId: REVIEWER_ID,
      skillIds: ['review-core', 'review-code'],
      maxRevisions: limits.maxRevisionsPerTask,
    },
    ...(seed.producesCode === true ? { producesCode: true } : {}),
    attempts: seed.attempts,
    reviewRound: seed.reviewRound,
    ...(seed.artifact !== undefined ? { artifact: seed.artifact } : {}),
    ...(seed.agentTrace !== undefined ? { agentTrace: seed.agentTrace } : {}),
    reviews: seed.reviews,
    ...(seed.latestReviewId !== undefined ? { latestReviewId: seed.latestReviewId } : {}),
    ...(seed.revisionFeedback !== undefined ? { revisionFeedback: seed.revisionFeedback } : {}),
    ...(seed.blockedReason !== undefined ? { blockedReason: seed.blockedReason } : {}),
    ...(seed.error !== undefined ? { error: seed.error } : {}),
    createdAt: seed.createdAt,
    ...(seed.startedAt !== undefined ? { startedAt: seed.startedAt } : {}),
    ...(seed.finishedAt !== undefined ? { finishedAt: seed.finishedAt } : {}),
    updatedAt: seed.updatedAt,
  }))
  const byKey = new Map<string, Task>()
  seeds.forEach((seed, index) => {
    const task = tasks[index]
    if (task !== undefined) byKey.set(seed.key, task)
  })
  seeds.forEach((seed, index) => {
    const task = tasks[index]
    if (task === undefined) return
    task.dependsOn = (seed.deps ?? []).map(key => byKey.get(key)?.id ?? key)
  })
  return tasks
}

export interface EventSeed {
  minutesAgo: number
  type: string
  message: string
  taskKey?: string
}

export interface BuildEventsInput {
  runId: string
  seeds: EventSeed[]
  now: number
  taskKeyToId: Map<string, string>
  baseSeq?: number
}

export function buildEvents(input: BuildEventsInput): { events: RunEvent[]; eventSeq: number } {
  const sorted = [...input.seeds].sort((a, b) => b.minutesAgo - a.minutesAgo)
  let seq = input.baseSeq ?? 0
  const events: RunEvent[] = sorted.map(seed => {
    seq += 1
    const taskId = seed.taskKey !== undefined ? input.taskKeyToId.get(seed.taskKey) : undefined
    return {
      seq,
      runId: input.runId,
      at: iso(input.now - seed.minutesAgo * 60_000),
      type: seed.type,
      message: seed.message,
      ...(taskId !== undefined ? { taskId } : {}),
    }
  })
  return { events, eventSeq: seq }
}
