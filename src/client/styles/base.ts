/**
 * Orchestrator canvas styles — Base tokens, root surface, and light/dark theme fallbacks.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const BASE_CSS = `
.orch-root {
  /* Light fallbacks — DSH tokens win when present. */
  --orch-bg: var(--dsw-alias-bg-base, #eef1f7);
  --orch-surface: var(--dsw-alias-bg-layer-1, #ffffff);
  --orch-surface-2: var(--dsw-alias-bg-layer-2, #f6f7fb);
  --orch-surface-3: var(--dsw-alias-bg-layer-3, #edf0f6);
  --orch-ink: var(--dsw-alias-label-primary, #101828);
  --orch-ink-2: var(--dsw-alias-label-secondary, #344054);
  --orch-ink-3: var(--dsw-alias-label-tertiary, #5b667a);
  --orch-line: var(--dsw-alias-border-l2, rgba(16, 24, 40, 0.1));
  --orch-line-strong: var(--dsw-alias-border-l3, rgba(16, 24, 40, 0.17));
  --orch-link: var(--dsw-alias-link, #3b5bdb);
  --orch-card-bg: var(--dsw-alias-card-fill, #ffffff);
  --orch-card-bg-hover: var(--dsw-alias-card-fill-hover, #fbfcff);
  --orch-input-bg: var(--dsw-alias-bg-base, #ffffff);
  --orch-code-bg: var(--dsw-alias-bg-layer-2, #f4f6fa);
  --orch-accent: #4f46e5;
  --orch-accent-strong: #4338ca;
  --orch-accent-soft: rgba(79, 70, 229, 0.09);
  --orch-accent-border: rgba(79, 70, 229, 0.28);
  --orch-on-accent: #ffffff;
  /* Buttons intentionally use our accent + a matching on-accent ink. DSH dark
     theme exposes a near-white primary fill together with a white label-on-color,
     which produced white text on white buttons; do not map these tokens to DSH
     button tokens. */
  --orch-btn-bg: var(--orch-accent);
  --orch-btn-bg-hover: var(--orch-accent-strong);
  --orch-btn-ink: var(--orch-on-accent);
  --orch-focus: var(--dsw-focus-ring-color, #4f46e5);
  --orch-success: #067647;
  --orch-success-bg: #ecfdf3;
  --orch-success-border: #abefc6;
  --orch-warn: #b54708;
  --orch-warn-bg: #fffaeb;
  --orch-warn-border: #fedf89;
  --orch-danger: #b42318;
  --orch-danger-bg: #fef3f2;
  --orch-danger-border: #fecdca;
  --orch-info: #175cd3;
  --orch-info-bg: #eff8ff;
  --orch-info-border: #b2ddff;
  --orch-violet: #6d28d9;
  --orch-violet-bg: #f5f3ff;
  --orch-violet-border: #ddd6fe;
  --orch-cyan: #0e7490;
  --orch-cyan-bg: #ecfeff;
  --orch-cyan-border: #a5f3fc;
  --orch-slate: #475467;
  --orch-slate-bg: #f2f4f7;
  --orch-slate-border: #e4e7ec;
  --orch-jade: #047857;
  --orch-jade-bg: #ecfdf5;
  --orch-jade-border: #a7f3d0;
  --orch-amber: #b45309;
  --orch-amber-bg: #fffbeb;
  --orch-amber-border: #fde68a;
  --orch-rose: #be123c;
  --orch-rose-bg: #fff1f2;
  --orch-rose-border: #fecdd3;
  --orch-gray: #475467;
  --orch-gray-bg: #f2f4f7;
  --orch-gray-border: #e4e7ec;
  --orch-card-shadow: 0 1px 2px rgba(16, 24, 40, 0.05), 0 10px 26px -18px rgba(16, 24, 40, 0.22);
  --orch-card-shadow-hover: 0 2px 4px rgba(16, 24, 40, 0.06), 0 16px 34px -18px rgba(16, 24, 40, 0.3);
  --orch-panel-shadow: 0 1px 2px rgba(16, 24, 40, 0.04), 0 18px 46px -28px rgba(16, 24, 40, 0.28);
  --orch-inspector-shadow: -18px 0 60px -22px rgba(16, 24, 40, 0.32), 0 0 0 1px rgba(16, 24, 40, 0.04);
  --orch-toast-shadow: 0 14px 40px -12px rgba(16, 24, 40, 0.3);
  --orch-tab-shadow: 0 1px 2px rgba(16, 24, 40, 0.1), 0 2px 6px -2px rgba(16, 24, 40, 0.12);
  --orch-backdrop: rgba(10, 15, 30, 0.42);
  --orch-col-bg: rgba(255, 255, 255, 0.44);
  --orch-col-accent: #64748b;
  --orch-header-bg: rgba(255, 255, 255, 0.72);
  --orch-role-accent: #64748b;
  --orch-font: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", "Inter", "Helvetica Neue", Arial, sans-serif;
  --orch-mono: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  /* Layout rhythm: one 20px gutter for header/tabs/content, 4px spacing scale. */
  --orch-gutter: 20px;
  --orch-space-1: 4px;
  --orch-space-2: 8px;
  --orch-space-3: 12px;
  --orch-space-4: 16px;

  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 660px;
  overflow: hidden;
  color: var(--orch-ink);
  font-family: var(--orch-font);
  font-size: 13px;
  line-height: 1.45;
  color-scheme: light;
  background-color: var(--orch-bg);
  background-image:
    radial-gradient(1100px 460px at 8% -12%, rgba(99, 102, 241, 0.16), transparent 62%),
    radial-gradient(900px 420px at 102% -4%, rgba(6, 182, 212, 0.12), transparent 58%),
    linear-gradient(180deg, rgba(255, 255, 255, 0.5), transparent 38%);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
}
.orch-root *,
.orch-root *::before,
.orch-root *::after {
  box-sizing: border-box;
}
.orch-root ::selection {
  background: rgba(99, 102, 241, 0.24);
}
.orch-root ::-webkit-scrollbar {
  width: 9px;
  height: 9px;
}
.orch-root ::-webkit-scrollbar-track {
  background: transparent;
}
.orch-root ::-webkit-scrollbar-thumb {
  background: color-mix(in srgb, var(--orch-ink-3) 32%, transparent);
  border-radius: 999px;
  border: 2px solid transparent;
  background-clip: content-box;
}
.orch-root ::-webkit-scrollbar-thumb:hover {
  background: color-mix(in srgb, var(--orch-ink-3) 52%, transparent);
  background-clip: content-box;
}
.orch-root :focus-visible {
  outline: 2px solid var(--orch-focus);
  outline-offset: 2px;
  border-radius: 6px;
}
.orch-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

/* Dark fallbacks: DSH dark theme, preview toggle, and prefers-color-scheme. */
body[data-ds-dark-theme] .orch-root,
[data-ds-dark-theme] .orch-root,
:root[data-theme="dark"] .orch-root {
  --orch-bg: var(--dsw-alias-bg-base, #080c18);
  --orch-surface: var(--dsw-alias-bg-layer-1, #0f1526);
  --orch-surface-2: var(--dsw-alias-bg-layer-2, #131b30);
  --orch-surface-3: var(--dsw-alias-bg-layer-3, #1a2440);
  --orch-ink: var(--dsw-alias-label-primary, #eef2ff);
  --orch-ink-2: var(--dsw-alias-label-secondary, #c4cce0);
  --orch-ink-3: var(--dsw-alias-label-tertiary, #8d98b5);
  --orch-line: var(--dsw-alias-border-l2, rgba(148, 163, 184, 0.16));
  --orch-line-strong: var(--dsw-alias-border-l3, rgba(148, 163, 184, 0.3));
  --orch-link: var(--dsw-alias-link, #93b4ff);
  --orch-card-bg: var(--dsw-alias-card-fill, #111a30);
  --orch-card-bg-hover: var(--dsw-alias-card-fill-hover, #16203a);
  --orch-input-bg: var(--dsw-alias-bg-base, #0b1122);
  --orch-code-bg: var(--dsw-alias-bg-layer-2, #0b1224);
  --orch-accent: #818cf8;
  --orch-accent-strong: #a5b4fc;
  --orch-accent-soft: rgba(129, 140, 248, 0.15);
  --orch-accent-border: rgba(129, 140, 248, 0.38);
  --orch-on-accent: #0b1020;
  --orch-focus: var(--dsw-focus-ring-color, #a5b4fc);
  --orch-success: #6ee7a8;
  --orch-success-bg: rgba(16, 185, 129, 0.14);
  --orch-success-border: rgba(16, 185, 129, 0.34);
  --orch-warn: #fbbf24;
  --orch-warn-bg: rgba(245, 158, 11, 0.14);
  --orch-warn-border: rgba(245, 158, 11, 0.34);
  --orch-danger: #fda29b;
  --orch-danger-bg: rgba(239, 68, 68, 0.15);
  --orch-danger-border: rgba(239, 68, 68, 0.36);
  --orch-info: #7dd3fc;
  --orch-info-bg: rgba(59, 130, 246, 0.16);
  --orch-info-border: rgba(59, 130, 246, 0.34);
  --orch-violet: #c4b5fd;
  --orch-violet-bg: rgba(139, 92, 246, 0.17);
  --orch-violet-border: rgba(139, 92, 246, 0.38);
  --orch-cyan: #67e8f9;
  --orch-cyan-bg: rgba(6, 182, 212, 0.15);
  --orch-cyan-border: rgba(6, 182, 212, 0.34);
  --orch-slate: #cbd5e1;
  --orch-slate-bg: rgba(148, 163, 184, 0.13);
  --orch-slate-border: rgba(148, 163, 184, 0.28);
  --orch-jade: #5eead4;
  --orch-jade-bg: rgba(20, 184, 166, 0.15);
  --orch-jade-border: rgba(20, 184, 166, 0.36);
  --orch-amber: #fcd34d;
  --orch-amber-bg: rgba(245, 158, 11, 0.14);
  --orch-amber-border: rgba(245, 158, 11, 0.34);
  --orch-rose: #fda4af;
  --orch-rose-bg: rgba(244, 63, 94, 0.15);
  --orch-rose-border: rgba(244, 63, 94, 0.36);
  --orch-gray: #cbd5e1;
  --orch-gray-bg: rgba(148, 163, 184, 0.12);
  --orch-gray-border: rgba(148, 163, 184, 0.26);
  --orch-card-shadow: 0 1px 2px rgba(0, 0, 0, 0.35), 0 14px 30px -20px rgba(0, 0, 0, 0.7);
  --orch-card-shadow-hover: 0 2px 6px rgba(0, 0, 0, 0.45), 0 20px 40px -20px rgba(0, 0, 0, 0.8);
  --orch-panel-shadow: 0 1px 2px rgba(0, 0, 0, 0.3), 0 26px 60px -34px rgba(0, 0, 0, 0.85);
  --orch-inspector-shadow: -24px 0 70px -20px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(148, 163, 184, 0.08);
  --orch-toast-shadow: 0 18px 48px -12px rgba(0, 0, 0, 0.7);
  --orch-tab-shadow: 0 1px 2px rgba(0, 0, 0, 0.4), 0 2px 8px -2px rgba(0, 0, 0, 0.45);
  --orch-backdrop: rgba(2, 4, 10, 0.64);
  --orch-col-bg: rgba(13, 20, 38, 0.62);
  --orch-header-bg: rgba(10, 15, 30, 0.66);
  background-image:
    radial-gradient(1100px 480px at 8% -12%, rgba(99, 102, 241, 0.24), transparent 62%),
    radial-gradient(900px 420px at 102% -4%, rgba(6, 182, 212, 0.16), transparent 58%),
    linear-gradient(180deg, rgba(255, 255, 255, 0.03), transparent 40%);
  color-scheme: dark;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) .orch-root:not([data-theme="light"]) {
    --orch-bg: var(--dsw-alias-bg-base, #080c18);
    --orch-surface: var(--dsw-alias-bg-layer-1, #0f1526);
    --orch-surface-2: var(--dsw-alias-bg-layer-2, #131b30);
    --orch-surface-3: var(--dsw-alias-bg-layer-3, #1a2440);
    --orch-ink: var(--dsw-alias-label-primary, #eef2ff);
    --orch-ink-2: var(--dsw-alias-label-secondary, #c4cce0);
    --orch-ink-3: var(--dsw-alias-label-tertiary, #8d98b5);
    --orch-line: var(--dsw-alias-border-l2, rgba(148, 163, 184, 0.16));
    --orch-line-strong: var(--dsw-alias-border-l3, rgba(148, 163, 184, 0.3));
    --orch-accent: #818cf8;
    --orch-accent-strong: #a5b4fc;
    --orch-accent-soft: rgba(129, 140, 248, 0.15);
    --orch-accent-border: rgba(129, 140, 248, 0.38);
    --orch-on-accent: #0b1020;
    --orch-card-bg: var(--dsw-alias-card-fill, #111a30);
    --orch-card-bg-hover: var(--dsw-alias-card-fill-hover, #16203a);
    --orch-input-bg: var(--dsw-alias-bg-base, #0b1122);
    --orch-code-bg: var(--dsw-alias-bg-layer-2, #0b1224);
    --orch-col-bg: rgba(13, 20, 38, 0.62);
    --orch-backdrop: rgba(2, 4, 10, 0.64);
  }
}
`
