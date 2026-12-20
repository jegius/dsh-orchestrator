/** Pure extraction of agent-trace events from raw DSH child session events. */
import type { AgentTraceEvent } from '../core/agent-trace.ts'

type Rec = Record<string, unknown>

function asRecord(value: unknown): Rec | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Rec) : undefined
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function blockText(block: unknown, types: readonly string[]): string | undefined {
  const record = asRecord(block)
  if (record === undefined) return undefined
  const type = asString(record['type'])
  if (type === undefined || !types.includes(type)) return undefined
  return asString(record['text'])
}

function contentText(message: Rec | undefined, types: readonly string[]): string {
  const content = message?.['content']
  if (!Array.isArray(content)) return ''
  const parts: string[] = []
  for (const block of content) {
    const text = blockText(block, types)
    if (text !== undefined && text.trim() !== '') parts.push(text)
  }
  return parts.join('\n').trim()
}

function streamText(stream: unknown, recordType: 'reasoning-chunks' | 'text-chunks'): string {
  if (!Array.isArray(stream)) return ''
  const parts: string[] = []
  for (const record of stream) {
    const chunk = asRecord(record)
    if (chunk?.['type'] !== recordType || !Array.isArray(chunk['texts'])) continue
    for (const text of chunk['texts']) {
      if (typeof text === 'string') parts.push(text)
    }
  }
  return parts.join('').trim()
}

function modelOf(message: Rec | undefined, fallback: string): string {
  const source = asRecord(message?.['source'])
  const provider = asString(source?.['provider'])
  const model = asString(source?.['model'])
  return provider !== undefined && model !== undefined && provider !== '' && model !== '' ? provider + '/' + model : fallback
}

function stepOf(data: Rec): number | undefined {
  return asNumber(data['step'])
}

/** Events for a committed assistant message: reasoning blocks (or stream fallback) + assistant text. */
export function assistantTraceEvents(data: Rec | undefined, fallbackModel: string): AgentTraceEvent[] {
  if (data === undefined) return []
  const message = asRecord(data['message'])
  const step = stepOf(data)
  const model = modelOf(message, fallbackModel)
  const reasoning = contentText(message, ['reasoning', 'thinking']) || streamText(data['stream'], 'reasoning-chunks')
  const text = contentText(message, ['text']) || streamText(data['stream'], 'text-chunks')
  const events: AgentTraceEvent[] = []
  if (reasoning !== '') events.push({ kind: 'reasoning', text: reasoning, ...(step !== undefined ? { step } : {}), model })
  if (text !== '') events.push({ kind: 'message', text, ...(step !== undefined ? { step } : {}), model })
  return events
}

/** Events for an attempt that committed no message: stream fragments marked incomplete. */
export function attemptTraceEvents(data: Rec | undefined, fallbackModel: string): AgentTraceEvent[] {
  if (data === undefined) return []
  const step = stepOf(data)
  const reasoning = streamText(data['stream'], 'reasoning-chunks')
  const text = streamText(data['stream'], 'text-chunks')
  const events: AgentTraceEvent[] = []
  if (reasoning !== '') events.push({ kind: 'reasoning', text: reasoning, incomplete: true, ...(step !== undefined ? { step } : {}), model: fallbackModel })
  if (text !== '') events.push({ kind: 'message', text, incomplete: true, ...(step !== undefined ? { step } : {}), model: fallbackModel })
  return events
}

export function toolCallTraceEvent(data: Rec | undefined, model: string): AgentTraceEvent | undefined {
  if (data === undefined) return undefined
  const name = asString(data['name'])
  const args = asString(data['arguments'])
  const callId = asString(data['callId'])
  const step = stepOf(data)
  return {
    kind: 'tool_call',
    ...(name !== undefined ? { toolName: name } : {}),
    ...(args !== undefined ? { arguments: args } : {}),
    ...(callId !== undefined ? { toolCallId: callId } : {}),
    ...(step !== undefined ? { step } : {}),
    model,
  }
}

function errorReason(data: Rec): string {
  const error = asRecord(data['error'])
  return asString(error?.['reason']) ?? asString(error?.['name']) ?? ''
}

export function toolResultTraceEvent(data: Rec | undefined, toolName: string | undefined, model: string): AgentTraceEvent | undefined {
  if (data === undefined) return undefined
  const message = asRecord(data['message'])
  const text = contentText(message, ['text'])
  const body = text !== '' ? text : errorReason(data)
  const event: AgentTraceEvent = { kind: 'tool_result', ok: message?.['isError'] !== true, model }
  if (body !== '') event.text = body
  if (toolName !== undefined) event.toolName = toolName
  const callId = asString(message?.['toolCallId'])
  if (callId !== undefined) event.toolCallId = callId
  const step = stepOf(data)
  if (step !== undefined) event.step = step
  return event
}
