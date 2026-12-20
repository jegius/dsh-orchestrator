/**
 * Orchestrator canvas styles — Touch targets: desktop minimums and mobile sizing.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const TOUCH_CSS = `
/* Touch targets: desktop minimums; mobile 44px-ish */
.orch-tab { min-height: 36px; }
.orch-btn { min-height: 36px; }
.orch-btn-sm { min-height: 32px; }
.orch-seg-btn { min-height: 30px; }
.orch-icon-btn { width: 36px; height: 36px; }
.orch-chat-send { height: 40px; }
.orch-insp-close { width: 36px; height: 36px; }
.orch-art-ln { min-height: 22px; }
@media (max-width: 640px) {
  .orch-tab { min-height: 40px; }
  .orch-btn { min-height: 42px; }
  .orch-btn-sm { min-height: 38px; }
  .orch-icon-btn { width: 40px; height: 40px; }
  .orch-chat-send { height: 44px; }
  .orch-seg-btn { min-height: 38px; }
  .orch-insp-close { width: 40px; height: 40px; }
  .orch-art-ln { min-height: 26px; }
}
@media (max-width: 480px) {
  .orch-tabs { overflow: visible; gap: 2px; }
  .orch-tab { flex: 1 1 0; min-width: 0; padding: 8px 3px; font-size: 10.5px; gap: 3px; }
  .orch-tab .orch-icon { display: none; }
  .orch-tab-count { display: none; }
}

`
