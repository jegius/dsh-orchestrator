/**
 * Orchestrator canvas styles — Empty, boot, and error states.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const EMPTY_CSS = `
/* ------------------------------------------------------------------------ */
/* Empty / boot / error                                                      */
/* ------------------------------------------------------------------------ */
.orch-empty {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 18px 6px;
  overflow-y: auto;
  min-height: 0;
}
.orch-empty-card {
  position: relative;
  overflow: hidden;
  width: min(800px, 100%);
  border-radius: 20px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
  box-shadow: var(--orch-panel-shadow);
  padding: 26px 28px 22px;
}
.orch-empty-card::before {
  content: "";
  position: absolute;
  inset: -40% -20% auto -20%;
  height: 240px;
  background: radial-gradient(closest-side, var(--orch-accent-soft), transparent);
  pointer-events: none;
}
.orch-empty-head {
  position: relative;
  display: flex;
  align-items: center;
  gap: 13px;
}
.orch-empty-head .orch-brand-mark {
  filter: drop-shadow(0 10px 22px rgba(79, 70, 229, 0.35));
}
.orch-empty-title {
  margin: 0;
  font-size: 24px;
  font-weight: 780;
  letter-spacing: -0.025em;
  line-height: 1.15;
  color: var(--orch-ink);
}
.orch-empty-kicker {
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--orch-ink-3);
  margin-bottom: 3px;
}
.orch-empty-copy {
  position: relative;
  margin: 14px 0 16px;
  max-width: 62ch;
  font-size: 13.5px;
  line-height: 1.55;
  color: var(--orch-ink-2);
}
.orch-empty-actions {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.orch-empty-actions .orch-btn {
  padding: 10px 14px;
  font-size: 12.5px;
  border-radius: 10px;
}
.orch-empty-hint {
  position: relative;
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 9px;
  font-size: 10.5px;
  color: var(--orch-ink-3);
}
.orch-empty-points {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px dashed var(--orch-line);
}
.orch-empty-point {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}
.orch-empty-point-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 9px;
  flex: none;
  color: var(--orch-accent-strong);
  background: var(--orch-accent-soft);
  border: 1px solid var(--orch-accent-border);
}
.orch-empty-point-title {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--orch-ink);
  line-height: 1.3;
}
.orch-empty-point-body {
  font-size: 10.5px;
  line-height: 1.42;
  color: var(--orch-ink-3);
  margin-top: 2px;
}
.orch-boot, .orch-fatal {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  text-align: center;
  padding: 24px;
}
.orch-boot-title {
  font-size: 13px;
  font-weight: 650;
  color: var(--orch-ink-2);
}
.orch-boot-sub {
  font-size: 11px;
  color: var(--orch-ink-3);
  max-width: 46ch;
  line-height: 1.5;
}
.orch-boot-bar {
  width: 160px;
  height: 3px;
  border-radius: 999px;
  background: var(--orch-surface-3);
  overflow: hidden;
  position: relative;
}
.orch-boot-bar::after {
  content: "";
  position: absolute;
  inset: 0;
  width: 40%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--orch-accent), var(--orch-cyan));
  animation: orch-indeterminate 1.2s ease-in-out infinite;
}
.orch-fatal-card {
  width: min(560px, 100%);
  border-radius: 16px;
  border: 1px solid var(--orch-danger-border);
  background: var(--orch-surface);
  box-shadow: var(--orch-panel-shadow);
  padding: 22px 22px 18px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
.orch-fatal-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  border-radius: 12px;
  color: var(--orch-danger);
  background: var(--orch-danger-bg);
  border: 1px solid var(--orch-danger-border);
}
.orch-fatal-title {
  font-size: 17px;
  font-weight: 750;
  letter-spacing: -0.01em;
  color: var(--orch-ink);
  margin: 0;
}
.orch-fatal-body {
  font-size: 12px;
  line-height: 1.5;
  color: var(--orch-ink-3);
  max-width: 50ch;
  margin: 0;
}
.orch-fatal-detail {
  font-family: var(--orch-mono);
  font-size: 10px;
  color: var(--orch-danger);
  background: var(--orch-danger-bg);
  border-radius: 7px;
  padding: 5px 7px;
  max-width: 100%;
  overflow-wrap: anywhere;
}
`
