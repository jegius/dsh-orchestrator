/** Orchestrator canvas styles — compact final-gate plaque and details modal. */
export const FINAL_GATE_CSS = `
/* Compact final-gate plaque + details modal */
.orch-final[data-state="active"] {
  border-color: var(--orch-accent-border);
  background: color-mix(in srgb, var(--orch-accent-soft) 72%, var(--orch-surface));
}
.orch-final-plaque-trigger {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  flex: 1 1 auto;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  border-radius: 10px;
}
.orch-final-plaque-trigger:hover .orch-final-plaque-title { text-decoration: underline; text-underline-offset: 2px; }
.orch-final-plaque-trigger:focus-visible { outline: 2px solid var(--orch-focus); outline-offset: 2px; }
.orch-final-plaque-trigger .orch-final-brief { display: block; }
.orch-final-compact[data-running="true"] .orch-final-icon { color: var(--orch-accent-strong); }
.orch-final-live { display: flex; flex-direction: column; gap: 10px; padding: 11px 12px; border-radius: 12px; border: 1px solid var(--orch-accent-border); background: color-mix(in srgb, var(--orch-accent-soft) 55%, var(--orch-surface)); }
.orch-final-live-status { display: flex; align-items: flex-start; gap: 9px; }
.orch-final-live-spin { flex: none; display: inline-flex; margin-top: 1px; color: var(--orch-accent-strong); }
.orch-final-live-status-text { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.orch-final-live-status-text strong { font-size: 12.5px; line-height: 1.35; color: var(--orch-ink); }
.orch-final-live-meta { font-size: 10.5px; line-height: 1.45; color: var(--orch-ink-2); overflow-wrap: anywhere; }
.orch-final-trace { display: flex; flex-direction: column; gap: 7px; padding: 10px 11px; border-radius: 12px; border: 1px solid var(--orch-line); background: var(--orch-surface); }
.orch-final-trace-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.orch-final-trace-meta { font-size: 10px; line-height: 1.4; color: var(--orch-ink-3); overflow-wrap: anywhere; }
.orch-final-trace-list { max-height: 340px; overflow-y: auto; overscroll-behavior: contain; padding-right: 4px; }
.orch-final-modal[data-final-running="true"] { width: min(980px, 100%); }
.orch-final[data-silent="true"] { border-color: var(--orch-warn-border); }
.orch-final-silent { border-color: var(--orch-warn-border); background: var(--orch-warn-bg); color: var(--orch-ink); }

.orch-final-compact {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 11px;
  border-radius: 12px;
}
.orch-final-compact .orch-final-icon {
  margin-top: 1px;
}
.orch-final-plaque-text {
  min-width: 0;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.orch-final-plaque-title {
  font-size: 12px;
  font-weight: 700;
  line-height: 1.3;
  color: var(--orch-ink);
}
.orch-final-brief {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--orch-ink-2);
  overflow-wrap: anywhere;
}
.orch-final-open {
  flex: none;
  align-self: center;
}
.orch-final-modal {
  width: min(900px, 100%);
  max-height: 88vh;
  display: flex;
  flex-direction: column;
}
.orch-final-modal .orch-modal-head {
  flex: none;
}
.orch-final-plain {
  margin: 0;
  padding: 9px 11px;
  border-radius: 10px;
  border: 1px solid var(--orch-line);
  background: color-mix(in srgb, var(--orch-surface-2) 72%, transparent);
  font-size: 12px;
  line-height: 1.55;
  color: var(--orch-ink);
  overflow-wrap: anywhere;
}
.orch-final-modal-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 14px 18px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.orch-final-modal-body .orch-final-body {
  padding: 0;
}
@media (max-width: 640px) {
  .orch-final-compact {
    flex-wrap: wrap;
    gap: 7px;
  }
  .orch-final-open {
    margin-left: 32px;
  }
  .orch-final-modal {
    max-height: 92vh;
  }
  .orch-final-modal-body {
    padding: 11px 12px 14px;
  }
}
`
