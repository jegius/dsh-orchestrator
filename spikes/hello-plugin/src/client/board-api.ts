/**
 * Browser-side transport for the board API. Uses relative URLs resolved against
 * document.baseURI so the same code works at the root origin, behind a
 * prefix-stripping mount proxy, and in the Desktop shell (whose page may not
 * share the Host's HTTP origin). Same-origin fetch carries Connection's HttpOnly
 * browser cookie automatically; no token handling is needed in plugin code.
 */
import {
  BOARD_BROWSER_BASE,
  type BoardColumnId,
  type BoardSnapshot,
} from '../shared.ts'

export class BoardApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
    this.name = 'BoardApiError'
  }
}

/** Resolve one board endpoint; suffix is '', '/events', '/cards' or '/move'. */
export function resolveBoardUrl(suffix = ''): string {
  const base = typeof document === 'undefined' ? 'http://localhost/' : document.baseURI
  return new URL(`${BOARD_BROWSER_BASE}${suffix}`, base).toString()
}

function recordOf(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

function errorMessageOf(body: unknown): string | undefined {
  const error = recordOf(body)?.error
  return typeof error === 'string' ? error : undefined
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function isBoardSnapshot(value: unknown): value is BoardSnapshot {
  const snapshot = recordOf(value)
  if (snapshot === undefined) return false
  if (typeof snapshot.title !== 'string' || typeof snapshot.revision !== 'number' || typeof snapshot.updatedAt !== 'string') return false
  if (!Array.isArray(snapshot.columns)) return false
  return snapshot.columns.every((column) => {
    const entry = recordOf(column)
    if (entry === undefined || typeof entry.id !== 'string' || typeof entry.title !== 'string' || !Array.isArray(entry.cards)) return false
    return entry.cards.every((card) => {
      const item = recordOf(card)
      return item !== undefined
        && typeof item.id === 'string'
        && typeof item.title === 'string'
        && typeof item.column === 'string'
        && typeof item.createdAt === 'string'
    })
  })
}

/** GET the current board snapshot. */
export async function fetchBoardSnapshot(signal?: AbortSignal): Promise<BoardSnapshot> {
  const response = await fetch(resolveBoardUrl(''), {
    signal,
    cache: 'no-store',
    headers: { accept: 'application/json' },
  })
  const body: unknown = await response.json().catch(() => undefined)
  if (!response.ok) {
    throw new BoardApiError(errorMessageOf(body) ?? `GET board failed (${response.status})`, response.status)
  }
  if (!isBoardSnapshot(body)) throw new BoardApiError('GET board returned an unexpected shape', response.status)
  return body
}

async function postJson(path: string, payload: unknown, signal?: AbortSignal): Promise<BoardSnapshot> {
  const response = await fetch(resolveBoardUrl(path), {
    method: 'POST',
    signal,
    cache: 'no-store',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(payload),
  })
  const body: unknown = await response.json().catch(() => undefined)
  if (!response.ok) {
    throw new BoardApiError(errorMessageOf(body) ?? `POST ${path} failed (${response.status})`, response.status)
  }
  const snapshot = recordOf(body)?.snapshot
  if (!isBoardSnapshot(snapshot)) throw new BoardApiError(`POST ${path} returned an unexpected shape`, response.status)
  return snapshot
}

/** POST a new card to the Backlog column. */
export function addBoardCard(title: string, signal?: AbortSignal): Promise<BoardSnapshot> {
  return postJson('/cards', { title }, signal)
}

/** POST a card move to another column. */
export function moveBoardCard(id: string, column: BoardColumnId, signal?: AbortSignal): Promise<BoardSnapshot> {
  return postJson('/move', { id, column }, signal)
}

/** Open the SSE stream; the caller must abort the signal to unsubscribe. */
export async function openBoardEvents(signal: AbortSignal): Promise<Response> {
  const response = await fetch(resolveBoardUrl('/events'), {
    signal,
    cache: 'no-store',
    headers: { accept: 'text/event-stream' },
  })
  if (!response.ok) throw new BoardApiError(`GET board events failed (${response.status})`, response.status)
  return response
}

interface SseMessage {
  readonly event: string
  readonly data: string
}

function parseSseBlock(block: string): SseMessage | undefined {
  let event = 'message'
  const data: string[] = []
  for (const line of block.split('\n')) {
    if (line === '' || line.startsWith(':')) continue
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    let value = colon === -1 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'event') event = value
    else if (field === 'data') data.push(value)
  }
  return data.length === 0 ? undefined : { event, data: data.join('\n') }
}

/**
 * Consume an SSE response until the stream ends, the signal aborts, or the
 * reader fails. Only `snapshot` events carrying a valid board snapshot reach
 * the callback; malformed frames are ignored.
 */
export async function consumeBoardEvents(
  response: Response,
  onSnapshot: (snapshot: BoardSnapshot) => void,
  signal: AbortSignal,
): Promise<void> {
  const reader = response.body?.getReader()
  if (reader === undefined) throw new Error('board event stream has no body')
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
      let boundary = buffer.indexOf('\n\n')
      while (boundary !== -1) {
        const block = buffer.slice(0, boundary)
        buffer = buffer.slice(boundary + 2)
        const message = parseSseBlock(block)
        if (message?.event === 'snapshot') {
          try {
            const parsed: unknown = JSON.parse(message.data)
            if (isBoardSnapshot(parsed)) onSnapshot(parsed)
          } catch {
            // Ignore a malformed frame; the next snapshot replaces state.
          }
        }
        boundary = buffer.indexOf('\n\n')
      }
    }
  } finally {
    try {
      await reader.cancel()
    } catch {
      // Already cancelled/closed by the carrier.
    }
  }
}

export { messageOf }
