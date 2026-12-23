/** Task activity: historical failures/stalls are marked resolved after a later pass; scratch hint in prompts. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildExpertPrompt } from '../src/core/prompts.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import type { RoleConfig, RunEvent } from '../src/core/types.ts'
import { TaskEventsSection } from '../src/client/TaskEventsSection.tsx'
import { createTranslator } from '../src/client/strings.ts'
import { eventRows } from '../src/client/task-detail-model.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

const t = createTranslator('ru')

function roleOf(id: string): RoleConfig {
  const found = BUILTIN_ROLES.find(role => role.id === id)
  if (found === undefined) throw new Error('missing role ' + id)
  return found
}

function event(seq: number, type: string, message: string): RunEvent {
  return { seq, runId: 'run-x', at: '2026-12-21T19:00:00.000Z', type, message }
}

const EVENTS: RunEvent[] = [
  event(1, 'task.blocked', 'Execution failed: role boundary violation: backend-dev modified "/tmp/oracle2060.js"'),
  event(4, 'task.retry', 'Manual retry of impl-backend (previous status: blocked)'),
  event(5, 'task.stalled', 'Agent stalled: no activity for 180s'),
  event(8, 'task.reviewed', 'Review pass: ok'),
  event(9, 'task.blocked', 'Task blocked: current unresolved issue'),
]

await test('eventRows: while the task has not passed, blocked/stalled events stay danger and are not resolved', () => {
  const active = eventRows(EVENTS, 'ru', false)
  assert.equal(active[0]?.type, 'task.blocked')
  assert.equal(active[0]?.tone, 'danger')
  assert.equal(active[0]?.resolved, undefined)
  assert.equal(active[2]?.tone, 'danger', 'unresolved stall is still an error')
  assert.equal(active[2]?.resolved, undefined)
})

await test('eventRows: after a pass, historical blocked/stalled events are resolved and neutral; other events stay untouched', () => {
  const passed = eventRows(EVENTS, 'ru', true)
  assert.equal(passed[0]?.resolved, true)
  assert.equal(passed[0]?.tone, 'neutral', 'historical block is not shown as a current danger after pass')
  assert.equal(passed[2]?.resolved, true)
  assert.equal(passed[3]?.resolved, undefined, 'review pass is not a failure')
  assert.equal(passed[4]?.resolved, true, 'last block before a later pass is resolved too')
  assert.equal(passed[4]?.tone, 'neutral')
})

await test('TaskEventsSection SSR: resolved history gets a neutral badge and summary; unresolved blocks remain danger', () => {
  const resolved = renderToStaticMarkup(createElement(TaskEventsSection, { events: eventRows(EVENTS, 'ru', true), t }))
  assert.match(resolved, /Ранее в задаче были ошибки\/блокировки: 3/)
  assert.match(resolved, /data-resolved="true"/)
  assert.match(resolved, /устранено/)
  assert.match(resolved, /data-tone="neutral"/)
  assert.doesNotMatch(resolved, /orch-event" data-tone="danger"/)
  const active = renderToStaticMarkup(createElement(TaskEventsSection, { events: eventRows(EVENTS, 'ru', false), t }))
  assert.doesNotMatch(active, /Ранее в задаче были ошибки/)
  assert.match(active, /data-tone="danger"/)
})

await test('prompts: implementation/testing experts are told /tmp scratch is allowed; design-only stages stay read-only/scoped-docs', () => {
  const run = codingRun('/tmp')
  const impl = buildExpertPrompt({ run, task: taskOf(run, 'impl-backend'), role: roleOf('backend-dev'), skills: [] })
  assert.match(impl, /Scratch files: for implementation\/fix\/testing\/regression\/reproduce stages, \/tmp \(and the OS temp dir\) is allowed/)
  assert.match(impl, /never write scratch anywhere else/)
  const tests = buildExpertPrompt({ run, task: taskOf(run, 'tests'), role: roleOf('tester'), skills: [] })
  assert.match(tests, /\/tmp \(and the OS temp dir\) is allowed/)
  const arch = buildExpertPrompt({ run, task: taskOf(run, 'architecture'), role: roleOf('solution-architect'), skills: [] })
  assert.match(arch, /Design-only stages stay read-only\/scoped-docs: no code execution or \/tmp scratch scripts\/oracles; at planning a temporary cp of an allowed doc to \/tmp \(backup\) is allowed/)
  assert.match(arch, /mutating git are blocked/)
})
