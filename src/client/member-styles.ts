/** Local styles for the add-member modal; rendered inside the modal to keep styles.ts untouched. */
export const MEMBER_CSS = `
.orch-member-tabs { margin-bottom: 10px; }
.orch-member-result { display: flex; flex-direction: column; gap: 8px; border: 1px solid var(--orch-success-border); background: var(--orch-success-bg); border-radius: 11px; padding: 10px; }
.orch-member-result[data-tone="warn"] { border-color: var(--orch-warn-border); background: var(--orch-warn-bg); }
.orch-member-result-title { display: flex; align-items: center; gap: 7px; font-size: 12.5px; font-weight: 720; color: var(--orch-ink); }
.orch-member-result-meta { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; font-size: 10.5px; color: var(--orch-ink-3); }
.orch-member-result-meta code { font-family: var(--orch-mono); font-size: 10px; }
.orch-member-raw { margin: 0; padding: 8px 10px; border-radius: 9px; border: 1px solid var(--orch-line); background: var(--orch-surface); font-size: 11px; line-height: 1.5; color: var(--orch-ink-2); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 180px; overflow-y: auto; }
.orch-member-comp { display: flex; flex-wrap: wrap; gap: 4px; }
.orch-member-progress { display: flex; flex-direction: column; gap: 6px; padding: 9px 10px; border-radius: 10px; border: 1px solid var(--orch-accent-border); background: var(--orch-accent-soft); font-size: 11.5px; color: var(--orch-ink); }
.orch-member-progress-tasks { display: flex; flex-wrap: wrap; gap: 5px; }
.orch-member-actions { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; margin-top: 4px; }
.orch-member-actions .orch-btn { min-height: 32px; }
@media (max-width: 640px) {
  .orch-member-actions .orch-btn { min-height: 40px; }
}
`
