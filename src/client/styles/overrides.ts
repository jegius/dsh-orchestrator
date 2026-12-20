/**
 * Orchestrator canvas styles — Late overrides and auxiliary rules kept after the responsive block for cascade order.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const OVERRIDES_CSS = `
.orch-cancel-confirm {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  padding: 3px 5px 3px 8px;
  border-radius: 9px;
  border: 1px solid var(--orch-danger-border);
  background: var(--orch-danger-bg);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--orch-danger);
}
.orch-board-empty {
  flex: 1 1 auto;
  min-height: 200px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-radius: 14px;
  border: 1px dashed var(--orch-line-strong);
  background: color-mix(in srgb, var(--orch-surface) 50%, transparent);
  color: var(--orch-ink-3);
  text-align: center;
  padding: 28px 16px;
}
.orch-board-empty-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--orch-ink-2);
}
.orch-board-empty-sub {
  font-size: 11px;
  max-width: 46ch;
  line-height: 1.5;
}
.orch-route-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 10.5px;
  line-height: 1.45;
  color: var(--orch-ink-3);
  overflow-wrap: anywhere;
}
.orch-route-note .orch-icon {
  margin-top: 1px;
  flex: none;
}
.orch-final-blockers {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11px;
  color: var(--orch-ink-2);
}
.orch-detail-empty {
  font-size: 11px;
  color: var(--orch-ink-3);
  font-style: italic;
}
.orch-scope-list {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
}

.orch-card[data-status="in_progress"]::after,
.orch-card[data-status="in_review"]::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  background: linear-gradient(90deg, transparent, var(--orch-info), transparent);
  animation: orch-card-scan 1.9s linear infinite;
  pointer-events: none;
}
.orch-card[data-status="in_review"]::after {
  background: linear-gradient(90deg, transparent, var(--orch-accent), transparent);
}
.orch-card-foot-item[data-tone="danger"] {
  color: var(--orch-danger);
  font-weight: 650;
}
.orch-card-foot-item[data-tone="warn"] {
  color: var(--orch-warn);
  font-weight: 650;
}
.orch-empty-error {
  margin-top: 10px;
  max-width: 64ch;
}
.orch-empty-note {
  position: relative;
  margin-top: 10px;
}
@keyframes orch-card-scan {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(100%); }
}

.orch-action-row-spacer {
  flex: 1 1 auto;
}
.orch-dep-row {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  font-size: 10.5px;
  color: var(--orch-ink-2);
}
.orch-dep-row .orch-icon {
  color: var(--orch-ink-3);
  flex: none;
}
`
