/** Board artifacts: entry derivation (final + task artifacts) and SSR of the artifacts browser modal. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Artifact, Run, Task } from '../src/core/types.ts'
import { boardArtifactCount, boardArtifactEntries } from '../src/client/board-artifacts-model.ts'
import { BoardArtifactsModal } from '../src/client/BoardArtifactsModal.tsx'
import { taskCardView } from '../src/client/board-task-model.ts'
import { createTranslator } from '../src/client/strings.ts'
import { buildInitialState } from '../preview/mock-data.ts'

const STAMP = '2026-12-20T00:00:00.000Z'
const t = createTranslator('ru')
const state = buildInitialState(1797790000000)

function artifact(summary: string, content: string, files: string[] = []): Artifact {
  return {
    summary,
    content,
    ...(files.length > 0 ? { files } : {}),
    evidence: [{ kind: 'file', label: 'diff.patch', value: 'tests/board.test.ts', passed: true }],
  }
}

function task(id: string, overrides: Partial<Task> = {}): Task {
  return {
    id, runId: 'run-art', key: 'task-' + id, title: 'Задача ' + id, description: '', roleId: 'backend-dev', stage: 'implementation', status: 'done', dependsOn: [],
    skillIds: [], acceptanceCriteria: ['c1'], writeScopes: [], review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: [] },
    attempts: 1, reviewRound: 1, reviews: [], createdAt: STAMP, updatedAt: STAMP, ...overrides,
  }
}

function run(overrides: Partial<Run> = {}): Run {
  return {
    id: 'run-art', request: 'Сделай отчёт', mode: 'live', demo: false, status: 'completed', playbookId: 'coding',
    routing: { source: 'user', playbookId: 'coding', roleIds: ['backend-dev', 'reviewer'], skillIds: [], reviewDepth: 'strict' },
    tasks: [task('t1', { artifact: artifact('Итог задачи 1', '# Задача 1\n\nПолный текст задачи 1') })],
    finalReview: { required: true, reviewerRoleId: 'teamlead', skillIds: [], maxRevisions: 1 },
    artifact: artifact('Итог запуска', '# Итог\n\nСводный текст запуска', ['README.md']),
    counters: { revisions: 0, tasksTotal: 2, tasksDone: 1 },
    limits: { maxRevisionsPerTask: 2, maxRevisionsPerRun: 12, maxTasksPerRun: 40, reviewerTimeoutMs: 360_000, taskTimeoutMs: 900_000 },
    createdAt: STAMP, updatedAt: STAMP, revision: 1, eventSeq: 0, events: [], ...overrides,
  }
}

await test('boardArtifactEntries: final artifact first, then tasks with artifacts in plan order; count matches', () => {
  const target = run({
    tasks: [
      task('t1', { artifact: artifact('Итог 1', 'content-1') }),
      task('t2', { status: 'blocked' }),
      task('t3', { artifact: artifact('Итог 3', 'content-3', ['src/a.ts', 'src/b.ts']), status: 'changes_requested' }),
    ],
  })
  const entries = boardArtifactEntries(target)
  assert.deepEqual(entries.map(entry => entry.key), ['final', 'task-t1', 'task-t3'])
  assert.equal(entries[0]?.kind, 'final')
  assert.equal(entries[0]?.taskId, undefined)
  assert.equal(entries[0]?.summary, 'Итог запуска')
  assert.equal(entries[1]?.kind, 'task')
  assert.equal(entries[1]?.taskId, 't1')
  assert.equal(entries[1]?.taskKey, 'task-t1')
  assert.equal(entries[1]?.title, 'Задача t1')
  assert.equal(entries[2]?.taskId, 't3')
  assert.deepEqual(entries[2]?.artifact.files, ['src/a.ts', 'src/b.ts'])
  assert.equal(boardArtifactCount(target), 3)
})

await test('boardArtifactEntries: works with tasks-only, final-only and no artifacts', () => {
  const withoutFinal = run()
  delete withoutFinal.artifact
  const tasksOnly = boardArtifactEntries(withoutFinal)
  assert.deepEqual(tasksOnly.map(entry => entry.key), ['task-t1'])
  assert.equal(boardArtifactCount(withoutFinal), 1)
  const finalOnly = boardArtifactEntries(run({ tasks: [task('t1')] }))
  assert.deepEqual(finalOnly.map(entry => entry.key), ['final'])
  assert.equal(boardArtifactCount(run({ tasks: [task('t1')] })), 1)
  const none = run({ tasks: [task('t1'), task('t2', { status: 'blocked' })] })
  delete none.artifact
  assert.deepEqual(boardArtifactEntries(none), [])
  assert.equal(boardArtifactCount(none), 0)
})

await test('taskCardView: exposes the artifact chip only for tasks with an artifact', () => {
  const withArtifact = taskCardView({ state, run: run(), task: task('t1', { artifact: artifact('Итог', 'x') }), t })
  const withoutArtifact = taskCardView({ state, run: run(), task: task('t2', { status: 'blocked' }), t })
  assert.equal(withArtifact.artifactChip, 'артефакт')
  assert.equal(withoutArtifact.artifactChip, undefined)
})

await test('BoardArtifactsModal SSR: lists final + task artifacts, shows selected task content and actions', () => {
  const target = run({
    tasks: [
      task('t1', { artifact: artifact('Итог задачи 1', '# Задача 1\n\nПолный текст задачи 1') }),
      task('t2', { artifact: artifact('Итог задачи 2', '# Задача 2\n\nПолный текст задачи 2', ['src/b.ts']) }),
    ],
  })
  const entries = boardArtifactEntries(target)
  const taskEntry = entries.find(entry => entry.key === 'task-t2')
  assert.ok(taskEntry)
  const noop = (): void => undefined
  const html = renderToStaticMarkup(createElement(BoardArtifactsModal, {
    run: target, entries, selectedKey: taskEntry.key, selected: taskEntry, t, lang: 'ru',
    onSelect: noop, onClose: noop, onOpenFinal: noop, onOpenTask: noop,
  }))
  assert.match(html, /Артефакты запуска/)
  assert.match(html, /Итоговый артефакт/)
  assert.match(html, /Задача t2/)
  assert.match(html, /Открыть задачу/)
  assert.match(html, /Содержимое артефакта/)
  assert.match(html, /Полный текст задачи 2/)
  assert.match(html, /src\/b\.ts/)
  assert.match(html, /role="dialog"/)
  assert.match(html, /aria-modal="true"/)
  assert.match(html, /aria-current="true"/)
})

await test('BoardArtifactsModal SSR: final entry offers the full viewer and task entry can open the task; empty list shows a hint', () => {
  const target = run()
  const entries = boardArtifactEntries(target)
  const finalEntry = entries[0]
  assert.ok(finalEntry)
  const noop = (): void => undefined
  const finalHtml = renderToStaticMarkup(createElement(BoardArtifactsModal, {
    run: target, entries, selectedKey: finalEntry.key, selected: finalEntry, t, lang: 'ru',
    onSelect: noop, onClose: noop, onOpenFinal: noop, onOpenTask: noop,
  }))
  assert.match(finalHtml, /Открыть итоговый артефакт/)
  assert.match(finalHtml, /Сводный текст запуска/)
  assert.match(finalHtml, /Полный просмотрщик/)
  assert.doesNotMatch(finalHtml, /Открыть задачу/)
  const emptyHtml = renderToStaticMarkup(createElement(BoardArtifactsModal, {
    run: target, entries: [], selectedKey: null, selected: undefined, t, lang: 'ru',
    onSelect: noop, onClose: noop, onOpenFinal: noop, onOpenTask: noop,
  }))
  assert.match(emptyHtml, /У запуска пока нет артефактов/)
})
