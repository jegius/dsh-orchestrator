/** Host-side accumulation of per-task and whole-run model usage from child observers. */
import { mergeModelUsage } from '../core/model-usage.ts'
import type { ModelUsage } from '../core/model-usage.ts'
import type { Run, Task } from '../core/types.ts'
import { appendAgentTrace } from '../core/agent-trace.ts'
import type { AgentTraceEvent, AgentTraceMeta } from '../core/agent-trace.ts'

export interface UsageSink {
  record: (usage: ModelUsage) => void
  take: () => ModelUsage | undefined
}

/** Trace sink: every observed event is appended to the task's agent trace. */
export interface TraceSink {
  trace: (event: AgentTraceEvent) => void
}

export interface TaskUsageHandle {
  /** Author attempts for this task. */
  author: UsageSink & TraceSink
  /** One review phase (all retries/attempts) for this task. */
  review: () => UsageSink & TraceSink
}

export interface RunUsageHandle {
  forTask: (task: Task) => TaskUsageHandle
  /** Final delivery gate for this run (trace is appended to run.finalReviewTrace). */
  final: (roleId: string) => UsageSink & TraceSink
}

/**
 * Live usage is merged into the run object as events arrive so polling shows
 * token/step progress while the model is still working. Persistence happens on
 * the next task/review/block boundary (and is forced when a task blocks).
 */
export function createRunUsageHandle(run: Run): RunUsageHandle {
  const mergeRun = (usage: ModelUsage): void => { run.usage = mergeModelUsage(run.usage, usage) }
  return {
    forTask: (task: Task): TaskUsageHandle => {
      const mergeTask = (usage: ModelUsage): void => {
        task.usage = mergeModelUsage(task.usage, usage)
        mergeRun(usage)
      }
      const trace = (meta: AgentTraceMeta): ((event: AgentTraceEvent) => void) => (event: AgentTraceEvent): void => {
        task.agentTrace = appendAgentTrace(task.agentTrace, meta, event)
      }
      return {
        author: {
          record: mergeTask,
          take: () => task.usage,
          trace: event => { trace({ stage: 'author', roleId: task.roleId, attempt: task.attempts })(event) },
        },
        review: (): UsageSink & TraceSink => {
          let local: ModelUsage | undefined
          return {
            record: (usage: ModelUsage): void => {
              local = mergeModelUsage(local, usage)
              mergeTask(usage)
            },
            take: () => local,
            trace: event => { trace({ stage: 'review', roleId: task.review.reviewerRoleId, round: task.reviews.length + 1 })(event) },
          }
        },
      }
    },
    final: (roleId: string): UsageSink & TraceSink => {
      let local: ModelUsage | undefined
      return {
        record: (usage: ModelUsage): void => {
          local = mergeModelUsage(local, usage)
          mergeRun(usage)
        },
        take: () => local,
        trace: (event: AgentTraceEvent): void => {
          run.finalReviewTrace = appendAgentTrace(run.finalReviewTrace, { stage: 'review', roleId }, event)
        },
      }
    },
  }
}
