/**
 * Orchestrator canvas styles — New run modal and toasts.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const OVERLAYS_CSS = `
/* ------------------------------------------------------------------------ */
/* New run modal                                                             */
/* ------------------------------------------------------------------------ */
.orch-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: var(--orch-backdrop);
  backdrop-filter: blur(5px);
  -webkit-backdrop-filter: blur(5px);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 7vh 14px 24px;
  overflow-y: auto;
  animation: orch-fade-in 0.16s ease both;
}
.orch-modal {
  width: min(640px, 100%);
  border-radius: 18px;
  border: 1px solid var(--orch-line-strong);
  background: var(--orch-surface);
  box-shadow: 0 40px 100px -30px rgba(0, 0, 0, 0.5), var(--orch-panel-shadow);
  overflow: hidden;
  animation: orch-modal-in 0.22s cubic-bezier(0.2, 0.7, 0.2, 1) both;
  color: var(--orch-ink);
}
.orch-modal-head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 16px 18px 13px;
  border-bottom: 1px solid var(--orch-line);
  background:
    radial-gradient(380px 130px at 0% 0%, var(--orch-accent-soft), transparent 72%),
    linear-gradient(180deg, var(--orch-surface), var(--orch-surface-2));
}
.orch-modal-head-text {
  min-width: 0;
  flex: 1;
}
.orch-modal-title {
  margin: 0;
  font-size: 17px;
  font-weight: 760;
  letter-spacing: -0.02em;
  line-height: 1.25;
  color: var(--orch-ink);
}
.orch-modal-sub {
  margin: 3px 0 0;
  font-size: 11.5px;
  line-height: 1.45;
  color: var(--orch-ink-3);
  max-width: 62ch;
}
.orch-modal-body {
  padding: 14px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.orch-modal-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 12px 18px 14px;
  border-top: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
}
.orch-modal-foot-spacer {
  flex: 1 1 auto;
}
.orch-modal-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 11px;
  line-height: 1.45;
  color: var(--orch-danger);
  background: var(--orch-danger-bg);
  border: 1px solid var(--orch-danger-border);
  border-radius: 9px;
  padding: 7px 9px;
}
.orch-modal-error .orch-icon {
  margin-top: 1px;
  flex: none;
}
.orch-mode-cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}
.orch-mode-card {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  text-align: left;
  font: inherit;
  padding: 8px 9px;
  border-radius: 10px;
  border: 1px solid var(--orch-line-strong);
  background: var(--orch-surface);
  color: var(--orch-ink);
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
}
.orch-mode-card:hover {
  border-color: var(--orch-accent-border);
  background: var(--orch-surface-2);
}
.orch-mode-card[aria-pressed="true"] {
  border-color: var(--orch-accent);
  background: var(--orch-accent-soft);
  box-shadow: 0 0 0 2px var(--orch-accent-soft);
}
.orch-mode-card-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  flex: none;
  background: var(--orch-surface-3);
  color: var(--orch-ink-2);
}
.orch-mode-card[aria-pressed="true"] .orch-mode-card-icon {
  background: var(--orch-accent);
  color: var(--orch-btn-ink);
}
.orch-mode-card-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.orch-mode-card-title {
  font-size: 11.5px;
  font-weight: 700;
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.orch-mode-card-desc {
  font-size: 10px;
  line-height: 1.38;
  color: var(--orch-ink-3);
}
.orch-request-tools {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
}
.orch-char-count {
  font-size: 9.5px;
  color: var(--orch-ink-3);
  font-variant-numeric: tabular-nums;
  margin-left: auto;
}

/* Toasts */
.orch-toasts {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 130;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 7px;
  pointer-events: none;
  max-width: min(440px, calc(100vw - 24px));
}
.orch-toast {
  pointer-events: auto;
  display: flex;
  align-items: flex-start;
  gap: 7px;
  max-width: 100%;
  padding: 8px 8px 8px 10px;
  border-radius: 11px;
  border: 1px solid var(--orch-line-strong);
  border-left: 3px solid var(--orch-accent);
  background: var(--orch-surface);
  box-shadow: var(--orch-toast-shadow);
  color: var(--orch-ink);
  font-size: 11.5px;
  line-height: 1.42;
  animation: orch-toast-in 0.22s cubic-bezier(0.2, 0.7, 0.2, 1) both;
}
.orch-toast[data-kind="success"] {
  border-left-color: var(--orch-success);
}
.orch-toast[data-kind="error"] {
  border-left-color: var(--orch-danger);
}
.orch-toast-icon {
  display: inline-flex;
  margin-top: 1px;
  flex: none;
}
.orch-toast[data-kind="success"] .orch-toast-icon { color: var(--orch-success); }
.orch-toast[data-kind="error"] .orch-toast-icon { color: var(--orch-danger); }
.orch-toast[data-kind="info"] .orch-toast-icon { color: var(--orch-accent); }
.orch-toast-text {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.orch-toast-close {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--orch-ink-3);
  cursor: pointer;
  padding: 0;
}
.orch-toast-close:hover {
  background: var(--orch-surface-3);
  color: var(--orch-ink);
}
`
