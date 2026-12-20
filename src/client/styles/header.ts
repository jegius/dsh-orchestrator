/**
 * Orchestrator canvas styles — Header / command bar.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const HEADER_CSS = `
/* ------------------------------------------------------------------------ */
/* Header / command bar                                                      */
/* ------------------------------------------------------------------------ */
.orch-header {
  flex: none;
  padding: 12px var(--orch-gutter) 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  position: relative;
  z-index: 20;
}
.orch-topbar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 9px 11px;
  border-radius: 15px;
  border: 1px solid var(--orch-line);
  background: var(--orch-header-bg);
  box-shadow: var(--orch-card-shadow);
  backdrop-filter: blur(14px) saturate(1.25);
  -webkit-backdrop-filter: blur(14px) saturate(1.25);
}
.orch-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: none;
}
.orch-brand-mark {
  flex: none;
  display: block;
  filter: drop-shadow(0 6px 14px rgba(79, 70, 229, 0.32));
}
.orch-brand-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.15;
}
.orch-eyebrow {
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.16em;
  color: var(--orch-ink-3);
  text-transform: uppercase;
  white-space: nowrap;
}
.orch-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.orch-title {
  font-size: 19px;
  font-weight: 780;
  letter-spacing: -0.025em;
  color: var(--orch-ink);
  margin: 0;
  line-height: 1.15;
}
.orch-subtitle {
  font-size: 10.5px;
  color: var(--orch-ink-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 46ch;
}
.orch-preview-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: var(--orch-amber);
  background: var(--orch-amber-bg);
  border: 1px solid var(--orch-amber-border);
  border-radius: 999px;
  padding: 2px 7px;
  white-space: nowrap;
}
.orch-run-picker {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-left: 6px;
  min-width: 0;
  flex: 1 1 300px;
  max-width: 560px;
}
.orch-run-picker-icon {
  display: inline-flex;
  color: var(--orch-ink-3);
  flex: none;
}
.orch-select-shell {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1 1 auto;
  min-width: 0;
}
.orch-select {
  width: 100%;
  appearance: none;
  -webkit-appearance: none;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  color: var(--orch-ink);
  background: var(--orch-surface);
  border: 1px solid var(--orch-line-strong);
  border-radius: 9px;
  padding: 7px 30px 7px 10px;
  cursor: pointer;
  text-overflow: ellipsis;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.orch-select:hover {
  border-color: var(--orch-accent-border);
}
.orch-select:focus-visible {
  outline: none;
  border-color: var(--orch-accent);
  box-shadow: 0 0 0 3px var(--orch-accent-soft);
}
.orch-select-chevron {
  position: absolute;
  right: 9px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--orch-ink-3);
  pointer-events: none;
  display: inline-flex;
}
.orch-mode-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  font-size: 10px;
  font-weight: 750;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 5px 8px;
  border-radius: 8px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
  color: var(--orch-ink-2);
  white-space: nowrap;
}
.orch-mode-badge[data-mode="demo"] {
  color: var(--orch-violet);
  background: var(--orch-violet-bg);
  border-color: var(--orch-violet-border);
}
.orch-mode-badge[data-mode="live"] {
  color: var(--orch-success);
  background: var(--orch-success-bg);
  border-color: var(--orch-success-border);
}
.orch-topbar-actions {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-left: auto;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.orch-jev {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 650;
  padding: 5px 9px;
  border-radius: 999px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
  color: var(--orch-ink-2);
  white-space: nowrap;
  cursor: default;
}
.orch-jev[data-state="connected"] {
  color: var(--orch-success);
  background: var(--orch-success-bg);
  border-color: var(--orch-success-border);
}
.orch-jev[data-state="fallback"] {
  color: var(--orch-warn);
  background: var(--orch-warn-bg);
  border-color: var(--orch-warn-border);
}
.orch-jev[data-state="unknown"] {
  color: var(--orch-ink-2);
  background: var(--orch-surface-2);
}
.orch-jev-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex: none;
  background: currentColor;
  box-shadow: 0 0 0 3px color-mix(in srgb, currentColor 18%, transparent);
}
.orch-jev[data-state="connected"] .orch-jev-dot {
  animation: orch-breathe 2.4s ease-in-out infinite;
}
.orch-conn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 600;
  padding: 5px 9px;
  border-radius: 999px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
  color: var(--orch-ink-2);
  white-space: nowrap;
}
.orch-conn-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--orch-ink-3);
  flex: none;
}
.orch-conn[data-state="online"] .orch-conn-dot {
  background: var(--orch-success);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--orch-success) 20%, transparent);
}
.orch-conn[data-state="offline"] {
  color: var(--orch-danger);
  background: var(--orch-danger-bg);
  border-color: var(--orch-danger-border);
}
.orch-conn[data-state="offline"] .orch-conn-dot {
  background: var(--orch-danger);
}
.orch-conn[data-state="connecting"] .orch-conn-dot {
  background: var(--orch-warn);
  animation: orch-breathe 1.2s ease-in-out infinite;
}
`
