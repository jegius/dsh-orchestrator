/** Presentational Kanban task card: renders a precomputed TaskCardModel. */
import type { ReactElement } from 'react'
import type { TaskId } from '../core/types.ts'
import type { TaskCardModel } from './board-task-model.ts'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'
import { RoleLabel, StatusPill, VerdictPill } from './ui.tsx'

export interface TaskCardProps {
  view: TaskCardModel
  selected: boolean
  onSelect: (taskId: TaskId) => void
  t: Translate
}

function TaskCardTop({ view }: { view: TaskCardModel }): ReactElement {
  return (
    <span className="orch-card-top">
      <span className="orch-card-key" title={view.keyTitle}>{view.keyText}</span>
      <RoleLabel role={view.role} />
      <span className="orch-card-stage" title={view.stageTitle}>{view.stageText}</span>
    </span>
  )
}

function TaskCardStatusRow({ view, t }: { view: TaskCardModel; t: Translate }): ReactElement {
  return (
    <span className="orch-card-statusrow">
      <StatusPill status={view.status} t={t} small />
      {view.review !== undefined ? <VerdictPill review={view.review} t={t} small /> : null}
      {view.showRound ? (
        <span className="orch-pill orch-pill-xs" data-tone="neutral" title={view.roundTitle}>
          <Icon name="eye" size={10} />
          {view.roundText}
        </span>
      ) : null}
      {view.showBlocker ? (
        <span className="orch-pill orch-pill-xs" data-tone="danger" title={view.reviewTitle}>
          <span className="orch-pill-dot" aria-hidden="true" />
          {view.blockerText}
        </span>
      ) : null}
      {view.showMajor ? (
        <span className="orch-pill orch-pill-xs" data-tone="warn" title={view.reviewTitle}>
          <span className="orch-pill-dot" aria-hidden="true" />
          {view.majorText}
        </span>
      ) : null}
      {view.showMinor ? (
        <span className="orch-pill orch-pill-xs" data-tone="info" title={view.reviewTitle}>
          <span className="orch-pill-dot" aria-hidden="true" />
          {view.minorText}
        </span>
      ) : null}
    </span>
  )
}

function TaskCardNote({ note, t }: { note: TaskCardModel['note']; t: Translate }): ReactElement | null {
  if (note === undefined) return null
  return (
    <span className="orch-card-note" data-tone={note.tone}>
      {note.isFix ? <span className="orch-note-label">{t('detail.findingFix')}: </span> : null}
      {note.text}
    </span>
  )
}

function TaskCardSkills({ skills }: { skills: TaskCardModel['skills'] }): ReactElement | null {
  if (!skills.show) return null
  return (
    <span className="orch-card-chips" title={skills.title}>
      {skills.chips.map(chip => (
        <span className="orch-chip" key={chip.key}>{chip.label}</span>
      ))}
      {skills.more !== undefined ? <span className="orch-chip" data-tone="accent">{skills.more}</span> : null}
    </span>
  )
}

function TaskCardDeps({ deps }: { deps: TaskCardModel['deps'] }): ReactElement | null {
  if (deps.items.length === 0) return null
  return (
    <span className="orch-card-foot-item orch-card-deps" title={deps.label}>
      <Icon name="gitBranch" size={11} />
      {deps.items.map(dep => (
        <span key={dep.id} className={dep.waiting ? 'orch-dep-wait' : undefined} title={dep.title}>
          {dep.label}
        </span>
      ))}
    </span>
  )
}

function TaskCardFooter({ view, t }: { view: TaskCardModel; t: Translate }): ReactElement {
  return (
    <span className="orch-card-foot">
      <TaskCardDeps deps={view.deps} />
      {view.checks !== undefined ? (
        <span className="orch-card-foot-item" data-tone={view.checks.tone} title={view.checks.title}>
          <Icon name="listChecks" size={11} />
          {view.checks.text}
        </span>
      ) : null}
      <span className="orch-card-foot-spacer" />
      {view.traceChip !== undefined ? (
        <span className="orch-card-foot-item orch-card-trace-chip" title={t('card.traceChipTitle')}>
          <Icon name="sparkles" size={11} />
          {view.traceChip}
        </span>
      ) : null}
      {view.artifactChip !== undefined ? (
        <span className="orch-card-foot-item orch-card-artifact-chip" title={t('board.artifacts.cardChipTitle')}>
          <Icon name="file" size={11} />
          {view.artifactChip}
        </span>
      ) : null}
      {view.attempts !== undefined ? (
        <span className="orch-card-foot-item" title={view.attempts.title}>
          <Icon name="rotate" size={11} />
          {view.attempts.text}
        </span>
      ) : null}
      {view.manualAccepted !== undefined ? (
        <span className="orch-card-foot-item" title={view.manualAccepted}>
          <Icon name="edit" size={11} />
          {view.manualAccepted}
        </span>
      ) : null}
    </span>
  )
}

export function TaskCard({ view, selected, onSelect, t }: TaskCardProps): ReactElement {
  return (
    <button
      type="button"
      id={`orch-card-${view.id}`}
      className="orch-card"
      data-task-id={view.id}
      data-status={view.status}
      data-selected={selected ? 'true' : undefined}
      aria-current={selected ? 'true' : undefined}
      title={view.openTitle}
      onClick={() => { onSelect(view.id) }}
    >
      <TaskCardTop view={view} />
      <span className="orch-card-title">{view.title}</span>
      <TaskCardStatusRow view={view} t={t} />
      <TaskCardNote note={view.note} t={t} />
      <TaskCardSkills skills={view.skills} />
      <TaskCardFooter view={view} t={t} />
      <span className="orch-sr-only">{view.srText}</span>
    </button>
  )
}
