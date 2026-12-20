/**
 * Orchestrator canvas styles — Skill Scout.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const SCOUT_CSS = `
/* Skill Scout */
.orch-scout-card {
  margin-top: 14px;
  border: 1px solid var(--orch-line);
  background: var(--orch-card-bg);
  border-radius: 14px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  box-shadow: var(--orch-card-shadow);
}
.orch-scout-head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.orch-scout-icon {
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--orch-accent-soft);
  color: var(--orch-accent);
  border: 1px solid var(--orch-accent-border);
}
.orch-scout-head-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.orch-scout-title {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
  font-weight: 650;
  color: var(--orch-ink);
}
.orch-scout-form {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.orch-scout-form .orch-input {
  flex: 1 1 300px;
  min-width: 200px;
}
.orch-scout-form .orch-select {
  flex: 0 1 190px;
  width: auto;
  min-width: 150px;
}
.orch-scout-result { display: flex; flex-direction: column; gap: 8px; }
.orch-scout-list { display: flex; flex-direction: column; gap: 8px; }
.orch-scout-item {
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.orch-scout-item[data-status="rejected"] { border-color: var(--orch-danger-border); background: var(--orch-danger-bg); }
.orch-scout-item-top {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.orch-scout-item-name { font-size: 12.5px; font-weight: 650; color: var(--orch-ink); }
.orch-scout-score {
  margin-left: auto;
  font-size: 11px;
  font-weight: 700;
  color: var(--orch-ink-2);
  font-variant-numeric: tabular-nums;
}
.orch-scout-item-desc { font-size: 12px; color: var(--orch-ink-2); line-height: 1.45; }
.orch-scout-item-why { font-size: 11.5px; color: var(--orch-ink-3); line-height: 1.45; }
.orch-scout-item-foot {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 3px;
}
.orch-scout-link { font-size: 11.5px; color: var(--orch-link); text-decoration: none; font-weight: 600; }
.orch-scout-link:hover { text-decoration: underline; }
.orch-scout-stars { font-size: 11px; color: var(--orch-ink-3); }
.orch-scout-risk { font-size: 11px; color: var(--orch-danger); font-weight: 600; }
`
