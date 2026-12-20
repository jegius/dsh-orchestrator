/**
 * Orchestrator canvas styles — Task card.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const TASK_CARD_CSS = `
/* Task card */
.orch-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 7px;
  width: 100%;
  text-align: left;
  padding: 11px 11px 10px 13px;
  border-radius: 10px;
  border: 1px solid var(--orch-line);
  background: var(--orch-card-bg);
  box-shadow: var(--orch-card-shadow);
  color: var(--orch-ink);
  font: inherit;
  cursor: pointer;
  overflow: hidden;
  transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease, background 0.16s ease;
  animation: orch-card-in 0.22s cubic-bezier(0.2, 0.7, 0.2, 1) both;
}
.orch-card::before {
  content: "";
  position: absolute;
  left: 0;
  top: 8px;
  bottom: 8px;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: var(--orch-role-accent, var(--orch-accent));
  opacity: 0.95;
}
.orch-card:hover {
  transform: translateY(-1px);
  border-color: var(--orch-line-strong);
  background: var(--orch-card-bg-hover);
  box-shadow: var(--orch-card-shadow-hover);
}
.orch-card[data-selected="true"] {
  border-color: var(--orch-accent-border);
  box-shadow: 0 0 0 2px var(--orch-accent-soft), var(--orch-card-shadow-hover);
  background: color-mix(in srgb, var(--orch-accent-soft) 55%, var(--orch-card-bg));
}
.orch-card:focus-visible {
  outline: 2px solid var(--orch-focus);
  outline-offset: 2px;
}
.orch-card[data-status="blocked"] {
  border-color: var(--orch-danger-border);
}
.orch-card[data-status="changes_requested"] {
  border-color: var(--orch-warn-border);
}
.orch-card[data-status="in_review"] {
  border-color: var(--orch-accent-border);
}
.orch-card-top {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  min-width: 0;
}
.orch-card-key {
  font-family: var(--orch-mono);
  font-size: 9.5px;
  font-weight: 650;
  color: var(--orch-ink-3);
  background: var(--orch-surface-3);
  border-radius: 4px;
  padding: 1px 4px;
  max-width: 110px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.orch-card-role {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  font-weight: 650;
  color: var(--orch-ink-2);
  min-width: 0;
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.orch-role-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--orch-role-accent, var(--orch-accent));
  flex: none;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--orch-role-accent, var(--orch-accent)) 20%, transparent);
}
.orch-card-stage {
  margin-left: auto;
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--orch-ink-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 90px;
}
.orch-card-title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 12.5px;
  font-weight: 650;
  line-height: 1.32;
  letter-spacing: -0.005em;
  color: var(--orch-ink);
  overflow-wrap: anywhere;
}
.orch-card-statusrow {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.orch-card-note {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 10.5px;
  line-height: 1.35;
  padding: 4px 6px;
  border-radius: 7px;
  border: 1px solid var(--orch-danger-border);
  background: var(--orch-danger-bg);
  color: var(--orch-danger);
  overflow-wrap: anywhere;
}
.orch-card-note[data-tone="warn"] {
  border-color: var(--orch-warn-border);
  background: var(--orch-warn-bg);
  color: var(--orch-warn);
}
.orch-card-note .orch-note-label {
  font-weight: 750;
}
.orch-card-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  min-width: 0;
}
.orch-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  max-width: 100%;
  font-size: 9.5px;
  font-weight: 550;
  line-height: 1.3;
  padding: 2px 5px;
  border-radius: 5px;
  background: var(--orch-surface-3);
  border: 1px solid var(--orch-line);
  color: var(--orch-ink-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.orch-chip[data-tone="accent"] {
  background: var(--orch-accent-soft);
  border-color: var(--orch-accent-border);
  color: var(--orch-accent-strong);
}
.orch-chip[data-tone="violet"] {
  background: var(--orch-violet-bg);
  border-color: var(--orch-violet-border);
  color: var(--orch-violet);
}
.orch-chip .orch-icon {
  flex: none;
  opacity: 0.8;
}
.orch-card-foot {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  font-size: 9.5px;
  color: var(--orch-ink-3);
  line-height: 1.3;
}
.orch-card-foot-item {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  white-space: nowrap;
}
.orch-card-foot-item .orch-icon {
  opacity: 0.75;
}
.orch-dep-wait {
  color: var(--orch-warn);
  font-weight: 650;
}
.orch-card-deps {
  flex-wrap: wrap;
  white-space: normal;
  row-gap: 2px;
  max-width: 100%;
}
.orch-card-deps .orch-icon {
  align-self: center;
}

.orch-card-foot-spacer {
  flex: 1 1 auto;
}
`
