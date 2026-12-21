/** Board archive and run picker labels: cancelled tasks stay visible/inspectable and closed runs are identifiable. */
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test } from 'node:test'
import type { OrchestratorState, Run, Task } from '../src/core/types.ts'
import { BoardArchive } from '../src/client/BoardArchive.tsx'
import { archivedTaskCards, boardColumns } from '../src/client/board-columns.ts'
import { runPickerLabel } from '../src/client/model/board.ts'
import { createTranslator } from '../src/client/strings.ts'
import { buildInitialState } from '../preview/mock-data.ts'

const NOW = 1797790000000
const t = createTranslator('ru')

function fixture(): { state: OrchestratorState; base: Run; task: Task; done: Task } {
  const state = buildInitialState(NOW)
  const base = state.runs[0]
  assert.ok(base)
  const task = base.tasks[0]
  assert.ok(task)
  const done = { ...task, id: 'task-done', key: 'done', title: 'Done task', status: 'done' as const }
  return { state, base, task, done }
}

function cancelledRun(base: Run, tasks: Task[]): Run {
  return { ...base, status: 'cancelled', tasks }
}

await test('archivedTaskCards/boardColumns: cancelled tasks leave the six columns but remain archived, not lost', () => {
  const { state, base, task, done } = fixture()
  const cancelled = { ...task, id: 'task-cancelled', key: 'frontend', title: 'Implement the frontend SPA', status: 'cancelled' as const }
  const allCancelled = cancelledRun(base, [cancelled])
  assert.equal(archivedTaskCards(state, allCancelled, t).length, 1)
  assert.equal(archivedTaskCards(state, allCancelled, t)[0]?.title, 'Implement the frontend SPA')
  assert.equal(boardColumns(state, allCancelled, t).every(column => column.tasks.length === 0), true, 'cancelled tasks are not in board columns')

  const mixed = cancelledRun(base, [cancelled, done])
  const columns = boardColumns(state, mixed, t)
  assert.equal(columns.find(column => column.id === 'done')?.tasks.length, 1, 'done task stays in the done column')
  assert.equal(archivedTaskCards(state, mixed, t).length, 1, 'cancelled task stays in the archive')
})

await test('BoardArchive SSR: cancelled run shows an explanatory note, archive title and selectable task card', () => {
  const { state, base, task } = fixture()
  const cancelled = { ...task, id: 'task-cancelled', key: 'frontend', title: 'Implement the frontend SPA', status: 'cancelled' as const }
  const run = cancelledRun(base, [cancelled])
  const cards = archivedTaskCards(state, run, t)
  const html = renderToStaticMarkup(createElement(BoardArchive, { cards, allCancelled: true, selectedTaskId: null, onSelectTask: () => undefined, t }))
  assert.match(html, /aria-label="Архив отменённых задач"/)
  assert.match(html, /Все задачи этого запуска отменены/)
  assert.match(html, /Отменённые задачи \(1\)/)
  assert.match(html, /Implement the frontend SPA/)
  assert.match(html, /orch-card/)
  assert.match(html, /отменена/i)
  const none = renderToStaticMarkup(createElement(BoardArchive, { cards: [], allCancelled: false, selectedTaskId: null, onSelectTask: () => undefined, t }))
  assert.equal(none, '')
})

await test('BoardArchive SSR: a mixed run shows the archive without the all-cancelled note', () => {
  const { state, base, task, done } = fixture()
  const cancelled = { ...task, id: 'task-cancelled', key: 'frontend', title: 'Implement the frontend SPA', status: 'cancelled' as const }
  const run = cancelledRun(base, [cancelled, done])
  const html = renderToStaticMarkup(createElement(BoardArchive, { cards: archivedTaskCards(state, run, t), allCancelled: false, selectedTaskId: null, onSelectTask: () => undefined, t }))
  assert.match(html, /Отменённые задачи \(1\)/)
  assert.doesNotMatch(html, /Все задачи этого запуска отменены/)
})

await test('runPickerLabel: shows done/total and a status mark so closed and cancelled runs are recognizable', () => {
  const { base, task, done } = fixture()
  const completed = { ...base, request: 'Short task', status: 'completed' as const, tasks: [done, { ...done, id: 'd2', key: 'd2' }] }
  assert.equal(runPickerLabel(completed), 'Short task · 2/2 ✓')
  const cancelled = cancelledRun(base, [{ ...task, status: 'cancelled' }])
  assert.match(runPickerLabel(cancelled), / · 0\/1 ⊘$/)
  const runningTasks: Task[] = [done, { ...task, id: 't2', key: 't2', status: 'in_progress' }, { ...task, id: 't3', key: 't3', status: 'backlog' }]
  const running: Run = { ...base, request: 'Running task', status: 'running', tasks: runningTasks }
  assert.equal(runPickerLabel(running), 'Running task · 1/3 …')
  const failedTasks: Task[] = [{ ...task, id: 't4', key: 't4', status: 'failed' }]
  const failed: Run = { ...base, request: 'Failed task', status: 'failed', tasks: failedTasks }
  assert.equal(runPickerLabel(failed), 'Failed task · 0/1 ✕')
  const long = runPickerLabel({ ...base, request: 'x'.repeat(80), status: 'needs_human' as const, tasks: [] })
  assert.equal(long, 'x'.repeat(39) + '… · 0/0 !')
})
