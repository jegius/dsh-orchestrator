/**
 * Orchestrator canvas styles — Inspector artifact, review block, and review history.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const REVIEW_CSS = `
/* Artifact */
.orch-artifact {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.orch-artifact-block {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.orch-artifact-label {
  font-size: 9.5px;
  font-weight: 750;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--orch-ink-3);
}
.orch-code {
  margin: 0;
  font-family: var(--orch-mono);
  font-size: 10.5px;
  line-height: 1.55;
  color: var(--orch-ink-2);
  background: var(--orch-code-bg);
  border: 1px solid var(--orch-line);
  border-radius: 8px;
  padding: 7px 8px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 210px;
  overflow-y: auto;
}
.orch-code[data-expanded="true"] {
  max-height: none;
}
.orch-file-list,
.orch-link-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.orch-file-item,
.orch-link-item {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  font-size: 10.5px;
  line-height: 1.4;
  color: var(--orch-ink-2);
  overflow-wrap: anywhere;
}
.orch-file-item .orch-icon,
.orch-link-item .orch-icon {
  margin-top: 1px;
  flex: none;
  color: var(--orch-ink-3);
}
.orch-link-item a {
  color: var(--orch-link);
  text-decoration: none;
  overflow-wrap: anywhere;
}
.orch-link-item a:hover {
  text-decoration: underline;
}
.orch-evidence {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.orch-evidence-item {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 5px 7px;
  border-radius: 7px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
  font-size: 10.5px;
  line-height: 1.4;
  color: var(--orch-ink-2);
  overflow-wrap: anywhere;
}
.orch-evidence-item .orch-icon {
  margin-top: 1px;
  flex: none;
  color: var(--orch-ink-3);
}
.orch-evidence-body {
  min-width: 0;
  flex: 1;
}
.orch-evidence-label {
  font-weight: 650;
  color: var(--orch-ink);
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.orch-evidence-value {
  font-family: var(--orch-mono);
  font-size: 9.5px;
  color: var(--orch-ink-3);
  overflow-wrap: anywhere;
}
.orch-evidence-pass {
  color: var(--orch-success);
}
.orch-evidence-fail {
  color: var(--orch-danger);
}
.orch-artifact-empty {
  font-size: 11.5px;
  color: var(--orch-ink-3);
  border: 1px dashed var(--orch-line-strong);
  border-radius: 8px;
  padding: 9px;
  text-align: center;
}
.orch-toggle-link {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font: inherit;
  font-size: 10.5px;
  font-weight: 650;
  color: var(--orch-accent-strong);
  background: transparent;
  border: 0;
  padding: 1px 0;
  cursor: pointer;
}
.orch-toggle-link:hover {
  text-decoration: underline;
}

/* Review block */
.orch-review {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.orch-review-head {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.orch-review-meta {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  font-size: 10px;
  color: var(--orch-ink-3);
}
.orch-review-summary {
  font-size: 12px;
  line-height: 1.52;
  color: var(--orch-ink-2);
  overflow-wrap: anywhere;
}
.orch-review-empty {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 9px;
  border: 1px dashed var(--orch-line-strong);
  border-radius: 9px;
  background: var(--orch-surface-2);
}
.orch-review-empty strong {
  font-size: 11.5px;
  color: var(--orch-ink-2);
}
.orch-review-empty span {
  font-size: 10.5px;
  color: var(--orch-ink-3);
  line-height: 1.4;
}
.orch-subhead {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 9.5px;
  font-weight: 750;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--orch-ink-3);
  margin-top: 2px;
}
.orch-count-pill {
  font-size: 9px;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  padding: 1px 5px;
  border-radius: 999px;
  background: var(--orch-surface-3);
  color: var(--orch-ink-2);
}

/* Review history */
.orch-history {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.orch-history-item {
  border: 1px solid var(--orch-line);
  border-radius: 8px;
  background: var(--orch-surface-2);
  overflow: hidden;
}
.orch-history-item > summary {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  padding: 6px 7px;
  cursor: pointer;
  list-style: none;
  font-size: 10.5px;
  color: var(--orch-ink-2);
}
.orch-history-item > summary::-webkit-details-marker {
  display: none;
}
.orch-history-item > summary:hover {
  background: var(--orch-surface-3);
}
.orch-history-item > summary .orch-history-summary-text {
  flex: 1 1 100px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--orch-ink-3);
}
.orch-history-body {
  padding: 4px 7px 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  border-top: 1px dashed var(--orch-line);
}
.orch-history-show {
  align-self: flex-start;
}
.orch-review-inprogress {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--orch-accent-strong);
  background: var(--orch-accent-soft);
  border: 1px solid var(--orch-accent-border);
  border-radius: 8px;
  padding: 6px 8px;
}

/* Reviewer-requested follow-up dependency tasks */
.orch-review-followups { display: flex; flex-direction: column; gap: 5px; }
.orch-review-followup-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; font-size: 11.5px; line-height: 1.5; color: var(--orch-ink-2); }
.orch-review-followup-list li { padding: 6px 8px; border-left: 2px solid var(--orch-warn); border-radius: 6px; background: color-mix(in srgb, var(--orch-warn-bg) 45%, var(--orch-surface)); }
`
