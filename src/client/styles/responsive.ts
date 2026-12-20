/**
 * Orchestrator canvas styles — Responsive breakpoints.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const RESPONSIVE_CSS = `
/* ------------------------------------------------------------------------ */
/* Responsive                                                                */
/* ------------------------------------------------------------------------ */
@media (max-width: 1180px) {
  .orch-role-grid {
    grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  }
  .orch-skills-layout {
    grid-template-columns: minmax(240px, 300px) minmax(0, 1fr);
  }
  .orch-inspector-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 90;
    border: 0;
    padding: 0;
    margin: 0;
    background: var(--orch-backdrop);
    backdrop-filter: blur(3px);
    -webkit-backdrop-filter: blur(3px);
    cursor: pointer;
    animation: orch-fade-in 0.18s ease both;
  }
  .orch-inspector {
    position: fixed;
    top: 10px;
    right: 10px;
    bottom: 10px;
    left: auto;
    width: min(500px, calc(100vw - 20px));
    z-index: 95;
    border-radius: 16px;
  }
}
@media (max-width: 900px) {
  .orch-header {
    padding: 9px 10px 0;
  }
  .orch-main {
    padding: 8px 10px 12px;
  }
  .orch-topbar {
    padding: 8px 9px;
    gap: 8px;
  }
  .orch-run-picker {
    margin-left: 0;
    order: 3;
    flex: 1 1 100%;
    max-width: none;
  }
  .orch-topbar-actions {
    margin-left: auto;
  }
  .orch-subtitle {
    display: none;
  }
  .orch-request-meta {
    display: none;
  }
  .orch-settings-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .orch-role-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .orch-skills-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .orch-skill-list {
    max-height: 280px;
  }
  .orch-empty-points {
    grid-template-columns: minmax(0, 1fr);
    gap: 9px;
  }
  .orch-banner-side {
    max-width: none;
    flex-basis: 100%;
  }
  .orch-panel-intro {
    align-items: flex-start;
  }
  .orch-form-grid-tight {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .orch-form-grid-2 {
    grid-template-columns: minmax(0, 1fr);
  }
  .orch-form-grid-4 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 640px) {
  .orch-root {
    min-height: 560px;
  }
  .orch-header {
    padding: 7px 7px 0;
  }
  .orch-main {
    padding: 7px 7px 10px;
  }
  .orch-brand-mark {
    width: 32px;
    height: 32px;
  }
  .orch-title {
    font-size: 17px;
  }
  .orch-tabbar {
    gap: 6px;
  }
  .orch-tab {
    padding: 6px 8px;
    font-size: 11px;
  }
  .orch-request-line {
    display: none;
  }
  .orch-tabs {
    width: 100%;
    overflow-x: auto;
  }
  .orch-form-grid-tight {
    grid-template-columns: minmax(0, 1fr);
  }
  .orch-tab {
    flex: 1 0 auto;
    justify-content: center;
  }
  .orch-preview-badge {
    display: none;
  }
  .orch-topbar-actions {
    gap: 5px;
  }
  .orch-jev {
    padding: 5px 7px;
    font-size: 10px;
  }
  .orch-conn {
    padding: 5px 7px;
    font-size: 10px;
  }
  .orch-inspector {
    top: 0;
    right: 0;
    bottom: 0;
    left: 0;
    width: 100%;
    max-width: none;
    border-radius: 0;
    border-left: 0;
    border-right: 0;
    border-bottom: 0;
  }
  .orch-empty-card {
    padding: 20px 16px 18px;
  }
  .orch-empty-title {
    font-size: 20px;
  }
  .orch-modal-backdrop {
    padding: 3vh 8px 14px;
  }
  .orch-mode-cards {
    grid-template-columns: minmax(0, 1fr);
  }
  .orch-form-grid-4 {
    grid-template-columns: minmax(0, 1fr);
  }
  .orch-role-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .orch-toasts {
    left: 10px;
    right: 10px;
    align-items: stretch;
  }
  .orch-toast {
    max-width: none;
  }
  .orch-banner-request {
    font-size: 15px;
  }
}
`
