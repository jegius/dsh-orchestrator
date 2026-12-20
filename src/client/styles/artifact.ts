/**
 * Orchestrator canvas styles — Final artifact viewer.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const ARTIFACT_CSS = `
/* Final artifact viewer */
.orch-artifact-modal {
  width: min(1220px, 100%);
  max-height: 90vh;
  display: flex;
  flex-direction: column;
}
.orch-artifact-body {
  display: grid;
  grid-template-columns: minmax(0, 1.75fr) minmax(300px, 1fr);
  min-height: 0;
  flex: 1;
  overflow: hidden;
}
.orch-artifact-main {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  overflow-y: auto;
  max-height: calc(90vh - 76px);
}
.orch-artifact-side {
  border-left: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  overflow-y: auto;
  max-height: calc(90vh - 76px);
}
.orch-artifact-toolbar {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}
.orch-artifact-filepath {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10.5px;
  color: var(--orch-ink-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 40ch;
}
.orch-artifact-anchor {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid var(--orch-accent-border);
  background: var(--orch-accent-soft);
}
.orch-artifact-anchor > .orch-icon { color: var(--orch-accent); flex: none; margin-top: 2px; }
.orch-artifact-anchor-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 11.5px;
  color: var(--orch-ink-2);
}
.orch-artifact-anchor-text strong { color: var(--orch-ink); font-size: 11.5px; }
.orch-artifact-anchor-file { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10.5px; color: var(--orch-ink-3); }
.orch-artifact-quote {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  line-height: 1.45;
  color: var(--orch-ink-2);
  border-left: 2px solid var(--orch-accent);
  padding: 2px 0 2px 8px;
  overflow-wrap: anywhere;
}
.orch-artifact-state {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 24px;
  color: var(--orch-ink-3);
  font-size: 12px;
}
.orch-art-reader {
  border: 1px solid var(--orch-line);
  border-radius: 11px;
  background: var(--orch-code-bg);
  overflow: auto;
  min-height: 220px;
  max-height: 42vh;
  padding: 8px 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--orch-ink);
  outline: none;
}
.orch-art-reader:focus-visible { outline: 2px solid var(--orch-focus); outline-offset: -2px; }
.orch-art-reader ::selection { background: var(--orch-accent-soft); }
.orch-art-line { display: flex; align-items: flex-start; gap: 8px; padding: 0 10px 0 4px; }
.orch-art-line:hover { background: var(--orch-surface-2); }
.orch-art-ln {
  flex: none;
  width: 34px;
  min-height: 18px;
  padding: 0 3px 0 0;
  border: 0;
  background: transparent;
  color: var(--orch-ink-3);
  font: inherit;
  font-size: 10px;
  text-align: right;
  cursor: pointer;
  user-select: none;
  border-radius: 4px;
}
.orch-art-ln:hover { color: var(--orch-accent); background: var(--orch-accent-soft); }
.orch-art-text { flex: 1; min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.orch-artifact-compose {
  border: 1px solid var(--orch-line);
  border-radius: 11px;
  background: var(--orch-surface);
  padding: 9px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.orch-artifact-comment-input { min-height: 52px; font-size: 12px; }
.orch-artifact-compose-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.orch-artifact-compose-row .orch-hint { flex: 1; min-width: 160px; }
.orch-artifact-pending { display: flex; flex-direction: column; gap: 7px; }
.orch-artifact-section-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--orch-ink-3);
}
.orch-artifact-pending-item {
  border: 1px solid var(--orch-line);
  border-radius: 10px;
  background: var(--orch-surface);
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.orch-artifact-pending-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.orch-artifact-pending-text { font-size: 12px; line-height: 1.5; color: var(--orch-ink); white-space: pre-wrap; }
.orch-artifact-section { display: flex; flex-direction: column; gap: 7px; }
.orch-artifact-summary { font-size: 12px; line-height: 1.5; color: var(--orch-ink-2); white-space: pre-wrap; }
.orch-artifact-files { display: flex; flex-direction: column; gap: 4px; }
.orch-artifact-file {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  text-align: left;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--orch-ink-2);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  padding: 4px 6px;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.orch-artifact-file:hover { background: var(--orch-surface-3); color: var(--orch-ink); }
.orch-artifact-file[aria-current="true"] { border-color: var(--orch-accent-border); background: var(--orch-accent-soft); color: var(--orch-ink); }
.orch-artifact-open-row { display: flex; gap: 6px; flex-wrap: wrap; }
.orch-artifact-revisions { display: flex; flex-direction: column; gap: 7px; }
.orch-artifact-revision {
  border: 1px solid var(--orch-line);
  border-radius: 10px;
  background: var(--orch-surface);
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.orch-artifact-revision-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.orch-artifact-revision-id { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10.5px; color: var(--orch-ink-3); }
.orch-artifact-revision-meta { font-size: 11.5px; color: var(--orch-ink-2); }
.orch-artifact-revision-why { font-size: 11px; line-height: 1.45; color: var(--orch-ink-3); }
.orch-artifact-revision-comment {
  font-size: 11px;
  line-height: 1.45;
  color: var(--orch-ink-2);
  border-left: 2px solid var(--orch-line-strong);
  padding-left: 7px;
  overflow-wrap: anywhere;
}
.orch-artifact-send { border-top: 1px solid var(--orch-line); padding-top: 10px; }
.orch-artifact-send .orch-btn { align-self: flex-start; }

@media (max-width: 900px) {
  .orch-artifact-body { grid-template-columns: minmax(0, 1fr); overflow-y: auto; }
  .orch-artifact-main, .orch-artifact-side { max-height: none; overflow: visible; }
  .orch-artifact-side { border-left: 0; border-top: 1px solid var(--orch-line); }
  .orch-artifact-modal { max-height: 94vh; }
}

`
