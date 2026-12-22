/** Live final-gate progress + reasoning trace: status, model/step meta, inline trace entries and full browser entry. */
import { useEffect, useRef, type ReactElement } from 'react'
import type { AgentTrace, AgentTraceEntry } from '../core/agent-trace.ts'
import type { OrchestratorState, Run } from '../core/types.ts'
import { AGENT_TRACE_CSS } from './agent-trace-styles.ts'
import type { AgentTraceCopy } from './agent-trace-strings.ts'
import { finalGateLiveView, finalGatePhase, finalGateRoleLabel, finalGateTraceCopy } from './final-gate-live.ts'
import { Icon, type IconName } from './icons.tsx'
import { formatDuration } from './model.ts'
import type { Lang, Translate } from './strings.ts'
import { TraceEntryBody } from './TraceEntryBody.tsx'
import { TRACE_RICH_CSS } from './trace-rich-styles.ts'
import { CancelRunButton } from './ui.tsx'

const INLINE_TRACE_LIMIT = 16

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

function TraceEntryCard({ entry, copy }: { entry: AgentTraceEntry; copy: AgentTraceCopy }): ReactElement {
  const meta = [entry.model !== undefined && entry.model !== '' ? copy.model(entry.model) : '', entry.step !== undefined ? copy.step(entry.step) : ''].filter(part => part !== '').join(' · ')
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

function TraceEntries({ trace, copy, autoScroll }: { trace: AgentTrace; copy: AgentTraceCopy; autoScroll: boolean }): ReactElement {
  const listRef = useRef<HTMLDivElement | null>(null)
  const count = trace.entries.length
  const lastId = trace.entries[count - 1]?.id ?? ''
  useEffect(() => {
    if (!autoScroll) return
    const list = listRef.current
    if (list !== null) list.scrollTop = list.scrollHeight
  }, [autoScroll, count, lastId])
  return (
    <div className="orch-trace-list orch-final-trace-list" ref={listRef} data-final-trace-list="true">
      {trace.entries.map(entry => <TraceEntryCard key={entry.id} entry={entry} copy={copy} />)}
    </div>
  )
}

function traceMetaParts(live: ReturnType<typeof finalGateLiveView>, copy: AgentTraceCopy): string[] {
  const parts: string[] = []
  if (live.model !== undefined && live.model !== '') parts.push(copy.model(live.model))
  if (live.step !== undefined) parts.push(copy.step(live.step))
  if (live.tool !== undefined) parts.push(live.tool)
  return parts
}

function TraceSectionHead({ entries, t, onOpenTrace }: { entries: number; t: Translate; onOpenTrace?: () => void }): ReactElement {
  return (
    <div className="orch-final-trace-head">
      <div className="orch-final-actions-head">
        <Icon name="sparkles" size={12} />
        {t('run.finalGateTraceTitle')}
        <span className="orch-count-pill">{t('run.finalGateTraceCount', { n: entries })}</span>
      </div>
      {onOpenTrace !== undefined && entries > 0 ? (
        <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" data-open-final-trace="true" onClick={onOpenTrace}>
          <Icon name="external" size={12} />{t('run.finalGateTraceOpen')}
        </button>
      ) : null}
    </div>
  )
}

function TraceSectionBody({ trace, copy, phase, t }: { trace: AgentTrace | undefined; copy: AgentTraceCopy; phase: ReturnType<typeof finalGatePhase>; t: Translate }): ReactElement {
  if (trace === undefined || trace.entries.length === 0) {
    return <div className="orch-trace-note" role="status"><Icon name="clock" size={13} /><span>{t('run.finalGateLiveWaiting')}</span></div>
  }
  const total = trace.entries.length
  const visible = total > INLINE_TRACE_LIMIT ? { ...trace, entries: trace.entries.slice(-INLINE_TRACE_LIMIT) } : trace
  return (
    <>
      {trace.truncated === true ? <div className="orch-trace-note" role="status"><Icon name="alert" size={13} /><span>{copy.truncated}</span></div> : null}
      {total > INLINE_TRACE_LIMIT ? <div className="orch-trace-note" role="status"><Icon name="info" size={13} /><span>{t('run.finalGateTraceRecent', { shown: INLINE_TRACE_LIMIT, total })}</span></div> : null}
      <TraceEntries trace={visible} copy={copy} autoScroll={phase === 'running'} />
    </>
  )
}

function SilenceNote({ live, t }: { live: ReturnType<typeof finalGateLiveView>; t: Translate }): ReactElement | null {
  if (live.silenceMs === undefined || live.silenceMs < 20_000) return null
  return (
    <div className="orch-trace-note orch-final-silent" data-final-silent="true" role="status">
      <Icon name="clock" size={13} />
      <span>{t('run.finalGateLiveSilent', { seconds: Math.round(live.silenceMs / 1000), step: live.step ?? '—', tool: live.tool ?? '—' })}</span>
    </div>
  )
}

export interface FinalGateTraceSectionProps {
  state?: OrchestratorState
  run: Run
  t: Translate
  lang: Lang
  nowMs?: number
  onOpenTrace?: () => void
}

/** Reasoning section used both live (inside the running gate panel) and after the verdict/escalation. */
export function FinalGateTraceSection({ state, run, t, lang, nowMs, onOpenTrace }: FinalGateTraceSectionProps): ReactElement | null {
  const phase = finalGatePhase(run)
  const live = finalGateLiveView(run, nowMs)
  const trace = live.trace
  const entries = trace?.entries ?? []
  if (entries.length === 0 && phase === 'idle') return null
  const copy = finalGateTraceCopy(lang, t, finalGateRoleLabel(state, live.roleId))
  const meta = traceMetaParts(live, copy)
  return (
    <section className="orch-final-trace" data-final-trace="true" aria-label={t('run.finalGateTraceTitle')}>
      <style>{AGENT_TRACE_CSS + TRACE_RICH_CSS}</style>
      <TraceSectionHead entries={entries.length} t={t} {...(onOpenTrace !== undefined ? { onOpenTrace } : {})} />
      <SilenceNote live={live} t={t} />
      <p className="orch-hint">{t('run.finalGateTraceHint')}</p>
      {meta.length > 0 ? <div className="orch-final-trace-meta">{meta.join(' · ')}</div> : null}
      <TraceSectionBody trace={trace} copy={copy} phase={phase} t={t} />
    </section>
  )
}

function liveMetaParts(live: ReturnType<typeof finalGateLiveView>, t: Translate, lang: Lang): string[] {
  const parts: string[] = []
  if (live.model !== undefined && live.model !== '') parts.push(live.model)
  if (live.step !== undefined || live.tool !== undefined) parts.push(t('run.finalGateLiveMetaShort', { step: live.step ?? '—', tool: live.tool ?? '—' }))
  if (live.elapsedMs !== undefined) parts.push(t('run.finalGateLiveElapsed', { duration: formatDuration(live.elapsedMs, lang) }))
  if (live.entries > 0) parts.push(t('run.finalGateTraceCount', { n: live.entries }))
  return parts
}

function LiveStatus({ role, phase, meta, t }: { role: string; phase: ReturnType<typeof finalGatePhase>; meta: readonly string[]; t: Translate }): ReactElement {
  return (
    <div className="orch-final-live-status" role="status" aria-live="polite">
      <span className="orch-final-live-spin"><Icon name="rotate" size={15} className="orch-spin" /></span>
      <div className="orch-final-live-status-text">
        <strong>{phase === 'running' ? t('run.finalGateLiveStatus', { role }) : t('run.finalGateLivePreparing')}</strong>
        {meta.length > 0 ? <div className="orch-final-live-meta">{meta.join(' · ')}</div> : null}
      </div>
    </div>
  )
}

export interface FinalGateLivePanelProps {
  state: OrchestratorState
  run: Run
  t: Translate
  lang: Lang
  nowMs?: number
  onCancelRun: () => Promise<boolean>
  onOpenTrace?: () => void
}

/** Live final-gate status shown in the modal while the reviewer is working (preparing or running). */
export function FinalGateLivePanel({ state, run, t, lang, nowMs, onCancelRun, onOpenTrace }: FinalGateLivePanelProps): ReactElement | null {
  const phase = finalGatePhase(run)
  if (phase === 'idle') return null
  const live = finalGateLiveView(run, nowMs)
  return (
    <div className="orch-final-live" data-final-live="true" data-phase={phase} aria-busy="true">
      <LiveStatus role={finalGateRoleLabel(state, live.roleId)} phase={phase} meta={liveMetaParts(live, t, lang)} t={t} />
      <FinalGateTraceSection state={state} run={run} t={t} lang={lang} {...(nowMs !== undefined ? { nowMs } : {})} {...(onOpenTrace !== undefined ? { onOpenTrace } : {})} />
      <p className="orch-hint">{t('run.finalGateLiveHint')}</p>
      <div className="orch-final-action-row">
        <span className="orch-action-row-spacer" />
        <CancelRunButton run={run} t={t} onCancel={onCancelRun} variant="sm" />
      </div>
    </div>
  )
}
