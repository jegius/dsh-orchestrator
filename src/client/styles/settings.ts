/**
 * Orchestrator canvas styles — Settings panel.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const SETTINGS_CSS = `
/* Settings */
.orch-settings {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.orch-settings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  align-items: start;
}
.orch-settings-card {
  border-radius: 14px;
  border: 1px solid var(--orch-line);
  background: var(--orch-card-bg);
  box-shadow: var(--orch-card-shadow);
  overflow: hidden;
  min-width: 0;
}
.orch-settings-card[data-span="2"] {
  grid-column: 1 / -1;
}
.orch-settings-head {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 13px 15px 11px;
  border-bottom: 1px solid var(--orch-line);
  background: linear-gradient(180deg, var(--orch-surface), var(--orch-surface-2));
}
.orch-settings-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 9px;
  flex: none;
  color: var(--orch-accent-strong);
  background: var(--orch-accent-soft);
  border: 1px solid var(--orch-accent-border);
}
.orch-settings-head-text {
  min-width: 0;
  flex: 1;
}
.orch-settings-title {
  margin: 0;
  font-size: 13px;
  font-weight: 720;
  letter-spacing: -0.01em;
  color: var(--orch-ink);
  line-height: 1.3;
}
.orch-settings-desc {
  margin: 2px 0 0;
  font-size: 10.5px;
  line-height: 1.45;
  color: var(--orch-ink-3);
  max-width: 90ch;
}
.orch-settings-body {
  padding: 13px 15px 15px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.orch-settings-body .orch-form-grid {
  gap: 10px;
}
.orch-jev-actions {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  padding-top: 9px;
  border-top: 1px dashed var(--orch-line);
}
.orch-jev-result {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 9px 10px;
  border-radius: 10px;
  border: 1px solid var(--orch-success-border);
  background: var(--orch-success-bg);
  font-size: 11px;
  line-height: 1.45;
}
.orch-jev-result[data-ok="false"] {
  border-color: var(--orch-warn-border);
  background: var(--orch-warn-bg);
}
.orch-jev-result-head {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-weight: 700;
  color: var(--orch-success);
}
.orch-jev-result[data-ok="false"] .orch-jev-result-head {
  color: var(--orch-warn);
}
.orch-jev-result-head .orch-jev-result-title {
  font-size: 11.5px;
}
.orch-jev-result-meta {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  font-size: 10px;
  color: var(--orch-ink-2);
}
.orch-jev-result-meta code {
  font-family: var(--orch-mono);
  font-size: 9.5px;
  color: var(--orch-ink-3);
  overflow-wrap: anywhere;
}
.orch-jev-result-detail {
  font-size: 10.5px;
  color: var(--orch-ink-2);
  overflow-wrap: anywhere;
}
.orch-jev-current {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  font-size: 10px;
  color: var(--orch-ink-3);
}
.orch-savebar {
  position: sticky;
  bottom: 0;
  z-index: 6;
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  padding: 8px 11px;
  margin-top: 2px;
  border-radius: 12px;
  border: 1px solid var(--orch-line);
  background: color-mix(in srgb, var(--orch-surface) 88%, transparent);
  backdrop-filter: blur(14px) saturate(1.2);
  -webkit-backdrop-filter: blur(14px) saturate(1.2);
  box-shadow: var(--orch-card-shadow);
}
.orch-savebar-spacer {
  flex: 1 1 auto;
}
`
