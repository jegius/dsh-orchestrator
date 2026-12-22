/** Final-gate prompt scope/time budget: read-only delivery review, no oracle/fuzz re-implementation, bounded time. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { finalGateBoundaryLines } from '../src/core/competencies.ts'
import { buildFinalReviewPrompt } from '../src/core/prompts.ts'
import { codingRun } from './pr-test-helpers.ts'

await test('final-gate prompt forbids oracle/fuzz/scratch re-verification and asks for a time-bounded read-only review', () => {
  const lines = finalGateBoundaryLines().join('\n')
  assert.match(lines, /Final-gate scope & time budget/)
  assert.match(lines, /read-only delivery review, not a re-implementation/)
  assert.match(lines, /Do NOT write oracle\/probe\/fuzz\/scratch scripts or files/)
  assert.match(lines, /do NOT run randomised\/brute-force differential suites/)
  assert.match(lines, /return the verdict within a few minutes/)
  assert.match(lines, /Do NOT run performance\/benchmark\/stress probes or commands that take more than ~10-15 seconds/)
  assert.match(lines, /do not wait for it — use the evidence already collected and return the verdict/)
  const run = codingRun('/tmp/final-gate-scope')
  run.finalReview.required = true
  const prompt = buildFinalReviewPrompt({ run, role: { id: 'teamlead', title: 'Team Lead', systemPrompt: 'Lead', skillIds: [], reviewSkillIds: [], readOnly: false, writeScopes: [], domainScope: [] } as never, skills: [] })
  assert.match(prompt, /Final-gate scope & time budget/)
  assert.match(prompt, /Do NOT write oracle\/probe\/fuzz\/scratch/)
})
