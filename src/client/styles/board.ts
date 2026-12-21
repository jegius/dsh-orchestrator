/**
 * Orchestrator canvas styles — Board layout and columns.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const BOARD_CSS = `
/* ------------------------------------------------------------------------ */
/* Board                                                                     */
/* ------------------------------------------------------------------------ */
.orch-board-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overflow-x: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 1px 2px 14px;
  margin: 0 -2px;
  /* Container for board density: shrinks when the inspector opens (margin-right),
     so the six columns re-pack and stay inside the visible scroll region. */
  container-type: inline-size;
  container-name: orch-board;
}
@media (min-width: 1181px) {
  .orch-board-view[data-detail="true"] .orch-board-scroll {
    margin-right: 484px;
  }
}
.orch-board {
  display: grid;
  grid-template-columns: repeat(6, minmax(220px, 1fr));
  gap: 10px;
  align-items: start;
  min-height: 100%;
  padding-bottom: 2px;
}
.orch-col {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 8px 9px;
  border-radius: 14px;
  border: 1px solid var(--orch-line);
  border-top: 2px solid var(--orch-col-accent);
  background: var(--orch-col-bg);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}
.orch-col[data-col="backlog"] { --orch-col-accent: #7c8aa5; }
.orch-col[data-col="in_progress"] { --orch-col-accent: #3b82f6; }
.orch-col[data-col="in_review"] { --orch-col-accent: #7c6cf5; }
.orch-col[data-col="changes_requested"] { --orch-col-accent: #d97706; }
.orch-col[data-col="blocked"] { --orch-col-accent: #e5484d; }
.orch-col[data-col="done"] { --orch-col-accent: #0f9d6e; }
.orch-col-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px 4px 5px;
  min-width: 0;
}
.orch-col-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 7px;
  flex: none;
  color: var(--orch-col-accent);
  background: color-mix(in srgb, var(--orch-col-accent) 13%, transparent);
}
.orch-col-title {
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: 0.075em;
  text-transform: uppercase;
  color: var(--orch-ink-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.orch-col-count {
  margin-left: auto;
  font-size: 10px;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  min-width: 20px;
  text-align: center;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--orch-surface);
  border: 1px solid var(--orch-line);
  color: var(--orch-ink-2);
  flex: none;
}
.orch-col-body {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-height: 44px;
}
.orch-col-empty {
  border: 1px dashed var(--orch-line-strong);
  border-radius: 9px;
  padding: 12px 8px;
  text-align: center;
  font-size: 10.5px;
  color: var(--orch-ink-3);
  background: color-mix(in srgb, var(--orch-surface) 34%, transparent);
}

/* The DSH main column is narrower than the window (sidebar + frame), so the
   board adapts to its own container: down to 172px tracks the six columns still
   fit at a 1600px window; below that the board scrolls horizontally. */
@container orch-board (max-width: 1400px) {
  .orch-board {
    grid-template-columns: repeat(6, minmax(172px, 1fr));
    gap: 8px;
  }
  .orch-col {
    padding: 7px 5px 7px;
    gap: 6px;
  }
  .orch-col-head {
    gap: 4px;
    padding: 1px 2px 2px;
  }
  .orch-col-icon {
    width: 19px;
    height: 19px;
    border-radius: 6px;
  }
  .orch-col-title {
    font-size: 10px;
    letter-spacing: 0.04em;
  }
  .orch-col-count {
    min-width: 18px;
    padding: 1px 4px;
  }
  .orch-card {
    padding: 8px 7px 7px 10px;
    gap: 5px;
  }
  .orch-card-title {
    font-size: 12px;
  }
}

.orch-board-archive { margin-top: 10px; padding: 10px 10px 9px; border: 1px dashed var(--orch-line-strong); border-radius: 14px; display: flex; flex-direction: column; gap: 8px; background: color-mix(in srgb, var(--orch-surface) 30%, transparent); }
.orch-board-archive-note { font-size: 11.5px; line-height: 1.5; color: var(--orch-ink-2); padding: 1px 2px 0; }
.orch-board-archive-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.orch-board-archive-title { display: inline-flex; align-items: center; gap: 6px; font-size: 10.5px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; color: var(--orch-ink-2); }
.orch-board-archive-title .orch-icon { color: var(--orch-ink-3); }
.orch-board-archive-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 8px; align-items: start; }
`
