/** Local styles for the artifact workspace: tree sidebar, tabbed editor, drop target, narrow screens. */
export const ARTIFACT_VIEWER_CSS = `
.orch-artifact-modal { max-height: 90vh; }
.orch-artifact-workspace {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
  background: var(--orch-surface);
}
.orch-artifact-sidebar {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  padding: 12px;
  border-right: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
}
.orch-artifact-sidebar .orch-artifact-section { gap: 7px; }
.orch-artifact-tree-section { gap: 6px; }
.orch-artifact-tree { display: flex; flex-direction: column; gap: 1px; min-width: 0; font-size: 11.5px; }
.orch-artifact-tree-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.orch-artifact-tree-children { margin-left: 11px; padding-left: 5px; border-left: 1px solid var(--orch-line); }
.orch-artifact-tree-item { min-width: 0; }
.orch-artifact-tree-row {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  min-width: 0;
  padding: 4px 6px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--orch-ink-2);
  font: inherit;
  font-size: 11.5px;
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
  user-select: none;
  transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
}
.orch-artifact-tree-row:hover { background: var(--orch-surface-3); color: var(--orch-ink); }
.orch-artifact-tree-row:focus-visible { outline: 2px solid var(--orch-focus); outline-offset: -2px; }
.orch-artifact-tree-row:active { cursor: grabbing; }
.orch-artifact-tree-row[data-active="true"] { background: var(--orch-accent-soft); border-color: var(--orch-accent-border); color: var(--orch-ink); font-weight: 650; }
.orch-artifact-tree-root { background: var(--orch-surface); border-color: var(--orch-line); color: var(--orch-ink); font-weight: 650; padding: 5px 6px; }
.orch-artifact-tree-root:hover { border-color: var(--orch-line-strong); background: var(--orch-surface); }
.orch-artifact-tree-twisty { flex: none; width: 13px; height: 13px; display: inline-flex; align-items: center; justify-content: center; color: var(--orch-ink-3); }
.orch-artifact-tree-folder { flex: none; color: var(--orch-amber, #b45309); }
.orch-artifact-tree-row > .orch-icon { flex: none; color: var(--orch-ink-3); }
.orch-artifact-tree-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.orch-artifact-tree-size { flex: none; font-size: 9.5px; font-weight: 500; color: var(--orch-ink-3); font-variant-numeric: tabular-nums; }
.orch-artifact-tree-status { display: flex; align-items: center; gap: 6px; padding: 7px 6px; font-size: 11px; line-height: 1.4; color: var(--orch-ink-3); }
.orch-artifact-tree-empty { padding: 7px 6px; font-size: 11px; color: var(--orch-ink-3); }

.orch-artifact-editor {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--orch-surface);
}
.orch-artifact-editor[data-drop-active="true"], .orch-artifact-editor.orch-artifact-drop-active { box-shadow: inset 0 0 0 2px var(--orch-accent); }
.orch-artifact-tabs {
  display: flex;
  align-items: stretch;
  flex: none;
  gap: 0;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 0 8px;
  background: var(--orch-surface-2);
  border-bottom: 1px solid var(--orch-line);
  scrollbar-width: thin;
}
.orch-artifact-tab {
  display: inline-flex;
  align-items: center;
  flex: none;
  max-width: 230px;
  margin-bottom: -1px;
  border-top: 2px solid transparent;
  border-right: 1px solid var(--orch-line);
  border-bottom: 1px solid transparent;
  background: transparent;
  transition: background 0.12s ease, border-color 0.12s ease;
}
.orch-artifact-tab:hover { background: var(--orch-surface-3); }
.orch-artifact-tab[data-active="true"] { background: var(--orch-surface); border-top-color: var(--orch-accent); border-bottom-color: var(--orch-surface); }
.orch-artifact-tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  padding: 7px 4px 7px 9px;
  border: 0;
  background: transparent;
  color: var(--orch-ink-3);
  font: inherit;
  font-size: 11.5px;
  font-weight: 550;
  cursor: pointer;
}
.orch-artifact-tab-btn:hover { color: var(--orch-ink); }
.orch-artifact-tab-btn:focus-visible { outline: 2px solid var(--orch-focus); outline-offset: -2px; border-radius: 4px; }
.orch-artifact-tab[data-active="true"] .orch-artifact-tab-btn { color: var(--orch-ink); font-weight: 650; }
.orch-artifact-tab-btn > .orch-icon { flex: none; color: var(--orch-ink-3); }
.orch-artifact-tab[data-active="true"] .orch-artifact-tab-btn > .orch-icon { color: var(--orch-accent); }
.orch-artifact-tab-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 170px; }
.orch-artifact-tab-close {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  margin-right: 4px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--orch-ink-3);
  cursor: pointer;
}
.orch-artifact-tab-close:hover:not(:disabled) { background: var(--orch-surface-3); color: var(--orch-ink); }
.orch-artifact-tab-close:focus-visible { outline: 2px solid var(--orch-focus); outline-offset: 0; }
.orch-artifact-tab-close:disabled { opacity: 0.35; cursor: default; }

.orch-artifact-crumbs {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
  flex-wrap: wrap;
  min-height: 38px;
  padding: 5px 12px;
  border-bottom: 1px solid var(--orch-line);
  background: var(--orch-surface);
  font-size: 11px;
}
.orch-artifact-crumbs-path { display: flex; align-items: center; gap: 5px; flex: 1 1 200px; min-width: 0; overflow: hidden; }
.orch-artifact-crumb { display: inline-flex; align-items: center; gap: 4px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.orch-artifact-crumb-root { flex: 0 1 auto; max-width: 180px; color: var(--orch-ink-2); font-weight: 600; }
.orch-artifact-crumb-root .orch-icon { flex: none; color: var(--orch-ink-3); }
.orch-artifact-crumb-sep { flex: none; color: var(--orch-ink-3); }
.orch-artifact-crumb-file { flex: 1 1 auto; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10.5px; color: var(--orch-ink-2); }
.orch-artifact-crumb-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-left: auto; }
.orch-artifact-crumbs .orch-hint { font-size: 10px; max-width: 30ch; line-height: 1.35; }
.orch-artifact-editor-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; padding: 12px 14px 14px; }
.orch-artifact-editor .orch-art-reader { flex: none; font-size: 12px; min-height: 240px; max-height: 46vh; }
.orch-artifact-editor .orch-artifact-state { padding: 18px 12px; }
.orch-artifact-editor .orch-note { align-items: center; }
.orch-artifact-editor .orch-artifact-compose { background: var(--orch-surface); }
.orch-artifact-editor .orch-artifact-anchor-file { overflow-wrap: anywhere; }
.orch-artifact-editor-choice { align-self: flex-start; }
.orch-artifact-open-row { align-items: center; }

.orch-artifact-drop-hint {
  position: absolute;
  inset: 8px;
  z-index: 6;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  border: 2px dashed var(--orch-accent);
  border-radius: 12px;
  background: var(--orch-accent-soft);
  background: color-mix(in srgb, var(--orch-accent-soft) 55%, var(--orch-surface));
  pointer-events: none;
  animation: orch-fade-in 0.12s ease both;
}
.orch-artifact-drop-hint-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  max-width: 340px;
  padding: 14px 20px;
  border: 1px solid var(--orch-accent-border);
  border-radius: 13px;
  background: var(--orch-surface);
  color: var(--orch-ink);
  text-align: center;
  box-shadow: 0 18px 44px -22px rgba(0, 0, 0, 0.5);
}
.orch-artifact-drop-hint-inner > .orch-icon { color: var(--orch-accent); }
.orch-artifact-drop-hint-title { font-size: 13px; font-weight: 700; line-height: 1.3; }
.orch-artifact-drop-hint-sub { font-size: 11.5px; line-height: 1.45; color: var(--orch-ink-2); }

@media (max-width: 900px) {
  .orch-artifact-workspace { grid-template-columns: minmax(0, 1fr); overflow-y: auto; }
  .orch-artifact-sidebar { max-height: 40vh; overflow-y: auto; border-right: 0; border-bottom: 1px solid var(--orch-line); }
  .orch-artifact-editor { min-height: 56vh; overflow: visible; }
  .orch-artifact-editor-body { overflow: visible; }
  .orch-artifact-editor .orch-art-reader { max-height: 42vh; }
  .orch-artifact-tab-name { max-width: 130px; }
  .orch-artifact-modal { max-height: 94vh; }
}
@media (max-width: 560px) {
  .orch-artifact-sidebar { max-height: 46vh; }
  .orch-artifact-crumb-actions { margin-left: 0; }
  .orch-artifact-crumbs .orch-hint { display: none; }
  .orch-artifact-tab-name { max-width: 96px; }
}

/* Rendered Markdown / code output inside the artifact reader */
.orch-artifact-rendered-body { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.orch-artifact-rendered { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.orch-artifact-file-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 10.5px; color: var(--orch-ink-3); min-width: 0; }
.orch-artifact-file-meta .orch-icon { flex: none; color: var(--orch-accent-strong); }
.orch-artifact-viewer-label { font-weight: 700; color: var(--orch-ink-2); letter-spacing: 0.02em; }
.orch-artifact-file-name { font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10px; color: var(--orch-ink-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.orch-artifact-markdown .orch-trace-md { font-size: 12.2px; line-height: 1.66; padding: 11px 13px; border: 1px solid var(--orch-line); border-radius: 11px; background: var(--orch-surface); }
.orch-artifact-markdown .orch-trace-md .orch-code-block { margin: 2px 0; }
.orch-artifact-code .orch-code-block { border-radius: 11px; }
.orch-artifact-code .orch-trace-code.orch-code-idea { max-height: none; font-size: 11.5px; line-height: 1.55; padding: 11px 12px; }
.orch-artifact-plain-text { margin: 0; padding: 11px 12px; border: 1px solid var(--orch-line); border-radius: 11px; background: var(--orch-surface-2); font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.orch-artifact-mode-pill { flex: none; text-transform: none; letter-spacing: 0; }
.orch-artifact-retry { align-self: flex-start; }
.orch-artifact-modal .orch-artifact-editor-body { padding-bottom: 18px; }
`
