/** Host-side accumulation of per-task and whole-run model usage from child observers. */
import { mergeModelUsage } from '../core/model-usage.ts'
import type { ModelUsage } from '../core/model-usage.ts'
import type { Run, Task } from '../core/types.ts'

export interface UsageSink {
  record: (usage: ModelUsage) => void
  take: () => ModelUsage | undefined
}

export interface TaskUsageHandle {
  /** Author attempts for this task. */
  author: UsageSink
  /** One review phase (all retries/attempts) for this task. */
  review: () => UsageSink
}

export interface RunUsageHandle {
  forTask: (task: Task) => TaskUsageHandle
  /** Final delivery gate for this run. */
  final: () => UsageSink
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
      return {
        author: { record: mergeTask, take: () => task.usage },
        review: (): UsageSink => {
          let local: ModelUsage | undefined
          return {
            record: (usage: ModelUsage): void => {
              local = mergeModelUsage(local, usage)
              mergeTask(usage)
            },
            take: () => local,
          }
        },
      }
    },
    final: (): UsageSink => {
      let local: ModelUsage | undefined
      return {
        record: (usage: ModelUsage): void => {
          local = mergeModelUsage(local, usage)
          mergeRun(usage)
        },
        take: () => local,
      }
    },
  }
}
