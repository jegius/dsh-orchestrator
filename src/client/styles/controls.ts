/**
 * Orchestrator canvas styles — Buttons, tabs + request line, and the main region.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const CONTROLS_CSS = `
/* Buttons */
.orch-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  line-height: 1;
  padding: 8px 13px;
  border-radius: 9px;
  border: 1px solid var(--orch-line-strong);
  background: var(--orch-surface);
  color: var(--orch-ink);
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.12s ease, box-shadow 0.15s ease;
}
.orch-btn:hover {
  background: var(--orch-surface-2);
  border-color: var(--orch-ink-3);
}
.orch-btn:active {
  transform: translateY(1px);
}
.orch-btn:focus-visible {
  outline: 2px solid var(--orch-focus);
  outline-offset: 2px;
}
.orch-btn:disabled,
.orch-btn[aria-disabled="true"] {
  opacity: 0.6;
  cursor: not-allowed;
  transform: none;
}
.orch-btn-primary {
  background: var(--orch-btn-bg);
  border-color: transparent;
  color: var(--orch-btn-ink);
  box-shadow: 0 6px 16px -8px color-mix(in srgb, var(--orch-accent) 70%, transparent), inset 0 1px 0 rgba(255, 255, 255, 0.14);
}
.orch-btn-primary:hover {
  background: var(--orch-btn-bg-hover);
  border-color: transparent;
  color: var(--orch-btn-ink);
}
.orch-btn-secondary {
  background: var(--orch-surface);
  color: var(--orch-ink);
}
.orch-btn-ghost {
  background: transparent;
  border-color: transparent;
  color: var(--orch-ink-2);
}
.orch-btn-ghost:hover {
  background: var(--orch-surface-3);
  border-color: transparent;
  color: var(--orch-ink);
}
.orch-btn-danger {
  background: var(--orch-danger-bg);
  border-color: var(--orch-danger-border);
  color: var(--orch-danger);
}
.orch-btn-danger:hover {
  background: color-mix(in srgb, var(--orch-danger) 18%, var(--orch-surface));
  border-color: var(--orch-danger);
  color: var(--orch-danger);
}
.orch-btn-sm {
  font-size: 11px;
  padding: 6px 10px;
  border-radius: 8px;
}
.orch-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 33px;
  height: 33px;
  padding: 0;
  border-radius: 9px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
  color: var(--orch-ink-2);
  cursor: pointer;
  flex: none;
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}
.orch-icon-btn:hover {
  background: var(--orch-surface-2);
  color: var(--orch-ink);
  border-color: var(--orch-line-strong);
}
.orch-icon-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.orch-icon-btn[data-spinning="true"] .orch-icon {
  animation: orch-spin 0.9s linear infinite;
}
.orch-icon {
  display: block;
  flex: none;
}
.orch-spin {
  animation: orch-spin 0.9s linear infinite;
}

/* Tabs + request line */
.orch-tabpanel {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.orch-tabbar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 0;
  min-width: 0;
}
.orch-tabs {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 11px;
  border: 1px solid var(--orch-line);
  background: color-mix(in srgb, var(--orch-surface) 72%, transparent);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  flex: none;
}
.orch-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  color: var(--orch-ink-2);
  background: transparent;
  border: 1px solid transparent;
  border-radius: 8px;
  padding: 6px 11px;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
}
.orch-tab:hover {
  color: var(--orch-ink);
  background: color-mix(in srgb, var(--orch-surface) 70%, transparent);
}
.orch-tab[aria-selected="true"] {
  color: var(--orch-ink);
  background: var(--orch-surface);
  border-color: var(--orch-line);
  box-shadow: var(--orch-tab-shadow);
}
.orch-tab[aria-selected="true"] .orch-icon {
  color: var(--orch-accent);
}
.orch-tab-count {
  font-size: 9.5px;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  padding: 1px 5px;
  border-radius: 999px;
  background: var(--orch-surface-3);
  color: var(--orch-ink-2);
  min-width: 17px;
  text-align: center;
}
.orch-tab[aria-selected="true"] .orch-tab-count {
  background: var(--orch-accent-soft);
  color: var(--orch-accent-strong);
}
.orch-request-line {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1 1 200px;
  font-size: 11px;
  color: var(--orch-ink-3);
  padding: 0 2px;
}
.orch-request-label {
  font-weight: 750;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  font-size: 9.5px;
  flex: none;
}
.orch-request-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--orch-ink-2);
  font-weight: 500;
}
.orch-request-meta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  margin-left: auto;
  padding-left: 8px;
}

/* Main region */
.orch-main {
  flex: 1 1 auto;
  min-height: 0;
  padding: 10px var(--orch-gutter) 18px;
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden;
}
.orch-conn-banner {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  margin-bottom: 8px;
  border-radius: 10px;
  border: 1px solid var(--orch-warn-border);
  background: var(--orch-warn-bg);
  color: var(--orch-warn);
  font-size: 11.5px;
  font-weight: 550;
}
.orch-conn-banner .orch-icon {
  flex: none;
}
.orch-board-view {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  position: relative;
}
.orch-board-region {
  flex: 1 1 auto;
  min-height: 0;
  position: relative;
  display: flex;
  flex-direction: column;
}
.orch-panel-view {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 0 0 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
`
