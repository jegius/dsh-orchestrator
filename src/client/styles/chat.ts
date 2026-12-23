/**
 * Orchestrator canvas styles — Teamlead chat.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const CHAT_CSS = `
/* Teamlead chat */
.orch-panel-view-chat { overflow: hidden; padding-bottom: 10px; }
.orch-chat { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 10px; }
.orch-chat-head {
  flex: none;
  width: 100%;
  max-width: 980px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 4px 0 0;
}
.orch-chat-head-main { display: flex; align-items: center; gap: 11px; min-width: 0; }
.orch-chat-head-avatar {
  width: 36px;
  height: 36px;
  flex: none;
  border-radius: 11px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--orch-on-accent);
  background: linear-gradient(135deg, var(--orch-accent), var(--orch-accent-strong));
  box-shadow: 0 8px 18px -8px var(--orch-accent);
}
.orch-chat-head-title {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 15px;
  font-weight: 740;
  letter-spacing: -0.015em;
  color: var(--orch-ink);
  line-height: 1.25;
}
.orch-chat-head-sub { margin-top: 2px; font-size: 11.5px; line-height: 1.45; color: var(--orch-ink-3); max-width: 84ch; }
.orch-chat-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 6px 0 10px; scroll-behavior: smooth; }
.orch-chat-thread { max-width: 980px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; width: 100%; }
.orch-chat-exchange { display: flex; flex-direction: column; gap: 9px; }
.orch-chat-msg { display: flex; align-items: flex-start; gap: 9px; min-width: 0; }
.orch-chat-msg-user { justify-content: flex-end; }
.orch-chat-avatar {
  width: 31px;
  height: 31px;
  flex: none;
  margin-top: 1px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--orch-accent-soft);
  color: var(--orch-accent);
  border: 1px solid var(--orch-accent-border);
}
.orch-chat-bubble {
  min-width: 0;
  max-width: min(820px, calc(100% - 40px));
  padding: 10px 13px;
  border-radius: 14px;
  border: 1px solid var(--orch-line);
  background: var(--orch-card-bg);
  box-shadow: var(--orch-card-shadow);
}
.orch-chat-bubble-lead { flex: 1 1 auto; border-bottom-left-radius: 5px; }
.orch-chat-bubble-user {
  min-width: 0;
  max-width: min(660px, 84%);
  background: linear-gradient(135deg, var(--orch-accent), var(--orch-accent-strong));
  border-color: transparent;
  color: var(--orch-on-accent);
  border-bottom-right-radius: 5px;
  box-shadow: 0 12px 24px -14px var(--orch-accent);
}
.orch-chat-user-text { font-size: 12.5px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; color: inherit; }
.orch-chat-user-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 4px 8px;
  min-width: 0;
  margin-top: 4px;
  font-size: 10.5px;
  opacity: 0.9;
}
.orch-chat-bubble-head {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--orch-ink);
}
.orch-chat-time { font-size: 10px; color: var(--orch-ink-3); font-variant-numeric: tabular-nums; }
.orch-chat-plan {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 8px 10px;
  margin-bottom: 8px;
  border-radius: 10px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
}
.orch-chat-plan-line { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.orch-chat-plan-line-full { grid-column: 1 / -1; }
.orch-chat-plan-label { font-size: 9px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--orch-ink-3); }
.orch-chat-plan-value { font-size: 11px; line-height: 1.4; color: var(--orch-ink-2); overflow-wrap: anywhere; }
.orch-chat-progress {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 9px 10px;
  margin-bottom: 8px;
  border-radius: 10px;
  border: 1px solid var(--orch-accent-border);
  background: var(--orch-accent-soft);
}
.orch-chat-progress-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.orch-chat-progress-title { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 650; color: var(--orch-ink); }
.orch-chat-progress-count { font-size: 10.5px; color: var(--orch-ink-2); font-variant-numeric: tabular-nums; }
.orch-chat-bar { height: 4px; border-radius: 999px; background: color-mix(in srgb, var(--orch-accent) 16%, transparent); overflow: hidden; }
.orch-chat-bar > span { display: block; height: 100%; border-radius: inherit; background: var(--orch-accent); transition: width 0.3s ease; }
.orch-chat-tasks { display: flex; flex-wrap: wrap; gap: 5px; }
.orch-chat-task {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 190px;
  padding: 3px 7px;
  border-radius: 999px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
  font-size: 10px;
  color: var(--orch-ink-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.orch-chat-task-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--orch-ink-3); flex: none; }
