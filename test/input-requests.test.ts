/** ask_lead core: raise/pause, answer/resume, visibility, prompt answer block, active-child registry and askLeadOp. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildExpertPrompt } from '../src/core/prompts.ts'
import { BUILTIN_ROLES } from '../src/core/roles.ts'
import { answerPendingInputRequests, hasPendingInputRequest, latestPendingInputRequest, normalizeInputOptions, pendingInputRequests, raiseInputRequest, recommendedOptionIndex, stripRecommendedMarker, visibleInputRequests } from '../src/core/input-requests.ts'
import { InputRequestStop, orchestratorChildFor, registerOrchestratorChild } from '../src/host/active-children.ts'
import { askLeadOp } from '../src/host/lead-input.ts'
import { codingRun, taskOf } from './pr-test-helpers.ts'

const STAMP = '2026-12-23T01:00:00.000Z'

function runningTask(): { run: ReturnType<typeof codingRun>; task: ReturnType<typeof codingRun>['tasks'][number] } {
  const run = codingRun('/tmp/ask-lead')
  run.status = 'running'
  const task = taskOf(run, 'impl-backend')
  task.status = 'in_progress'
  task.attempts = 1
  return { run, task }
}

function roleOf(id: string): (typeof BUILTIN_ROLES)[number] {
  const role = BUILTIN_ROLES.find(candidate => candidate.id === id)
  if (role === undefined) throw new Error('missing role ' + id)
  return role
}

function request(overrides: { id?: string; question?: string; kind?: 'credential' | 'access' | 'information' | 'decision' } = {}): { id: string; question: string; kind: 'credential' | 'access' | 'information' | 'decision' } {
  return { id: overrides.id ?? 'input-1', question: overrides.question ?? 'Нужен доступ к GitHub: gh auth возвращает 401', kind: overrides.kind ?? 'credential' }
}

interface Harness {
  run: ReturnType<typeof codingRun>
  task: ReturnType<typeof codingRun>['tasks'][number]
  deps: Parameters<typeof askLeadOp>[0]
  emitted: { type: string; message: string; data?: Record<string, unknown> }[]
  state: { persisted: number; bumped: number; active: string | undefined; selected: string; stopped: number }
}

function harness(): Harness {
  const { run, task } = runningTask()
  const emitted: Harness['emitted'] = []
  const state = { persisted: 0, bumped: 0, active: undefined as string | undefined, selected: '', stopped: 0 }
  const deps = {
    store: { getRun: (id: string) => (id === run.id ? run : undefined), setActiveRun: (id: string) => { state.active = id; return Promise.resolve() } },
    chatStore: { ensureRunSession: () => Promise.resolve({ id: 'session-1' }), selectSession: (id: string) => { state.selected = id; return Promise.resolve() } },
    emit: (target: typeof run, type: string, message: string, ...rest: unknown[]) => {
      emitted.push({ type, message, ...(rest[1] !== undefined ? { data: rest[1] as Record<string, unknown> } : {}) })
      assert.equal(target, run)
    },
    persist: () => { state.persisted += 1; return Promise.resolve() },
    setActiveRunId: (id: string | undefined) => { state.active = id },
    bumpRevision: () => { state.bumped += 1 },
  } as unknown as Parameters<typeof askLeadOp>[0]
  return { run, task, deps, emitted, state }
}

await test('normalizeInputOptions: recommended flag and textual markers become recommended: true; markers are stripped; recommendedOptionIndex falls back to first single-select option', () => {
  const options = normalizeInputOptions([
    { label: 'A: перенести disable' },
    { label: 'B: рефакторить (рекомендуется)', description: 'Меняет контракт — не советуем' },
    { label: 'C', description: 'Recommended option: safest path', recommended: true },
    { label: 'D (Recommended)', description: 'Works too' },
  ])
  assert.equal(options.length, 4)
  assert.equal(options[1]?.label, 'B: рефакторить')
  assert.equal(options[1]?.recommended, true)
  assert.equal(options[2]?.description, 'safest path')
  assert.equal(options[2]?.recommended, true)
  assert.equal(options[3]?.label, 'D')
  assert.equal(options[3]?.recommended, true)
  assert.equal(options[0]?.recommended, undefined)
  assert.deepEqual(stripRecommendedMarker('Вариант A (рекомендуется)'), { text: 'Вариант A', marked: true })
  assert.deepEqual(stripRecommendedMarker('A — единственный путь'), { text: 'A — единственный путь', marked: false })
  assert.equal(recommendedOptionIndex(options, false), 1, 'explicit recommended option wins')
  assert.equal(recommendedOptionIndex([{ label: 'A' }, { label: 'B' }], false), 0, 'single-select fallback marks first option recommended')
  assert.equal(recommendedOptionIndex([{ label: 'A' }, { label: 'B' }], true), -1, 'multi-select has no default recommendation')
  assert.equal(recommendedOptionIndex([{ label: 'A' }, { label: 'B', description: 'Рекомендуется: быстрее' }], false), 1, 'stored legacy marker is still detected')
  assert.equal(normalizeInputOptions([{ label: '   ' }, null, { label: 'ok', recommended: 'yes' }]).length, 1)
})

await test('raiseInputRequest pauses the task and exposes one pending, visible request', () => {
  const { run, task } = runningTask()
  const made = raiseInputRequest(run, task, { ...request(), details: 'Выполните gh auth login и ответьте готово' }, STAMP)
  assert.equal(made.status, 'pending')
  assert.equal(made.taskKey, 'impl-backend')
  assert.equal(task.status, 'blocked')
  assert.equal(task.inputRequestId, 'input-1')
  assert.equal(task.pausedAttempt, 1)
  assert.match(task.blockedReason ?? '', /Waiting for the user's answer in chat: Нужен доступ/)
  assert.equal(hasPendingInputRequest(run), true)
  assert.equal(latestPendingInputRequest(run)?.id, 'input-1')
  assert.deepEqual(visibleInputRequests(run).map(item => item.id), ['input-1'])
  const prompt = buildExpertPrompt({ run, task, role: roleOf('backend-dev'), skills: [] })
  assert.doesNotMatch(prompt, /# Answer from the user/)
})

await test('answerPendingInputRequests resumes the task with the answer in the next prompt', () => {
  const { run, task } = runningTask()
  const made = raiseInputRequest(run, task, request(), STAMP)
  const answered = answerPendingInputRequests(run, 'Готово, gh авторизован', STAMP)
  assert.deepEqual(answered.map(item => item.id), ['input-1'])
  assert.equal(made.status, 'answered')
  assert.equal(made.answer, 'Готово, gh авторизован')
  assert.equal(task.status, 'ready')
  assert.equal(task.blockedReason, undefined)
  assert.equal(task.inputRequestId, undefined)
  assert.equal(task.inputAnswer?.question, request().question)
  assert.equal(run.status, 'running')
  assert.equal(hasPendingInputRequest(run), false)
  assert.deepEqual(visibleInputRequests(run).map(item => item.id), ['input-1'], 'answered requests stay visible in chat')
  const prompt = buildExpertPrompt({ run, task, role: roleOf('backend-dev'), skills: [] })
  assert.match(prompt, /# Answer from the user \(relayed by the teamlead\)/)
  assert.match(prompt, /Earlier request: Нужен доступ к GitHub/)
  assert.match(prompt, /User answer: Готово, gh авторизован/)
  assert.deepEqual(answerPendingInputRequests(run, 'второй ответ', STAMP), [])
})

await test('pending requests hide on terminal runs and on manual retry; the last request wins', () => {
  const { run, task } = runningTask()
  raiseInputRequest(run, task, request({ id: 'input-1', question: 'first?', kind: 'information' }), STAMP)
  raiseInputRequest(run, task, request({ id: 'input-2', question: 'second?', kind: 'decision' }), STAMP)
  assert.equal(latestPendingInputRequest(run)?.id, 'input-2')
  task.inputRequestId = undefined
  task.status = 'ready'
  assert.equal(hasPendingInputRequest(run), false)
  assert.deepEqual(visibleInputRequests(run), [])
  task.status = 'blocked'
  task.inputRequestId = 'input-2'
  run.status = 'cancelled'
  assert.equal(hasPendingInputRequest(run), false)
  assert.deepEqual(pendingInputRequests(run), [])
  assert.deepEqual(visibleInputRequests(run), [], 'unanswered requests are not shown on a terminal run')
  run.status = 'needs_human'
  assert.equal(hasPendingInputRequest(run), true, 'a run recovered as needs_human can still take the chat answer')
})

await test('active-child registry maps the child session and stops only that binding', () => {
  const unregister = registerOrchestratorChild('child-1', { runId: 'run-1', taskId: 't1', stop: () => undefined })
  try {
    assert.equal(orchestratorChildFor('child-1')?.runId, 'run-1')
    assert.equal(orchestratorChildFor('other'), undefined)
    const error = new InputRequestStop()
    assert.equal(error.name, 'InputRequestStop')
    assert.match(error.message, /Input requested/)
  } finally {
    unregister()
  }
  assert.equal(orchestratorChildFor('child-1'), undefined)
})

await test('askLeadOp records the request, emits, persists, selects the run chat and stops the child', async () => {
  const { run, task, deps, emitted, state } = harness()
  const unregister = registerOrchestratorChild('child-1', { runId: run.id, taskId: task.id, stop: () => { state.stopped += 1 } })
  try {
    const result = await askLeadOp(deps, 'child-1', { question: 'Нужен GH_TOKEN: gh auth возвращает 401', kind: 'credential', details: 'Выполните gh auth login и ответьте готово' })
    assert.equal(result.status, 'waiting')
    assert.match(result.message, /STOP now: do not continue/)
    assert.equal(run.inputRequests?.[0]?.question, 'Нужен GH_TOKEN: gh auth возвращает 401')
    assert.equal(task.status, 'blocked')
    assert.equal(task.pausedAttempt, 1)
    assert.equal(emitted[0]?.type, 'run.input_requested')
    assert.match(emitted[0]?.message ?? '', /Teamlead asks the user \(impl-backend · backend-dev\): Нужен GH_TOKEN/)
    assert.equal(emitted[0]?.data?.['kind'], 'credential')
    assert.equal(state.persisted, 1)
    assert.equal(state.selected, 'session-1')
    assert.equal(state.active, run.id)
    assert.equal(state.bumped, 1)
    assert.equal(state.stopped, 1)
  } finally {
    unregister()
  }
})

await test('askLeadOp is idempotent for a paused task and rejects unbound or empty asks', async () => {
  const { run, task, deps, state } = harness()
  const unregister = registerOrchestratorChild('child-1', { runId: run.id, taskId: task.id, stop: () => { state.stopped += 1 } })
  try {
    await assert.rejects(() => askLeadOp(deps, 'unbound-child', { question: 'Need token?' }), /only available to agents working inside an orchestrator task/)
    await assert.rejects(() => askLeadOp(deps, 'child-1', { question: '' }), /concrete question/)
    assert.equal((run.inputRequests ?? []).length, 0, 'an empty ask does not pause the task')
    const first = await askLeadOp(deps, 'child-1', { question: 'Нужен GH_TOKEN?' })
    const repeat = await askLeadOp(deps, 'child-1', { question: 'same?' })
    assert.equal(repeat.requestId, first.requestId)
    assert.equal(run.inputRequests?.length, 1, 'a second ask from the paused task does not duplicate the request')
    assert.equal(state.stopped, 2)
  } finally {
    unregister()
  }
  await assert.rejects(() => askLeadOp(deps, 'child-1', { question: 'Need token?' }), /only available to agents working inside an orchestrator task/)
})
