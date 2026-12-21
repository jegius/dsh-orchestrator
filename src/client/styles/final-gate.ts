/** Orchestrator canvas styles — compact final-gate plaque and details modal. */
export const FINAL_GATE_CSS = `
/* Compact final-gate plaque + details modal */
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
