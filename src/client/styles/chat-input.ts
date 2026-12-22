/** Teamlead chat: ask_lead question bubbles, waiting state and composer answer hint. */
export const CHAT_INPUT_CSS = `
.orch-chat-user-meta > span { white-space: nowrap; }
.orch-chat-user-meta .orch-pill { background: rgba(255, 255, 255, 0.16); border-color: rgba(255, 255, 255, 0.32); color: var(--orch-on-accent); }
.orch-chat-user-meta .orch-pill .orch-icon { width: 10px; height: 10px; }
.orch-chat-user-meta .orch-chat-live-dot { flex: none; width: 5px; height: 5px; border-radius: 50%; background: #86efac; box-shadow: 0 0 0 2px rgba(134, 239, 172, 0.28); }
.orch-chat-user-meta .orch-chat-live-dot[data-mode="demo"] { background: rgba(255, 255, 255, 0.65); box-shadow: none; }
.orch-chat-user-meta .orch-chat-user-time { color: inherit; opacity: 1; }
.orch-chat-request .orch-chat-bubble-request {
  border-color: var(--orch-warn-border);
  background: color-mix(in srgb, var(--orch-warn-bg) 72%, var(--orch-card-bg));
}
.orch-chat-request[data-state="pending"] .orch-chat-bubble-request {
  box-shadow: 0 12px 26px -18px var(--orch-warn);
}
.orch-chat-request-for {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  margin: 5px 0 6px;
  font-size: 10.5px;
  line-height: 1.4;
  color: var(--orch-ink-2);
}
.orch-chat-request-question {
  font-size: 13px;
  line-height: 1.5;
  font-weight: 620;
  color: var(--orch-ink);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.orch-chat-request-details {
  margin-top: 6px;
  padding: 7px 9px;
  border-radius: 9px;
  border: 1px solid var(--orch-line);
  background: color-mix(in srgb, var(--orch-surface-2) 70%, transparent);
  font-size: 11px;
  line-height: 1.5;
  color: var(--orch-ink-2);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.orch-chat-request-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 8px;
  font-size: 10.5px;
  line-height: 1.45;
}
.orch-chat-request-note[data-tone="warn"] { color: var(--orch-warn); }
.orch-chat-request-note[data-tone="success"] { color: var(--orch-ink-2); }
.orch-chat-await {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 7px;
  padding: 7px 10px;
  border-radius: 10px;
  border: 1px solid var(--orch-warn-border);
  background: var(--orch-warn-bg);
  color: var(--orch-ink);
  font-size: 11.5px;
  line-height: 1.4;
}
.orch-board-chat-link[data-waiting="true"] { border-color: var(--orch-warn-border); background: color-mix(in srgb, var(--orch-warn-bg) 55%, transparent); }
`
