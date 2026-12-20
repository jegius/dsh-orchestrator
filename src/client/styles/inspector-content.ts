/**
 * Orchestrator canvas styles — Inspector sections: criteria, findings, and checks.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const INSPECTOR_CONTENT_CSS = `
/* Inspector sections */
.orch-section {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 11px 0;
  border-bottom: 1px dashed var(--orch-line);
}
.orch-section:last-child {
  border-bottom: 0;
  padding-bottom: 2px;
}
.orch-section-title {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: var(--orch-ink-3);
}
.orch-section-title .orch-icon {
  color: var(--orch-ink-3);
}
.orch-section-title .orch-section-note {
  margin-left: auto;
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.01em;
  text-transform: none;
  color: var(--orch-ink-3);
}
.orch-prose {
  font-size: 12px;
  line-height: 1.55;
  color: var(--orch-ink-2);
  overflow-wrap: anywhere;
}
.orch-prose strong {
  color: var(--orch-ink);
  font-weight: 650;
}
.orch-pre-wrap {
  white-space: pre-wrap;
}
.orch-kv {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 4px 10px;
  font-size: 11px;
  line-height: 1.4;
}
.orch-kv dt {
  color: var(--orch-ink-3);
  white-space: nowrap;
}
.orch-kv dd {
  margin: 0;
  color: var(--orch-ink-2);
  min-width: 0;
  overflow-wrap: anywhere;
}
.orch-kv dd.mono {
  font-family: var(--orch-mono);
  font-size: 10px;
}

/* Criteria */
.orch-criteria {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.orch-criterion {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 6px 7px;
  border-radius: 8px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
}
.orch-criterion[data-status="met"] {
  border-color: var(--orch-success-border);
  background: color-mix(in srgb, var(--orch-success-bg) 62%, var(--orch-surface));
}
.orch-criterion[data-status="not_met"] {
  border-color: var(--orch-danger-border);
  background: color-mix(in srgb, var(--orch-danger-bg) 62%, var(--orch-surface));
}
.orch-criterion[data-status="unverified"] {
  border-color: var(--orch-warn-border);
  background: color-mix(in srgb, var(--orch-warn-bg) 62%, var(--orch-surface));
}
.orch-criterion-icon {
  display: inline-flex;
  margin-top: 1px;
  flex: none;
  color: var(--orch-ink-3);
}
.orch-criterion[data-status="met"] .orch-criterion-icon { color: var(--orch-success); }
.orch-criterion[data-status="not_met"] .orch-criterion-icon { color: var(--orch-danger); }
.orch-criterion[data-status="unverified"] .orch-criterion-icon { color: var(--orch-warn); }
.orch-criterion-body {
  flex: 1;
  min-width: 0;
}
.orch-criterion-text {
  font-size: 11.5px;
  line-height: 1.4;
  color: var(--orch-ink);
  overflow-wrap: anywhere;
}
.orch-criterion-meta {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  margin-top: 3px;
  font-size: 10px;
  color: var(--orch-ink-3);
}
.orch-criterion-evidence {
  font-size: 10px;
  line-height: 1.4;
  color: var(--orch-ink-3);
  margin-top: 2px;
  overflow-wrap: anywhere;
}

/* Findings */
.orch-findings {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.orch-finding {
  --sev: var(--orch-slate);
  --sev-bg: var(--orch-slate-bg);
  --sev-border: var(--orch-slate-border);
  border: 1px solid var(--orch-line);
  border-left: 3px solid var(--sev);
  border-radius: 9px;
  padding: 7px 8px;
  background: var(--orch-surface-2);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.orch-finding[data-severity="blocker"] {
  --sev: var(--orch-danger);
  --sev-bg: var(--orch-danger-bg);
  --sev-border: var(--orch-danger-border);
  border-color: var(--orch-danger-border);
  background: color-mix(in srgb, var(--orch-danger-bg) 58%, var(--orch-surface));
}
.orch-finding[data-severity="major"] {
  --sev: var(--orch-warn);
  --sev-bg: var(--orch-warn-bg);
  --sev-border: var(--orch-warn-border);
  border-color: var(--orch-warn-border);
  background: color-mix(in srgb, var(--orch-warn-bg) 52%, var(--orch-surface));
}
.orch-finding[data-severity="minor"] {
  --sev: var(--orch-info);
  --sev-bg: var(--orch-info-bg);
  --sev-border: var(--orch-info-border);
}
.orch-finding-head {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.orch-finding-title {
  font-size: 12px;
  font-weight: 650;
  line-height: 1.35;
  color: var(--orch-ink);
  overflow-wrap: anywhere;
}
.orch-finding-evidence {
  font-family: var(--orch-mono);
  font-size: 10px;
  line-height: 1.5;
  color: var(--orch-ink-2);
  background: var(--orch-code-bg);
  border: 1px solid var(--orch-line);
  border-radius: 6px;
  padding: 5px 6px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 120px;
  overflow-y: auto;
}
.orch-finding-fix {
  font-size: 11px;
  line-height: 1.42;
  color: var(--orch-ink-2);
  overflow-wrap: anywhere;
}
.orch-finding-fix strong {
  color: var(--orch-ink);
  font-weight: 700;
}
.orch-finding-loc {
  font-family: var(--orch-mono);
  font-size: 9.5px;
  color: var(--orch-ink-3);
}
.orch-no-findings {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--orch-success);
  background: var(--orch-success-bg);
  border: 1px solid var(--orch-success-border);
  border-radius: 8px;
  padding: 6px 8px;
}

/* Checks */
.orch-checks {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.orch-check {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 5px 7px;
  border-radius: 7px;
  background: var(--orch-surface-2);
  border: 1px solid var(--orch-line);
}
.orch-check-icon {
  display: inline-flex;
  margin-top: 1px;
  flex: none;
  color: var(--orch-ink-3);
}
.orch-check[data-status="passed"] .orch-check-icon { color: var(--orch-success); }
.orch-check[data-status="failed"] .orch-check-icon { color: var(--orch-danger); }
.orch-check[data-status="skipped"] .orch-check-icon { color: var(--orch-ink-3); }
.orch-check[data-status="unverified"] .orch-check-icon { color: var(--orch-warn); }
.orch-check-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.orch-check-line {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.orch-check-name {
  font-size: 11.5px;
  font-weight: 650;
  color: var(--orch-ink);
  overflow-wrap: anywhere;
}
.orch-check-detail {
  font-family: var(--orch-mono);
  font-size: 9.5px;
  line-height: 1.45;
  color: var(--orch-ink-3);
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
`
