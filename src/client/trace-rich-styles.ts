/** Local styles for IDEA code, markdown viewer and macOS terminal in agent reasoning. */
export const TRACE_RICH_CSS = `
.orch-trace-modal {
  --idea-bg: #f7f8fa; --idea-head: #eceef1; --idea-line: #d7dae0; --idea-ink: #1f1f1f; --idea-com: #8c8c8c;
  --idea-kw: #0033b3; --idea-str: #067d17; --idea-num: #1750eb; --idea-fn: #00627a; --idea-key: #871094;
  --idea-type: #1f1f1f; --idea-tag: #0033b3; --idea-attr: #174ad4; --idea-ann: #9e880d; --idea-op: #1f1f1f; --idea-punc: #1f1f1f;
}
body[data-ds-dark-theme] .orch-trace-modal, [data-ds-dark-theme] .orch-trace-modal, :root[data-theme="dark"] .orch-trace-modal {
  --idea-bg: #2b2b2b; --idea-head: #313335; --idea-line: #3c3f41; --idea-ink: #a9b7c6; --idea-com: #808080;
  --idea-kw: #cc7832; --idea-str: #6a8759; --idea-num: #6897bb; --idea-fn: #ffc66d; --idea-key: #9876aa;
  --idea-type: #a9b7c6; --idea-tag: #e8bf6a; --idea-attr: #bababa; --idea-ann: #bbb529; --idea-op: #a9b7c6; --idea-punc: #a9b7c6;
}
.orch-trace-copy { display: inline-flex; align-items: center; gap: 4px; flex: none; padding: 2px 7px; border-radius: 6px; border: 1px solid var(--idea-line); background: transparent; color: var(--idea-com); font: inherit; font-size: 9px; font-weight: 650; cursor: pointer; }
.orch-trace-copy:hover { color: var(--idea-ink); border-color: var(--idea-attr); }
.orch-trace-copy:focus-visible { outline: 2px solid var(--orch-focus); outline-offset: 1px; }
.orch-trace-copy[data-copied="true"] { color: var(--idea-str); border-color: var(--idea-str); }
.orch-code-block { border: 1px solid var(--idea-line); border-radius: 9px; overflow: hidden; background: var(--idea-bg); min-width: 0; }
.orch-code-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 8px; background: var(--idea-head); border-bottom: 1px solid var(--idea-line); }
.orch-code-lang { font-size: 8.5px; letter-spacing: .06em; text-transform: uppercase; color: var(--idea-com); font-weight: 750; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.orch-trace-code.orch-code-idea { margin: 0; border: 0; border-radius: 0; background: var(--idea-bg); color: var(--idea-ink); padding: 9px 11px; font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; line-height: 1.55; white-space: pre; overflow: auto; max-height: 360px; tab-size: 2; }
.orch-code-idea code { font-family: inherit; }
.orch-tok-plain { color: var(--idea-ink); }
.orch-tok-kw { color: var(--idea-kw); font-weight: 600; }
.orch-tok-str { color: var(--idea-str); }
.orch-tok-num { color: var(--idea-num); }
.orch-tok-com { color: var(--idea-com); font-style: italic; }
.orch-tok-fn { color: var(--idea-fn); }
.orch-tok-key { color: var(--idea-key); }
.orch-tok-type { color: var(--idea-type); }
.orch-tok-tag { color: var(--idea-tag); }
.orch-tok-attr { color: var(--idea-attr); }
.orch-tok-ann { color: var(--idea-ann); }
.orch-tok-op { color: var(--idea-op); }
.orch-tok-punc { color: var(--idea-punc); }
.orch-trace-md { display: flex; flex-direction: column; gap: 7px; min-width: 0; font-size: 11.8px; line-height: 1.62; color: var(--orch-ink); }
.orch-md-heading { font-weight: 760; line-height: 1.32; color: var(--orch-ink); margin-top: 2px; }
.orch-md-h1 { font-size: 15.5px; } .orch-md-h2 { font-size: 14px; } .orch-md-h3 { font-size: 12.8px; } .orch-md-h4 { font-size: 12px; } .orch-md-h5, .orch-md-h6 { font-size: 11.4px; }
.orch-md-p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.orch-md-inline-code { font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.4px; padding: 1px 4px; border-radius: 4px; background: var(--orch-surface-2); border: 1px solid var(--orch-line); color: var(--orch-ink); }
.orch-md-list { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; }
.orch-md-list li { white-space: pre-wrap; overflow-wrap: anywhere; }
.orch-md-quote { margin: 0; padding: 5px 10px; border-left: 3px solid var(--orch-accent); background: var(--orch-surface-2); border-radius: 0 8px 8px 0; color: var(--orch-ink-2); white-space: pre-wrap; }
.orch-md-hr { border: 0; border-top: 1px solid var(--orch-line); margin: 2px 0; width: 100%; }
.orch-md-table-wrap { overflow-x: auto; border: 1px solid var(--orch-line); border-radius: 8px; }
.orch-md-table { border-collapse: collapse; width: 100%; font-size: 10.5px; }
.orch-md-table th, .orch-md-table td { padding: 5px 8px; border-bottom: 1px solid var(--orch-line); text-align: left; vertical-align: top; }
.orch-md-table th { background: var(--orch-surface-2); font-weight: 700; }
.orch-md-table tr:last-child td { border-bottom: 0; }
.orch-trace-md a { color: var(--orch-accent-strong); text-decoration: underline; text-underline-offset: 2px; overflow-wrap: anywhere; }
.orch-trace-doc { display: flex; flex-direction: column; gap: 8px; border: 1px solid var(--idea-line); border-radius: 10px; background: var(--idea-bg); padding: 9px 11px 11px; max-height: 420px; overflow: auto; }
.orch-trace-doc-path { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding-bottom: 5px; border-bottom: 1px solid var(--idea-line); color: var(--idea-com); font-size: 9.5px; }
.orch-trace-doc-path code { font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10px; color: var(--idea-ink); overflow-wrap: anywhere; }
.orch-trace-doc-label { font-size: 8.5px; font-weight: 750; letter-spacing: .06em; text-transform: uppercase; }
.orch-trace-doc .orch-trace-md { color: var(--idea-ink); }
.orch-trace-doc .orch-md-heading, .orch-trace-doc .orch-md-p, .orch-trace-doc .orch-md-list li { color: var(--idea-ink); }
.orch-trace-doc .orch-md-inline-code { background: var(--idea-head); border-color: var(--idea-line); color: var(--idea-ink); }
.orch-trace-doc .orch-md-quote { background: var(--idea-head); color: var(--idea-ink); }
.orch-terminal { border: 1px solid #3c3c3c; border-radius: 10px; overflow: hidden; background: #1e1e1e; box-shadow: 0 6px 18px rgba(0, 0, 0, .22); min-width: 0; }
.orch-terminal-bar { display: flex; align-items: center; gap: 8px; padding: 6px 9px; background: linear-gradient(#3a3a3c, #2f2f31); border-bottom: 1px solid #1a1a1a; }
.orch-terminal-dots { display: inline-flex; align-items: center; gap: 6px; flex: none; }
.orch-terminal-dot { display: inline-block; width: 11px; height: 11px; border-radius: 50%; border: 1px solid rgba(0, 0, 0, .25); }
.orch-terminal-dot[data-dot="red"] { background: #ff5f57; }
.orch-terminal-dot[data-dot="yellow"] { background: #febc2e; }
.orch-terminal-dot[data-dot="green"] { background: #28c840; }
.orch-terminal-title { flex: 1; min-width: 0; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; font-size: 10px; font-weight: 650; color: #d6d6d6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.orch-terminal .orch-trace-copy { color: #b8b8b8; border-color: #4a4a4c; }
.orch-terminal .orch-trace-copy:hover { color: #ffffff; border-color: #7a7a7c; }
.orch-terminal .orch-trace-copy[data-copied="true"] { color: #7ec699; border-color: #7ec699; }
.orch-terminal-body { display: flex; flex-direction: column; gap: 6px; padding: 9px 11px 10px; background: #1e1e1e; max-height: 320px; overflow: auto; }
.orch-terminal-line { display: flex; align-items: flex-start; gap: 7px; font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; line-height: 1.55; }
.orch-terminal-prompt { flex: none; color: #7ec699; font-weight: 750; user-select: none; }
.orch-terminal-cmd { font-family: inherit; color: #e6e6e6; white-space: pre-wrap; overflow-wrap: anywhere; }
.orch-terminal-cmd .orch-tok-plain { color: #e6e6e6; }
.orch-terminal-cmd .orch-tok-kw { color: #cc7832; }
.orch-terminal-cmd .orch-tok-str { color: #6a8759; }
.orch-terminal-cmd .orch-tok-fn { color: #ffc66d; }
.orch-terminal-cmd .orch-tok-num { color: #6897bb; }
.orch-terminal-cmd .orch-tok-com { color: #808080; }
.orch-terminal-cmd .orch-tok-op, .orch-terminal-cmd .orch-tok-punc { color: #a9b7c6; }
.orch-terminal-output { margin: 0; font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px; line-height: 1.55; color: #d6d6d6; white-space: pre-wrap; overflow-wrap: anywhere; }
.orch-terminal-output[data-error="true"] { color: #ff9b9b; }
.orch-terminal[data-error="true"] { border-color: #7a3b3b; box-shadow: 0 0 0 1px rgba(255, 107, 107, .18); }
.orch-trace-output { margin: 0; padding: 8px 9px; border-radius: 8px; border: 1px solid var(--orch-line); background: var(--orch-surface-2); font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px; line-height: 1.5; color: var(--orch-ink); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 260px; overflow: auto; }
.orch-trace-output[data-terminal="true"] { background: #1e1e1e; border-color: #3c3c3c; color: #d6d6d6; }
@media (max-width: 760px) {
  .orch-trace-md { font-size: 11.2px; }
  .orch-code-idea { font-size: 10.5px; }
  .orch-terminal-body { max-height: 260px; }
  .orch-trace-doc { max-height: 320px; }
  .orch-trace-copy span:last-child { display: none; }
}
`;