.orch-chat-task[data-status="in_progress"] .orch-chat-task-dot,
.orch-chat-task[data-status="in_review"] .orch-chat-task-dot { background: var(--orch-accent); box-shadow: 0 0 0 2px var(--orch-accent-soft); }
.orch-chat-task[data-status="done"] .orch-chat-task-dot { background: var(--orch-success); }
.orch-chat-task[data-status="blocked"] .orch-chat-task-dot,
.orch-chat-task[data-status="failed"] .orch-chat-task-dot { background: var(--orch-danger); }
.orch-chat-task[data-status="done"] { color: var(--orch-ink-3); }
.orch-chat-result {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 9px 10px;
  margin-bottom: 8px;
  border-radius: 10px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
}
.orch-chat-result[data-tone="success"] { border-color: var(--orch-success-border); background: var(--orch-success-bg); }
.orch-chat-result[data-tone="warn"] { border-color: var(--orch-warn-border); background: var(--orch-warn-bg); }
.orch-chat-result[data-tone="danger"] { border-color: var(--orch-danger-border); background: var(--orch-danger-bg); }
.orch-chat-result-head { display: flex; align-items: flex-start; gap: 6px; font-size: 11.5px; font-weight: 650; line-height: 1.45; color: var(--orch-ink); }
.orch-chat-result-head .orch-icon { margin-top: 2px; flex: none; }
.orch-chat-result-text { font-size: 12px; line-height: 1.5; color: var(--orch-ink-2); white-space: pre-wrap; overflow-wrap: anywhere; }
.orch-chat-result-excerpt {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10.5px;
  line-height: 1.5;
  color: var(--orch-ink-3);
  background: color-mix(in srgb, var(--orch-surface) 70%, transparent);
  border-left: 2px solid var(--orch-accent);
  border-radius: 5px;
  padding: 5px 8px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.orch-chat-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 2px; }
.orch-chat-mode-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
  font-size: 9.5px;
  font-weight: 650;
  color: var(--orch-ink-3);
}
.orch-chat-mode-pill[data-mode="live"] { color: var(--orch-accent); border-color: var(--orch-accent-border); background: var(--orch-accent-soft); }
.orch-chat-typing { display: flex; align-items: center; gap: 9px; }
.orch-chat-typing-bubble {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 8px 11px;
  border-radius: 12px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
  font-size: 11px;
  color: var(--orch-ink-3);
}
.orch-chat-typing-dots { display: inline-flex; gap: 3px; }
.orch-chat-typing-dots i { width: 4px; height: 4px; border-radius: 50%; background: var(--orch-ink-3); animation: orch-breathe 1.2s ease-in-out infinite; }
.orch-chat-typing-dots i:nth-child(2) { animation-delay: 0.18s; }
.orch-chat-typing-dots i:nth-child(3) { animation-delay: 0.36s; }
.orch-chat-empty {
  max-width: 600px;
  margin: 4vh auto 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
  padding: 24px 18px;
}
.orch-chat-empty-avatar {
  width: 54px;
  height: 54px;
  border-radius: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--orch-on-accent);
  background: linear-gradient(135deg, var(--orch-accent), var(--orch-accent-strong));
  box-shadow: 0 18px 36px -16px var(--orch-accent);
}
.orch-chat-empty-title { margin: 4px 0 0; font-size: 20px; font-weight: 760; letter-spacing: -0.02em; color: var(--orch-ink); }
.orch-chat-empty-body { margin: 0; max-width: 54ch; font-size: 12.5px; line-height: 1.6; color: var(--orch-ink-2); }
.orch-chat-suggestions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; width: 100%; margin-top: 6px; }
.orch-chat-suggestion {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  text-align: left;
  padding: 9px 10px;
  border-radius: 10px;
  border: 1px solid var(--orch-line);
  background: var(--orch-card-bg);
  color: var(--orch-ink-2);
  font: inherit;
  font-size: 11.5px;
  line-height: 1.4;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease, color 0.15s ease, transform 0.15s ease;
}
.orch-chat-suggestion .orch-icon { color: var(--orch-accent); margin-top: 1px; flex: none; }
.orch-chat-suggestion:hover { border-color: var(--orch-accent-border); background: var(--orch-accent-soft); color: var(--orch-ink); transform: translateY(-1px); }
.orch-chat-empty-hint { display: inline-flex; align-items: center; gap: 6px; margin-top: 4px; font-size: 10.5px; color: var(--orch-ink-3); }
.orch-chat-composer {
  flex: none;
  width: 100%;
  max-width: 980px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border-radius: 14px;
  border: 1px solid var(--orch-line-strong);
  background: var(--orch-card-bg);
  box-shadow: var(--orch-card-shadow);
}
.orch-chat-input-row { display: flex; align-items: flex-end; gap: 8px; }
.orch-chat-input { flex: 1; min-height: 52px; max-height: 160px; resize: vertical; font-size: 12.5px; line-height: 1.5; }
.orch-chat-send { height: 38px; padding: 0 14px; flex: none; }
.orch-chat-composer-foot { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.orch-chat-mode { flex: none; }
.orch-chat-default-lead { margin-left: auto; display: inline-flex; align-items: center; gap: 4px; }
@media (prefers-reduced-motion: reduce) {
  .orch-root *, .orch-root *::before, .orch-root *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
@media (max-width: 760px) {
  .orch-chat-plan { grid-template-columns: minmax(0, 1fr); }
  .orch-chat-suggestions { grid-template-columns: minmax(0, 1fr); }
  .orch-chat-bubble, .orch-chat-bubble-user { max-width: calc(100% - 6px); }
  .orch-chat-send span { display: none; }
  .orch-chat-default-lead { margin-left: 0; }
}

`
