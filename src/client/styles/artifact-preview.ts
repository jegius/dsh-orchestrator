/** Global artifact preview styles: Markdown/code rendering, board artifact code/project preview. */
export const ARTIFACT_PREVIEW_CSS = `
/* Rendered Markdown / code output (shared by artifact viewer + board artifacts modal) */
.orch-artifact-rendered-body { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.orch-artifact-rendered { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.orch-artifact-file-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 10.5px; color: var(--orch-ink-3); min-width: 0; }
.orch-artifact-file-meta .orch-icon { flex: none; color: var(--orch-accent-strong); }
.orch-artifact-viewer-label { font-weight: 700; color: var(--orch-ink-2); letter-spacing: 0.02em; }
.orch-artifact-file-name { font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10px; color: var(--orch-ink-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.orch-artifact-markdown .orch-trace-md { font-size: 12.2px; line-height: 1.66; padding: 11px 13px; border: 1px solid var(--orch-line); border-radius: 11px; background: var(--orch-surface); }
.orch-artifact-code .orch-code-block { border-radius: 11px; }
.orch-artifact-code .orch-trace-code.orch-code-idea { max-height: none; font-size: 11.5px; line-height: 1.55; padding: 11px 12px; }
.orch-artifact-plain-text { margin: 0; padding: 11px 12px; border: 1px solid var(--orch-line); border-radius: 11px; background: var(--orch-surface-2); font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.orch-artifact-md { max-height: 340px; overflow: auto; }
.orch-artifact-md[data-expanded="true"] { max-height: none; }
.orch-artifact .orch-artifact-md .orch-trace-md { font-size: 11.8px; line-height: 1.62; }

.orch-project-tree, .orch-project-tree-children { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.orch-project-tree-row { display: flex; align-items: center; gap: 5px; width: 100%; min-width: 0; padding: 4px 6px; border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--orch-ink-2); font: inherit; font-size: 11.5px; line-height: 1.35; text-align: left; cursor: pointer; }
.orch-project-tree-row:hover { background: var(--orch-surface-3); color: var(--orch-ink); }
.orch-project-tree-row:focus-visible { outline: 2px solid var(--orch-focus); outline-offset: -2px; }
.orch-project-tree-row[data-active="true"] { background: var(--orch-accent-soft); border-color: var(--orch-accent-border); color: var(--orch-ink); font-weight: 650; }
.orch-project-tree-row > .orch-icon { flex: none; color: var(--orch-ink-3); }
.orch-project-tree-folder { flex: none; color: var(--orch-amber, #b45309); }
.orch-project-tree-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Board artifact code/project preview */
.orch-board-artifact-preview { margin: 8px 0 10px; padding: 10px; border: 1px solid var(--orch-line); border-radius: 12px; background: color-mix(in srgb, var(--orch-surface-2) 62%, var(--orch-surface)); display: flex; flex-direction: column; gap: 9px; min-width: 0; }
.orch-board-artifact-preview-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
.orch-board-artifact-preview-head .orch-hint { font-size: 10.5px; }
.orch-board-artifact-project { display: grid; grid-template-columns: minmax(170px, 220px) minmax(0, 1fr); gap: 10px; align-items: start; min-width: 0; }
.orch-board-artifact-tree { max-height: 380px; overflow: auto; padding: 6px; border: 1px solid var(--orch-line); border-radius: 10px; background: var(--orch-surface); min-width: 0; }
.orch-board-artifact-viewer { min-width: 0; }
.orch-board-artifact-state { display: flex; align-items: center; gap: 7px; padding: 14px 10px; font-size: 11.5px; color: var(--orch-ink-3); }
.orch-board-artifact-preview .orch-artifact-file-meta { display: none; }
@media (max-width: 640px) {
  .orch-board-artifact-project { grid-template-columns: minmax(0, 1fr); }
  .orch-board-artifact-tree { max-height: 200px; }
}
`;
