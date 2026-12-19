/** Local styles for the task detail token/activity panel. */
export const TASK_USAGE_CSS = `
.orch-usage-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(96px, 1fr)); gap: 6px; }
.orch-usage-cell { display: flex; flex-direction: column; gap: 1px; padding: 6px 8px; border-radius: 9px; border: 1px solid var(--orch-line); background: var(--orch-surface); min-width: 0; }
.orch-usage-cell[data-key="reasoning"] { border-color: var(--orch-accent-border); background: var(--orch-accent-soft); }
.orch-usage-cell[data-key="total"] { border-color: var(--orch-line); background: var(--orch-surface-2); }
.orch-usage-label { font-size: 9px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--orch-ink-3); }
.orch-usage-value { font-size: 13px; font-weight: 720; color: var(--orch-ink); font-variant-numeric: tabular-nums; }
.orch-usage-sub { font-size: 9px; line-height: 1.35; color: var(--orch-ink-3); }
.orch-usage-wait { display: flex; align-items: center; gap: 7px; padding: 7px 9px; border-radius: 9px; border: 1px dashed var(--orch-accent-border); background: var(--orch-accent-soft); font-size: 11.5px; font-weight: 600; color: var(--orch-ink); }
.orch-usage-models { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; font-size: 10px; color: var(--orch-ink-3); }
.orch-usage-hint { font-size: 10px; line-height: 1.45; color: var(--orch-ink-3); }
.orch-usage-run { font-size: 10.5px; line-height: 1.45; color: var(--orch-ink-2); border-top: 1px dashed var(--orch-line); padding-top: 5px; }
`
