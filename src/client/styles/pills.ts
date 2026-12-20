/**
 * Orchestrator canvas styles — Pills and badges.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const PILLS_CSS = `
/* Pills / badges */
.orch-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
  padding: 4px 7px;
  border-radius: 999px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
  color: var(--orch-ink-2);
  white-space: nowrap;
}
.orch-pill .orch-icon {
  flex: none;
  width: 11px;
  height: 11px;
}
.orch-pill-xs {
  font-size: 9px;
  padding: 2px 5px;
  gap: 3px;
}
.orch-pill[data-tone="neutral"], .orch-pill[data-tone="slate"] {
  color: var(--orch-slate);
  background: var(--orch-slate-bg);
  border-color: var(--orch-slate-border);
}
.orch-pill[data-tone="success"] {
  color: var(--orch-success);
  background: var(--orch-success-bg);
  border-color: var(--orch-success-border);
}
.orch-pill[data-tone="warn"] {
  color: var(--orch-warn);
  background: var(--orch-warn-bg);
  border-color: var(--orch-warn-border);
}
.orch-pill[data-tone="danger"] {
  color: var(--orch-danger);
  background: var(--orch-danger-bg);
  border-color: var(--orch-danger-border);
}
.orch-pill[data-tone="info"] {
  color: var(--orch-info);
  background: var(--orch-info-bg);
  border-color: var(--orch-info-border);
}
.orch-pill[data-tone="accent"] {
  color: var(--orch-accent-strong);
  background: var(--orch-accent-soft);
  border-color: var(--orch-accent-border);
}
.orch-pill[data-tone="violet"] {
  color: var(--orch-violet);
  background: var(--orch-violet-bg);
  border-color: var(--orch-violet-border);
}
.orch-pill[data-tone="cyan"] {
  color: var(--orch-cyan);
  background: var(--orch-cyan-bg);
  border-color: var(--orch-cyan-border);
}
.orch-pill[data-tone="jade"] {
  color: var(--orch-jade);
  background: var(--orch-jade-bg);
  border-color: var(--orch-jade-border);
}
.orch-pill[data-tone="amber"] {
  color: var(--orch-amber);
  background: var(--orch-amber-bg);
  border-color: var(--orch-amber-border);
}
.orch-pill[data-tone="rose"] {
  color: var(--orch-rose);
  background: var(--orch-rose-bg);
  border-color: var(--orch-rose-border);
}
.orch-pill[data-tone="gray"] {
  color: var(--orch-gray);
  background: var(--orch-gray-bg);
  border-color: var(--orch-gray-border);
}
.orch-pill[data-pulse="true"] .orch-icon {
  animation: orch-spin 1.2s linear infinite;
}
.orch-pill-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex: none;
}
.orch-pill[data-pulse="true"] .orch-pill-dot {
  animation: orch-breathe 1.2s ease-in-out infinite;
}
`
