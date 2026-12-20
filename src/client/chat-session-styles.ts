/** Local styles for the chat session picker (DSH-style custom popover, 32px controls). */
export const CHAT_SESSION_CSS = `
.orch-chat-head-tools { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
.orch-chat-session-picker { position: relative; display: inline-flex; }
.orch-chat-session-trigger { display: inline-flex; align-items: center; gap: 6px; height: 32px; max-width: 290px; padding: 0 9px; border-radius: 9px; border: 1px solid var(--orch-line); background: var(--orch-surface); color: var(--orch-ink); font: inherit; font-size: 11px; cursor: pointer; transition: border-color 0.14s ease, background 0.14s ease; }
.orch-chat-session-trigger:hover { border-color: var(--orch-line-strong); background: var(--orch-surface-2); }
.orch-chat-session-trigger:focus-visible { outline: 2px solid var(--orch-focus); outline-offset: 1px; }
.orch-chat-session-trigger:disabled { opacity: 0.55; cursor: default; }
.orch-chat-session-label { font-size: 9px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--orch-ink-3); }
.orch-chat-session-current { min-width: 0; max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 650; }
.orch-chat-session-chevron { color: var(--orch-ink-3); flex: none; transition: transform 0.15s ease; }
.orch-chat-session-trigger[aria-expanded="true"] .orch-chat-session-chevron { transform: rotate(180deg); }
.orch-chat-session-menu { position: absolute; top: calc(100% + 6px); right: 0; z-index: 75; min-width: 290px; max-width: min(380px, calc(100vw - 32px)); max-height: 330px; overflow-y: auto; padding: 6px; border-radius: 12px; border: 1px solid var(--orch-line-strong); background: var(--orch-surface-2); box-shadow: 0 18px 48px rgba(0, 0, 0, 0.45); display: flex; flex-direction: column; gap: 2px; }
.orch-chat-session-option { display: flex; align-items: center; gap: 8px; width: 100%; padding: 8px 9px; border-radius: 8px; border: 1px solid transparent; background: transparent; color: var(--orch-ink); font: inherit; text-align: left; cursor: pointer; }
.orch-chat-session-option:hover { background: var(--orch-surface-3); }
.orch-chat-session-option:focus-visible { outline: 2px solid var(--orch-focus); outline-offset: -1px; }
.orch-chat-session-option[aria-selected="true"] { background: var(--orch-accent-soft); border-color: var(--orch-accent-border); }
.orch-chat-session-option[disabled] { opacity: 0.55; cursor: default; }
.orch-chat-session-option-body { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1 1 auto; }
.orch-chat-session-option-title { font-size: 11.5px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.orch-chat-session-option-meta { font-size: 9.5px; color: var(--orch-ink-3); }
.orch-chat-session-option-check { flex: none; color: var(--orch-accent-strong); opacity: 0; }
.orch-chat-session-option[aria-selected="true"] .orch-chat-session-option-check { opacity: 1; }
.orch-chat-new { height: 32px; white-space: nowrap; }
.orch-chat-session-row { display: flex; align-items: center; gap: 2px; border-radius: 8px; }
.orch-chat-session-row:hover { background: var(--orch-surface-3); }
.orch-chat-session-row .orch-chat-session-option { flex: 1 1 auto; min-width: 0; }
.orch-chat-session-row .orch-chat-session-option:hover { background: transparent; }
.orch-chat-session-row .orch-chat-session-option[aria-selected="true"] { background: transparent; border-color: transparent; }
.orch-chat-session-row:has(.orch-chat-session-option[aria-selected="true"]) { background: var(--orch-accent-soft); border: 1px solid var(--orch-accent-border); }
.orch-chat-session-delete { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; margin-right: 3px; border-radius: 7px; border: 1px solid transparent; background: transparent; color: var(--orch-ink-3); cursor: pointer; }
.orch-chat-session-delete:hover { color: var(--orch-danger); border-color: var(--orch-line); background: var(--orch-surface); }
.orch-chat-session-delete:focus-visible { outline: 2px solid var(--orch-focus); outline-offset: 1px; }
.orch-chat-session-delete:disabled { opacity: 0.45; cursor: default; }
.orch-chat-session-confirm { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; width: 100%; padding: 8px 9px; border-radius: 8px; border: 1px solid var(--orch-danger-border, var(--orch-line)); background: var(--orch-surface); }
.orch-chat-session-confirm-text { flex: 1 1 140px; font-size: 11px; font-weight: 600; color: var(--orch-ink); }
.orch-chat-session-confirm-actions { display: inline-flex; align-items: center; gap: 5px; margin-left: auto; }
@media (max-width: 720px) { .orch-chat-head-tools { justify-content: flex-start; } .orch-chat-session-current { max-width: 110px; } .orch-chat-session-menu { right: auto; left: 0; } }
`
