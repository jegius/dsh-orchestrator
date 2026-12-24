/** Local styles for the chat artifact generation indicator and disabled artifact button. */
export const CHAT_ARTIFACT_CSS = `
.orch-chat-generating {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 7px 9px;
  margin-bottom: 8px;
  border-radius: 9px;
  border: 1px dashed var(--orch-accent-border);
  background: var(--orch-accent-soft);
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--orch-ink);
}
.orch-chat-generating .orch-icon { flex: none; color: var(--orch-accent); }
.orch-chat-artifact-btn[disabled] { opacity: 0.68; cursor: not-allowed; }
.orch-chat-artifact-btn[disabled]:hover { transform: none; }
@media (max-width: 640px) {
  .orch-chat-artifact-btn { min-height: 40px; }
}

.orch-chat-deliverables {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 8px 0;
  padding: 9px 10px;
  border: 1px solid var(--orch-line);
  border-radius: 10px;
  background: var(--orch-surface);
}
.orch-chat-deliverables-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--orch-ink);
}
.orch-chat-deliverables-head .orch-icon { color: var(--orch-accent); flex: none; }
.orch-chat-pr, .orch-chat-code {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 7px 8px;
  border-radius: 8px;
  background: var(--orch-bg-soft, rgba(127, 127, 127, 0.07));
}
.orch-chat-pr-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 12px;
  line-height: 1.35;
  color: var(--orch-ink);
}
.orch-chat-pr-head strong { min-width: 0; overflow-wrap: anywhere; }
.orch-chat-pr-meta { font-size: 11px; line-height: 1.4; color: var(--orch-muted); overflow-wrap: anywhere; }
.orch-chat-pr-files { display: flex; flex-wrap: wrap; gap: 4px; }
.orch-chat-pr-files code {
  font-family: var(--orch-mono);
  font-size: 10.5px;
  padding: 1px 5px;
  border-radius: 5px;
  background: var(--orch-bg);
  color: var(--orch-muted);
  overflow-wrap: anywhere;
}
.orch-chat-deliverable-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
.orch-chat-deliverable-actions a.orch-btn { text-decoration: none; }
@media (max-width: 640px) {
  .orch-chat-deliverable-actions .orch-btn { min-height: 40px; }
}
`