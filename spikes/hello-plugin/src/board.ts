/**
 * In-memory Kanban board service. The spike keeps state in the host process;
 * the product should persist it (e.g. under `$DSH_HOME/orchestrator`) and
 * serialize read-modify-write mutations.
 */
import { randomUUID } from 'node:crypto'
import {
  BOARD_TITLE,
  COLUMN_ORDER,
  COLUMN_TITLES,
  isBoardColumnId,
  type BoardCard,
  type BoardColumn,
  type BoardColumnId,
  type BoardSnapshot,
} from './shared.ts'

export const MAX_CARD_TITLE_LENGTH = 200

export type BoardErrorCode = 'invalid-title' | 'invalid-column' | 'unknown-card'

export class BoardError extends Error {
  constructor(readonly code: BoardErrorCode, message: string) {
    super(message)
    this.name = 'BoardError'
  }
}

export class HelloBoard {
  private readonly cards: BoardCard[] = [
    {
      id: randomUUID(),
      title: 'Verify host routes inside Connection auth',
      column: 'doing',
      createdAt: new Date().toISOString(),
    },
    {
      id: randomUUID(),
      title: 'Verify sidebar.panellist + main slot registration',
      column: 'backlog',
      createdAt: new Date().toISOString(),
    },
  ]

  private revision = 0
  private updatedAt = new Date().toISOString()
  private readonly listeners = new Set<(snapshot: BoardSnapshot) => void>()

  /** Number of live SSE subscribers; useful for leak checks in tests. */
  get listenerCount(): number {
    return this.listeners.size
  }

  snapshot(): BoardSnapshot {
    const columns: BoardColumn[] = COLUMN_ORDER.map(id => ({
      id,
      title: COLUMN_TITLES[id],
      cards: this.cards.filter(card => card.column === id),
    }))
    return {
      title: BOARD_TITLE,
      revision: this.revision,
      updatedAt: this.updatedAt,
      columns,
    }
  }

  addCard(title: string): BoardCard {
    const trimmed = title.trim()
    if (trimmed === '' || trimmed.length > MAX_CARD_TITLE_LENGTH) {
      throw new BoardError('invalid-title', `title must be 1..${MAX_CARD_TITLE_LENGTH} characters`)
    }
    const card: BoardCard = {
      id: randomUUID(),
      title: trimmed,
      column: 'backlog',
      createdAt: new Date().toISOString(),
    }
    this.cards.push(card)
    this.publish()
    return card
  }

  moveCard(id: string, column: BoardColumnId): BoardCard {
    if (!isBoardColumnId(column)) throw new BoardError('invalid-column', `unknown column ${String(column)}`)
    const card = this.cards.find(candidate => candidate.id === id)
    if (card === undefined) throw new BoardError('unknown-card', `unknown card ${id}`)
    if (card.column === column) return card
    const moved: BoardCard = { ...card, column }
    const index = this.cards.indexOf(card)
    this.cards[index] = moved
    this.publish()
    return moved
  }

  subscribe(listener: (snapshot: BoardSnapshot) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private publish(): void {
    this.revision += 1
    this.updatedAt = new Date().toISOString()
    const snapshot = this.snapshot()
    for (const listener of [...this.listeners]) {
      try {
        listener(snapshot)
      } catch (error) {
        // One broken subscriber must not block other streams or the mutation.
        console.warn('[orchestrator-hello] board subscriber failed:', error)
      }
    }
  }
}
