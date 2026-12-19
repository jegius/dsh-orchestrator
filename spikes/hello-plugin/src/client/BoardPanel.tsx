/**
 * Main-panel Kanban view. React 18 + inline styles only: no CSS module
 * toolchain and no runtime value imports from another feature plugin.
 */
import {
  useEffect,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
// Type-only: loads the ui-layout 'main' keyed slot declaration and ctx.layout.
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import {
  COLUMN_TITLES,
  nextBoardColumn,
  type BoardCard,
  type BoardColumnId,
  type BoardSnapshot,
} from '../shared.ts'
import {
  addBoardCard,
  consumeBoardEvents,
  fetchBoardSnapshot,
  messageOf,
  moveBoardCard,
  openBoardEvents,
} from './board-api.ts'

/** Callbacks injected from the client plugin's apply closure. */
export interface BoardPanelInjected {
  /** Focus the board via `ctx.layout.selectPanel(PANEL_ID)`. */
  readonly openBoard: () => void
  /** Return to the conversation via `ctx.layout.selectPanel(null)`. */
  readonly showConversation: () => void
}

export type BoardPanelProps = BoardPanelInjected & PropsRuntime<'main'>

type LiveState = 'connecting' | 'live' | 'offline'

const RECONNECT_DELAY_MS = 1_500

function moveLabel(column: BoardColumnId): string {
  switch (column) {
    case 'backlog': return 'Start'
    case 'doing': return 'Finish'
    case 'done': return 'Reopen'
  }
}

function liveLabel(live: LiveState): string {
  switch (live) {
    case 'live': return 'Live'
    case 'connecting': return 'Connecting'
    case 'offline': return 'Reconnecting'
  }
}

const liveColor: Record<LiveState, string> = {
  live: '#2f9e6b',
  connecting: '#c79a2e',
  offline: '#c0564b',
}

export function BoardPanel({ openBoard, showConversation }: BoardPanelProps): ReactNode {
  const [snapshot, setSnapshot] = useState<BoardSnapshot | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [live, setLive] = useState<LiveState>('connecting')
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [retryNonce, setRetryNonce] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let disposed = false
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined
    let streamController: AbortController | undefined

    const applySnapshot = (next: BoardSnapshot): void => {
      if (disposed) return
      setSnapshot(next)
      setError(undefined)
    }

    const connect = async (): Promise<void> => {
      if (disposed) return
      streamController?.abort()
      streamController = new AbortController()
      const streamSignal = streamController.signal
      if (!disposed) setLive('connecting')
      try {
        const response = await openBoardEvents(streamSignal)
        if (!disposed) setLive('live')
        await consumeBoardEvents(response, applySnapshot, streamSignal)
        if (!disposed) setLive('offline')
      } catch (streamError) {
        if (disposed || streamSignal.aborted) return
        setLive('offline')
        if (snapshot === undefined) setError(messageOf(streamError))
      }
      if (disposed) return
      reconnectTimer = setTimeout(() => { void connect() }, RECONNECT_DELAY_MS)
    }

    void (async () => {
      try {
        applySnapshot(await fetchBoardSnapshot(controller.signal))
      } catch (loadError) {
        if (!disposed && !controller.signal.aborted) setError(messageOf(loadError))
      }
      if (!disposed) await connect()
    })()

    return () => {
      disposed = true
      controller.abort()
      streamController?.abort()
      if (reconnectTimer !== undefined) clearTimeout(reconnectTimer)
    }
    // Re-run only for an explicit retry; closure state is intentionally read at mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryNonce])

  const submitCard = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const title = draft.trim()
    if (title === '' || busy) return
    setBusy(true)
    setError(undefined)
    try {
      setSnapshot(await addBoardCard(title))
      setDraft('')
    } catch (mutationError) {
      setError(messageOf(mutationError))
    } finally {
      setBusy(false)
    }
  }

  const moveCard = async (card: BoardCard): Promise<void> => {
    if (busy) return
    setBusy(true)
    setError(undefined)
    try {
      setSnapshot(await moveBoardCard(card.id, nextBoardColumn(card.column)))
    } catch (mutationError) {
      setError(messageOf(mutationError))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={styles.page}>
      <header style={styles.header}>
        <div style={styles.headingGroup}>
          <h1 style={styles.title}>{snapshot?.title ?? 'Orchestrator board'}</h1>
          <span style={styles.live} aria-live="polite">
            <span style={{ ...styles.liveDot, background: liveColor[live] }} aria-hidden="true" />
            {liveLabel(live)}
          </span>
        </div>
        <div style={styles.actions}>
          <button type="button" style={styles.secondaryButton} onClick={showConversation}>
            ← Conversation
          </button>
          <button type="button" style={styles.secondaryButton} onClick={openBoard}>
            Board
          </button>
        </div>
      </header>

      <form style={styles.form} onSubmit={(event) => { void submitCard(event) }}>
        <input
          style={styles.input}
          value={draft}
          maxLength={200}
          onChange={(event) => { setDraft(event.target.value) }}
          placeholder="Add a card to Backlog…"
          aria-label="New card title"
        />
        <button type="submit" style={styles.primaryButton} disabled={busy || draft.trim() === ''}>
          {busy ? 'Saving…' : 'Add card'}
        </button>
      </form>

      {error !== undefined && (
        <div role="alert" style={styles.error}>
          <span>{error}</span>
          {snapshot === undefined && (
            <button type="button" style={styles.errorButton} onClick={() => { setError(undefined); setRetryNonce(value => value + 1) }}>
              Retry
            </button>
          )}
        </div>
      )}

      {snapshot === undefined
        ? (
          <div style={styles.empty} role="status">
            {error === undefined ? 'Loading board…' : 'Board unavailable.'}
          </div>
          )
        : (
          <div style={styles.columns}>
            {snapshot.columns.map(column => (
              <section key={column.id} style={styles.column} aria-label={`${column.title} column`}>
                <div style={styles.columnHeader}>
                  <h2 style={styles.columnTitle}>{column.title}</h2>
                  <span style={styles.count}>{column.cards.length}</span>
                </div>
                <div style={styles.cardList}>
                  {column.cards.length === 0 && <p style={styles.emptyColumn}>No cards</p>}
                  {column.cards.map(card => (
                    <article key={card.id} style={styles.card}>
                      <p style={styles.cardTitle}>{card.title}</p>
                      <div style={styles.cardFooter}>
                        <span style={styles.cardColumn}>{COLUMN_TITLES[card.column]}</span>
                        <button
                          type="button"
                          style={styles.cardButton}
                          disabled={busy}
                          onClick={() => { void moveCard(card) }}
                          aria-label={`${moveLabel(card.column)} ${card.title}`}
                        >
                          {moveLabel(card.column)} →
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </div>
          )}
    </div>
  )
}

const styles = {
  page: {
    display: 'flex',
    flexDirection: 'column',
    gap: '14px',
    height: '100%',
    minHeight: 0,
    overflow: 'hidden',
    boxSizing: 'border-box',
    padding: '24px 28px',
    color: 'inherit',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '16px',
    flexWrap: 'wrap',
  },
  headingGroup: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '12px',
    flexWrap: 'wrap',
  },
  title: {
    margin: 0,
    fontSize: '20px',
    fontWeight: 650,
    letterSpacing: '-0.01em',
  },
  live: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '12px',
    opacity: 0.72,
  },
  liveDot: {
    width: '7px',
    height: '7px',
    borderRadius: '999px',
    display: 'inline-block',
  },
  actions: {
    display: 'flex',
    gap: '8px',
  },
  secondaryButton: {
    padding: '6px 10px',
    borderRadius: '8px',
    border: '1px solid rgba(127, 127, 127, 0.3)',
    background: 'rgba(127, 127, 127, 0.1)',
    color: 'inherit',
    font: 'inherit',
    fontSize: '13px',
    cursor: 'pointer',
  },
  form: {
    display: 'flex',
    gap: '8px',
  },
  input: {
    flex: '1 1 auto',
    minWidth: 0,
    padding: '8px 10px',
    borderRadius: '8px',
    border: '1px solid rgba(127, 127, 127, 0.3)',
    background: 'rgba(127, 127, 127, 0.08)',
    color: 'inherit',
    font: 'inherit',
    fontSize: '13px',
    outline: 'none',
  },
  primaryButton: {
    padding: '8px 14px',
    borderRadius: '8px',
    border: '1px solid transparent',
    background: '#4d6bfe',
    color: '#fff',
    font: 'inherit',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
    opacity: 1,
  },
  error: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    padding: '8px 12px',
    borderRadius: '8px',
    border: '1px solid rgba(192, 86, 75, 0.45)',
    background: 'rgba(192, 86, 75, 0.12)',
    fontSize: '13px',
  },
  errorButton: {
    padding: '4px 10px',
    borderRadius: '6px',
    border: '1px solid rgba(127, 127, 127, 0.35)',
    background: 'transparent',
    color: 'inherit',
    font: 'inherit',
    fontSize: '12px',
    cursor: 'pointer',
  },
  empty: {
    flex: '1 1 auto',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '13px',
    opacity: 0.7,
    border: '1px dashed rgba(127, 127, 127, 0.3)',
    borderRadius: '12px',
  },
  columns: {
    flex: '1 1 auto',
    minHeight: 0,
    overflow: 'auto',
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(200px, 1fr))',
    gap: '14px',
    alignItems: 'start',
    paddingBottom: '8px',
  },
  column: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    padding: '12px',
    borderRadius: '12px',
    background: 'rgba(127, 127, 127, 0.07)',
    border: '1px solid rgba(127, 127, 127, 0.16)',
  },
  columnHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px',
  },
  columnTitle: {
    margin: 0,
    fontSize: '13px',
    fontWeight: 650,
    letterSpacing: '0.01em',
  },
  count: {
    minWidth: '22px',
    padding: '1px 7px',
    borderRadius: '999px',
    background: 'rgba(127, 127, 127, 0.16)',
    fontSize: '11px',
    textAlign: 'center',
    opacity: 0.85,
  },
  cardList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  emptyColumn: {
    margin: 0,
    padding: '10px 4px',
    fontSize: '12px',
    opacity: 0.5,
  },
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    padding: '10px 10px 8px',
    borderRadius: '10px',
    background: 'rgba(127, 127, 127, 0.1)',
    border: '1px solid rgba(127, 127, 127, 0.22)',
  },
  cardTitle: {
    margin: 0,
    fontSize: '13px',
    lineHeight: 1.45,
    overflowWrap: 'anywhere',
  },
  cardFooter: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px',
  },
  cardColumn: {
    fontSize: '11px',
    opacity: 0.55,
  },
  cardButton: {
    padding: '3px 8px',
    borderRadius: '6px',
    border: '1px solid rgba(127, 127, 127, 0.3)',
    background: 'rgba(127, 127, 127, 0.1)',
    color: 'inherit',
    font: 'inherit',
    fontSize: '11px',
    cursor: 'pointer',
  },
} satisfies Record<string, CSSProperties>
