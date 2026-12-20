/** Task inspector section: summary and entry point for the agent reasoning browser. */
import type { ReactElement } from 'react'
import type { AgentTrace } from '../core/agent-trace.ts'
import { traceEntryCount } from './agent-trace-model.ts'
import { AGENT_TRACE_CSS } from './agent-trace-styles.ts'
import type { AgentTraceCopy } from './agent-trace-strings.ts'
import { Icon } from './icons.tsx'

export interface TaskTraceSectionProps {
  trace: AgentTrace | undefined
  copy: AgentTraceCopy
  onOpen: () => void
}

export function TaskTraceSection({ trace, copy, onOpen }: TaskTraceSectionProps): ReactElement {
  const count = traceEntryCount(trace)
  return (
    <section className="orch-section orch-trace-section" aria-label={copy.sectionTitle}>
      <style>{AGENT_TRACE_CSS}</style>
      <div className="orch-section-title">
        <Icon name="sparkles" size={11} />
        {copy.sectionTitle}
        {count > 0 ? <span className="orch-count-pill">{count}</span> : null}
      </div>
      {count === 0 ? (
        <>
          <div className="orch-detail-empty">{copy.sectionEmpty}</div>
          <div className="orch-trace-summary">{copy.sectionHint}</div>
        </>
      ) : (
        <>
          <div className="orch-trace-summary">{copy.sectionHint}</div>
          <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm orch-trace-open" onClick={onOpen}>
            <Icon name="sparkles" size={12} />{copy.open}
          </button>
        </>
      )}
    </section>
  )
}
