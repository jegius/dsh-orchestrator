/**
 * Orchestrator canvas styles — Task inspector shell and manual actions.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const INSPECTOR_CSS = `
/* ------------------------------------------------------------------------ */
/* Task inspector                                                            */
/* ------------------------------------------------------------------------ */
.orch-inspector-backdrop {
  display: none;
}
.orch-inspector {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(468px, 100%);
  z-index: 40;
  display: flex;
  flex-direction: column;
  background: var(--orch-surface);
  border: 1px solid var(--orch-line-strong);
  border-radius: 15px;
  box-shadow: var(--orch-inspector-shadow);
  overflow: hidden;
  animation: orch-drawer-in 0.22s cubic-bezier(0.2, 0.7, 0.2, 1) both;
}
.orch-insp-head {
  flex: none;
  padding: 11px 13px 10px;
  border-bottom: 1px solid var(--orch-line);
  background:
    radial-gradient(320px 120px at 0% 0%, var(--orch-accent-soft), transparent 72%),
    linear-gradient(180deg, var(--orch-surface), var(--orch-surface-2));
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.orch-insp-top {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  min-width: 0;
}
.orch-insp-close {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
  color: var(--orch-ink-2);
  cursor: pointer;
  flex: none;
}
.orch-insp-close:hover {
  background: var(--orch-surface-3);
  color: var(--orch-ink);
}
.orch-insp-title {
  margin: 0;
  font-size: 17px;
  font-weight: 740;
  line-height: 1.25;
  letter-spacing: -0.015em;
  color: var(--orch-ink);
  overflow-wrap: anywhere;
}
.orch-insp-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 10.5px;
  color: var(--orch-ink-3);
}
.orch-insp-sub .orch-card-role {
  font-size: 11px;
  max-width: none;
}
.orch-insp-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 2px 14px 16px;
}
.orch-insp-foot {
  flex: none;
  padding: 9px 12px 11px;
  border-top: 1px solid var(--orch-line);
  background: var(--orch-surface);
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.orch-insp-foot-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: var(--orch-ink-3);
}
.orch-action-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.orch-action-row .orch-btn {
  flex: 0 1 auto;
}
.orch-action-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 11px;
  line-height: 1.4;
  color: var(--orch-danger);
  background: var(--orch-danger-bg);
  border: 1px solid var(--orch-danger-border);
  border-radius: 8px;
  padding: 6px 8px;
}
.orch-manual {
  border: 1px solid var(--orch-warn-border);
  background: var(--orch-warn-bg);
  border-radius: 10px;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.orch-manual-head {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 11px;
  line-height: 1.4;
  color: var(--orch-ink-2);
}
.orch-manual-head .orch-icon {
  color: var(--orch-warn);
  margin-top: 1px;
  flex: none;
}
.orch-manual-head strong {
  color: var(--orch-ink);
  font-weight: 700;
}
.orch-manual .orch-textarea {
  min-height: 62px;
  background: var(--orch-surface);
}
.orch-manual-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.orch-manual-error {
  font-size: 10.5px;
  color: var(--orch-danger);
}
`
