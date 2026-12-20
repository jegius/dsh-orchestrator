/**
 * Orchestrator canvas styles — Reduced motion, chat session helpers, and keyframes.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const MOTION_CSS = `
/* ------------------------------------------------------------------------ */
/* Reduced motion                                                            */
/* ------------------------------------------------------------------------ */
.orch-chat-existing {
  width: 100%;
  margin-top: 4px;
  padding: 9px 11px;
  border-radius: 11px;
  border: 1px solid var(--orch-line);
  background: var(--orch-card-bg);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  text-align: left;
}
.orch-chat-existing-text { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: var(--orch-ink-2); min-width: 0; }
.orch-chat-existing-text .orch-icon { color: var(--orch-accent); flex: none; }
.orch-chat-existing-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

@media (prefers-reduced-motion: reduce) {
  .orch-root *,
  .orch-root *::before,
  .orch-root *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
    scroll-behavior: auto !important;
  }
}

/* ------------------------------------------------------------------------ */
/* Keyframes                                                                 */
/* ------------------------------------------------------------------------ */
@keyframes orch-card-in {
  from { opacity: 0; transform: translateY(5px) scale(0.992); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes orch-drawer-in {
  from { opacity: 0; transform: translateX(18px); }
  to { opacity: 1; transform: translateX(0); }
}
@keyframes orch-modal-in {
  from { opacity: 0; transform: translateY(10px) scale(0.985); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes orch-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes orch-toast-in {
  from { opacity: 0; transform: translateY(8px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes orch-spin {
  to { transform: rotate(360deg); }
}
@keyframes orch-breathe {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.45; }
}
@keyframes orch-shimmer {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(100%); }
}
@keyframes orch-indeterminate {
  0% { transform: translateX(-120%); }
  100% { transform: translateX(320%); }
}
`
