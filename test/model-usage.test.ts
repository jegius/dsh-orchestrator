/** Per-task model usage accounting (tokens, reasoning, steps, tool calls). */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  activitySample,
  addTokenSample,
  emptyModelUsage,
  hasModelUsage,
  mergeModelUsage,
  tokenSampleFromRaw,
} from '../src/core/index.ts'

await test('tokenSampleFromRaw: normalizes provider usage and rejects malformed records', () => {
  const sample = tokenSampleFromRaw({ inputTokens: 120, outputTokens: 40, reasoningTokens: 25, cacheReadTokens: 80, totalTokens: 240 }, 'qwen/Q')
  assert.deepEqual(sample, { inputTokens: 120, outputTokens: 40, reasoningTokens: 25, cacheReadTokens: 80, totalTokens: 240, model: 'qwen/Q' })
  assert.equal(tokenSampleFromRaw(undefined), undefined)
  assert.equal(tokenSampleFromRaw({ inputTokens: -1, outputTokens: 2 }), undefined)
  assert.equal(tokenSampleFromRaw({ inputTokens: 1, outputTokens: '2' }), undefined)
  assert.equal(tokenSampleFromRaw({ inputTokens: 1, outputTokens: 2, reasoningTokens: -3 })?.reasoningTokens, undefined)
})

await test('addTokenSample: sums tokens, total, requests, models; tracks reasoning coverage and cache buckets', () => {
  const first = addTokenSample(undefined, { inputTokens: 100, outputTokens: 30, reasoningTokens: 12, cacheReadTokens: 40, model: 'qwen/Q' })
  assert.equal(first.inputTokens, 100)
  assert.equal(first.outputTokens, 30)
  assert.equal(first.totalTokens, 100 + 40 + 30, 'derived total includes cache tokens')
  assert.equal(first.requests, 1)
  assert.equal(first.reasoningTokens, 12)
  assert.equal(first.reasoningRequests, 1)
  assert.deepEqual(first.models, ['qwen/Q'])
  const second = addTokenSample(first, { inputTokens: 200, outputTokens: 50, cacheReadTokens: 10, model: 'deepseek/D' })
  assert.equal(second.inputTokens, 300)
  assert.equal(second.outputTokens, 80)
  assert.equal(second.totalTokens, 70 + 300 + 50 + 10)
  assert.equal(second.requests, 2)
  assert.equal(second.reasoningTokens, 12, 'reasoning stays a sum of reported samples')
  assert.equal(second.reasoningRequests, 1, 'coverage records how many requests reported reasoning')
  assert.equal(second.cacheReadTokens, 50)
  assert.deepEqual(second.models, ['qwen/Q', 'deepseek/D'])
  const third = addTokenSample(second, { inputTokens: 10, outputTokens: 5, reasoningTokens: 3, totalTokens: 18, model: 'qwen/Q' })
  assert.equal(third.totalTokens, 70 + 300 + 50 + 10 + 18)
  assert.equal(third.reasoningTokens, 15)
  assert.equal(third.reasoningRequests, 2)
  assert.deepEqual(third.models, ['qwen/Q', 'deepseek/D'], 'models are deduplicated')
})

await test('activitySample + mergeModelUsage: steps/tool calls merge into task and run totals', () => {
  const task = addTokenSample(undefined, { inputTokens: 50, outputTokens: 20, reasoningTokens: 8, model: 'qwen/Q' })
  const withActivity = mergeModelUsage(task, mergeModelUsage(activitySample(false), activitySample(true)))
  assert.ok(withActivity)
  assert.equal(withActivity.steps, 1)
  assert.equal(withActivity.toolCalls, 1)
  assert.equal(withActivity.requests, 1)
  assert.equal(withActivity.totalTokens, 70)
  const review = addTokenSample(undefined, { inputTokens: 30, outputTokens: 10, reasoningTokens: 4, model: 'deepseek/D' })
  const run = mergeModelUsage(withActivity, review)
  assert.ok(run)
  assert.equal(run.inputTokens, 80)
  assert.equal(run.outputTokens, 30)
  assert.equal(run.requests, 2)
  assert.equal(run.reasoningTokens, 12)
  assert.equal(run.reasoningRequests, 2)
  assert.deepEqual(run.models, ['qwen/Q', 'deepseek/D'])
  assert.equal(mergeModelUsage(undefined, undefined), undefined)
  assert.deepEqual(mergeModelUsage(undefined, review), review)
  assert.equal(hasModelUsage(emptyModelUsage()), false)
  assert.equal(hasModelUsage(activitySample(true)), true)
  assert.equal(hasModelUsage(run), true)
})
