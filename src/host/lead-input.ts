/** ask_lead host operation: an agent asks the teamlead for missing user data; the task pauses and the user is asked in the run chat. */
import { randomUUID } from 'node:crypto'
import { INPUT_DETAILS_MAX, INPUT_REQUEST_KINDS, INPUT_REQUESTS_MAX, INPUT_QUESTION_MAX, normalizeInputOptions, pendingInputRequests, raiseInputRequest, type AskLeadInput, type InputRequest, type InputRequestKind, type InputRequestOption } from '../core/input-requests.ts'
import type { Run, Task } from '../core/types.ts'
import { orchestratorChildFor } from './active-children.ts'
import type { RunActionDeps } from './run-actions.ts'
import { clipText, nowIso } from './service-helpers.ts'

export { hasPendingInputRequest } from '../core/input-requests.ts'
export type { AskLeadInput } from '../core/input-requests.ts'

export interface LeadInputResult {
  requestId: string
  status: 'waiting'
  message: string
}

type LeadInputDeps = Pick<RunActionDeps, 'store' | 'chatStore' | 'emit' | 'persist' | 'setActiveRunId' | 'bumpRevision'>

interface NormalizedAsk {
  question: string
  kind: InputRequestKind
  details: string | undefined
  options: InputRequestOption[]
  multiSelect: boolean
}

function normalizeOptions(input: AskLeadInput): { options: InputRequestOption[]; multiSelect: boolean } {
  const options = normalizeInputOptions(input.options)
  if (Array.isArray(input.options) && input.options.length > 0 && options.length === 0) throw new Error('ask_lead options need at least one option with a non-empty label.')
  return { options, multiSelect: input.multiSelect === true && options.length > 0 }
}

function normalizeAsk(input: AskLeadInput): NormalizedAsk {
  const question = typeof input.question === 'string' ? input.question.trim() : ''
  if (question.length < 3) throw new Error('ask_lead needs a concrete question for the user.')
  if (question.length > INPUT_QUESTION_MAX) throw new Error('ask_lead question is too long (max ' + String(INPUT_QUESTION_MAX) + ' characters).')
  const kind: InputRequestKind = input.kind === undefined || !INPUT_REQUEST_KINDS.includes(input.kind) ? 'information' : input.kind
  const details = typeof input.details === 'string' ? clipText(input.details.trim(), INPUT_DETAILS_MAX) : ''
  return { question, kind, details: details === '' ? undefined : details, ...normalizeOptions(input) }
}

function askInput(ask: NormalizedAsk, id: string): Parameters<typeof raiseInputRequest>[2] {
  return {
    id, question: ask.question, kind: ask.kind,
    ...(ask.details !== undefined ? { details: ask.details } : {}),
    ...(ask.options.length > 0 ? { options: ask.options, ...(ask.multiSelect ? { multiSelect: true } : {}) } : {}),
  }
}

function requestedEventData(request: InputRequest): Record<string, unknown> {
  return {
    requestId: request.id, taskId: request.taskId, taskKey: request.taskKey, roleId: request.roleId,
    kind: request.kind, question: request.question,
    ...(request.details !== undefined ? { details: request.details } : {}),
    ...(request.options !== undefined ? { options: request.options, ...(request.multiSelect === true ? { multiSelect: true } : {}) } : {}),
  }
}

function waitingAck(request: InputRequest): LeadInputResult {
  return {
    requestId: request.id,
    status: 'waiting',
    message: 'The teamlead is asking the user in chat for: ' + clipText(request.question, 200) + '. STOP now: do not continue or produce an artifact; you will be restarted with the answer.',
  }
}

function validateTarget(deps: LeadInputDeps, agentId: string): { run: Run; task: Task } {
  const binding = orchestratorChildFor(agentId)
  if (binding === undefined) throw new Error('ask_lead is only available to agents working inside an orchestrator task; root/session agents cannot use it.')
  const run = deps.store.getRun(binding.runId)
  if (run === undefined) throw new Error('ask_lead: the orchestrator run is no longer available.')
  if (run.status === 'cancelled' || run.status === 'completed' || run.status === 'failed') throw new Error('ask_lead: the run is already finished; report the blocker in your result instead.')
  const task = run.tasks.find(candidate => candidate.id === binding.taskId)
  if (task === undefined || task.status === 'done') throw new Error('ask_lead: the current task is no longer active.')
  if ((run.inputRequests ?? []).length >= INPUT_REQUESTS_MAX) throw new Error('ask_lead: this run already reached the maximum of ' + String(INPUT_REQUESTS_MAX) + ' user questions; report remaining blockers in your result.')
  return { run, task }
}

/** Record an agent's request, pause its task, select the run chat so the user sees the question, and stop the child. */
export async function askLeadOp(deps: LeadInputDeps, agentId: string, input: AskLeadInput): Promise<LeadInputResult> {
  const binding = orchestratorChildFor(agentId)
  const { run, task } = validateTarget(deps, agentId)
  const existing = pendingInputRequests(run).find(request => request.taskId === task.id)
  if (existing !== undefined) { binding?.stop(); return waitingAck(existing) }
  const ask = normalizeAsk(input)
  const request = raiseInputRequest(run, task, askInput(ask, 'input-' + randomUUID().slice(0, 8)), nowIso())
  deps.emit(run, 'run.input_requested', 'Teamlead asks the user (' + task.key + ' · ' + task.roleId + '): ' + clipText(ask.question, 280), undefined, requestedEventData(request))
  await deps.persist(run)
  const session = await deps.chatStore.ensureRunSession(run)
  await deps.chatStore.selectSession(session.id)
  await deps.store.setActiveRun(run.id)
  deps.setActiveRunId?.(run.id)
  deps.bumpRevision()
  binding?.stop()
  return waitingAck(request)
}
