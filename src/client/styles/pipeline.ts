/**
 * Orchestrator canvas styles — Pipeline and final gate card.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const PIPELINE_CSS = `
/* Pipeline */
.orch-pipeline {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding-top: 11px;
  border-top: 1px dashed var(--orch-line);
  min-width: 0;
}
.orch-pipeline-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--orch-ink-3);
}
.orch-pipeline-track {
  display: flex;
  align-items: stretch;
  gap: 4px;
  overflow-x: auto;
  padding-bottom: 2px;
  scrollbar-width: thin;
}
.orch-stage {
  flex: 1 0 auto;
  min-width: 92px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  border-radius: 8px;
  border: 1px solid var(--orch-line);
  background: color-mix(in srgb, var(--orch-surface) 72%, transparent);
  color: var(--orch-ink-2);
  position: relative;
  transition: border-color 0.2s ease, background 0.2s ease;
}
.orch-stage-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  flex: none;
  background: var(--orch-surface-3);
  color: var(--orch-ink-3);
}
.orch-stage-body {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.18;
}
.orch-stage-name {
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 150px;
}
.orch-stage-count {
  font-size: 9px;
  color: var(--orch-ink-3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.orch-stage[data-state="done"] {
  border-color: var(--orch-success-border);
  background: color-mix(in srgb, var(--orch-success-bg) 74%, var(--orch-surface));
}
.orch-stage[data-state="done"] .orch-stage-icon {
  background: var(--orch-success);
  color: var(--orch-surface);
}
.orch-stage[data-state="done"] .orch-stage-name {
  color: var(--orch-ink);
}
.orch-stage[data-state="active"] {
  border-color: var(--orch-info-border);
  background: color-mix(in srgb, var(--orch-info-bg) 78%, var(--orch-surface));
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--orch-info) 12%, transparent);
}
.orch-stage[data-state="active"] .orch-stage-icon {
  background: var(--orch-info);
  color: #ffffff;
  animation: orch-breathe 1.8s ease-in-out infinite;
}
.orch-stage[data-state="changes"] {
  border-color: var(--orch-warn-border);
  background: color-mix(in srgb, var(--orch-warn-bg) 78%, var(--orch-surface));
}
.orch-stage[data-state="changes"] .orch-stage-icon {
  background: var(--orch-warn);
  color: var(--orch-surface);
}
.orch-stage[data-state="attention"] {
  border-color: var(--orch-danger-border);
  background: color-mix(in srgb, var(--orch-danger-bg) 78%, var(--orch-surface));
}
.orch-stage[data-state="attention"] .orch-stage-icon {
  background: var(--orch-danger);
  color: #ffffff;
}
.orch-stage[data-state="pending"] {
  opacity: 0.82;
  border-style: dashed;
}
.orch-stage[data-kind="final"] {
  border-style: solid;
  border-color: var(--orch-line-strong);
  background: var(--orch-surface);
}
.orch-stage[data-kind="final"] .orch-stage-icon {
  background: var(--orch-surface-3);
}
.orch-stage[data-kind="final"][data-state="active"] {
  border-color: var(--orch-accent-border);
  background: color-mix(in srgb, var(--orch-accent-soft) 55%, var(--orch-surface));
}
.orch-stage[data-kind="final"][data-state="active"] .orch-stage-icon {
  background: var(--orch-accent-soft);
  color: var(--orch-accent-strong);
}
.orch-stage-arrow {
  display: inline-flex;
  align-items: center;
  color: var(--orch-ink-3);
  opacity: 0.55;
  flex: none;
}

/* Final gate card */
.orch-final {
  flex: none;
  border-radius: 12px;
  border: 1px solid var(--orch-success-border);
  background: color-mix(in srgb, var(--orch-success-bg) 60%, var(--orch-surface));
  overflow: hidden;
}
.orch-final[data-state="changes"] {
  border-color: var(--orch-warn-border);
  background: color-mix(in srgb, var(--orch-warn-bg) 62%, var(--orch-surface));
}
.orch-final[data-state="attention"] {
  border-color: var(--orch-danger-border);
  background: color-mix(in srgb, var(--orch-danger-bg) 62%, var(--orch-surface));
}
.orch-final[data-state="pending"] {
  border-color: var(--orch-line);
  background: var(--orch-surface);
}
.orch-final-summary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 11px;
  cursor: pointer;
  list-style: none;
  font-size: 12px;
  font-weight: 650;
  color: var(--orch-ink);
}
.orch-final-summary::-webkit-details-marker {
  display: none;
}
.orch-final-summary .orch-final-chevron {
  margin-left: auto;
  color: var(--orch-ink-3);
  transition: transform 0.18s ease;
}
.orch-final[open] .orch-final-chevron {
  transform: rotate(90deg);
}
.orch-final-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 7px;
  flex: none;
  background: var(--orch-success);
  color: #ffffff;
}
.orch-final[data-state="changes"] .orch-final-icon {
  background: var(--orch-warn);
  color: var(--orch-surface);
}
.orch-final[data-state="attention"] .orch-final-icon {
  background: var(--orch-danger);
  color: #ffffff;
}
.orch-final[data-state="pending"] .orch-final-icon {
  background: var(--orch-surface-3);
  color: var(--orch-ink-3);
}
.orch-final-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  line-height: 1.25;
}
.orch-final-text small {
  font-size: 10px;
  font-weight: 500;
  color: var(--orch-ink-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 62ch;
}
.orch-final-body {
  padding: 2px 11px 11px 41px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  font-size: 12px;
  color: var(--orch-ink-2);
}
.orch-final-body .orch-prose {
  color: var(--orch-ink-2);
}
`
