/**
 * Orchestrator canvas styles — Panel views (Team / Skills / Settings) shared layout.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const PANELS_CSS = `
/* ------------------------------------------------------------------------ */
/* Panel views (Team / Skills / Settings)                                    */
/* ------------------------------------------------------------------------ */
.orch-panel-intro > div:first-child {
  flex: 1 1 480px;
  min-width: 0;
}
.orch-panel-intro {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 2px 0 0;
}
.orch-h1 {
  margin: 0;
  font-size: 20px;
  font-weight: 770;
  letter-spacing: -0.025em;
  line-height: 1.2;
  color: var(--orch-ink);
}
.orch-sub {
  margin: 3px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--orch-ink-3);
  max-width: 82ch;
}
.orch-panel-intro-actions {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}
.orch-card-panel {
  border-radius: 14px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
  box-shadow: var(--orch-card-shadow);
  overflow: hidden;
  min-width: 0;
}
.orch-card-panel-head {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  padding: 10px 12px;
  border-bottom: 1px solid var(--orch-line);
  background: linear-gradient(180deg, var(--orch-surface), var(--orch-surface-2));
  min-height: 44px;
}
.orch-card-panel-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  color: var(--orch-ink);
}
.orch-card-panel-title .orch-icon {
  color: var(--orch-ink-3);
}
.orch-card-panel-body {
  padding: 11px 12px 12px;
}
.orch-note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  font-size: 11px;
  line-height: 1.45;
  padding: 7px 9px;
  border-radius: 9px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
  color: var(--orch-ink-2);
}
.orch-note .orch-icon {
  margin-top: 1px;
  flex: none;
  color: var(--orch-ink-3);
}
.orch-note strong {
  font-weight: 700;
  color: var(--orch-ink);
}
.orch-note[data-tone="warn"] {
  border-color: var(--orch-warn-border);
  background: var(--orch-warn-bg);
  color: var(--orch-warn);
}
.orch-note[data-tone="warn"] .orch-icon,
.orch-note[data-tone="warn"] strong {
  color: var(--orch-warn);
}
.orch-note[data-tone="danger"] {
  border-color: var(--orch-danger-border);
  background: var(--orch-danger-bg);
  color: var(--orch-danger);
}
.orch-note[data-tone="danger"] .orch-icon,
.orch-note[data-tone="danger"] strong {
  color: var(--orch-danger);
}
.orch-note[data-tone="info"] {
  border-color: var(--orch-info-border);
  background: var(--orch-info-bg);
  color: var(--orch-info);
}
.orch-note[data-tone="info"] .orch-icon,
.orch-note[data-tone="info"] strong {
  color: var(--orch-info);
}
.orch-note[data-tone="success"] {
  border-color: var(--orch-success-border);
  background: var(--orch-success-bg);
  color: var(--orch-success);
}
.orch-note[data-tone="success"] .orch-icon,
.orch-note[data-tone="success"] strong {
  color: var(--orch-success);
}
`
