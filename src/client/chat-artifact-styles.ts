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
`
