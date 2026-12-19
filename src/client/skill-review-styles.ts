/** Styles for the teamlead skill review panel; rendered locally so styles.ts keeps its size ratchet. */
export const SKILL_REVIEW_CSS = `
.orch-skill-review {
  border: 1px solid var(--orch-line);
  border-radius: 12px;
  background: var(--orch-surface-2);
  padding: 12px;
  margin-bottom: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.orch-skill-review-head {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  flex-wrap: wrap;
}
.orch-skill-review-head-icon {
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--orch-accent);
  background: var(--orch-accent-soft);
  border: 1px solid var(--orch-accent-border);
}
.orch-skill-review-head-text { flex: 1 1 260px; min-width: 0; }
.orch-skill-review-title { margin: 0; font-size: 13px; font-weight: 720; color: var(--orch-ink); display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.orch-skill-review-sub { margin: 3px 0 0; font-size: 11px; line-height: 1.45; color: var(--orch-ink-3); }
.orch-skill-review-actions { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.orch-skill-review-actions .orch-btn { min-height: 32px; }
.orch-skill-review-progress { display: flex; flex-direction: column; gap: 7px; padding: 9px 10px; border-radius: 10px; border: 1px solid var(--orch-accent-border); background: var(--orch-accent-soft); }
.orch-skill-review-progress-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 11.5px; font-weight: 650; color: var(--orch-ink); }
.orch-skill-review-tasks { display: flex; flex-wrap: wrap; gap: 5px; }
.orch-skill-review-task { display: inline-flex; align-items: center; gap: 5px; padding: 3px 7px; border-radius: 999px; border: 1px solid var(--orch-line); background: var(--orch-surface); font-size: 10px; color: var(--orch-ink-2); }
.orch-skill-review-task[data-status="done"] { color: var(--orch-success); border-color: var(--orch-success-border); background: var(--orch-success-bg); }
.orch-skill-review-task[data-status="in_progress"], .orch-skill-review-task[data-status="in_review"] { color: var(--orch-accent); border-color: var(--orch-accent-border); }
.orch-skill-review-verdict { display: flex; align-items: center; gap: 7px; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--orch-line); background: var(--orch-surface); font-size: 12px; font-weight: 700; color: var(--orch-ink); }
.orch-skill-review-verdict[data-verdict="approve"] { border-color: var(--orch-success-border); background: var(--orch-success-bg); color: var(--orch-success); }
.orch-skill-review-verdict[data-verdict="revise"] { border-color: var(--orch-warn-border); background: var(--orch-warn-bg); color: var(--orch-warn); }
.orch-skill-review-verdict[data-verdict="reject"] { border-color: var(--orch-danger-border); background: var(--orch-danger-bg); color: var(--orch-danger); }
.orch-skill-review-block { display: flex; flex-direction: column; gap: 4px; }
.orch-skill-review-label { font-size: 9.5px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--orch-ink-3); }
.orch-skill-review-text { font-size: 12px; line-height: 1.55; color: var(--orch-ink-2); white-space: pre-wrap; overflow-wrap: anywhere; }
.orch-skill-review-list { margin: 0; padding-left: 17px; display: flex; flex-direction: column; gap: 3px; font-size: 11.5px; line-height: 1.5; color: var(--orch-ink-2); }
.orch-skill-review-list[data-kind="risks"] { color: var(--orch-warn); }
.orch-skill-review-raw { margin: 0; padding: 8px 10px; border-radius: 9px; border: 1px solid var(--orch-line); background: var(--orch-surface); font-size: 11px; line-height: 1.5; color: var(--orch-ink-2); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 220px; overflow-y: auto; }
.orch-skill-review-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 10px; color: var(--orch-ink-3); }
.orch-skill-review-meta code { font-family: var(--orch-mono); font-size: 10px; }
.orch-skill-review-note { font-size: 10.5px; line-height: 1.45; color: var(--orch-ink-3); }
.orch-skill-review-confirm { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; padding: 7px 9px; border-radius: 9px; border: 1px solid var(--orch-danger-border); background: var(--orch-danger-bg); font-size: 11px; color: var(--orch-danger); }
.orch-skill-review-confirm .orch-role-head-spacer { flex: 1; }
@media (max-width: 640px) {
  .orch-skill-review { padding: 10px; }
  .orch-skill-review-actions .orch-btn { min-height: 40px; }
}
`
