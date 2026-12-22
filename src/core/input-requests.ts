/** Agent → teamlead → user input requests: missing credentials/access/info/decisions pause a task and are asked in the run chat. */
import type { IsoDate, RoleId, Run, RunId, Task, TaskId } from './types.ts'

export type InputRequestKind = 'credential' | 'access' | 'information' | 'decision'
export type InputRequestStatus = 'pending' | 'answered' | 'cancelled'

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
}

export const INPUT_REQUEST_KINDS: readonly InputRequestKind[] = ['credential', 'access', 'information', 'decision']
export const INPUT_REQUESTS_MAX = 12
export const INPUT_QUESTION_MAX = 1200
export const INPUT_DETAILS_MAX = 2000
export const INPUT_ANSWER_MAX = 2000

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
export function raiseInputRequest(run: Run, task: Task, input: { id: string; question: string; kind: InputRequestKind; details?: string }, now: IsoDate): InputRequest {
  const request: InputRequest = {
    id: input.id, runId: run.id, taskId: task.id, taskKey: task.key, roleId: task.roleId, kind: input.kind,
    question: clip(input.question, INPUT_QUESTION_MAX), ...(input.details !== undefined && input.details !== '' ? { details: clip(input.details, INPUT_DETAILS_MAX) } : {}),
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
