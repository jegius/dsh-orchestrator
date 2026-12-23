/** Rich card for lookup_info results in the agent trace: per-source rows with status text, guard-code chips, quiet cache/truncated chips and a bounded collapsible text. */
import type { ReactElement } from 'react'
import type { AgentTraceEntry } from '../core/agent-trace.ts'
import type { AgentTraceCopy } from './agent-trace-strings.ts'
import { lookupHost, lookupPreview, lookupResultSummary, lookupToolResult, safeLookupHref, type LookupResultView, type LookupToolResultView } from './lookup-trace-model.ts'
import { Icon } from './icons.tsx'
import { TraceCodeBlock } from './TraceCodeBlock.tsx'

function SourceLink({ result }: { result: LookupResultView }): ReactElement {
  const href = safeLookupHref(result.url)
  const host = lookupHost(result.url)
  if (href === undefined) return <span className="orch-lookup-host">{host}</span>
  return <a className="orch-lookup-host" href={href} target="_blank" rel="noopener noreferrer" title={result.url}>{host}</a>
}

function LookupResultRow({ result, copy }: { result: LookupResultView; copy: AgentTraceCopy }): ReactElement {
  const summary = lookupResultSummary(result, copy)
  const preview = lookupPreview(result.text)
  return (
    <li className="orch-lookup-row" data-tone={summary.tone}>
      <div className="orch-lookup-row-head">
        <Icon name={result.ok ? 'check' : 'alert'} size={11} />
        <SourceLink result={result} />
        <span className="orch-lookup-status" data-tone={summary.tone}>{summary.statusLabel}</span>
        {summary.errorLabel !== undefined ? <span className="orch-pill orch-pill-xs" data-tone="danger">{summary.errorLabel}</span> : null}
        {summary.truncatedLabel !== undefined ? <span className="orch-pill orch-pill-xs" data-tone="amber">{summary.truncatedLabel}</span> : null}
        {summary.cacheLabel !== undefined ? <span className="orch-pill orch-pill-xs" data-tone="neutral">{summary.cacheLabel}</span> : null}
      </div>
      {preview !== undefined ? (
        <details className="orch-trace-details orch-lookup-text">
          <summary>{copy.lookupText}</summary>
          <TraceCodeBlock text={preview} language="text" copy={copy} />
        </details>
      ) : null}
    </li>
  )
}

function LookupEmptyNote({ icon, text }: { icon: 'clock' | 'info'; text: string }): ReactElement {
  return (
    <div className="orch-lookup-note" role="status">
      <Icon name={icon} size={12} />
      <span>{text}</span>
    </div>
  )
}

function LookupCard({ parsed, copy }: { parsed: LookupToolResultView; copy: AgentTraceCopy }): ReactElement {
  return (
    <div className="orch-lookup-card">
      <div className="orch-lookup-head">
        <span className="orch-lookup-title">{copy.lookupSources}</span>
        {parsed.untrusted ? <span className="orch-pill orch-pill-xs" data-tone="warn"><Icon name="shield" size={9} />{copy.lookupUntrusted}</span> : null}
        {parsed.totalMs !== undefined ? <span className="orch-lookup-meta">{String(parsed.totalMs) + ' ms'}</span> : null}
      </div>
      <ul className="orch-lookup-list" aria-label={copy.lookupSources}>
        {parsed.results.map((result, resultIndex) => <LookupResultRow key={result.url !== '' ? result.url + '#' + String(resultIndex) : 'result-' + String(resultIndex)} result={result} copy={copy} />)}
      </ul>
    </div>
  )
}

/**
 * Rich card for lookup_info tool results. When the payload is not the lookup contract
 * (legacy/corrupt records) it renders the caller-provided fallback so the trace stays honest.
 */
export function LookupTraceCard({ entry, copy, fallback }: { entry: AgentTraceEntry; copy: AgentTraceCopy; fallback: ReactElement }): ReactElement {
  if (entry.text === undefined) return <LookupEmptyNote icon="clock" text={copy.lookupRunning} />
  const parsed = lookupToolResult(entry.text)
  if (parsed === undefined) return fallback
  if (parsed.results.length === 0) return <LookupEmptyNote icon="info" text={copy.lookupEmpty} />
  return <LookupCard parsed={parsed} copy={copy} />
}
