/** ask_lead UI: lead question card, waiting/answered states, composer answer mode, board link and chat selectors. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ChatTurn, OrchestratorState, Run } from '../src/core/types.ts'
import { visibleInputRequests, type InputRequest } from '../src/core/input-requests.ts'
import { BoardChatLink } from '../src/client/BoardChatLink.tsx'
import { ChatComposer } from '../src/client/chat/ChatComposer.tsx'
import { ChatThread } from '../src/client/chat/ChatThread.tsx'
import { deriveChatLeadView, deriveChatOverview } from '../src/client/chat/chat-selectors.ts'
import { createTranslator } from '../src/client/strings.ts'
import { buildInitialState } from '../preview/mock-data.ts'

const NOW = 1797790000000
const STAMP = '2026-12-23T01:00:00.000Z'
const ANSWER_AT = '2026-12-23T01:00:30.000Z'
const t = createTranslator('ru')

function baseState(): OrchestratorState {
  return buildInitialState(NOW)
}

function requestTurn(run: Run): ChatTurn {
  return { id: 'chat-' + run.id.slice(-8), roleId: 'teamlead', text: run.request, runId: run.id, mode: 'live', createdAt: STAMP, kind: 'request' }
}

function pendingRequest(overrides: Partial<InputRequest> = {}): InputRequest {
  return { id: 'input-1', runId: 'run-input', taskId: 't1', taskKey: 'impl-backend', roleId: 'backend-dev', kind: 'credential', question: 'Нужен GH_TOKEN: gh auth возвращает 401', details: 'Выполните gh auth login и ответьте «готово».', status: 'pending', askedAt: STAMP, ...overrides }
}

function pendingRun(): Run {
  const base = baseState()
  const source = base.runs[0]
  assert.ok(source)
  const task = source.tasks[0]
  assert.ok(task)
  const run: Run = {
    ...source, id: 'run-input', request: 'Настрой бэклог и создай issues', status: 'needs_human',
    statusReason: 'Run was interrupted; the teamlead is waiting for your answer.',
    tasks: [{ ...task, id: 't1', key: 'impl-backend', roleId: 'backend-dev', status: 'blocked', inputRequestId: 'input-1', blockedReason: 'Waiting for the user\'s answer in chat: Нужен GH_TOKEN' }],
    inputRequests: [pendingRequest()],
  }
  return run
}

function firstTask(run: Run): Run['tasks'][number] {
  const task = run.tasks[0]
  if (task === undefined) throw new Error('missing task')
  return task
}

function chatState(run: Run, turns: ChatTurn[]): OrchestratorState {
  return {
    ...baseState(), runs: [run], activeRunId: run.id,
    chat: [requestTurn(run), ...turns],
    chatSessions: [{ id: 's1', title: 'Бэклог и issues', createdAt: STAMP, updatedAt: STAMP, turnCount: 1 + turns.length, runId: run.id }],
    activeChatSessionId: 's1',
  }
}

function renderThread(state: OrchestratorState, run: Run, comments: ChatTurn[] = [], onAnswer?: (answer: string) => void): string {
  return renderToStaticMarkup(createElement(ChatThread, {
    state, run, request: requestTurn(run), comments, requests: visibleInputRequests(run), draft: false, leadTitle: 'Тимлид', existingRun: undefined,
    t, lang: 'ru', onSuggestion: () => undefined, onOpenRun: () => undefined, onOpenArtifact: () => undefined,
    ...(onAnswer !== undefined ? { onAnswer } : {}),
  }))
}

function renderComposer(waitingInput: boolean): string {
  return renderToStaticMarkup(createElement(ChatComposer, {
    t, input: '', mode: 'live', sending: false, commentMode: true, commentRunning: true, waitingInput, error: null,
    inputRef: () => undefined, onInputChange: () => undefined, onModeChange: () => undefined, onSubmit: () => undefined,
  }))
}

await test('pending ask_lead: overview/lead view mark waiting input; chat renders the lead question, waiting title and answer composer', () => {
  const run = pendingRun()
  const state = chatState(run, [])
  const overview = deriveChatOverview(state, 'ru')
  assert.equal(overview.waitingInput, true)
  assert.equal(overview.busy, true, 'a needs_human run with pending input stays active in chat')
  assert.equal(overview.pendingQuestion, 'Нужен GH_TOKEN: gh auth возвращает 401')
  assert.deepEqual(overview.requests.map(item => item.id), ['input-1'])
  const lead = deriveChatLeadView(state, run, 'Тимлид')
  assert.equal(lead.waitingInput, true)
  assert.equal(lead.running, true)
  const thread = renderThread(state, run)
  assert.match(thread, /data-input-request="true"/)
  assert.match(thread, /data-state="pending"/)
  assert.match(thread, /Спрашивает у вас/)
  assert.match(thread, /Доступы\/токены/)
  assert.match(thread, /Нужен GH_TOKEN: gh auth возвращает 401/)
  assert.match(thread, /Выполните gh auth login/)
  assert.match(thread, /Настройте доступ в окружении/)
  assert.match(thread, /impl-backend/)
  assert.match(thread, /Тимлид ждёт ваш ответ…/)
  const composer = renderComposer(true)
  assert.match(composer, /Ответьте тимлиду…/)
  assert.match(composer, /Отправить ответ/)
  assert.match(composer, /Тимлид ждёт ваш ответ — напишите его ниже/)
  assert.match(composer, /orch-chat-await/)
})

await test('answered ask_lead: chat keeps the question (answered) before the user answer; waiting state clears', () => {
  const run = pendingRun()
  run.status = 'running'
  run.statusReason = undefined
  firstTask(run).status = 'ready'
  firstTask(run).inputRequestId = undefined
  run.inputRequests = [pendingRequest({ status: 'answered', answer: 'Готово, gh авторизован', answeredAt: ANSWER_AT })]
  const answer: ChatTurn = { id: 'comment-1', roleId: 'teamlead', text: 'Готово, gh авторизован', runId: run.id, mode: 'live', createdAt: ANSWER_AT, kind: 'comment' }
  const state = chatState(run, [answer])
  const overview = deriveChatOverview(state, 'ru')
  assert.equal(overview.waitingInput, false)
  assert.equal(overview.busy, true)
  assert.deepEqual(overview.requests.map(item => item.status), ['answered'])
  assert.equal(deriveChatLeadView(state, run, 'Тимлид').waitingInput, false)
  const thread = renderThread(state, run, [answer])
  assert.match(thread, /data-state="answered"/)
  assert.match(thread, /Ответ получен/)
  assert.match(thread, /Ответ передан агенту/)
  assert.doesNotMatch(thread, /Тимлид ждёт ваш ответ…/)
  assert.ok(thread.indexOf('data-input-request="true"') < thread.indexOf('data-kind="comment"'), 'question card appears before the user comment bubble')
  assert.ok(thread.lastIndexOf('Готово, gh авторизован') > thread.indexOf('data-input-request="true"'), 'answer bubble follows the question')
  assert.doesNotMatch(renderComposer(false), /orch-chat-await/)
})

await test('board chat link highlights waiting input and offers "Answer in chat" only when a request is pending', () => {
  const run = pendingRun()
  const state = chatState(run, [])
  const waiting = renderToStaticMarkup(createElement(BoardChatLink, { state, run, t, lang: 'ru', onFollowChatRun: () => undefined, onOpenChat: () => undefined }))
  assert.match(waiting, /data-waiting="true"/)
  assert.match(waiting, /data-answer-lead="true"/)
  assert.match(waiting, /Ответить в чате/)
  const calm = pendingRun()
  calm.status = 'running'
  calm.inputRequests = []
  firstTask(calm).status = 'in_progress'
  firstTask(calm).inputRequestId = undefined
  const calmState = chatState(calm, [])
  const link = renderToStaticMarkup(createElement(BoardChatLink, { state: calmState, run: calm, t, lang: 'ru', onFollowChatRun: () => undefined, onOpenChat: () => undefined }))
  assert.doesNotMatch(link, /data-waiting="true"/)
  assert.doesNotMatch(link, /data-answer-lead="true"/)
})

await test('decision ask_lead renders a selector: radio options with descriptions, send button and custom-answer hint', () => {
  const run = pendingRun()
  run.inputRequests = [pendingRequest({
    kind: 'decision', question: 'Какой объём выбрать?',
    options: [
      { label: 'A', description: 'Расширить компетенции ролей и писать root-файлы' },
      { label: 'B', description: 'Готовить release-pack в docs/plans/release-pack/' },
    ],
  })]
  const html = renderThread(chatState(run, []), run, [], () => undefined)
  assert.match(html, /role="radiogroup"/)
  assert.match(html, /aria-label="Варианты ответа"/)
  assert.match(html, /class="orch-chat-choice" role="radio" aria-checked="false"/)
  assert.match(html, /orch-chat-choice-label">A<\/span>/)
  assert.match(html, /Расширить компетенции ролей и писать root-файлы/)
  assert.match(html, /orch-chat-choice-label">B<\/span>/)
  assert.match(html, /orch-chat-choice-actions/)
  assert.match(html, /disabled=""[^>]*>.*?Отправить ответ/s)
  assert.match(html, /или напишите свой ответ в чате/)
  assert.match(html, /Выберите вариант ниже и отправьте его или напишите свой ответ в чате/)
})

await test('recommended choice: badge marks the recommended option only; single-select falls back to the first option, multi-select has none', () => {
  const run = pendingRun()
  run.inputRequests = [pendingRequest({ kind: 'decision', question: 'Что делать?', options: [
    { label: 'A: перенести disable', description: 'Минимальное изменение' },
    { label: 'B: рефакторить', description: 'Меняет контракт', recommended: true },
    { label: 'C: отложить' },
  ] })]
  const html = renderThread(chatState(run, []), run, [], () => undefined)
  assert.match(html, /data-recommended="true"/)
  assert.match(html, /orch-chat-choice-rec[^>]*>.*?Рекомендуем/s)
  assert.equal((html.match(/orch-chat-choice-rec/g) ?? []).length, 1, 'only one recommended badge')
  assert.match(html, /aria-checked="false"[^>]*data-recommended="true"|data-recommended="true"[^>]*aria-checked="false"/)
  const fallback = pendingRun()
  fallback.inputRequests = [pendingRequest({ kind: 'decision', question: 'Что выбрать?', options: [{ label: 'A' }, { label: 'B' }] })]
  const fallbackHtml = renderThread(chatState(fallback, []), fallback, [], () => undefined)
  assert.match(fallbackHtml, /data-recommended="true"/)
  assert.equal((fallbackHtml.match(/orch-chat-choice-rec/g) ?? []).length, 1, 'single-select fallback marks the first option')
  const multi = pendingRun()
  multi.inputRequests = [pendingRequest({ kind: 'decision', question: 'Что включить?', multiSelect: true, options: [{ label: 'README' }, { label: 'LICENSE' }] })]
  const multiHtml = renderThread(chatState(multi, []), multi, [], () => undefined)
  assert.doesNotMatch(multiHtml, /orch-chat-choice-rec/, 'multi-select does not guess a recommended option')
  assert.doesNotMatch(multiHtml, /data-recommended="true"/)
})

await test('multi-select ask_lead uses checkboxes; legacy A/B question gets a selector; answered card shows the answer', () => {
  const multiRun = pendingRun()
  multiRun.inputRequests = [pendingRequest({ kind: 'decision', question: 'Что включить?', multiSelect: true, options: [{ label: 'README' }, { label: 'LICENSE' }] })]
  const multiHtml = renderThread(chatState(multiRun, []), multiRun, [], () => undefined)
  assert.match(multiHtml, /role="group"/)
  assert.match(multiHtml, /role="checkbox" aria-checked="false"/)
  assert.match(multiHtml, /Можно выбрать один или несколько вариантов/)
  const legacyRun = pendingRun()
  legacyRun.inputRequests = [pendingRequest({ kind: 'decision', question: 'Выбери: Вариант A: расширить права. Вариант B: сократить объём. Ответьте «A» или «B».', })]
  const legacyHtml = renderThread(chatState(legacyRun, []), legacyRun, [], () => undefined)
  assert.match(legacyHtml, /role="radiogroup"/)
  assert.match(legacyHtml, /orch-chat-choice-label">A<\/span>/)
  assert.match(legacyHtml, /orch-chat-choice-label">B<\/span>/)
  assert.match(legacyHtml, /расширить права/)
  const answered = pendingRun()
  answered.status = 'running'
  answered.statusReason = undefined
  firstTask(answered).status = 'ready'
  firstTask(answered).inputRequestId = undefined
  answered.inputRequests = [pendingRequest({ status: 'answered', answer: 'A', answeredAt: ANSWER_AT, options: [{ label: 'A' }, { label: 'B' }] })]
  const answeredHtml = renderThread(chatState(answered, []), answered, [], () => undefined)
  assert.match(answeredHtml, /orch-chat-request-answer/)
  assert.match(answeredHtml, /orch-chat-request-answer-text">A<\/span>/)
  assert.doesNotMatch(answeredHtml, /orch-chat-choices/)
})
