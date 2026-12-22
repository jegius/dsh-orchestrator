/** Agent → teamlead → user input requests: missing credentials/access/info/decisions pause a task and are asked in the run chat. */
import type { IsoDate, RoleId, Run, RunId, Task, TaskId } from './types.ts'

export type InputRequestKind = 'credential' | 'access' | 'information' | 'decision'
export type InputRequestStatus = 'pending' | 'answered' | 'cancelled'

/** One selectable answer for a question shown as a choice list in the run chat. */
export interface InputRequestOption {
  label: string
  description?: string
}

/** One question from an agent, relayed by the teamlead to the user who started the pipeline. */
export interface InputRequest {
  id: string
  runId: RunId
  taskId: TaskId
  taskKey: string
  roleId: RoleId
  kind: InputRequestKind
  question: string
  details?: string
  /** Structured choices rendered as a selector; answer is the chosen label (or labels for multiSelect). */
  options?: InputRequestOption[]
  multiSelect?: boolean
  status: InputRequestStatus
  askedAt: IsoDate
  answer?: string
  answeredAt?: IsoDate
}

/** User answer attached to a task for its next attempt prompt. */
export interface TaskInputAnswer {
  requestId: string
  kind: InputRequestKind
  question: string
  answer: string
}

export interface AskLeadInput {
  question: string
  kind?: InputRequestKind
  details?: string
  options?: InputRequestOption[]
  multiSelect?: boolean
}

export const INPUT_REQUEST_KINDS: readonly InputRequestKind[] = ['credential', 'access', 'information', 'decision']
export const INPUT_REQUESTS_MAX = 12
export const INPUT_QUESTION_MAX = 1200
export const INPUT_DETAILS_MAX = 2000
export const INPUT_ANSWER_MAX = 2000
export const INPUT_OPTIONS_MAX = 8
export const INPUT_OPTION_LABEL_MAX = 120
export const INPUT_OPTION_DESC_MAX = 240

/** Normalize/clamp selector options; invalid or empty options are dropped. */
export function normalizeInputOptions(options: unknown): InputRequestOption[] {
  if (!Array.isArray(options)) return []
  const out: InputRequestOption[] = []
  for (const raw of options) {
    if (out.length >= INPUT_OPTIONS_MAX) break
    if (raw === null || typeof raw !== 'object') continue
    const record = raw as Record<string, unknown>
    const label = typeof record['label'] === 'string' ? clip(record['label'].trim(), INPUT_OPTION_LABEL_MAX) : ''
    if (label === '') continue
    const description = typeof record['description'] === 'string' ? clip(record['description'].trim(), INPUT_OPTION_DESC_MAX) : ''
    out.push({ label, ...(description !== '' ? { description } : {}) })
  }
  return out
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&')
}

/**
 * Legacy fallback for questions created before structured options existed: extract "Ответьте «A» или «B»"
 * choices (with optional "Вариант A: ..." descriptions) so old pending questions also get a selector.
 */
export function legacyChoiceOptions(question: string): InputRequestOption[] | undefined {
  const match = /Ответьте\s+[«"]([^»"]{1,24})[»"]\s+или\s+[«"]([^»"]{1,24})[»"]/i.exec(question)
  if (match === null) return undefined
  const labels = [match[1], match[2]].map(value => (value ?? '').trim()).filter(value => value !== '')
  if (labels.length < 2) return undefined
  const options: InputRequestOption[] = labels.map(label => {
    const description = new RegExp('Вариант\\s+' + escapeRegExp(label) + '\\s*:([\\s\\S]*?)(?=Вариант\\s+|Ответьте\\s|$)', 'i').exec(question)?.[1]?.trim() ?? ''
    const clipped = clip(description.replace(/\s+/g, ' '), INPUT_OPTION_DESC_MAX)
    return { label, ...(clipped !== '' ? { description: clipped } : {}) }
  })
  return options.length >= 2 ? options : undefined
}

function clip(value: string, max: number): string {
  return value.length <= max ? value : value.slice(0, max - 1) + '…'
}

/** Pending requests whose task is still paused on that exact request (run terminal → none). */
export function pendingInputRequests(run: Run): InputRequest[] {
  if (run.status === 'completed' || run.status === 'failed' || run.status === 'cancelled') return []
  return (run.inputRequests ?? []).filter(request => request.status === 'pending' && run.tasks.some(task => task.id === request.taskId && task.inputRequestId === request.id && task.status === 'blocked'))
}

export function hasPendingInputRequest(run: Run): boolean {
  return pendingInputRequests(run).length > 0
}

/** Requests worth showing in chat: answered questions plus questions still actively waiting for the user. */
export function visibleInputRequests(run: Run): InputRequest[] {
  const pending = new Set(pendingInputRequests(run).map(request => request.id))
  return (run.inputRequests ?? []).filter(request => request.status === 'answered' || (request.status === 'pending' && pending.has(request.id)))
}

export function latestPendingInputRequest(run: Run): InputRequest | undefined {
  const pending = pendingInputRequests(run)
  return pending[pending.length - 1]
}

function waitingReason(question: string): string {
  return 'Waiting for the user\'s answer in chat: ' + clip(question, 180)
}

/** Create a request and pause its task (agent called ask_lead; the caller stops the child and emits/persists). */
export function raiseInputRequest(run: Run, task: Task, input: { id: string; question: string; kind: InputRequestKind; details?: string; options?: InputRequestOption[]; multiSelect?: boolean }, now: IsoDate): InputRequest {
  const options = normalizeInputOptions(input.options)
  const request: InputRequest = {
    id: input.id, runId: run.id, taskId: task.id, taskKey: task.key, roleId: task.roleId, kind: input.kind,
    question: clip(input.question, INPUT_QUESTION_MAX), ...(input.details !== undefined && input.details !== '' ? { details: clip(input.details, INPUT_DETAILS_MAX) } : {}),
    ...(options.length > 0 ? { options, ...(input.multiSelect === true ? { multiSelect: true } : {}) } : {}),
    status: 'pending', askedAt: now,
  }
  run.inputRequests = [...(run.inputRequests ?? []), request]
  task.inputRequestId = request.id
  task.pausedAttempt = task.attempts
  task.status = 'blocked'
  task.blockedReason = waitingReason(request.question)
  task.error = undefined
  task.updatedAt = now
  run.updatedAt = now
  return request
}

/** Resolve every actively pending request with the user's chat answer; tasks become ready with the answer attached. */
export function answerPendingInputRequests(run: Run, rawAnswer: string, now: IsoDate): InputRequest[] {
  const answer = clip(rawAnswer.trim(), INPUT_ANSWER_MAX)
  if (answer === '') return []
  const resolved = pendingInputRequests(run)
  for (const request of resolved) {
    request.status = 'answered'
    request.answer = answer
    request.answeredAt = now
    const task = run.tasks.find(candidate => candidate.id === request.taskId)
    if (task === undefined) continue
    task.status = 'ready'
    task.blockedReason = undefined
    task.error = undefined
    task.inputRequestId = undefined
    task.inputAnswer = { requestId: request.id, kind: request.kind, question: request.question, answer }
    task.updatedAt = now
  }
  if (resolved.length > 0) {
    run.status = 'running'
    run.finishedAt = undefined
    run.statusReason = undefined
    run.updatedAt = now
  }
  return resolved
}
