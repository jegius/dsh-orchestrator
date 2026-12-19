/** Local styles for the chat session switcher. */
export const CHAT_SESSION_CSS = `
.orch-chat-head-tools { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; justify-content: flex-end; }
.orch-chat-session { display: inline-flex; align-items: center; gap: 5px; font-size: 10px; color: var(--orch-ink-3); }
.orch-chat-session-label { font-weight: 650; letter-spacing: 0.03em; text-transform: uppercase; }
.orch-chat-session-select { max-width: 210px; height: 28px; border-radius: 8px; border: 1px solid var(--orch-line); background: var(--orch-surface); color: var(--orch-ink); font: inherit; font-size: 11px; padding: 0 6px; cursor: pointer; }
.orch-chat-session-select:disabled { opacity: 0.55; cursor: default; }
.orch-chat-new { white-space: nowrap; }
@media (max-width: 720px) { .orch-chat-head-tools { justify-content: flex-start; } .orch-chat-session-select { max-width: 150px; } }
`
