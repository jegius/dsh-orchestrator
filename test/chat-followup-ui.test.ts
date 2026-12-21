/** Chat follow-up UI: finished runs show revision follow-up mode; revision runs show running/done revision view. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ArtifactRevision, ChatSessionSummary, ChatTurn, OrchestratorState, Run } from '../src/core/types.ts'
import type { OrchestratorClient } from '../src/client/api.ts'
import { ChatTab } from '../src/client/ChatTab.tsx'
import { createTranslator } from '../src/client/strings.ts'
import { buildInitialState } from '../preview/mock-data.ts'

const STAMP = '2026-12-22T01:00:00.000Z'
const t = createTranslator('ru')
const base = buildInitialState(1797790000000)
const client = {} as OrchestratorClient
const noop = (): void => undefined

function baseRun(): Run {
  const run = base.runs[0]
  if (run === undefined) throw new Error('missing preview run')
  return run
}

function session(runId: string, id: string): ChatSessionSummary {
  return { id, title: 'Задача', createdAt: STAMP, updatedAt: STAMP, turnCount: 0, runId }
}

function render(state: OrchestratorState): string {
  return renderToStaticMarkup(createElement(ChatTab, {
    state, client, t, lang: 'ru', onSnapshot: noop, notify: noop, onOpenRun: noop, onOpenArtifact: noop, onOpenBoard: noop, onChatRunLinked: noop,
  }))
}

function sourceState(status: Run['status'], artifact: boolean): { state: OrchestratorState; source: Run } {
  const source: Run = { ...baseRun(), id: 'run-src-ui', status, request: 'Реши задачу', updatedAt: STAMP }
  if (artifact) source.artifact = { summary: 'Старое решение O(n^2)', content: '# Solution' }
  else delete source.artifact
  delete source.artifactRevisions
  const state: OrchestratorState = {
    ...base, runs: [source], activeRunId: source.id, chat: [], chatSessions: [session(source.id, 'chat-src-ui')], activeChatSessionId: 'chat-src-ui',
  }
  return { state, source }
}

function revisionRecord(source: Run, status: ArtifactRevision['status']): ArtifactRevision {
  return {
    id: 'rev-1', sourceRunId: source.id, revisionRunId: 'run-rev-ui', comments: [{ id: 'c-1', text: 'Оптимизируй решение', createdAt: STAMP }],
    createdAt: STAMP, status, planSource: 'heuristic', plannedRoleId: 'backend-dev', plannedSkillIds: ['testing'], planRationale: 'chat follow-up', taskTitle: 'Revise the solution',
  }
}

function revisionState(revisionStatus: 'running' | 'completed'): OrchestratorState {
  const { state, source } = sourceState('completed', true)
  source.artifactRevisions = [revisionRecord(source, revisionStatus)]
  const [firstTask] = source.tasks
  const revised: Run = {
    ...source, id: 'run-rev-ui', revisionOf: source.id, status: revisionStatus, request: source.request,
    tasks: firstTask !== undefined ? [{ ...firstTask, title: 'Revise the solution', status: revisionStatus === 'completed' ? 'done' : 'in_progress' }] : [],
  }
  delete revised.artifactRevisions
  if (revisionStatus === 'completed') revised.artifact = { summary: 'Новое решение O(n log n)', content: '# Revised' }
  else delete revised.artifact
  const turn: ChatTurn = { id: 'chat-rev-ui', roleId: 'teamlead', text: 'Оптимизируй решение', runId: revised.id, mode: 'live', createdAt: STAMP, kind: 'request' }
  return {
    ...state, runs: [source, revised], activeRunId: revised.id, chat: [turn],
    chatSessions: [session(source.id, 'chat-src-ui'), session(revised.id, 'chat-rev-ui')], activeChatSessionId: 'chat-rev-ui',
  }
}

await test('chat follow-up UI: a finished run offers "Start revision" instead of a passive comment', () => {
  const { state } = sourceState('completed', true)
  const html = render(state)
  assert.match(html, /Доработка тимлиду/)
  assert.match(html, /Запустить доработку/)
  assert.match(html, /Что доработать\? Сообщение перезапустит пайплайн…/)
  assert.match(html, /Запуск завершён — сообщение запустит доработку: тимлид спланирует работу/)
  assert.doesNotMatch(html, /Комментарий тимлиду/, 'no passive comment mode for a finished run')
  assert.match(html, /Готово — финальный гейт пройден/)
  assert.equal((html.match(/class="orch-chat-board-bar"/g) ?? []).length, 1)
})

await test('chat follow-up UI: an active run keeps the runtime-comment composer', () => {
  const { state } = sourceState('running', false)
  const html = render(state)
  assert.match(html, /Комментарий тимлиду/)
  assert.match(html, /Отправить комментарий/)
  assert.match(html, /Комментарий уйдёт тимлиду/)
  assert.doesNotMatch(html, /Запустить доработку/)
})

await test('chat follow-up UI: a running revision shows "revision in progress", the revision plan and the generating artifact state', () => {
  const html = render(revisionState('running'))
  assert.match(html, /Тимлид ведёт доработку…/)
  assert.match(html, /Доработка #1: /)
  assert.match(html, /Идёт генерация итогового артефакта доработки…/)
  assert.match(html, /Итоговый артефакт генерируется…/)
  assert.match(html, /Оптимизируй решение/)
})

await test('chat follow-up UI: a completed revision shows the revision result and opens its new artifact', () => {
  const html = render(revisionState('completed'))
  assert.match(html, /Готово — доработка прошла финальный гейт./)
  assert.match(html, /Новое решение O\(n log n\)/)
  assert.match(html, /Итоговый артефакт \(доработка 1\)/)
  assert.match(html, /Доработка #1: /)
  assert.doesNotMatch(html, /Готово — финальный гейт пройден./)
})
