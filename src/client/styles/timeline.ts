/**
 * Orchestrator canvas styles — Task timeline.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const TIMELINE_CSS = `
/* Timeline */
.orch-timeline {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0;
}
.orch-event {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 4px 0 4px 2px;
  font-size: 10.5px;
  line-height: 1.4;
}
.orch-event::before {
  content: "";
  position: absolute;
  left: 5px;
  top: 14px;
  bottom: -6px;
  width: 1px;
  background: var(--orch-line);
}
.orch-event:last-child::before {
  display: none;
}
.orch-event-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  margin-top: 4px;
  flex: none;
  background: var(--orch-ink-3);
  z-index: 1;
  box-shadow: 0 0 0 2px var(--orch-surface);
}
.orch-event[data-tone="info"] .orch-event-dot { background: var(--orch-info); }
.orch-event[data-tone="success"] .orch-event-dot { background: var(--orch-success); }
.orch-event[data-tone="warn"] .orch-event-dot { background: var(--orch-warn); }
.orch-event[data-tone="danger"] .orch-event-dot { background: var(--orch-danger); }
.orch-event-body {
  flex: 1;
  min-width: 0;
}
.orch-event-message {
  color: var(--orch-ink-2);
  overflow-wrap: anywhere;
}
.orch-event-meta {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  font-size: 9px;
  color: var(--orch-ink-3);
  margin-top: 1px;
}
.orch-event-type {
  font-family: var(--orch-mono);
  font-size: 8.5px;
  padding: 0 3px;
  border-radius: 3px;
  background: var(--orch-surface-3);
  color: var(--orch-ink-3);
}
`
