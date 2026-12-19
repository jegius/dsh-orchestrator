/**
 * Zero-import shared contract between the host and browser halves.
 *
 * Keep this module free of `@deepseek-ai/*` and Node/browser-only imports: it
 * is compiled by BOTH tsc programs (host and client). A single host-side import
 * here would leak host `Context` declarations into the client program.
 */

/** Id shared by the sidebar row, the keyed `main` panel, and `ctx.layout.selectPanel`. */
export const PANEL_ID = 'orchestrator-board'

/** Visible sidebar row title. A product build should replace this with a locale thunk. */
export const PANEL_LABEL = 'Orchestrator'

/** Browser-relative base for the same-origin API (resolved against document.baseURI). */
export const BOARD_BROWSER_BASE = 'api/orchestrator-hello/board'

/** Absolute paths below Connection's `/api` prefix passed to `connection.fetch.register`. */
export const BOARD_PATH = '/api/orchestrator-hello/board'
export const BOARD_EVENTS_PATH = `${BOARD_PATH}/events`
export const BOARD_CARDS_PATH = `${BOARD_PATH}/cards`
export const BOARD_MOVE_PATH = `${BOARD_PATH}/move`

/** SSE keep-alive interval; comments keep proxies and idle sockets from closing the stream. */
export const SSE_HEARTBEAT_MS = 15_000

export const BOARD_TITLE = 'Orchestrator board'
export const COLUMN_ORDER = ['backlog', 'doing', 'done'] as const
export type BoardColumnId = (typeof COLUMN_ORDER)[number]
export const COLUMN_TITLES: Record<BoardColumnId, string> = {
  backlog: 'Backlog',
  doing: 'In progress',
  done: 'Done',
}

export interface BoardCard {
  readonly id: string
  readonly title: string
  readonly column: BoardColumnId
  readonly createdAt: string
}

export interface BoardColumn {
  readonly id: BoardColumnId
  readonly title: string
  readonly cards: readonly BoardCard[]
}

export interface BoardSnapshot {
  readonly title: string
  readonly revision: number
  readonly updatedAt: string
  readonly columns: readonly BoardColumn[]
}

export function isBoardColumnId(value: unknown): value is BoardColumnId {
  return typeof value === 'string' && (COLUMN_ORDER as readonly string[]).includes(value)
}

/** Next column in the Kanban flow; used by the spike's one-click "Move" button. */
export function nextBoardColumn(column: BoardColumnId): BoardColumnId {
  const index = COLUMN_ORDER.indexOf(column)
  return COLUMN_ORDER[(index + 1) % COLUMN_ORDER.length] ?? 'backlog'
}
