/**
 * Orchestrator canvas styles — Team panel.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const TEAM_CSS = `
/* Team */
.orch-team {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.orch-role-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(400px, 1fr));
  gap: 12px;
  align-items: start;
}
.orch-role-card {
  position: relative;
  border-radius: 14px;
  border: 1px solid var(--orch-line);
  background: var(--orch-card-bg);
  box-shadow: var(--orch-card-shadow);
  padding: 14px 14px 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 9px;
  overflow: hidden;
  min-width: 0;
}
.orch-role-card::before {
  content: "";
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 4px;
  background: var(--orch-role-accent, var(--orch-accent));
  opacity: 0.9;
}
.orch-role-card[data-disabled="true"] {
  opacity: 0.76;
}
.orch-role-head {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}
.orch-role-id {
  font-family: var(--orch-mono);
  font-size: 9.5px;
  color: var(--orch-ink-3);
  background: var(--orch-surface-3);
  border-radius: 4px;
  padding: 1px 5px;
}
.orch-role-head-spacer {
  flex: 1 1 auto;
}
.orch-role-toggles {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.orch-skill-picker {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 5px;
  border-radius: 9px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
  max-height: 126px;
  overflow-y: auto;
}
.orch-pick {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font: inherit;
  font-size: 10px;
  font-weight: 600;
  line-height: 1.2;
  padding: 4px 6px;
  border-radius: 6px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
  color: var(--orch-ink-2);
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
  text-align: left;
}
.orch-pick:hover {
  border-color: var(--orch-accent-border);
  color: var(--orch-ink);
}
.orch-pick[aria-pressed="true"] {
  background: var(--orch-accent-soft);
  border-color: var(--orch-accent);
  color: var(--orch-accent-strong);
  font-weight: 700;
}
.orch-pick[aria-pressed="true"]::before {
  content: "✓";
  font-size: 9px;
  line-height: 1;
}
.orch-pick:disabled {
  opacity: 0.55;
  cursor: not-allowed;
  text-decoration: line-through;
}
.orch-pick .orch-pick-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  flex: none;
  background: var(--orch-ink-3);
}
.orch-pick[data-trust="curated"] .orch-pick-dot { background: var(--orch-success); }
.orch-pick[data-trust="community"] .orch-pick-dot { background: var(--orch-info); }
.orch-pick[data-trust="unverified"] .orch-pick-dot { background: var(--orch-warn); }
.orch-pick[data-trust="quarantined"] .orch-pick-dot { background: var(--orch-danger); }
.orch-pick[aria-pressed="true"] .orch-pick-dot {
  background: var(--orch-accent);
}
.orch-role-foot {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding-top: 8px;
  border-top: 1px dashed var(--orch-line);
  min-height: 38px;
}
.orch-role-foot-spacer {
  flex: 1 1 auto;
}
.orch-dirty {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  font-weight: 650;
  color: var(--orch-warn);
  white-space: nowrap;
}
.orch-dirty::before {
  content: "";
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--orch-warn);
}
.orch-saved {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  font-weight: 650;
  color: var(--orch-success);
  white-space: nowrap;
}
.orch-accent-swatches {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.orch-swatch {
  width: 20px;
  height: 20px;
  border-radius: 7px;
  border: 2px solid transparent;
  padding: 0;
  cursor: pointer;
  background: var(--swatch, #64748b);
  box-shadow: inset 0 0 0 2px var(--orch-surface);
  transition: transform 0.12s ease;
}
.orch-swatch:hover {
  transform: scale(1.08);
}
.orch-swatch[aria-pressed="true"] {
  border-color: var(--orch-ink);
  box-shadow: inset 0 0 0 2px var(--orch-surface), 0 0 0 2px var(--orch-accent-soft);
}
.orch-role-conflict {
  margin-top: 0;
}
.orch-prompt-field .orch-textarea {
  font-size: 11px;
  line-height: 1.5;
  min-height: 96px;
}
`
