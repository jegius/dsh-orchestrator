/** Reviewer-follow-up deferral for task reviews: park the task in backlog waiting for its new dependency tasks. */
import { buildRevisionFeedback } from './review.ts'
import type { GateDecision, Review, Run, Task } from './types.ts'

/** Apply the deferred-review state and return the gate decision, or undefined when normal review semantics apply. */
export interface DeferTaskInput {
  run: Run
  task: Task
  review: Review
  followUpDependencies: readonly string[] | undefined
  decision: GateDecision
  revisionsUsed: number
}


function downstreamIds(run: Run, sourceId: string): Set<string> {
  const out = new Set<string>()
  let grew = true
  while (grew) {
    grew = false
    for (const candidate of run.tasks) {
      if (candidate.id === sourceId || out.has(candidate.id)) continue
      if (candidate.dependsOn.some(dep => dep === sourceId || out.has(dep))) { out.add(candidate.id); grew = true }
    }
  }
  return out
}

export function deferTaskForFollowUps(input: DeferTaskInput): GateDecision | undefined {
  const { run, task, review, followUpDependencies, decision, revisionsUsed } = input
  const requested = [...new Set(followUpDependencies ?? [])]
  if (requested.length === 0 || review.verdict === 'reject') return undefined
  const downstream = downstreamIds(run, task.id)
  const ids = requested.filter(id => !downstream.has(id) && id !== task.id)
  if (ids.length === 0) return undefined
  const keys = ids.map(id => run.tasks.find(candidate => candidate.id === id)?.key ?? id)
  task.dependsOn = [...new Set([...task.dependsOn, ...ids])]
  task.status = 'backlog'
  task.revisionsUsed = revisionsUsed
  task.finishedAt = undefined
  task.blockedReason = undefined
  task.error = undefined
  task.revisionFeedback = buildRevisionFeedback(review, task) + '\n\nReviewer-requested follow-up dependency task(s): ' + keys.join(', ') + '. They run first; this task resumes automatically after they are done and must incorporate their results.'
  run.counters.tasksTotal = run.tasks.length
  run.counters.tasksDone = run.tasks.filter(candidate => candidate.status === 'done').length
  return {
    outcome: 'revise',
    reasons: [...decision.reasons, 'deferred: waiting for reviewer follow-up dependency task(s) ' + keys.join(', ')],
    blockingFindingIds: decision.blockingFindingIds,
    nextStatus: 'backlog',
    budgetExhausted: false,
    deferred: true,
    deferredKeys: keys,
  }
}
