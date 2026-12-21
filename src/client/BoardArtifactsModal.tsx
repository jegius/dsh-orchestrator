/** Board artifacts browser: lists the final artifact and every task artifact; reads them without leaving the board. */
import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { OrchestratorClient } from './api.ts'
import { BoardArtifactPreview } from './BoardArtifactPreview.tsx'
import type { Run, TaskId } from '../core/types.ts'
import type { BoardArtifactEntry } from './board-artifacts-model.ts'
import { useDialogFocus } from './dialog.ts'
import { Icon } from './icons.tsx'
import { clip } from './model.ts'
import { TaskArtifactSection } from './TaskArtifactSection.tsx'
import { artifactView } from './task-artifact-model.ts'
import type { Lang, Translate } from './strings.ts'
import { StatusPill } from './ui.tsx'

export interface BoardArtifactsModalProps {
  run: Run
  entries: readonly BoardArtifactEntry[]
  selectedKey: string | null
  selected: BoardArtifactEntry | undefined
  t: Translate
  lang: Lang
  client?: OrchestratorClient
  onSelect: (key: string) => void
  onClose: () => void
  onOpenFinal: (runId: string) => void
  onOpenTask: (taskId: TaskId) => void
}

function entryTitle(entry: BoardArtifactEntry, t: Translate): string {
  return entry.kind === 'final' ? t('board.artifacts.final') : entry.title
}

function entryMeta(entry: BoardArtifactEntry, t: Translate): string {
  return entry.kind === 'final' ? t('board.artifacts.finalKicker') : t('board.artifacts.taskKicker', { key: entry.taskKey ?? '' })
}

function ArtifactsList({ entries, selectedKey, t, onSelect }: { entries: readonly BoardArtifactEntry[]; selectedKey: string | null; t: Translate; onSelect: (key: string) => void }): ReactElement {
  return (
    <nav className="orch-board-artifacts-list" aria-label={t('board.artifacts.listAria')}>
      {entries.map(entry => (
        <button
          key={entry.key}
          type="button"
          className="orch-board-artifact-item"
          aria-current={entry.key === selectedKey ? 'true' : undefined}
          onClick={() => { onSelect(entry.key) }}
        >
          <span className="orch-board-artifact-item-top">
            <Icon name={entry.kind === 'final' ? 'layers' : 'file'} size={12} />
            <span>{entryTitle(entry, t)}</span>
          </span>
          <span className="orch-board-artifact-item-meta">{entryMeta(entry, t)}</span>
          {entry.summary.trim() !== '' ? <span className="orch-board-artifact-item-summary">{clip(entry.summary.trim(), 96)}</span> : null}
        </button>
      ))}
    </nav>
  )
}

function ArtifactActions({ entry, run, t, onOpenFinal, onOpenTask }: { entry: BoardArtifactEntry; run: Run; t: Translate; onOpenFinal: (runId: string) => void; onOpenTask: (taskId: TaskId) => void }): ReactElement | null {
  if (entry.kind === 'final') {
    return (
      <button type="button" className="orch-btn orch-btn-primary orch-btn-sm" onClick={() => { onOpenFinal(run.id) }}>
        <Icon name="file" size={12} />{t('board.artifacts.openFinal')}
      </button>
    )
  }
  const taskId = entry.taskId
  if (taskId === undefined) return null
  return (
    <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={() => { onOpenTask(taskId) }}>
      <Icon name="board" size={12} />{t('board.artifacts.openTask')}
    </button>
  )
}

function ArtifactDetail({ entry, run, t, lang, client, onOpenFinal, onOpenTask }: { entry: BoardArtifactEntry; run: Run; t: Translate; lang: Lang; client?: OrchestratorClient; onOpenFinal: (runId: string) => void; onOpenTask: (taskId: TaskId) => void }): ReactElement {
  const [collapsed, setCollapsed] = useState(false)
  const artifact = artifactView(entry.artifact, !collapsed, t)
  return (
    <div className="orch-board-artifact-detail">
      <div className="orch-board-artifact-head">
        <div className="orch-board-artifact-headtext">
          <div className="orch-board-artifact-kicker">
            <Icon name={entry.kind === 'final' ? 'layers' : 'file'} size={11} />
            <span>{entryMeta(entry, t)}</span>
            {entry.taskStatus !== undefined ? <StatusPill status={entry.taskStatus} t={t} small /> : null}
          </div>
          <h3 className="orch-board-artifact-title">{entryTitle(entry, t)}</h3>
        </div>
        <div className="orch-board-artifact-actions">
          <ArtifactActions entry={entry} run={run} t={t} onOpenFinal={onOpenFinal} onOpenTask={onOpenTask} />
        </div>
      </div>
      {entry.kind === 'final' ? <p className="orch-hint">{t('board.artifacts.finalHint')}</p> : null}
      {client !== undefined ? <BoardArtifactPreview entry={entry} run={run} client={client} t={t} lang={lang} /> : null}
      <TaskArtifactSection artifact={artifact} onToggleContent={() => { setCollapsed(previous => !previous) }} t={t} lang={lang} title={t('board.artifacts.content')} />
    </div>
  )
}

export function BoardArtifactsModal({ run, entries, selectedKey, selected, t, lang, client, onSelect, onClose, onOpenFinal, onOpenTask }: BoardArtifactsModalProps): ReactElement {
  const modalRef = useRef<HTMLDivElement | null>(null)
  useDialogFocus(modalRef)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => { window.removeEventListener('keydown', onKeyDown, true) }
  }, [onClose])
  return (
    <div className="orch-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
      <div className="orch-modal orch-board-artifacts-modal" role="dialog" aria-modal="true" aria-label={t('board.artifacts.title')} ref={modalRef}>
        <div className="orch-modal-head">
          <span className="orch-settings-icon"><Icon name="file" size={15} /></span>
          <div className="orch-modal-head-text">
            <h2 className="orch-modal-title">{t('board.artifacts.title')}</h2>
            <p className="orch-modal-sub">{t('board.artifacts.subtitle', { request: clip(run.request, 68), n: entries.length })}</p>
          </div>
          <button type="button" className="orch-icon-btn" onClick={onClose} aria-label={t('board.artifacts.close')} title={t('board.artifacts.close')} data-autofocus>
            <Icon name="x" size={14} />
          </button>
        </div>
        {entries.length === 0 ? (
          <div className="orch-board-artifacts-empty" role="status">
            <Icon name="file" size={22} />
            <div>{t('board.artifacts.empty')}</div>
          </div>
        ) : (
          <div className="orch-board-artifacts-body">
            <ArtifactsList entries={entries} selectedKey={selectedKey} t={t} onSelect={onSelect} />
            <section className="orch-board-artifacts-view" aria-label={t('board.artifacts.viewAria')} aria-live="polite">
              {selected !== undefined ? (
                <ArtifactDetail key={selected.key} entry={selected} run={run} t={t} lang={lang} {...(client !== undefined ? { client } : {})} onOpenFinal={onOpenFinal} onOpenTask={onOpenTask} />
              ) : (
                <div className="orch-board-artifacts-empty" role="status">{t('board.artifacts.selectHint')}</div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  )
}
