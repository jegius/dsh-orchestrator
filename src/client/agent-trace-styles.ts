/** Local styles for the task agent-reasoning section and modal. */
export const AGENT_TRACE_CSS = `
.orch-trace-section .orch-trace-summary { font-size: 11px; line-height: 1.5; color: var(--orch-ink-2); margin-bottom: 8px; }
.orch-trace-open { align-self: flex-start; }
.orch-trace-modal { width: min(1040px, 100%); max-height: 88vh; display: flex; flex-direction: column; }
.orch-trace-body { display: flex; min-height: 0; flex: 1 1 auto; }
.orch-trace-groups { width: 260px; flex: none; display: flex; flex-direction: column; gap: 3px; padding: 8px; overflow-y: auto; border-right: 1px solid var(--orch-line); background: var(--orch-surface-2); }
.orch-trace-group { display: flex; flex-direction: column; gap: 2px; width: 100%; padding: 8px 9px; border-radius: 9px; border: 1px solid transparent; background: transparent; color: var(--orch-ink); font: inherit; text-align: left; cursor: pointer; }
.orch-trace-group:hover { background: var(--orch-surface-3); }
.orch-trace-group:focus-visible { outline: 2px solid var(--orch-focus); outline-offset: -1px; }
.orch-trace-group[aria-current="true"] { background: var(--orch-accent-soft); border-color: var(--orch-accent-border); }
.orch-trace-group-top { display: flex; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 650; min-width: 0; }
.orch-trace-group-top .orch-icon { flex: none; color: var(--orch-accent-strong); }
.orch-trace-group-meta { font-size: 9.5px; color: var(--orch-ink-3); padding-left: 18px; }
.orch-trace-group-models { font-size: 9px; color: var(--orch-ink-3); padding-left: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.orch-trace-view { flex: 1 1 auto; min-width: 0; overflow-y: auto; padding: 12px 14px 16px; display: flex; flex-direction: column; gap: 10px; }
.orch-trace-head { display: flex; flex-direction: column; gap: 4px; }
.orch-trace-head-title { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 13px; font-weight: 720; color: var(--orch-ink); }
.orch-trace-head-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 10px; color: var(--orch-ink-3); }
.orch-trace-badges { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
.orch-trace-note { display: flex; align-items: flex-start; gap: 7px; padding: 8px 10px; border-radius: 9px; background: var(--orch-surface-2); border: 1px solid var(--orch-line); font-size: 11px; line-height: 1.5; color: var(--orch-ink-2); }
.orch-trace-note .orch-icon { flex: none; margin-top: 2px; color: var(--orch-ink-3); }
.orch-trace-list { display: flex; flex-direction: column; gap: 8px; }
.orch-trace-entry { display: flex; flex-direction: column; gap: 6px; padding: 10px 11px; border-radius: 11px; border: 1px solid var(--orch-line); background: var(--orch-surface); }
.orch-trace-entry[data-kind="reasoning"] { border-color: var(--orch-accent-border); background: var(--orch-accent-soft); }
.orch-trace-entry[data-kind="tool_result"][data-ok="false"] { border-color: var(--orch-danger-border); background: var(--orch-danger-bg); }
.orch-trace-entry[data-incomplete="true"] { border-style: dashed; }
.orch-trace-entry-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 10.5px; font-weight: 700; color: var(--orch-ink); }
.orch-trace-entry-head .orch-icon { flex: none; color: var(--orch-accent-strong); }
.orch-trace-entry[data-kind="tool_result"][data-ok="false"] .orch-trace-entry-head .orch-icon { color: var(--orch-danger); }
.orch-trace-entry-meta { display: inline-flex; align-items: center; gap: 5px; flex-wrap: wrap; font-size: 9px; font-weight: 500; color: var(--orch-ink-3); }
.orch-trace-text { font-size: 11.5px; line-height: 1.58; color: var(--orch-ink); white-space: pre-wrap; overflow-wrap: anywhere; }
.orch-trace-code { margin: 0; padding: 8px 9px; border-radius: 8px; border: 1px solid var(--orch-line); background: var(--orch-surface-2); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px; line-height: 1.5; color: var(--orch-ink); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 280px; overflow-y: auto; }
.orch-trace-details { display: flex; flex-direction: column; gap: 6px; }
.orch-trace-details > summary { cursor: pointer; font-size: 10px; font-weight: 650; color: var(--orch-ink-2); user-select: none; }
.orch-trace-details > summary:focus-visible { outline: 2px solid var(--orch-focus); outline-offset: 2px; border-radius: 4px; }
.orch-trace-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 36px 18px; text-align: center; color: var(--orch-ink-2); font-size: 12px; line-height: 1.55; }
.orch-trace-empty .orch-icon { color: var(--orch-ink-3); }
.orch-trace-empty-hint { font-size: 10.5px; color: var(--orch-ink-3); max-width: 52ch; }
@media (max-width: 760px) {
  .orch-trace-body { flex-direction: column; }
  .orch-trace-groups { width: 100%; max-height: 140px; flex-direction: row; overflow-x: auto; overflow-y: hidden; border-right: 0; border-bottom: 1px solid var(--orch-line); }
  .orch-trace-group { min-width: 190px; width: auto; }
  .orch-trace-view { padding: 10px 11px 14px; }
}
`;
