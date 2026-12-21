/** Agent reasoning UI: grouping, section SSR and modal SSR. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { AgentTrace, AgentTraceEntry } from '../src/core/agent-trace.ts'
import type { Task } from '../src/core/types.ts'
import { taskHasTrace, traceEntryCount, traceGroups } from '../src/client/agent-trace-model.ts'
import { agentTraceCopy } from '../src/client/agent-trace-strings.ts'
import { AgentTraceModal } from '../src/client/AgentTraceModal.tsx'
import { TaskTraceSection } from '../src/client/TaskTraceSection.tsx'

const STAMP = '2026-12-20T00:00:00.000Z'
const copy = agentTraceCopy('ru')

function entry(overrides: Partial<AgentTraceEntry> & { id: string; kind: AgentTraceEntry['kind']; stage: AgentTraceEntry['stage']; roleId: string }): AgentTraceEntry {
  return { at: STAMP, ...overrides }
}

function trace(): AgentTrace {
  return {
    entries: [
      entry({ id: 'a1', kind: 'reasoning', stage: 'author', roleId: 'backend-dev', attempt: 1, model: 'deepseek-account/deepseek-flash', step: 1, text: 'Let me inspect the report aggregation.' }),
      entry({ id: 'a2', kind: 'tool_call', stage: 'author', roleId: 'backend-dev', attempt: 1, model: 'deepseek-account/deepseek-flash', step: 1, toolName: 'run_code', toolCallId: 'c1', arguments: '{"command":"rg -n getMonth report.ts"}' }),
      entry({ id: 'a3', kind: 'tool_result', stage: 'author', roleId: 'backend-dev', attempt: 1, model: 'deepseek-account/deepseek-flash', step: 1, toolName: 'run_code', toolCallId: 'c1', ok: true, text: 'report.ts:54 getMonth()' }),
      entry({ id: 'a4', kind: 'message', stage: 'author', roleId: 'backend-dev', attempt: 2, model: 'qwen-tailscale/qwen', step: 2, text: 'Root cause found.' }),
      entry({ id: 'a5', kind: 'reasoning', stage: 'author', roleId: 'backend-dev', attempt: 2, model: 'qwen-tailscale/qwen', incomplete: true, text: 'Partial second attempt.' }),
      entry({ id: 'r1', kind: 'reasoning', stage: 'review', roleId: 'reviewer', round: 1, model: 'deepseek-account/deepseek-flash', step: 1, text: 'I will verify the line reference.' }),
      entry({ id: 'r2', kind: 'tool_result', stage: 'review', roleId: 'reviewer', round: 1, toolName: 'bash', ok: false, text: 'boom' }),
    ],
  }
}

function task(agentTrace?: AgentTrace): Task {
  return {
    id: 't1', runId: 'run-trace', key: 'root-cause', title: 'Root cause: local-time bucket keys', description: '', roleId: 'backend-dev', stage: 'root-cause', status: 'done', dependsOn: [],
    skillIds: [], acceptanceCriteria: [], writeScopes: [], review: { required: true, depth: 'strict', reviewerRoleId: 'reviewer', skillIds: [] },
    attempts: 2, reviewRound: 1, reviews: [], createdAt: STAMP, updatedAt: STAMP, ...(agentTrace !== undefined ? { agentTrace } : {}),
  }
}

await test('traceGroups: groups by stage/role/attempt/round in first-seen order with counts and models', () => {
  const groups = traceGroups(trace().entries)
  assert.deepEqual(groups.map(group => group.key), ['author:backend-dev:a1', 'author:backend-dev:a2', 'review:reviewer:r1'])
  assert.equal(groups[0]?.attempt, 1)
  assert.equal(groups[0]?.reasoningCount, 1)
  assert.equal(groups[0]?.toolCount, 2)
  assert.deepEqual(groups[0]?.models, ['deepseek-account/deepseek-flash'])
  assert.equal(groups[1]?.attempt, 2)
  assert.equal(groups[1]?.incompleteCount, 1)
  assert.equal(groups[2]?.round, 1)
  assert.equal(groups[2]?.toolCount, 1)
  assert.deepEqual(traceGroups([]), [])
  assert.equal(traceEntryCount(undefined), 0)
  assert.equal(traceEntryCount(trace()), 7)
  assert.equal(taskHasTrace(task(trace())), true)
  assert.equal(taskHasTrace(task()), false)
})

await test('TaskTraceSection SSR: empty hint without a button; with a trace shows count + open button', () => {
  const noop = (): void => undefined
  const empty = renderToStaticMarkup(createElement(TaskTraceSection, { trace: undefined, copy, onOpen: noop }))
  assert.match(empty, /Рассуждения агентов/)
  assert.match(empty, /Пока нет записей/)
  assert.doesNotMatch(empty, /Открыть рассуждения/)
  const filled = renderToStaticMarkup(createElement(TaskTraceSection, { trace: trace(), copy, onOpen: noop }))
  assert.match(filled, /Открыть рассуждения/)
  assert.match(filled, /orch-count-pill">7/)
  assert.doesNotMatch(filled, /Пока нет записей/)
})

await test('AgentTraceModal SSR: shows author reasoning, tool calls/results, message and reviewer group with actions', () => {
  const noop = (): void => undefined
  const html = renderToStaticMarkup(createElement(AgentTraceModal, { task: task(trace()), trace: trace(), copy, onClose: noop }))
  assert.match(html, /role="dialog"/)
  assert.match(html, /aria-modal="true"/)
  assert.match(html, /Задача root-cause: Root cause: local-time bucket keys/)
  assert.match(html, /Рассуждение/)
  assert.match(html, /Let me inspect the report aggregation\./)
  assert.match(html, /Вызов инструмента: run_code/)
  assert.match(html, /Аргументы/)
  assert.match(html, /rg -n getMonth report\.ts/)
  assert.match(html, /Результат: run_code/)
  assert.match(html, /orch-code-idea/)
  assert.match(html, /orch-tok-fn">getMonth</)
  assert.match(html, /orch-tok-num">54</)
  assert.match(html, /Автор/)
  assert.match(html, /Ревьюер/)
  assert.match(html, /попытка 2/)
  assert.match(html, /раунд 1/)
  assert.match(html, /aria-current="true"/)
  const activeIndex = html.indexOf('aria-current="true"')
  const active = html.slice(activeIndex, activeIndex + 520)
  assert.match(active, /Автор/)
  assert.doesNotMatch(active, /Ревьюер/)
  assert.doesNotMatch(html, /I will verify the line reference\./, 'only the selected group is rendered')
})

await test('AgentTraceModal SSR: renders message, incomplete attempt, tool error and a selected reviewer group', () => {
  const noop = (): void => undefined
  const authorTrace: AgentTrace = {
    entries: [
      entry({ id: 'a1', kind: 'reasoning', stage: 'author', roleId: 'backend-dev', attempt: 1, incomplete: true, text: 'Partial thoughts.' }),
      entry({ id: 'a2', kind: 'message', stage: 'author', roleId: 'backend-dev', attempt: 1, text: 'Root cause found.' }),
      entry({ id: 'a3', kind: 'tool_result', stage: 'author', roleId: 'backend-dev', attempt: 1, toolName: 'bash', ok: false, text: 'boom' }),
    ],
  }
  const authorHtml = renderToStaticMarkup(createElement(AgentTraceModal, { task: task(authorTrace), trace: authorTrace, copy, onClose: noop }))
  assert.match(authorHtml, /Сообщение агента/)
  assert.match(authorHtml, /Root cause found\./)
  assert.match(authorHtml, /незавершённая попытка/)
  assert.match(authorHtml, /Результат: bash/)
  assert.match(authorHtml, /ошибка/)
  assert.match(authorHtml, /data-ok="false"/)
  const reviewTrace: AgentTrace = { entries: [entry({ id: 'r1', kind: 'reasoning', stage: 'review', roleId: 'reviewer', round: 1, text: 'I will verify the line reference.' })] }
  const reviewHtml = renderToStaticMarkup(createElement(AgentTraceModal, { task: task(reviewTrace), trace: reviewTrace, copy, onClose: noop }))
  assert.match(reviewHtml, /Ревьюер · reviewer/)
  assert.match(reviewHtml, /I will verify the line reference\./)
  assert.match(reviewHtml, /раунд 1/)
})

await test('AgentTraceModal SSR: empty trace shows hint; truncated trace shows the truncation note', () => {
  const noop = (): void => undefined
  const empty = renderToStaticMarkup(createElement(AgentTraceModal, { task: task(), trace: undefined, copy, onClose: noop }))
  assert.match(empty, /Записей о рассуждениях пока нет\./)
  assert.match(empty, /Трасса пишется в live-режиме/)
  const truncatedTrace: AgentTrace = { ...trace(), truncated: true }
  const truncated = renderToStaticMarkup(createElement(AgentTraceModal, { task: task(truncatedTrace), trace: truncatedTrace, copy, onClose: noop }))
  assert.match(truncated, /Трасса усечена/)
  const noReasoning: AgentTrace = { entries: [entry({ id: 'm1', kind: 'message', stage: 'author', roleId: 'backend-dev', attempt: 1, text: 'answer only' })] }
  const noReasoningHtml = renderToStaticMarkup(createElement(AgentTraceModal, { task: task(noReasoning), trace: noReasoning, copy, onClose: noop }))
  assert.match(noReasoningHtml, /Провайдер не вернул текстовые рассуждения/)
  assert.match(noReasoningHtml, /answer only/)
})
