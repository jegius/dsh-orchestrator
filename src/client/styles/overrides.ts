/**
 * Orchestrator canvas styles — Late overrides and auxiliary rules kept after the responsive block for cascade order.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const OVERRIDES_CSS = `
.orch-cancel-confirm {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  padding: 3px 5px 3px 8px;
  border-radius: 9px;
  border: 1px solid var(--orch-danger-border);
  background: var(--orch-danger-bg);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--orch-danger);
}
.orch-board-empty {
  flex: 1 1 auto;
  min-height: 200px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-radius: 14px;
  border: 1px dashed var(--orch-line-strong);
  background: color-mix(in srgb, var(--orch-surface) 50%, transparent);
  color: var(--orch-ink-3);
  text-align: center;
  padding: 28px 16px;
}
.orch-board-empty-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--orch-ink-2);
}
.orch-board-empty-sub {
  font-size: 11px;
  max-width: 46ch;
  line-height: 1.5;
}
.orch-route-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 10.5px;
  line-height: 1.45;
  color: var(--orch-ink-3);
  overflow-wrap: anywhere;
}
.orch-route-note .orch-icon {
  margin-top: 1px;
  flex: none;
}
.orch-final-blockers {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11px;
  color: var(--orch-ink-2);
}
.orch-detail-empty {
  font-size: 11px;
  color: var(--orch-ink-3);
  font-style: italic;
}
.orch-scope-list {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
}

.orch-card[data-status="in_progress"]::after,
.orch-card[data-status="in_review"]::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  background: linear-gradient(90deg, transparent, var(--orch-info), transparent);
  animation: orch-card-scan 1.9s linear infinite;
  pointer-events: none;
}
.orch-card[data-status="in_review"]::after {
  background: linear-gradient(90deg, transparent, var(--orch-accent), transparent);
}
.orch-card-foot-item[data-tone="danger"] {
  color: var(--orch-danger);
  font-weight: 650;
}
.orch-card-foot-item[data-tone="warn"] {
  color: var(--orch-warn);
  font-weight: 650;
}
.orch-empty-error {
  margin-top: 10px;
  max-width: 64ch;
}
.orch-empty-note {
  position: relative;
  margin-top: 10px;
}
@keyframes orch-card-scan {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(100%); }
}

.orch-action-row-spacer {
  flex: 1 1 auto;
}
.orch-dep-row {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  font-size: 10.5px;
  color: var(--orch-ink-2);
}
.orch-dep-row .orch-icon {
  color: var(--orch-ink-3);
  flex: none;
}

.orch-final-manual {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 11px;
  border-radius: 10px;
  border: 1px solid var(--orch-accent-border);
  background: var(--orch-accent-soft);
  color: var(--orch-ink);
  font-size: 11.5px;
  line-height: 1.5;
}
.orch-final-manual .orch-icon {
  flex: none;
  margin-top: 2px;
  color: var(--orch-accent-strong);
}
.orch-final-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 8px;
  padding: 11px;
  border: 1px solid var(--orch-line);
  border-radius: 10px;
  background: var(--orch-surface-2);
}
.orch-final-actions-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 700;
  color: var(--orch-ink);
}
.orch-final-reason {
  width: 100%;
  min-height: 64px;
}
.orch-final-action-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.orch-final-hint {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 8px 10px;
  border-radius: 9px;
  background: var(--orch-surface-2);
  font-size: 11px;
  line-height: 1.5;
  color: var(--orch-ink-2);
}
.orch-final-hint .orch-icon {
  flex: none;
  margin-top: 2px;
  color: var(--orch-ink-3);
}
.orch-chat-board-bar {
  flex: none;
  width: 100%;
  max-width: 980px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  padding: 7px 10px;
  border: 1px solid var(--orch-line);
  border-radius: 10px;
  background: var(--orch-surface-2);
  font-size: 11px;
  color: var(--orch-ink-2);
}
.orch-chat-board-bar-label { font-size: 9.5px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--orch-ink-3); }
.orch-chat-board-bar-run { min-width: 0; max-width: 420px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 650; color: var(--orch-ink); }
.orch-board-tab { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 8px; }
.orch-board-chat-link {
  flex: none;
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  padding: 7px 10px;
  border: 1px solid var(--orch-line);
  border-radius: 10px;
  background: var(--orch-surface-2);
  font-size: 11px;
  color: var(--orch-ink-2);
}
.orch-board-chat-link[data-linked="true"] { border-color: var(--orch-accent-border); background: var(--orch-accent-soft); }
.orch-board-chat-link-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 340px; }
.orch-board-chat-link-title strong { color: var(--orch-ink); font-weight: 650; }
.orch-board-chat-link-note { font-size: 10.5px; color: var(--orch-ink-3); }
.orch-banner-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
.orch-card-artifact-chip { color: var(--orch-accent-strong); }
.orch-board-artifacts-modal { width: min(1060px, 100%); max-height: 88vh; display: flex; flex-direction: column; }
.orch-board-artifacts-body { display: flex; min-height: 0; flex: 1 1 auto; }
.orch-board-artifacts-list { width: 272px; flex: none; display: flex; flex-direction: column; gap: 3px; padding: 8px; overflow-y: auto; border-right: 1px solid var(--orch-line); background: var(--orch-surface-2); }
.orch-board-artifact-item { display: flex; flex-direction: column; gap: 2px; width: 100%; padding: 8px 9px; border-radius: 9px; border: 1px solid transparent; background: transparent; color: var(--orch-ink); font: inherit; text-align: left; cursor: pointer; }
.orch-board-artifact-item:hover { background: var(--orch-surface-3); }
.orch-board-artifact-item:focus-visible { outline: 2px solid var(--orch-focus); outline-offset: -1px; }
.orch-board-artifact-item[aria-current="true"] { background: var(--orch-accent-soft); border-color: var(--orch-accent-border); }
.orch-board-artifact-item-top { display: flex; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 650; min-width: 0; }
.orch-board-artifact-item-top .orch-icon { flex: none; color: var(--orch-accent-strong); }
.orch-board-artifact-item-top span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.orch-board-artifact-item-meta { font-size: 9.5px; color: var(--orch-ink-3); padding-left: 18px; }
.orch-board-artifact-item-summary { font-size: 10.5px; line-height: 1.35; color: var(--orch-ink-2); padding-left: 18px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.orch-board-artifacts-view { flex: 1 1 auto; min-width: 0; overflow-y: auto; padding: 12px 14px 16px; display: flex; flex-direction: column; gap: 10px; }
.orch-board-artifact-detail { display: flex; flex-direction: column; gap: 9px; }
.orch-board-artifact-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.orch-board-artifact-headtext { min-width: 0; flex: 1 1 240px; display: flex; flex-direction: column; gap: 4px; }
.orch-board-artifact-kicker { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 9.5px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--orch-ink-3); }
.orch-board-artifact-title { margin: 0; font-size: 15px; font-weight: 720; line-height: 1.3; color: var(--orch-ink); }
.orch-board-artifact-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.orch-board-artifacts-view .orch-section { margin: 0; }
.orch-board-artifacts-view .orch-code { max-height: none; }
.orch-board-artifacts-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 36px 18px; text-align: center; color: var(--orch-ink-2); font-size: 12px; line-height: 1.5; }
.orch-board-artifacts-empty .orch-icon { color: var(--orch-ink-3); }
.orch-artifact-full-btn { margin-top: 8px; align-self: flex-start; }
@media (max-width: 760px) { .orch-board-artifacts-body { flex-direction: column; } .orch-board-artifacts-list { width: 100%; max-height: 148px; flex-direction: row; overflow-x: auto; overflow-y: hidden; border-right: 0; border-bottom: 1px solid var(--orch-line); } .orch-board-artifact-item { min-width: 200px; width: auto; } .orch-board-artifacts-view { padding: 10px 11px 14px; } }

.orch-chat-comments { margin-top: 8px; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--orch-line); background: var(--orch-surface-2); display: flex; flex-direction: column; gap: 4px; }
.orch-chat-comments-list { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 3px; }
.orch-chat-comment-text { font-size: 11.5px; line-height: 1.5; color: var(--orch-ink); white-space: pre-wrap; }
.orch-chat-comment { flex-direction: column; align-items: stretch; gap: 4px; }
.orch-chat-comment .orch-chat-msg { width: 100%; }
.orch-chat-comment .orch-chat-bubble-user { max-width: min(660px, 86%); }
.orch-chat-comment-note { align-self: flex-end; display: inline-flex; align-items: flex-start; gap: 5px; max-width: min(660px, 86%); font-size: 10px; line-height: 1.4; color: var(--orch-ink-3); padding-left: 0; padding-right: 2px; text-align: right; flex-wrap: wrap; }
.orch-chat-comment-note span { min-width: 0; overflow-wrap: anywhere; }
.orch-chat-comment-note .orch-icon { color: var(--orch-accent-strong); flex: none; margin-top: 1px; }
.orch-banner-team { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; margin-top: 6px; font-size: 10px; color: var(--orch-ink-3); }
.orch-banner-team-label { font-size: 9px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; }
.orch-board-draft { flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 36px 18px; text-align: center; color: var(--orch-ink-2); }
.orch-board-draft .orch-icon { color: var(--orch-ink-3); }
.orch-board-draft-title { font-size: 15px; font-weight: 720; color: var(--orch-ink); }
.orch-board-draft-body { font-size: 11.5px; line-height: 1.55; max-width: 52ch; }
`
