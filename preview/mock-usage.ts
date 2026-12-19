/** Preview-only model usage: deterministic token/reasoning/step counters for simulated tasks and reviews. */
import { activitySample, addTokenSample, mergeModelUsage } from '../src/core/index.ts'
import type { ModelUsage, Review, Run, Task } from '../src/core/types.ts'

const EXPERT_MODEL = 'qwen-tailscale/Qwen3.8-Flash-Next-MLX-Serve-iQ-MLX-4.7bpw'
const REVIEW_MODEL = 'deepseek-account/deepseek-flash'
const FINAL_MODEL = 'deepseek-account/deepseek-flash'

function hash(text: string): number {
  let value = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.codePointAt(index) ?? 0
    value = Math.imul(value, 16777619)
  }
  return Math.abs(value)
}

function withActivity(base: ModelUsage, steps: number, toolCalls: number): ModelUsage {
  let usage = base
  for (let index = 0; index < steps; index += 1) usage = mergeModelUsage(usage, activitySample(false)) ?? usage
  for (let index = 0; index < toolCalls; index += 1) usage = mergeModelUsage(usage, activitySample(true)) ?? usage
  return usage
}

function authorUsage(task: Task, active: boolean): ModelUsage {
  const seed = hash(task.id + task.key)
  const reviews = task.reviews.length
  const input = 780 + (seed % 620) + reviews * 140
  const output = Math.round((150 + (seed % 130) + reviews * 45) * (active ? 0.45 : 1))
  const reasoning = Math.round((55 + (seed % 80) + reviews * 22) * (active ? 0.45 : 1))
  const base = addTokenSample(undefined, { inputTokens: input, outputTokens: output, reasoningTokens: reasoning, cacheReadTokens: 2600 + (seed % 1700), model: EXPERT_MODEL })
  return withActivity(base, 2 + reviews * 2 + (active ? 1 : 0), 1 + reviews)
}

function reviewUsage(review: Review, index: number): ModelUsage {
  const seed = hash(review.id + String(index))
  const base = addTokenSample(undefined, {
    inputTokens: 430 + (seed % 320),
    outputTokens: 85 + (seed % 90),
    reasoningTokens: 28 + (seed % 55),
    cacheReadTokens: 1100 + (seed % 900),
    model: review.reviewerModel ?? REVIEW_MODEL,
  })
  return withActivity(base, 1, 0)
}

function taskUsage(task: Task): ModelUsage | undefined {
  if (task.status === 'backlog' || task.status === 'ready') return undefined
  const active = task.status === 'in_progress' || task.status === 'in_review'
  let usage = authorUsage(task, active)
  task.reviews.forEach((review, index) => { usage = mergeModelUsage(usage, reviewUsage(review, index)) ?? usage })
  return usage
}

function finalUsage(run: Run): ModelUsage | undefined {
  if (run.finalReviewRecord === undefined) return undefined
  const seed = hash(run.id + 'final')
  const base = addTokenSample(undefined, {
    inputTokens: 720 + (seed % 360),
    outputTokens: 95 + (seed % 70),
    reasoningTokens: 35 + (seed % 50),
    cacheReadTokens: 1800 + (seed % 800),
    model: FINAL_MODEL,
  })
  return withActivity(base, 2, 0)
}

function same(a: ModelUsage | undefined, b: ModelUsage | undefined): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function attachTaskUsage(task: Task): boolean {
  let changed = false
  const next = taskUsage(task)
  if (!same(task.usage, next)) {
    if (next === undefined) delete task.usage
    else task.usage = next
    changed = true
  }
  for (let index = 0; index < task.reviews.length; index += 1) {
    const review = task.reviews[index]
    if (review === undefined) continue
    const nextReview = reviewUsage(review, index)
    if (!same(review.usage, nextReview)) {
      review.usage = nextReview
      changed = true
    }
  }
  return changed
}

function attachFinalUsage(run: Run): boolean {
  if (run.finalReviewRecord === undefined) return false
  const final = finalUsage(run)
  if (same(run.finalReviewRecord.usage, final)) return false
  if (final === undefined) delete run.finalReviewRecord.usage
  else run.finalReviewRecord.usage = final
  return true
}

function attachRunUsage(run: Run): boolean {
  let aggregate: ModelUsage | undefined
  for (const task of run.tasks) aggregate = mergeModelUsage(aggregate, task.usage)
  aggregate = mergeModelUsage(aggregate, run.finalReviewRecord?.usage)
  if (same(run.usage, aggregate)) return false
  if (aggregate === undefined) delete run.usage
  else run.usage = aggregate
  return true
}

/** Attach deterministic usage to tasks/reviews/final gate and aggregate run.usage; returns true when changed. */
export function attachMockUsage(run: Run): boolean {
  let changed = false
  for (const task of run.tasks) if (attachTaskUsage(task)) changed = true
  if (attachFinalUsage(run)) changed = true
  if (attachRunUsage(run)) changed = true
  return changed
}
