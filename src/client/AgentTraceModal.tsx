/** Agent reasoning browser: author attempts and review rounds with reasoning, messages and tool calls. */
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import type { AgentTrace, AgentTraceEntry } from '../core/agent-trace.ts'
import type { Task } from '../core/types.ts'
import { traceGroups, type AgentTraceGroup } from './agent-trace-model.ts'
import { AGENT_TRACE_CSS } from './agent-trace-styles.ts'
import type { AgentTraceCopy } from './agent-trace-strings.ts'
import { useDialogFocus } from './dialog.ts'
import { Icon, type IconName } from './icons.tsx'
import { clip } from './model.ts'

export interface AgentTraceModalProps {
  task: Task
  trace: AgentTrace | undefined
  copy: AgentTraceCopy
  onClose: () => void
}

const ENTRY_ICON: Record<AgentTraceEntry['kind'], IconName> = {
  reasoning: 'sparkles',
  message: 'message',
  tool_call: 'terminal',
  tool_result: 'terminal',
}

function entryLabel(entry: AgentTraceEntry, copy: AgentTraceCopy): string {
  if (entry.kind === 'reasoning') return copy.reasoning
  if (entry.kind === 'message') return copy.message
  if (entry.kind === 'tool_call') return copy.toolCall(entry.toolName ?? '—')
  return copy.toolResult(entry.toolName ?? copy.toolResultUnknown)
}

function entryMeta(entry: AgentTraceEntry, copy: AgentTraceCopy): string {
  const parts: string[] = []
  if (entry.model !== undefined && entry.model !== '') parts.push(copy.model(entry.model))
  if (entry.step !== undefined) parts.push(copy.step(entry.step))
  return parts.join(' · ')
}

function TraceEntryBody({ entry, copy }: { entry: AgentTraceEntry; copy: AgentTraceCopy }): ReactElement {
  if (entry.kind === 'reasoning' || entry.kind === 'message') {
    return <div className="orch-trace-text">{entry.text ?? ''}</div>
  }
  if (entry.kind === 'tool_call') {
    return (
      <details className="orch-trace-details">
        <summary>{copy.toolArgs}</summary>
        <pre className="orch-trace-code">{entry.arguments ?? '—'}</pre>
      </details>
    )
  }
  return (
    <details className="orch-trace-details">
      <summary>{copy.toolOutput}</summary>
      {entry.text !== undefined && entry.text !== '' ? <pre className="orch-trace-code">{entry.text}</pre> : <div className="orch-hint">{copy.toolOutputEmpty}</div>}
    </details>
  )
}

function TraceEntryView({ entry, copy }: { entry: AgentTraceEntry; copy: AgentTraceCopy }): ReactElement {
  const meta = entryMeta(entry, copy)
  return (
    <article className="orch-trace-entry" data-kind={entry.kind} data-ok={entry.ok === false ? 'false' : undefined} data-incomplete={entry.incomplete === true ? 'true' : undefined}>
      <div className="orch-trace-entry-head">
        <Icon name={ENTRY_ICON[entry.kind]} size={12} />
        <span>{entryLabel(entry, copy)}</span>
        {entry.incomplete === true ? <span className="orch-pill orch-pill-xs" data-tone="warn">{copy.incomplete}</span> : null}
        {entry.ok === false ? <span className="orch-pill orch-pill-xs" data-tone="danger">{copy.toolError}</span> : null}
        {meta !== '' ? <span className="orch-trace-entry-meta">{meta}</span> : null}
      </div>
      <TraceEntryBody entry={entry} copy={copy} />
    </article>
  )
}

function groupMeta(group: AgentTraceGroup, copy: AgentTraceCopy): string {
  const parts: string[] = [group.roleId]
  if (group.stage === 'review' && group.round !== undefined) parts.push(copy.round(group.round))
  if (group.stage === 'author' && group.attempt !== undefined) parts.push(copy.attempt(group.attempt))
  parts.push(copy.entries(group.entries.length))
  return parts.join(' · ')
}

function TraceGroups({ groups, activeKey, copy, onSelect }: { groups: readonly AgentTraceGroup[]; activeKey: string | null; copy: AgentTraceCopy; onSelect: (key: string) => void }): ReactElement {
  return (
    <nav className="orch-trace-groups" aria-label={copy.groupsAria}>
      {groups.map(group => (
        <button
          key={group.key}
          type="button"
          className="orch-trace-group"
          aria-current={group.key === activeKey ? 'true' : undefined}
          onClick={() => { onSelect(group.key) }}
        >
          <span className="orch-trace-group-top">
            <Icon name={group.stage === 'author' ? 'edit' : 'eye'} size={12} />
            <span>{group.stage === 'author' ? copy.author : copy.review}</span>
          </span>
          <span className="orch-trace-group-meta">{groupMeta(group, copy)}</span>
          {group.models.length > 0 ? <span className="orch-trace-group-models">{group.models.map(model => copy.model(model)).join(' · ')}</span> : null}
        </button>
      ))}
    </nav>
  )
}

