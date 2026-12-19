/**
 * Exact Fetch routes registered on DSH Connection's authenticated `/api`
 * channel. Connection enforces Host/Origin trust and the signed browser cookie
 * before these handlers run; only the owner Peer reaches an exact route.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { ConnectionFetchRoute } from '@deepseek-ai/dsh-client-connection'
import {
  BOARD_CARDS_PATH,
  BOARD_EVENTS_PATH,
  BOARD_MOVE_PATH,
  BOARD_PATH,
  COLUMN_ORDER,
  SSE_HEARTBEAT_MS,
  isBoardColumnId,
  type BoardColumnId,
  type BoardSnapshot,
} from './shared.ts'
import { BoardError, type HelloBoard } from './board.ts'

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
} as const

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS })
}

async function readJsonObject(request: Request): Promise<Record<string, unknown> | undefined> {
  try {
    const value: unknown = await request.json()
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
    return value as Record<string, unknown>
  } catch {
    return undefined
  }
}

/** GET /api/orchestrator-hello/board -> current snapshot */
export async function handleGetBoard(board: HelloBoard): Promise<Response> {
  return json(200, board.snapshot())
}

/** POST /api/orchestrator-hello/board/cards { title } -> { card, snapshot } */
export async function handleAddCard(board: HelloBoard, request: Request): Promise<Response> {
  const payload = await readJsonObject(request)
  if (payload === undefined) return json(400, { error: 'invalid-json' })
  const title = payload.title
  if (typeof title !== 'string') return json(400, { error: 'invalid-title' })
  try {
    const card = board.addCard(title)
    return json(201, { card, snapshot: board.snapshot() })
  } catch (error) {
    if (error instanceof BoardError) return json(400, { error: error.code })
    throw error
  }
}

/** POST /api/orchestrator-hello/board/move { id, column } -> { card, snapshot } */
export async function handleMoveCard(board: HelloBoard, request: Request): Promise<Response> {
  const payload = await readJsonObject(request)
  if (payload === undefined) return json(400, { error: 'invalid-json' })
  const id = payload.id
  const column = payload.column
  if (typeof id !== 'string' || !isBoardColumnId(column)) return json(400, { error: 'invalid-request' })
  try {
    const card = board.moveCard(id, column)
    return json(200, { card, snapshot: board.snapshot() })
  } catch (error) {
    if (error instanceof BoardError) {
      return json(error.code === 'unknown-card' ? 404 : 400, { error: error.code })
    }
    throw error
  }
}

/**
 * GET /api/orchestrator-hello/board/events -> text/event-stream
 *
 * Sends a full `snapshot` event on connect (and after every mutation), plus
 * `: keep-alive` comments. The handler closes its stream and unsubscribes when
 * the carrier aborts (client disconnect or host teardown), which matters: the
 * Connection bridge keeps draining a response body after abort, so a stream
 * that ignored `request.signal` would leak until the next event.
 */
export function handleBoardEvents(board: HelloBoard, request: Request): Response {
  const encoder = new TextEncoder()
  let close = (): void => {}

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false
      let heartbeat: ReturnType<typeof setInterval> | undefined
      let unsubscribe: (() => void) | undefined

      const write = (text: string): void => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(text))
        } catch {
          close()
        }
      }

      const sendSnapshot = (snapshot: BoardSnapshot): void => {
        write(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`)
      }

      close = (): void => {
        if (closed) return
        closed = true
        if (heartbeat !== undefined) {
          clearInterval(heartbeat)
          heartbeat = undefined
        }
        unsubscribe?.()
        unsubscribe = undefined
        request.signal.removeEventListener('abort', close)
        try {
          controller.close()
        } catch {
          // Already closed or cancelled by the carrier.
        }
      }

      if (request.signal.aborted) {
        close()
        return
      }
      request.signal.addEventListener('abort', close, { once: true })
      sendSnapshot(board.snapshot())
      unsubscribe = board.subscribe(sendSnapshot)
      heartbeat = setInterval(() => { write(': keep-alive\n\n') }, SSE_HEARTBEAT_MS)
      heartbeat.unref?.()
    },
    cancel() {
      close()
    },
  })

  return new Response(stream, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
    },
  })
}

/**
 * Build the exact Fetch route table. `path` is the FULL browser path including
 * Connection's `/api` prefix: `connection.fetch.register` validates it with
 * `endpointFromPath('/api', path)` and stores it under the request pathname.
 * Every segment must match `[A-Za-z0-9_$.-]+` (no `@`, no empty segment).
 */
export function createBoardRoutes(board: HelloBoard): ConnectionFetchRoute[] {
  return [
    {
      path: BOARD_PATH,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: () => handleGetBoard(board),
    },
    {
      path: BOARD_EVENTS_PATH,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: request => Promise.resolve(handleBoardEvents(board, request)),
    },
    {
      path: BOARD_CARDS_PATH,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: request => handleAddCard(board, request),
    },
    {
      path: BOARD_MOVE_PATH,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: request => handleMoveCard(board, request),
    },
  ]
}

/**
 * Register the routes while a `connection` service is available. Call inside
 * `ctx.inject(['connection'], scope => registerBoardRoutes(scope, board))` so
 * profiles without Connection (headless, TUI) still load the host service.
 */
export function registerBoardRoutes(scope: Context, board: HelloBoard): void {
  for (const route of createBoardRoutes(board)) {
    scope.effect(() => scope.connection.fetch.register(route), `orchestrator-hello: ${route.path}`)
  }
}

/** Re-exported so tests can assert the wire column set without duplicating it. */
export const BOARD_COLUMNS: readonly BoardColumnId[] = COLUMN_ORDER