function GroupBadges({ group, copy }: { group: AgentTraceGroup; copy: AgentTraceCopy }): ReactElement {
  return (
    <div className="orch-trace-badges">
      <span className="orch-pill orch-pill-xs" data-tone="violet"><Icon name="sparkles" size={9} />{group.reasoningCount}</span>
      <span className="orch-pill orch-pill-xs" data-tone="neutral"><Icon name="terminal" size={9} />{group.toolCount}</span>
      {group.incompleteCount > 0 ? <span className="orch-pill orch-pill-xs" data-tone="warn">{copy.incomplete}: {group.incompleteCount}</span> : null}
    </div>
  )
}

function TraceGroupHead({ group, copy }: { group: AgentTraceGroup; copy: AgentTraceCopy }): ReactElement {
  const stage = group.stage === 'author' ? copy.author : copy.review
  const scope = group.stage === 'review' ? (group.round !== undefined ? copy.round(group.round) : '') : (group.attempt !== undefined ? copy.attempt(group.attempt) : '')
  return (
    <div className="orch-trace-head">
      <div className="orch-trace-head-title">
        <Icon name={group.stage === 'author' ? 'edit' : 'eye'} size={13} />
        {stage} · {group.roleId}
        {scope !== '' ? <span className="orch-pill orch-pill-xs" data-tone="violet">{scope}</span> : null}
      </div>
      <div className="orch-trace-head-meta">
        <span>{groupMeta(group, copy)}</span>
        {group.models.map(model => <span key={model}>{copy.model(model)}</span>)}
      </div>
      <GroupBadges group={group} copy={copy} />
    </div>
  )
}

function TraceGroupView({ group, trace, copy }: { group: AgentTraceGroup; trace: AgentTrace | undefined; copy: AgentTraceCopy }): ReactElement {
  return (
    <>
      <TraceGroupHead group={group} copy={copy} />
      {trace?.truncated === true ? (
        <div className="orch-trace-note" role="status"><Icon name="alert" size={13} /><span>{copy.truncated}</span></div>
      ) : null}
      {group.reasoningCount === 0 ? (
        <div className="orch-trace-note" role="note"><Icon name="info" size={13} /><span>{copy.noReasoning}</span></div>
      ) : null}
      <div className="orch-trace-list">
        {group.entries.map(entry => <TraceEntryView key={entry.id} entry={entry} copy={copy} />)}
      </div>
    </>
  )
}

export function AgentTraceModal({ task, trace, copy, onClose }: AgentTraceModalProps): ReactElement {
  const modalRef = useRef<HTMLDivElement | null>(null)
  const groups = useMemo(() => traceGroups(trace?.entries ?? []), [trace])
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const activeKey = selectedKey !== null && groups.some(group => group.key === selectedKey) ? selectedKey : (groups[0]?.key ?? null)
  const selected = groups.find(group => group.key === activeKey)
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
      <style>{AGENT_TRACE_CSS}</style>
      <div className="orch-modal orch-trace-modal" role="dialog" aria-modal="true" aria-label={copy.title} ref={modalRef}>
        <div className="orch-modal-head">
          <span className="orch-settings-icon"><Icon name="sparkles" size={15} /></span>
          <div className="orch-modal-head-text">
            <h2 className="orch-modal-title">{copy.title}</h2>
            <p className="orch-modal-sub">{copy.subtitle(task.key, clip(task.title, 72))}</p>
          </div>
          <button type="button" className="orch-icon-btn" onClick={onClose} aria-label={copy.close} title={copy.close} data-autofocus>
            <Icon name="x" size={14} />
          </button>
        </div>
        {groups.length === 0 ? (
          <div className="orch-trace-empty" role="status">
            <Icon name="sparkles" size={22} />
            <div>{copy.empty}</div>
            <div className="orch-trace-empty-hint">{copy.emptyHint}</div>
          </div>
        ) : (
          <div className="orch-trace-body">
            <TraceGroups groups={groups} activeKey={activeKey} copy={copy} onSelect={setSelectedKey} />
            <section className="orch-trace-view" aria-label={copy.viewAria} aria-live="polite">
              {selected !== undefined ? <TraceGroupView group={selected} trace={trace} copy={copy} /> : null}
            </section>
          </div>
        )}
      </div>
    </div>
  )
}
