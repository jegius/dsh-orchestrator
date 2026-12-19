/**
 * Orchestrator canvas styles — one injected CSS string.
 *
 * Design language: a dense but calm "mission control" surface. Layered glass
 * panels, hairline borders, a dot grid, high-contrast typography, and semantic
 * status colors that are always paired with an icon and text.
 *
 * Theming: all DSH --dsw-alias-* tokens are consumed with fallbacks so the
 * canvas looks native in the DSH Web GUI (light and body[data-ds-dark-theme])
 * and works standalone in preview (dark fallback via :root[data-theme='dark']).
 */
export const ORCHESTRATOR_CSS = `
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

/* ------------------------------------------------------------------------ */
/* Header / command bar                                                      */
/* ------------------------------------------------------------------------ */
.orch-header {
  flex: none;
  padding: 12px var(--orch-gutter) 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  position: relative;
  z-index: 20;
}
.orch-topbar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 9px 11px;
  border-radius: 15px;
  border: 1px solid var(--orch-line);
  background: var(--orch-header-bg);
  box-shadow: var(--orch-card-shadow);
  backdrop-filter: blur(14px) saturate(1.25);
  -webkit-backdrop-filter: blur(14px) saturate(1.25);
}
.orch-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: none;
}
.orch-brand-mark {
  flex: none;
  display: block;
  filter: drop-shadow(0 6px 14px rgba(79, 70, 229, 0.32));
}
.orch-brand-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.15;
}
.orch-eyebrow {
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.16em;
  color: var(--orch-ink-3);
  text-transform: uppercase;
  white-space: nowrap;
}
.orch-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.orch-title {
  font-size: 19px;
  font-weight: 780;
  letter-spacing: -0.025em;
  color: var(--orch-ink);
  margin: 0;
  line-height: 1.15;
}
.orch-subtitle {
  font-size: 10.5px;
  color: var(--orch-ink-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 46ch;
}
.orch-preview-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: var(--orch-amber);
  background: var(--orch-amber-bg);
  border: 1px solid var(--orch-amber-border);
  border-radius: 999px;
  padding: 2px 7px;
  white-space: nowrap;
}
.orch-run-picker {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-left: 6px;
  min-width: 0;
  flex: 1 1 300px;
  max-width: 560px;
}
.orch-run-picker-icon {
  display: inline-flex;
  color: var(--orch-ink-3);
  flex: none;
}
.orch-select-shell {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1 1 auto;
  min-width: 0;
}
.orch-select {
  width: 100%;
  appearance: none;
  -webkit-appearance: none;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  color: var(--orch-ink);
  background: var(--orch-surface);
  border: 1px solid var(--orch-line-strong);
  border-radius: 9px;
  padding: 7px 30px 7px 10px;
  cursor: pointer;
  text-overflow: ellipsis;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.orch-select:hover {
  border-color: var(--orch-accent-border);
}
.orch-select:focus-visible {
  outline: none;
  border-color: var(--orch-accent);
  box-shadow: 0 0 0 3px var(--orch-accent-soft);
}
.orch-select-chevron {
  position: absolute;
  right: 9px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--orch-ink-3);
  pointer-events: none;
  display: inline-flex;
}
.orch-mode-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  font-size: 10px;
  font-weight: 750;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 5px 8px;
  border-radius: 8px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
  color: var(--orch-ink-2);
  white-space: nowrap;
}
.orch-mode-badge[data-mode="demo"] {
  color: var(--orch-violet);
  background: var(--orch-violet-bg);
  border-color: var(--orch-violet-border);
}
.orch-mode-badge[data-mode="live"] {
  color: var(--orch-success);
  background: var(--orch-success-bg);
  border-color: var(--orch-success-border);
}
.orch-topbar-actions {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-left: auto;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.orch-jev {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 650;
  padding: 5px 9px;
  border-radius: 999px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
  color: var(--orch-ink-2);
  white-space: nowrap;
  cursor: default;
}
.orch-jev[data-state="connected"] {
  color: var(--orch-success);
  background: var(--orch-success-bg);
  border-color: var(--orch-success-border);
}
.orch-jev[data-state="fallback"] {
  color: var(--orch-warn);
  background: var(--orch-warn-bg);
  border-color: var(--orch-warn-border);
}
.orch-jev[data-state="unknown"] {
  color: var(--orch-ink-2);
  background: var(--orch-surface-2);
}
.orch-jev-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex: none;
  background: currentColor;
  box-shadow: 0 0 0 3px color-mix(in srgb, currentColor 18%, transparent);
}
.orch-jev[data-state="connected"] .orch-jev-dot {
  animation: orch-breathe 2.4s ease-in-out infinite;
}
.orch-conn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 600;
  padding: 5px 9px;
  border-radius: 999px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
  color: var(--orch-ink-2);
  white-space: nowrap;
}
.orch-conn-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--orch-ink-3);
  flex: none;
}
.orch-conn[data-state="online"] .orch-conn-dot {
  background: var(--orch-success);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--orch-success) 20%, transparent);
}
.orch-conn[data-state="offline"] {
  color: var(--orch-danger);
  background: var(--orch-danger-bg);
  border-color: var(--orch-danger-border);
}
.orch-conn[data-state="offline"] .orch-conn-dot {
  background: var(--orch-danger);
}
.orch-conn[data-state="connecting"] .orch-conn-dot {
  background: var(--orch-warn);
  animation: orch-breathe 1.2s ease-in-out infinite;
}

/* Buttons */
.orch-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  line-height: 1;
  padding: 8px 13px;
  border-radius: 9px;
  border: 1px solid var(--orch-line-strong);
  background: var(--orch-surface);
  color: var(--orch-ink);
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.12s ease, box-shadow 0.15s ease;
}
.orch-btn:hover {
  background: var(--orch-surface-2);
  border-color: var(--orch-ink-3);
}
.orch-btn:active {
  transform: translateY(1px);
}
.orch-btn:focus-visible {
  outline: 2px solid var(--orch-focus);
  outline-offset: 2px;
}
.orch-btn:disabled,
.orch-btn[aria-disabled="true"] {
  opacity: 0.6;
  cursor: not-allowed;
  transform: none;
}
.orch-btn-primary {
  background: var(--orch-btn-bg);
  border-color: transparent;
  color: var(--orch-btn-ink);
  box-shadow: 0 6px 16px -8px color-mix(in srgb, var(--orch-accent) 70%, transparent), inset 0 1px 0 rgba(255, 255, 255, 0.14);
}
.orch-btn-primary:hover {
  background: var(--orch-btn-bg-hover);
  border-color: transparent;
  color: var(--orch-btn-ink);
}
.orch-btn-secondary {
  background: var(--orch-surface);
  color: var(--orch-ink);
}
.orch-btn-ghost {
  background: transparent;
  border-color: transparent;
  color: var(--orch-ink-2);
}
.orch-btn-ghost:hover {
  background: var(--orch-surface-3);
  border-color: transparent;
  color: var(--orch-ink);
}
.orch-btn-danger {
  background: var(--orch-danger-bg);
  border-color: var(--orch-danger-border);
  color: var(--orch-danger);
}
.orch-btn-danger:hover {
  background: color-mix(in srgb, var(--orch-danger) 18%, var(--orch-surface));
  border-color: var(--orch-danger);
  color: var(--orch-danger);
}
.orch-btn-sm {
  font-size: 11px;
  padding: 6px 10px;
  border-radius: 8px;
}
.orch-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 33px;
  height: 33px;
  padding: 0;
  border-radius: 9px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
  color: var(--orch-ink-2);
  cursor: pointer;
  flex: none;
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}
.orch-icon-btn:hover {
  background: var(--orch-surface-2);
  color: var(--orch-ink);
  border-color: var(--orch-line-strong);
}
.orch-icon-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.orch-icon-btn[data-spinning="true"] .orch-icon {
  animation: orch-spin 0.9s linear infinite;
}
.orch-icon {
  display: block;
  flex: none;
}
.orch-spin {
  animation: orch-spin 0.9s linear infinite;
}

/* Tabs + request line */
.orch-tabpanel {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.orch-tabbar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 0;
  min-width: 0;
}
.orch-tabs {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 11px;
  border: 1px solid var(--orch-line);
  background: color-mix(in srgb, var(--orch-surface) 72%, transparent);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  flex: none;
}
.orch-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  color: var(--orch-ink-2);
  background: transparent;
  border: 1px solid transparent;
  border-radius: 8px;
  padding: 6px 11px;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
}
.orch-tab:hover {
  color: var(--orch-ink);
  background: color-mix(in srgb, var(--orch-surface) 70%, transparent);
}
.orch-tab[aria-selected="true"] {
  color: var(--orch-ink);
  background: var(--orch-surface);
  border-color: var(--orch-line);
  box-shadow: var(--orch-tab-shadow);
}
.orch-tab[aria-selected="true"] .orch-icon {
  color: var(--orch-accent);
}
.orch-tab-count {
  font-size: 9.5px;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  padding: 1px 5px;
  border-radius: 999px;
  background: var(--orch-surface-3);
  color: var(--orch-ink-2);
  min-width: 17px;
  text-align: center;
}
.orch-tab[aria-selected="true"] .orch-tab-count {
  background: var(--orch-accent-soft);
  color: var(--orch-accent-strong);
}
.orch-request-line {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1 1 200px;
  font-size: 11px;
  color: var(--orch-ink-3);
  padding: 0 2px;
}
.orch-request-label {
  font-weight: 750;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  font-size: 9.5px;
  flex: none;
}
.orch-request-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--orch-ink-2);
  font-weight: 500;
}
.orch-request-meta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  margin-left: auto;
  padding-left: 8px;
}

/* Main region */
.orch-main {
  flex: 1 1 auto;
  min-height: 0;
  padding: 10px var(--orch-gutter) 18px;
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden;
}
.orch-conn-banner {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  margin-bottom: 8px;
  border-radius: 10px;
  border: 1px solid var(--orch-warn-border);
  background: var(--orch-warn-bg);
  color: var(--orch-warn);
  font-size: 11.5px;
  font-weight: 550;
}
.orch-conn-banner .orch-icon {
  flex: none;
}
.orch-board-view {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  position: relative;
}
.orch-board-region {
  flex: 1 1 auto;
  min-height: 0;
  position: relative;
  display: flex;
  flex-direction: column;
}
.orch-panel-view {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 0 0 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

/* ------------------------------------------------------------------------ */
/* Run banner                                                                */
/* ------------------------------------------------------------------------ */
.orch-banner {
  flex: none;
  position: relative;
  border-radius: 15px;
  border: 1px solid var(--orch-line);
  background:
    radial-gradient(560px 160px at 0% 0%, var(--orch-accent-soft), transparent 70%),
    linear-gradient(135deg, var(--orch-surface) 0%, var(--orch-surface-2) 100%);
  box-shadow: var(--orch-card-shadow);
  padding: 14px 16px 13px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow: hidden;
}
.orch-banner-main {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  justify-content: space-between;
  flex-wrap: wrap;
  min-width: 0;
}
.orch-banner-lead {
  flex: 1 1 380px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.orch-banner-kicker {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  min-width: 0;
}
.orch-run-id {
  font-family: var(--orch-mono);
  font-size: 9.5px;
  font-weight: 650;
  letter-spacing: 0.01em;
  color: var(--orch-ink-3);
  background: var(--orch-surface-3);
  border: 1px solid var(--orch-line);
  border-radius: 5px;
  padding: 2px 5px;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.orch-banner-request {
  margin: 0;
  font-size: 16.5px;
  font-weight: 720;
  letter-spacing: -0.015em;
  line-height: 1.3;
  color: var(--orch-ink);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.orch-banner-request::before {
  content: "“";
  color: var(--orch-ink-3);
  font-weight: 500;
}
.orch-banner-request::after {
  content: "”";
  color: var(--orch-ink-3);
  font-weight: 500;
}
.orch-banner-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 10.5px;
  color: var(--orch-ink-3);
}
.orch-banner-meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}
.orch-banner-side {
  flex: 1 1 300px;
  max-width: 500px;
  min-width: 240px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.orch-progress-row {
  display: flex;
  align-items: center;
  gap: 8px;
  justify-content: space-between;
  min-height: 28px;
}
.orch-progress-text {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  font-size: 11px;
  color: var(--orch-ink-2);
}
.orch-progress-text strong {
  font-size: 15px;
  font-weight: 760;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
  color: var(--orch-ink);
}
.orch-progress-text .orch-progress-pct {
  color: var(--orch-accent-strong);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.orch-progress-bar {
  height: 6px;
  border-radius: 999px;
  background: var(--orch-surface-3);
  border: 1px solid var(--orch-line);
  overflow: hidden;
  position: relative;
}
.orch-progress-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--orch-accent), var(--orch-cyan));
  transition: width 0.45s cubic-bezier(0.2, 0.7, 0.2, 1);
  position: relative;
  overflow: hidden;
}
.orch-progress-fill[data-active="true"]::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.45), transparent);
  transform: translateX(-100%);
  animation: orch-shimmer 1.8s ease-in-out infinite;
}
.orch-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.orch-stat {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 7px;
  border-radius: 8px;
  border: 1px solid var(--orch-line);
  background: color-mix(in srgb, var(--orch-surface) 76%, transparent);
  font-size: 10px;
  color: var(--orch-ink-3);
  white-space: nowrap;
}
.orch-stat .orch-icon {
  color: var(--orch-ink-3);
}
.orch-stat strong {
  font-size: 11px;
  font-weight: 750;
  color: var(--orch-ink);
  font-variant-numeric: tabular-nums;
}
.orch-stat[data-tone="warn"] strong,
.orch-stat[data-tone="warn"] .orch-icon {
  color: var(--orch-warn);
}
.orch-stat[data-tone="danger"] strong,
.orch-stat[data-tone="danger"] .orch-icon {
  color: var(--orch-danger);
}
.orch-banner-note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 7px 9px;
  border-radius: 9px;
  font-size: 11.5px;
  line-height: 1.4;
  border: 1px solid var(--orch-warn-border);
  background: var(--orch-warn-bg);
  color: var(--orch-warn);
}
.orch-banner-note[data-tone="danger"] {
  border-color: var(--orch-danger-border);
  background: var(--orch-danger-bg);
  color: var(--orch-danger);
}
.orch-banner-note[data-tone="info"] {
  border-color: var(--orch-info-border);
  background: var(--orch-info-bg);
  color: var(--orch-info);
}
.orch-banner-note strong {
  font-weight: 750;
}
.orch-banner-note .orch-icon {
  margin-top: 1px;
  flex: none;
}

/* Pipeline */
.orch-pipeline {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding-top: 11px;
  border-top: 1px dashed var(--orch-line);
  min-width: 0;
}
.orch-pipeline-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--orch-ink-3);
}
.orch-pipeline-track {
  display: flex;
  align-items: stretch;
  gap: 4px;
  overflow-x: auto;
  padding-bottom: 2px;
  scrollbar-width: thin;
}
.orch-stage {
  flex: 1 0 auto;
  min-width: 92px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  border-radius: 8px;
  border: 1px solid var(--orch-line);
  background: color-mix(in srgb, var(--orch-surface) 72%, transparent);
  color: var(--orch-ink-2);
  position: relative;
  transition: border-color 0.2s ease, background 0.2s ease;
}
.orch-stage-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  flex: none;
  background: var(--orch-surface-3);
  color: var(--orch-ink-3);
}
.orch-stage-body {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.18;
}
.orch-stage-name {
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 150px;
}
.orch-stage-count {
  font-size: 9px;
  color: var(--orch-ink-3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.orch-stage[data-state="done"] {
  border-color: var(--orch-success-border);
  background: color-mix(in srgb, var(--orch-success-bg) 74%, var(--orch-surface));
}
.orch-stage[data-state="done"] .orch-stage-icon {
  background: var(--orch-success);
  color: var(--orch-surface);
}
.orch-stage[data-state="done"] .orch-stage-name {
  color: var(--orch-ink);
}
.orch-stage[data-state="active"] {
  border-color: var(--orch-info-border);
  background: color-mix(in srgb, var(--orch-info-bg) 78%, var(--orch-surface));
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--orch-info) 12%, transparent);
}
.orch-stage[data-state="active"] .orch-stage-icon {
  background: var(--orch-info);
  color: #ffffff;
  animation: orch-breathe 1.8s ease-in-out infinite;
}
.orch-stage[data-state="changes"] {
  border-color: var(--orch-warn-border);
  background: color-mix(in srgb, var(--orch-warn-bg) 78%, var(--orch-surface));
}
.orch-stage[data-state="changes"] .orch-stage-icon {
  background: var(--orch-warn);
  color: var(--orch-surface);
}
.orch-stage[data-state="attention"] {
  border-color: var(--orch-danger-border);
  background: color-mix(in srgb, var(--orch-danger-bg) 78%, var(--orch-surface));
}
.orch-stage[data-state="attention"] .orch-stage-icon {
  background: var(--orch-danger);
  color: #ffffff;
}
.orch-stage[data-state="pending"] {
  opacity: 0.82;
  border-style: dashed;
}
.orch-stage[data-kind="final"] {
  border-style: solid;
  border-color: var(--orch-line-strong);
  background: var(--orch-surface);
}
.orch-stage[data-kind="final"] .orch-stage-icon {
  background: var(--orch-surface-3);
}
.orch-stage-arrow {
  display: inline-flex;
  align-items: center;
  color: var(--orch-ink-3);
  opacity: 0.55;
  flex: none;
}

/* Final gate card */
.orch-final {
  flex: none;
  border-radius: 12px;
  border: 1px solid var(--orch-success-border);
  background: color-mix(in srgb, var(--orch-success-bg) 60%, var(--orch-surface));
  overflow: hidden;
}
.orch-final[data-state="changes"] {
  border-color: var(--orch-warn-border);
  background: color-mix(in srgb, var(--orch-warn-bg) 62%, var(--orch-surface));
}
.orch-final[data-state="attention"] {
  border-color: var(--orch-danger-border);
  background: color-mix(in srgb, var(--orch-danger-bg) 62%, var(--orch-surface));
}
.orch-final[data-state="pending"] {
  border-color: var(--orch-line);
  background: var(--orch-surface);
}
.orch-final-summary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 11px;
  cursor: pointer;
  list-style: none;
  font-size: 12px;
  font-weight: 650;
  color: var(--orch-ink);
}
.orch-final-summary::-webkit-details-marker {
  display: none;
}
.orch-final-summary .orch-final-chevron {
  margin-left: auto;
  color: var(--orch-ink-3);
  transition: transform 0.18s ease;
}
.orch-final[open] .orch-final-chevron {
  transform: rotate(90deg);
}
.orch-final-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 7px;
  flex: none;
  background: var(--orch-success);
  color: #ffffff;
}
.orch-final[data-state="changes"] .orch-final-icon {
  background: var(--orch-warn);
  color: var(--orch-surface);
}
.orch-final[data-state="attention"] .orch-final-icon {
  background: var(--orch-danger);
  color: #ffffff;
}
.orch-final[data-state="pending"] .orch-final-icon {
  background: var(--orch-surface-3);
  color: var(--orch-ink-3);
}
.orch-final-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  line-height: 1.25;
}
.orch-final-text small {
  font-size: 10px;
  font-weight: 500;
  color: var(--orch-ink-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 62ch;
}
.orch-final-body {
  padding: 2px 11px 11px 41px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  font-size: 12px;
  color: var(--orch-ink-2);
}
.orch-final-body .orch-prose {
  color: var(--orch-ink-2);
}

/* ------------------------------------------------------------------------ */
/* Board                                                                     */
/* ------------------------------------------------------------------------ */
.orch-board-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 1px 2px 10px;
  margin: 0 -2px;
  /* Container for board density: shrinks when the inspector opens (margin-right),
     so the six columns re-pack and stay inside the visible scroll region. */
  container-type: inline-size;
  container-name: orch-board;
}
@media (min-width: 1181px) {
  .orch-board-region[data-detail="true"] .orch-board-scroll {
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

/* Task card */
.orch-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 7px;
  width: 100%;
  text-align: left;
  padding: 11px 11px 10px 13px;
  border-radius: 10px;
  border: 1px solid var(--orch-line);
  background: var(--orch-card-bg);
  box-shadow: var(--orch-card-shadow);
  color: var(--orch-ink);
  font: inherit;
  cursor: pointer;
  overflow: hidden;
  transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease, background 0.16s ease;
  animation: orch-card-in 0.22s cubic-bezier(0.2, 0.7, 0.2, 1) both;
}
.orch-card::before {
  content: "";
  position: absolute;
  left: 0;
  top: 8px;
  bottom: 8px;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: var(--orch-role-accent, var(--orch-accent));
  opacity: 0.95;
}
.orch-card:hover {
  transform: translateY(-1px);
  border-color: var(--orch-line-strong);
  background: var(--orch-card-bg-hover);
  box-shadow: var(--orch-card-shadow-hover);
}
.orch-card[data-selected="true"] {
  border-color: var(--orch-accent-border);
  box-shadow: 0 0 0 2px var(--orch-accent-soft), var(--orch-card-shadow-hover);
  background: color-mix(in srgb, var(--orch-accent-soft) 55%, var(--orch-card-bg));
}
.orch-card:focus-visible {
  outline: 2px solid var(--orch-focus);
  outline-offset: 2px;
}
.orch-card[data-status="blocked"] {
  border-color: var(--orch-danger-border);
}
.orch-card[data-status="changes_requested"] {
  border-color: var(--orch-warn-border);
}
.orch-card[data-status="in_review"] {
  border-color: var(--orch-accent-border);
}
.orch-card-top {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  min-width: 0;
}
.orch-card-key {
  font-family: var(--orch-mono);
  font-size: 9.5px;
  font-weight: 650;
  color: var(--orch-ink-3);
  background: var(--orch-surface-3);
  border-radius: 4px;
  padding: 1px 4px;
  max-width: 110px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.orch-card-role {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  font-weight: 650;
  color: var(--orch-ink-2);
  min-width: 0;
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.orch-role-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--orch-role-accent, var(--orch-accent));
  flex: none;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--orch-role-accent, var(--orch-accent)) 20%, transparent);
}
.orch-card-stage {
  margin-left: auto;
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--orch-ink-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 90px;
}
.orch-card-title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 12.5px;
  font-weight: 650;
  line-height: 1.32;
  letter-spacing: -0.005em;
  color: var(--orch-ink);
  overflow-wrap: anywhere;
}
.orch-card-statusrow {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.orch-card-note {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 10.5px;
  line-height: 1.35;
  padding: 4px 6px;
  border-radius: 7px;
  border: 1px solid var(--orch-danger-border);
  background: var(--orch-danger-bg);
  color: var(--orch-danger);
  overflow-wrap: anywhere;
}
.orch-card-note[data-tone="warn"] {
  border-color: var(--orch-warn-border);
  background: var(--orch-warn-bg);
  color: var(--orch-warn);
}
.orch-card-note .orch-note-label {
  font-weight: 750;
}
.orch-card-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  min-width: 0;
}
.orch-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  max-width: 100%;
  font-size: 9.5px;
  font-weight: 550;
  line-height: 1.3;
  padding: 2px 5px;
  border-radius: 5px;
  background: var(--orch-surface-3);
  border: 1px solid var(--orch-line);
  color: var(--orch-ink-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.orch-chip[data-tone="accent"] {
  background: var(--orch-accent-soft);
  border-color: var(--orch-accent-border);
  color: var(--orch-accent-strong);
}
.orch-chip[data-tone="violet"] {
  background: var(--orch-violet-bg);
  border-color: var(--orch-violet-border);
  color: var(--orch-violet);
}
.orch-chip .orch-icon {
  flex: none;
  opacity: 0.8;
}
.orch-card-foot {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  font-size: 9.5px;
  color: var(--orch-ink-3);
  line-height: 1.3;
}
.orch-card-foot-item {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  white-space: nowrap;
}
.orch-card-foot-item .orch-icon {
  opacity: 0.75;
}
.orch-dep-wait {
  color: var(--orch-warn);
  font-weight: 650;
}
.orch-card-deps {
  flex-wrap: wrap;
  white-space: normal;
  row-gap: 2px;
  max-width: 100%;
}
.orch-card-deps .orch-icon {
  align-self: center;
}

.orch-card-foot-spacer {
  flex: 1 1 auto;
}

/* Pills / badges */
.orch-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
  padding: 4px 7px;
  border-radius: 999px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
  color: var(--orch-ink-2);
  white-space: nowrap;
}
.orch-pill .orch-icon {
  flex: none;
  width: 11px;
  height: 11px;
}
.orch-pill-xs {
  font-size: 9px;
  padding: 2px 5px;
  gap: 3px;
}
.orch-pill[data-tone="neutral"], .orch-pill[data-tone="slate"] {
  color: var(--orch-slate);
  background: var(--orch-slate-bg);
  border-color: var(--orch-slate-border);
}
.orch-pill[data-tone="success"] {
  color: var(--orch-success);
  background: var(--orch-success-bg);
  border-color: var(--orch-success-border);
}
.orch-pill[data-tone="warn"] {
  color: var(--orch-warn);
  background: var(--orch-warn-bg);
  border-color: var(--orch-warn-border);
}
.orch-pill[data-tone="danger"] {
  color: var(--orch-danger);
  background: var(--orch-danger-bg);
  border-color: var(--orch-danger-border);
}
.orch-pill[data-tone="info"] {
  color: var(--orch-info);
  background: var(--orch-info-bg);
  border-color: var(--orch-info-border);
}
.orch-pill[data-tone="accent"] {
  color: var(--orch-accent-strong);
  background: var(--orch-accent-soft);
  border-color: var(--orch-accent-border);
}
.orch-pill[data-tone="violet"] {
  color: var(--orch-violet);
  background: var(--orch-violet-bg);
  border-color: var(--orch-violet-border);
}
.orch-pill[data-tone="cyan"] {
  color: var(--orch-cyan);
  background: var(--orch-cyan-bg);
  border-color: var(--orch-cyan-border);
}
.orch-pill[data-tone="jade"] {
  color: var(--orch-jade);
  background: var(--orch-jade-bg);
  border-color: var(--orch-jade-border);
}
.orch-pill[data-tone="amber"] {
  color: var(--orch-amber);
  background: var(--orch-amber-bg);
  border-color: var(--orch-amber-border);
}
.orch-pill[data-tone="rose"] {
  color: var(--orch-rose);
  background: var(--orch-rose-bg);
  border-color: var(--orch-rose-border);
}
.orch-pill[data-tone="gray"] {
  color: var(--orch-gray);
  background: var(--orch-gray-bg);
  border-color: var(--orch-gray-border);
}
.orch-pill[data-pulse="true"] .orch-icon {
  animation: orch-spin 1.2s linear infinite;
}
.orch-pill-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex: none;
}
.orch-pill[data-pulse="true"] .orch-pill-dot {
  animation: orch-breathe 1.2s ease-in-out infinite;
}

/* ------------------------------------------------------------------------ */
/* Task inspector                                                            */
/* ------------------------------------------------------------------------ */
.orch-inspector-backdrop {
  display: none;
}
.orch-inspector {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(468px, 100%);
  z-index: 40;
  display: flex;
  flex-direction: column;
  background: var(--orch-surface);
  border: 1px solid var(--orch-line-strong);
  border-radius: 15px;
  box-shadow: var(--orch-inspector-shadow);
  overflow: hidden;
  animation: orch-drawer-in 0.22s cubic-bezier(0.2, 0.7, 0.2, 1) both;
}
.orch-insp-head {
  flex: none;
  padding: 11px 13px 10px;
  border-bottom: 1px solid var(--orch-line);
  background:
    radial-gradient(320px 120px at 0% 0%, var(--orch-accent-soft), transparent 72%),
    linear-gradient(180deg, var(--orch-surface), var(--orch-surface-2));
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.orch-insp-top {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  min-width: 0;
}
.orch-insp-close {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
  color: var(--orch-ink-2);
  cursor: pointer;
  flex: none;
}
.orch-insp-close:hover {
  background: var(--orch-surface-3);
  color: var(--orch-ink);
}
.orch-insp-title {
  margin: 0;
  font-size: 17px;
  font-weight: 740;
  line-height: 1.25;
  letter-spacing: -0.015em;
  color: var(--orch-ink);
  overflow-wrap: anywhere;
}
.orch-insp-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 10.5px;
  color: var(--orch-ink-3);
}
.orch-insp-sub .orch-card-role {
  font-size: 11px;
  max-width: none;
}
.orch-insp-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 2px 14px 16px;
}
.orch-insp-foot {
  flex: none;
  padding: 9px 12px 11px;
  border-top: 1px solid var(--orch-line);
  background: var(--orch-surface);
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.orch-insp-foot-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: var(--orch-ink-3);
}
.orch-action-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.orch-action-row .orch-btn {
  flex: 0 1 auto;
}
.orch-action-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 11px;
  line-height: 1.4;
  color: var(--orch-danger);
  background: var(--orch-danger-bg);
  border: 1px solid var(--orch-danger-border);
  border-radius: 8px;
  padding: 6px 8px;
}
.orch-manual {
  border: 1px solid var(--orch-warn-border);
  background: var(--orch-warn-bg);
  border-radius: 10px;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.orch-manual-head {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 11px;
  line-height: 1.4;
  color: var(--orch-ink-2);
}
.orch-manual-head .orch-icon {
  color: var(--orch-warn);
  margin-top: 1px;
  flex: none;
}
.orch-manual-head strong {
  color: var(--orch-ink);
  font-weight: 700;
}
.orch-manual .orch-textarea {
  min-height: 62px;
  background: var(--orch-surface);
}
.orch-manual-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.orch-manual-error {
  font-size: 10.5px;
  color: var(--orch-danger);
}

/* Inspector sections */
.orch-section {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 11px 0;
  border-bottom: 1px dashed var(--orch-line);
}
.orch-section:last-child {
  border-bottom: 0;
  padding-bottom: 2px;
}
.orch-section-title {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: var(--orch-ink-3);
}
.orch-section-title .orch-icon {
  color: var(--orch-ink-3);
}
.orch-section-title .orch-section-note {
  margin-left: auto;
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.01em;
  text-transform: none;
  color: var(--orch-ink-3);
}
.orch-prose {
  font-size: 12px;
  line-height: 1.55;
  color: var(--orch-ink-2);
  overflow-wrap: anywhere;
}
.orch-prose strong {
  color: var(--orch-ink);
  font-weight: 650;
}
.orch-pre-wrap {
  white-space: pre-wrap;
}
.orch-kv {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 4px 10px;
  font-size: 11px;
  line-height: 1.4;
}
.orch-kv dt {
  color: var(--orch-ink-3);
  white-space: nowrap;
}
.orch-kv dd {
  margin: 0;
  color: var(--orch-ink-2);
  min-width: 0;
  overflow-wrap: anywhere;
}
.orch-kv dd.mono {
  font-family: var(--orch-mono);
  font-size: 10px;
}

/* Criteria */
.orch-criteria {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.orch-criterion {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 6px 7px;
  border-radius: 8px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
}
.orch-criterion[data-status="met"] {
  border-color: var(--orch-success-border);
  background: color-mix(in srgb, var(--orch-success-bg) 62%, var(--orch-surface));
}
.orch-criterion[data-status="not_met"] {
  border-color: var(--orch-danger-border);
  background: color-mix(in srgb, var(--orch-danger-bg) 62%, var(--orch-surface));
}
.orch-criterion[data-status="unverified"] {
  border-color: var(--orch-warn-border);
  background: color-mix(in srgb, var(--orch-warn-bg) 62%, var(--orch-surface));
}
.orch-criterion-icon {
  display: inline-flex;
  margin-top: 1px;
  flex: none;
  color: var(--orch-ink-3);
}
.orch-criterion[data-status="met"] .orch-criterion-icon { color: var(--orch-success); }
.orch-criterion[data-status="not_met"] .orch-criterion-icon { color: var(--orch-danger); }
.orch-criterion[data-status="unverified"] .orch-criterion-icon { color: var(--orch-warn); }
.orch-criterion-body {
  flex: 1;
  min-width: 0;
}
.orch-criterion-text {
  font-size: 11.5px;
  line-height: 1.4;
  color: var(--orch-ink);
  overflow-wrap: anywhere;
}
.orch-criterion-meta {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  margin-top: 3px;
  font-size: 10px;
  color: var(--orch-ink-3);
}
.orch-criterion-evidence {
  font-size: 10px;
  line-height: 1.4;
  color: var(--orch-ink-3);
  margin-top: 2px;
  overflow-wrap: anywhere;
}

/* Findings */
.orch-findings {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.orch-finding {
  --sev: var(--orch-slate);
  --sev-bg: var(--orch-slate-bg);
  --sev-border: var(--orch-slate-border);
  border: 1px solid var(--orch-line);
  border-left: 3px solid var(--sev);
  border-radius: 9px;
  padding: 7px 8px;
  background: var(--orch-surface-2);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.orch-finding[data-severity="blocker"] {
  --sev: var(--orch-danger);
  --sev-bg: var(--orch-danger-bg);
  --sev-border: var(--orch-danger-border);
  border-color: var(--orch-danger-border);
  background: color-mix(in srgb, var(--orch-danger-bg) 58%, var(--orch-surface));
}
.orch-finding[data-severity="major"] {
  --sev: var(--orch-warn);
  --sev-bg: var(--orch-warn-bg);
  --sev-border: var(--orch-warn-border);
  border-color: var(--orch-warn-border);
  background: color-mix(in srgb, var(--orch-warn-bg) 52%, var(--orch-surface));
}
.orch-finding[data-severity="minor"] {
  --sev: var(--orch-info);
  --sev-bg: var(--orch-info-bg);
  --sev-border: var(--orch-info-border);
}
.orch-finding-head {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.orch-finding-title {
  font-size: 12px;
  font-weight: 650;
  line-height: 1.35;
  color: var(--orch-ink);
  overflow-wrap: anywhere;
}
.orch-finding-evidence {
  font-family: var(--orch-mono);
  font-size: 10px;
  line-height: 1.5;
  color: var(--orch-ink-2);
  background: var(--orch-code-bg);
  border: 1px solid var(--orch-line);
  border-radius: 6px;
  padding: 5px 6px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 120px;
  overflow-y: auto;
}
.orch-finding-fix {
  font-size: 11px;
  line-height: 1.42;
  color: var(--orch-ink-2);
  overflow-wrap: anywhere;
}
.orch-finding-fix strong {
  color: var(--orch-ink);
  font-weight: 700;
}
.orch-finding-loc {
  font-family: var(--orch-mono);
  font-size: 9.5px;
  color: var(--orch-ink-3);
}
.orch-no-findings {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--orch-success);
  background: var(--orch-success-bg);
  border: 1px solid var(--orch-success-border);
  border-radius: 8px;
  padding: 6px 8px;
}

/* Checks */
.orch-checks {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.orch-check {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 5px 7px;
  border-radius: 7px;
  background: var(--orch-surface-2);
  border: 1px solid var(--orch-line);
}
.orch-check-icon {
  display: inline-flex;
  margin-top: 1px;
  flex: none;
  color: var(--orch-ink-3);
}
.orch-check[data-status="passed"] .orch-check-icon { color: var(--orch-success); }
.orch-check[data-status="failed"] .orch-check-icon { color: var(--orch-danger); }
.orch-check[data-status="skipped"] .orch-check-icon { color: var(--orch-ink-3); }
.orch-check[data-status="unverified"] .orch-check-icon { color: var(--orch-warn); }
.orch-check-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.orch-check-line {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.orch-check-name {
  font-size: 11.5px;
  font-weight: 650;
  color: var(--orch-ink);
  overflow-wrap: anywhere;
}
.orch-check-detail {
  font-family: var(--orch-mono);
  font-size: 9.5px;
  line-height: 1.45;
  color: var(--orch-ink-3);
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

/* Artifact */
.orch-artifact {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.orch-artifact-block {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.orch-artifact-label {
  font-size: 9.5px;
  font-weight: 750;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--orch-ink-3);
}
.orch-code {
  margin: 0;
  font-family: var(--orch-mono);
  font-size: 10.5px;
  line-height: 1.55;
  color: var(--orch-ink-2);
  background: var(--orch-code-bg);
  border: 1px solid var(--orch-line);
  border-radius: 8px;
  padding: 7px 8px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 210px;
  overflow-y: auto;
}
.orch-code[data-expanded="true"] {
  max-height: none;
}
.orch-file-list,
.orch-link-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.orch-file-item,
.orch-link-item {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  font-size: 10.5px;
  line-height: 1.4;
  color: var(--orch-ink-2);
  overflow-wrap: anywhere;
}
.orch-file-item .orch-icon,
.orch-link-item .orch-icon {
  margin-top: 1px;
  flex: none;
  color: var(--orch-ink-3);
}
.orch-link-item a {
  color: var(--orch-link);
  text-decoration: none;
  overflow-wrap: anywhere;
}
.orch-link-item a:hover {
  text-decoration: underline;
}
.orch-evidence {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.orch-evidence-item {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 5px 7px;
  border-radius: 7px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
  font-size: 10.5px;
  line-height: 1.4;
  color: var(--orch-ink-2);
  overflow-wrap: anywhere;
}
.orch-evidence-item .orch-icon {
  margin-top: 1px;
  flex: none;
  color: var(--orch-ink-3);
}
.orch-evidence-body {
  min-width: 0;
  flex: 1;
}
.orch-evidence-label {
  font-weight: 650;
  color: var(--orch-ink);
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.orch-evidence-value {
  font-family: var(--orch-mono);
  font-size: 9.5px;
  color: var(--orch-ink-3);
  overflow-wrap: anywhere;
}
.orch-evidence-pass {
  color: var(--orch-success);
}
.orch-evidence-fail {
  color: var(--orch-danger);
}
.orch-artifact-empty {
  font-size: 11.5px;
  color: var(--orch-ink-3);
  border: 1px dashed var(--orch-line-strong);
  border-radius: 8px;
  padding: 9px;
  text-align: center;
}
.orch-toggle-link {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font: inherit;
  font-size: 10.5px;
  font-weight: 650;
  color: var(--orch-accent-strong);
  background: transparent;
  border: 0;
  padding: 1px 0;
  cursor: pointer;
}
.orch-toggle-link:hover {
  text-decoration: underline;
}

/* Review block */
.orch-review {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.orch-review-head {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.orch-review-meta {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  font-size: 10px;
  color: var(--orch-ink-3);
}
.orch-review-summary {
  font-size: 12px;
  line-height: 1.52;
  color: var(--orch-ink-2);
  overflow-wrap: anywhere;
}
.orch-review-empty {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 9px;
  border: 1px dashed var(--orch-line-strong);
  border-radius: 9px;
  background: var(--orch-surface-2);
}
.orch-review-empty strong {
  font-size: 11.5px;
  color: var(--orch-ink-2);
}
.orch-review-empty span {
  font-size: 10.5px;
  color: var(--orch-ink-3);
  line-height: 1.4;
}
.orch-subhead {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 9.5px;
  font-weight: 750;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--orch-ink-3);
  margin-top: 2px;
}
.orch-count-pill {
  font-size: 9px;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  padding: 1px 5px;
  border-radius: 999px;
  background: var(--orch-surface-3);
  color: var(--orch-ink-2);
}

/* Review history */
.orch-history {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.orch-history-item {
  border: 1px solid var(--orch-line);
  border-radius: 8px;
  background: var(--orch-surface-2);
  overflow: hidden;
}
.orch-history-item > summary {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  padding: 6px 7px;
  cursor: pointer;
  list-style: none;
  font-size: 10.5px;
  color: var(--orch-ink-2);
}
.orch-history-item > summary::-webkit-details-marker {
  display: none;
}
.orch-history-item > summary:hover {
  background: var(--orch-surface-3);
}
.orch-history-item > summary .orch-history-summary-text {
  flex: 1 1 100px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--orch-ink-3);
}
.orch-history-body {
  padding: 4px 7px 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  border-top: 1px dashed var(--orch-line);
}
.orch-history-show {
  align-self: flex-start;
}
.orch-review-inprogress {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--orch-accent-strong);
  background: var(--orch-accent-soft);
  border: 1px solid var(--orch-accent-border);
  border-radius: 8px;
  padding: 6px 8px;
}

/* Timeline */
.orch-timeline {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0;
}
.orch-event {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 4px 0 4px 2px;
  font-size: 10.5px;
  line-height: 1.4;
}
.orch-event::before {
  content: "";
  position: absolute;
  left: 5px;
  top: 14px;
  bottom: -6px;
  width: 1px;
  background: var(--orch-line);
}
.orch-event:last-child::before {
  display: none;
}
.orch-event-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  margin-top: 4px;
  flex: none;
  background: var(--orch-ink-3);
  z-index: 1;
  box-shadow: 0 0 0 2px var(--orch-surface);
}
.orch-event[data-tone="info"] .orch-event-dot { background: var(--orch-info); }
.orch-event[data-tone="success"] .orch-event-dot { background: var(--orch-success); }
.orch-event[data-tone="warn"] .orch-event-dot { background: var(--orch-warn); }
.orch-event[data-tone="danger"] .orch-event-dot { background: var(--orch-danger); }
.orch-event-body {
  flex: 1;
  min-width: 0;
}
.orch-event-message {
  color: var(--orch-ink-2);
  overflow-wrap: anywhere;
}
.orch-event-meta {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  font-size: 9px;
  color: var(--orch-ink-3);
  margin-top: 1px;
}
.orch-event-type {
  font-family: var(--orch-mono);
  font-size: 8.5px;
  padding: 0 3px;
  border-radius: 3px;
  background: var(--orch-surface-3);
  color: var(--orch-ink-3);
}

/* ------------------------------------------------------------------------ */
/* Empty / boot / error                                                      */
/* ------------------------------------------------------------------------ */
.orch-empty {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 18px 6px;
  overflow-y: auto;
  min-height: 0;
}
.orch-empty-card {
  position: relative;
  overflow: hidden;
  width: min(800px, 100%);
  border-radius: 20px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
  box-shadow: var(--orch-panel-shadow);
  padding: 26px 28px 22px;
}
.orch-empty-card::before {
  content: "";
  position: absolute;
  inset: -40% -20% auto -20%;
  height: 240px;
  background: radial-gradient(closest-side, var(--orch-accent-soft), transparent);
  pointer-events: none;
}
.orch-empty-head {
  position: relative;
  display: flex;
  align-items: center;
  gap: 13px;
}
.orch-empty-head .orch-brand-mark {
  filter: drop-shadow(0 10px 22px rgba(79, 70, 229, 0.35));
}
.orch-empty-title {
  margin: 0;
  font-size: 24px;
  font-weight: 780;
  letter-spacing: -0.025em;
  line-height: 1.15;
  color: var(--orch-ink);
}
.orch-empty-kicker {
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--orch-ink-3);
  margin-bottom: 3px;
}
.orch-empty-copy {
  position: relative;
  margin: 14px 0 16px;
  max-width: 62ch;
  font-size: 13.5px;
  line-height: 1.55;
  color: var(--orch-ink-2);
}
.orch-empty-actions {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.orch-empty-actions .orch-btn {
  padding: 10px 14px;
  font-size: 12.5px;
  border-radius: 10px;
}
.orch-empty-hint {
  position: relative;
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 9px;
  font-size: 10.5px;
  color: var(--orch-ink-3);
}
.orch-empty-points {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px dashed var(--orch-line);
}
.orch-empty-point {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}
.orch-empty-point-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 9px;
  flex: none;
  color: var(--orch-accent-strong);
  background: var(--orch-accent-soft);
  border: 1px solid var(--orch-accent-border);
}
.orch-empty-point-title {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--orch-ink);
  line-height: 1.3;
}
.orch-empty-point-body {
  font-size: 10.5px;
  line-height: 1.42;
  color: var(--orch-ink-3);
  margin-top: 2px;
}
.orch-boot, .orch-fatal {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  text-align: center;
  padding: 24px;
}
.orch-boot-title {
  font-size: 13px;
  font-weight: 650;
  color: var(--orch-ink-2);
}
.orch-boot-sub {
  font-size: 11px;
  color: var(--orch-ink-3);
  max-width: 46ch;
  line-height: 1.5;
}
.orch-boot-bar {
  width: 160px;
  height: 3px;
  border-radius: 999px;
  background: var(--orch-surface-3);
  overflow: hidden;
  position: relative;
}
.orch-boot-bar::after {
  content: "";
  position: absolute;
  inset: 0;
  width: 40%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--orch-accent), var(--orch-cyan));
  animation: orch-indeterminate 1.2s ease-in-out infinite;
}
.orch-fatal-card {
  width: min(560px, 100%);
  border-radius: 16px;
  border: 1px solid var(--orch-danger-border);
  background: var(--orch-surface);
  box-shadow: var(--orch-panel-shadow);
  padding: 22px 22px 18px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
.orch-fatal-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  border-radius: 12px;
  color: var(--orch-danger);
  background: var(--orch-danger-bg);
  border: 1px solid var(--orch-danger-border);
}
.orch-fatal-title {
  font-size: 17px;
  font-weight: 750;
  letter-spacing: -0.01em;
  color: var(--orch-ink);
  margin: 0;
}
.orch-fatal-body {
  font-size: 12px;
  line-height: 1.5;
  color: var(--orch-ink-3);
  max-width: 50ch;
  margin: 0;
}
.orch-fatal-detail {
  font-family: var(--orch-mono);
  font-size: 10px;
  color: var(--orch-danger);
  background: var(--orch-danger-bg);
  border-radius: 7px;
  padding: 5px 7px;
  max-width: 100%;
  overflow-wrap: anywhere;
}

/* ------------------------------------------------------------------------ */
/* Panel views (Team / Skills / Settings)                                    */
/* ------------------------------------------------------------------------ */
.orch-panel-intro > div:first-child {
  flex: 1 1 480px;
  min-width: 0;
}
.orch-panel-intro {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 2px 0 0;
}
.orch-h1 {
  margin: 0;
  font-size: 20px;
  font-weight: 770;
  letter-spacing: -0.025em;
  line-height: 1.2;
  color: var(--orch-ink);
}
.orch-sub {
  margin: 3px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--orch-ink-3);
  max-width: 82ch;
}
.orch-panel-intro-actions {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}
.orch-card-panel {
  border-radius: 14px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
  box-shadow: var(--orch-card-shadow);
  overflow: hidden;
  min-width: 0;
}
.orch-card-panel-head {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  padding: 10px 12px;
  border-bottom: 1px solid var(--orch-line);
  background: linear-gradient(180deg, var(--orch-surface), var(--orch-surface-2));
  min-height: 44px;
}
.orch-card-panel-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  color: var(--orch-ink);
}
.orch-card-panel-title .orch-icon {
  color: var(--orch-ink-3);
}
.orch-card-panel-body {
  padding: 11px 12px 12px;
}
.orch-note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  font-size: 11px;
  line-height: 1.45;
  padding: 7px 9px;
  border-radius: 9px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
  color: var(--orch-ink-2);
}
.orch-note .orch-icon {
  margin-top: 1px;
  flex: none;
  color: var(--orch-ink-3);
}
.orch-note strong {
  font-weight: 700;
  color: var(--orch-ink);
}
.orch-note[data-tone="warn"] {
  border-color: var(--orch-warn-border);
  background: var(--orch-warn-bg);
  color: var(--orch-warn);
}
.orch-note[data-tone="warn"] .orch-icon,
.orch-note[data-tone="warn"] strong {
  color: var(--orch-warn);
}
.orch-note[data-tone="danger"] {
  border-color: var(--orch-danger-border);
  background: var(--orch-danger-bg);
  color: var(--orch-danger);
}
.orch-note[data-tone="danger"] .orch-icon,
.orch-note[data-tone="danger"] strong {
  color: var(--orch-danger);
}
.orch-note[data-tone="info"] {
  border-color: var(--orch-info-border);
  background: var(--orch-info-bg);
  color: var(--orch-info);
}
.orch-note[data-tone="info"] .orch-icon,
.orch-note[data-tone="info"] strong {
  color: var(--orch-info);
}
.orch-note[data-tone="success"] {
  border-color: var(--orch-success-border);
  background: var(--orch-success-bg);
  color: var(--orch-success);
}
.orch-note[data-tone="success"] .orch-icon,
.orch-note[data-tone="success"] strong {
  color: var(--orch-success);
}

/* Form primitives */
.orch-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.orch-label {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--orch-ink-2);
  letter-spacing: 0.01em;
}
.orch-label .orch-optional {
  font-weight: 500;
  color: var(--orch-ink-3);
  font-size: 9.5px;
}
.orch-input,
.orch-select,
.orch-textarea {
  width: 100%;
  font: inherit;
  font-size: 12px;
  line-height: 1.4;
  color: var(--orch-ink);
  background: var(--orch-input-bg);
  border: 1px solid var(--orch-line-strong);
  border-radius: 8px;
  padding: 7px 9px;
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.orch-input::placeholder,
.orch-textarea::placeholder {
  color: var(--orch-ink-3);
  opacity: 0.78;
}
.orch-input:hover,
.orch-textarea:hover {
  border-color: color-mix(in srgb, var(--orch-ink-3) 60%, transparent);
}
.orch-input:focus-visible,
.orch-select:focus-visible,
.orch-textarea:focus-visible {
  outline: none;
  border-color: var(--orch-accent);
  box-shadow: 0 0 0 3px var(--orch-accent-soft);
}
.orch-input[aria-invalid="true"],
.orch-textarea[aria-invalid="true"] {
  border-color: var(--orch-danger);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--orch-danger) 14%, transparent);
}
.orch-input:disabled,
.orch-select:disabled,
.orch-textarea:disabled {
  opacity: 0.68;
  cursor: not-allowed;
  background: var(--orch-surface-2);
}
.orch-textarea {
  resize: vertical;
  min-height: 80px;
}
.orch-textarea.orch-code-input {
  font-family: var(--orch-mono);
  font-size: 11px;
  line-height: 1.55;
  min-height: 300px;
  tab-size: 2;
}
.orch-textarea.orch-textarea-sm {
  min-height: 64px;
}
.orch-select {
  appearance: none;
  -webkit-appearance: none;
  background-image: linear-gradient(45deg, transparent 50%, var(--orch-ink-3) 50%), linear-gradient(135deg, var(--orch-ink-3) 50%, transparent 50%);
  background-position: calc(100% - 14px) calc(50% - 1px), calc(100% - 9px) calc(50% - 1px);
  background-size: 5px 5px, 5px 5px;
  background-repeat: no-repeat;
  padding-right: 28px;
  cursor: pointer;
}
.orch-hint {
  font-size: 10px;
  line-height: 1.42;
  color: var(--orch-ink-3);
}
.orch-error-text {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  font-size: 10.5px;
  line-height: 1.4;
  color: var(--orch-danger);
}
.orch-error-text .orch-icon {
  margin-top: 1px;
  flex: none;
}
.orch-form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 9px;
  align-items: start;
}
.orch-form-grid-4 {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 9px;
  align-items: start;
}
.orch-form-grid-tight {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.orch-form-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px;
  align-items: start;
}
.orch-span-2 {
  grid-column: 1 / -1;
}
.orch-seg {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 9px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
  flex-wrap: wrap;
}
.orch-seg-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font: inherit;
  font-size: 11px;
  font-weight: 650;
  color: var(--orch-ink-2);
  background: transparent;
  border: 1px solid transparent;
  border-radius: 7px;
  padding: 5px 9px;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
}
.orch-seg-btn:hover {
  color: var(--orch-ink);
}
.orch-seg-btn[aria-pressed="true"],
.orch-seg-btn[aria-checked="true"] {
  background: var(--orch-surface);
  color: var(--orch-ink);
  border-color: var(--orch-line);
  box-shadow: var(--orch-tab-shadow);
}
.orch-seg-btn:focus-visible {
  outline: 2px solid var(--orch-focus);
  outline-offset: 1px;
}
.orch-switch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 600;
  color: var(--orch-ink-2);
  cursor: pointer;
  user-select: none;
  white-space: nowrap;
}
.orch-switch input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
  pointer-events: none;
}
.orch-switch-track {
  position: relative;
  width: 28px;
  height: 16px;
  border-radius: 999px;
  background: var(--orch-surface-3);
  border: 1px solid var(--orch-line-strong);
  transition: background 0.16s ease, border-color 0.16s ease;
  flex: none;
}
.orch-switch-thumb {
  position: absolute;
  top: 1px;
  left: 1px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--orch-surface);
  border: 1px solid var(--orch-line-strong);
  box-shadow: 0 1px 2px rgba(16, 24, 40, 0.2);
  transition: transform 0.16s ease, background 0.16s ease;
}
.orch-switch input:checked + .orch-switch-track {
  background: var(--orch-accent);
  border-color: var(--orch-accent);
}
.orch-switch input:checked + .orch-switch-track .orch-switch-thumb {
  transform: translateX(12px);
  background: var(--orch-btn-ink);
  border-color: transparent;
}
.orch-switch input:focus-visible + .orch-switch-track {
  outline: 2px solid var(--orch-focus);
  outline-offset: 2px;
}
.orch-switch input:disabled + .orch-switch-track {
  opacity: 0.55;
}

/* Team */
.orch-team {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.orch-role-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(400px, 1fr));
  gap: 12px;
  align-items: start;
}
.orch-role-card {
  position: relative;
  border-radius: 14px;
  border: 1px solid var(--orch-line);
  background: var(--orch-card-bg);
  box-shadow: var(--orch-card-shadow);
  padding: 14px 14px 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 9px;
  overflow: hidden;
  min-width: 0;
}
.orch-role-card::before {
  content: "";
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 4px;
  background: var(--orch-role-accent, var(--orch-accent));
  opacity: 0.9;
}
.orch-role-card[data-disabled="true"] {
  opacity: 0.76;
}
.orch-role-head {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}
.orch-role-id {
  font-family: var(--orch-mono);
  font-size: 9.5px;
  color: var(--orch-ink-3);
  background: var(--orch-surface-3);
  border-radius: 4px;
  padding: 1px 5px;
}
.orch-role-head-spacer {
  flex: 1 1 auto;
}
.orch-role-toggles {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.orch-skill-picker {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 5px;
  border-radius: 9px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
  max-height: 126px;
  overflow-y: auto;
}
.orch-pick {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font: inherit;
  font-size: 10px;
  font-weight: 600;
  line-height: 1.2;
  padding: 4px 6px;
  border-radius: 6px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
  color: var(--orch-ink-2);
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
  text-align: left;
}
.orch-pick:hover {
  border-color: var(--orch-accent-border);
  color: var(--orch-ink);
}
.orch-pick[aria-pressed="true"] {
  background: var(--orch-accent-soft);
  border-color: var(--orch-accent);
  color: var(--orch-accent-strong);
  font-weight: 700;
}
.orch-pick[aria-pressed="true"]::before {
  content: "✓";
  font-size: 9px;
  line-height: 1;
}
.orch-pick:disabled {
  opacity: 0.55;
  cursor: not-allowed;
  text-decoration: line-through;
}
.orch-pick .orch-pick-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  flex: none;
  background: var(--orch-ink-3);
}
.orch-pick[data-trust="curated"] .orch-pick-dot { background: var(--orch-success); }
.orch-pick[data-trust="community"] .orch-pick-dot { background: var(--orch-info); }
.orch-pick[data-trust="unverified"] .orch-pick-dot { background: var(--orch-warn); }
.orch-pick[data-trust="quarantined"] .orch-pick-dot { background: var(--orch-danger); }
.orch-pick[aria-pressed="true"] .orch-pick-dot {
  background: var(--orch-accent);
}
.orch-role-foot {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding-top: 8px;
  border-top: 1px dashed var(--orch-line);
  min-height: 38px;
}
.orch-role-foot-spacer {
  flex: 1 1 auto;
}
.orch-dirty {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  font-weight: 650;
  color: var(--orch-warn);
  white-space: nowrap;
}
.orch-dirty::before {
  content: "";
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--orch-warn);
}
.orch-saved {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  font-weight: 650;
  color: var(--orch-success);
  white-space: nowrap;
}
.orch-accent-swatches {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.orch-swatch {
  width: 20px;
  height: 20px;
  border-radius: 7px;
  border: 2px solid transparent;
  padding: 0;
  cursor: pointer;
  background: var(--swatch, #64748b);
  box-shadow: inset 0 0 0 2px var(--orch-surface);
  transition: transform 0.12s ease;
}
.orch-swatch:hover {
  transform: scale(1.08);
}
.orch-swatch[aria-pressed="true"] {
  border-color: var(--orch-ink);
  box-shadow: inset 0 0 0 2px var(--orch-surface), 0 0 0 2px var(--orch-accent-soft);
}
.orch-role-conflict {
  margin-top: 0;
}
.orch-prompt-field .orch-textarea {
  font-size: 11px;
  line-height: 1.5;
  min-height: 96px;
}

/* Skills */
.orch-skills-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.orch-import-form {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 420px;
  min-width: 240px;
  flex-wrap: wrap;
}
.orch-import-form .orch-input {
  flex: 1 1 220px;
  min-width: 160px;
}
.orch-import-form .orch-input.orch-import-tags {
  flex: 0 1 130px;
  min-width: 100px;
}
.orch-skills-layout {
  display: grid;
  grid-template-columns: minmax(260px, 340px) minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}
.orch-skill-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px;
  max-height: min(64vh, 620px);
  overflow-y: auto;
}
.orch-skill-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  text-align: left;
  font: inherit;
  padding: 7px 8px;
  border-radius: 9px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--orch-ink);
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease;
}
.orch-skill-item:hover {
  background: var(--orch-surface-2);
}
.orch-skill-item[aria-current="true"] {
  background: var(--orch-accent-soft);
  border-color: var(--orch-accent-border);
}
.orch-skill-item:focus-visible {
  outline: 2px solid var(--orch-focus);
  outline-offset: -1px;
}
.orch-skill-item-top {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  min-width: 0;
}
.orch-skill-name {
  font-size: 12px;
  font-weight: 680;
  color: var(--orch-ink);
  overflow-wrap: anywhere;
}
.orch-skill-version {
  font-family: var(--orch-mono);
  font-size: 8.5px;
  color: var(--orch-ink-3);
}
.orch-skill-desc {
  font-size: 10.5px;
  line-height: 1.38;
  color: var(--orch-ink-3);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.orch-skill-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  margin-top: 1px;
}
.orch-tag {
  font-size: 9px;
  line-height: 1.2;
  color: var(--orch-ink-3);
  background: var(--orch-surface-3);
  border: 1px solid var(--orch-line);
  padding: 1px 4px;
  border-radius: 4px;
  white-space: nowrap;
}
.orch-skill-list-empty {
  padding: 22px 12px;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: var(--orch-ink-3);
  font-size: 11.5px;
}
.orch-skill-list-count {
  padding: 0 9px 8px;
  font-size: 9.5px;
  color: var(--orch-ink-3);
  letter-spacing: 0.03em;
}
.orch-search-field {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1 1 auto;
  min-width: 150px;
}
.orch-search-field .orch-icon {
  position: absolute;
  left: 9px;
  color: var(--orch-ink-3);
  pointer-events: none;
}
.orch-search-field .orch-input {
  padding-left: 29px;
}
.orch-filter-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 7px 10px 8px;
  border-bottom: 1px solid var(--orch-line);
}
.orch-filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font: inherit;
  font-size: 10px;
  font-weight: 650;
  color: var(--orch-ink-2);
  background: var(--orch-surface);
  border: 1px solid var(--orch-line);
  border-radius: 999px;
  padding: 3px 7px;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}
.orch-filter-chip:hover {
  border-color: var(--orch-line-strong);
  color: var(--orch-ink);
}
.orch-filter-chip[aria-pressed="true"] {
  background: var(--orch-accent-soft);
  border-color: var(--orch-accent-border);
  color: var(--orch-accent-strong);
}
.orch-filter-chip-count {
  font-size: 8.5px;
  font-variant-numeric: tabular-nums;
  opacity: 0.7;
}
.orch-editor-card {
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.orch-editor-empty {
  padding: 42px 18px;
  text-align: center;
  color: var(--orch-ink-3);
  font-size: 12px;
}
.orch-editor-body {
  padding: 12px 13px;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.orch-editor-foot {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  padding: 9px 13px;
  border-top: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
  border-radius: 0 0 14px 14px;
  min-height: 48px;
}
.orch-editor-foot-spacer {
  flex: 1 1 auto;
}
.orch-meta-chips {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.orch-role-picker {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.orch-quarantine-banner {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 10px;
  border-radius: 10px;
  border: 1px solid var(--orch-danger-border);
  background: var(--orch-danger-bg);
  color: var(--orch-danger);
  font-size: 11px;
  line-height: 1.45;
}
.orch-quarantine-banner .orch-icon {
  margin-top: 1px;
  flex: none;
}
.orch-quarantine-banner strong {
  display: block;
  font-weight: 750;
  font-size: 11.5px;
  margin-bottom: 1px;
}
.orch-import-result {
  margin: 0 0 2px;
}

/* Settings */
.orch-settings {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.orch-settings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  align-items: start;
}
.orch-settings-card {
  border-radius: 14px;
  border: 1px solid var(--orch-line);
  background: var(--orch-card-bg);
  box-shadow: var(--orch-card-shadow);
  overflow: hidden;
  min-width: 0;
}
.orch-settings-card[data-span="2"] {
  grid-column: 1 / -1;
}
.orch-settings-head {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 13px 15px 11px;
  border-bottom: 1px solid var(--orch-line);
  background: linear-gradient(180deg, var(--orch-surface), var(--orch-surface-2));
}
.orch-settings-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 9px;
  flex: none;
  color: var(--orch-accent-strong);
  background: var(--orch-accent-soft);
  border: 1px solid var(--orch-accent-border);
}
.orch-settings-head-text {
  min-width: 0;
  flex: 1;
}
.orch-settings-title {
  margin: 0;
  font-size: 13px;
  font-weight: 720;
  letter-spacing: -0.01em;
  color: var(--orch-ink);
  line-height: 1.3;
}
.orch-settings-desc {
  margin: 2px 0 0;
  font-size: 10.5px;
  line-height: 1.45;
  color: var(--orch-ink-3);
  max-width: 90ch;
}
.orch-settings-body {
  padding: 13px 15px 15px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.orch-settings-body .orch-form-grid {
  gap: 10px;
}
.orch-jev-actions {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  padding-top: 9px;
  border-top: 1px dashed var(--orch-line);
}
.orch-jev-result {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 9px 10px;
  border-radius: 10px;
  border: 1px solid var(--orch-success-border);
  background: var(--orch-success-bg);
  font-size: 11px;
  line-height: 1.45;
}
.orch-jev-result[data-ok="false"] {
  border-color: var(--orch-warn-border);
  background: var(--orch-warn-bg);
}
.orch-jev-result-head {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-weight: 700;
  color: var(--orch-success);
}
.orch-jev-result[data-ok="false"] .orch-jev-result-head {
  color: var(--orch-warn);
}
.orch-jev-result-head .orch-jev-result-title {
  font-size: 11.5px;
}
.orch-jev-result-meta {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  font-size: 10px;
  color: var(--orch-ink-2);
}
.orch-jev-result-meta code {
  font-family: var(--orch-mono);
  font-size: 9.5px;
  color: var(--orch-ink-3);
  overflow-wrap: anywhere;
}
.orch-jev-result-detail {
  font-size: 10.5px;
  color: var(--orch-ink-2);
  overflow-wrap: anywhere;
}
.orch-jev-current {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  font-size: 10px;
  color: var(--orch-ink-3);
}
.orch-savebar {
  position: sticky;
  bottom: 0;
  z-index: 6;
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  padding: 8px 11px;
  margin-top: 2px;
  border-radius: 12px;
  border: 1px solid var(--orch-line);
  background: color-mix(in srgb, var(--orch-surface) 88%, transparent);
  backdrop-filter: blur(14px) saturate(1.2);
  -webkit-backdrop-filter: blur(14px) saturate(1.2);
  box-shadow: var(--orch-card-shadow);
}
.orch-savebar-spacer {
  flex: 1 1 auto;
}

/* ------------------------------------------------------------------------ */
/* New run modal                                                             */
/* ------------------------------------------------------------------------ */
.orch-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: var(--orch-backdrop);
  backdrop-filter: blur(5px);
  -webkit-backdrop-filter: blur(5px);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 7vh 14px 24px;
  overflow-y: auto;
  animation: orch-fade-in 0.16s ease both;
}
.orch-modal {
  width: min(640px, 100%);
  border-radius: 18px;
  border: 1px solid var(--orch-line-strong);
  background: var(--orch-surface);
  box-shadow: 0 40px 100px -30px rgba(0, 0, 0, 0.5), var(--orch-panel-shadow);
  overflow: hidden;
  animation: orch-modal-in 0.22s cubic-bezier(0.2, 0.7, 0.2, 1) both;
  color: var(--orch-ink);
}
.orch-modal-head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 16px 18px 13px;
  border-bottom: 1px solid var(--orch-line);
  background:
    radial-gradient(380px 130px at 0% 0%, var(--orch-accent-soft), transparent 72%),
    linear-gradient(180deg, var(--orch-surface), var(--orch-surface-2));
}
.orch-modal-head-text {
  min-width: 0;
  flex: 1;
}
.orch-modal-title {
  margin: 0;
  font-size: 17px;
  font-weight: 760;
  letter-spacing: -0.02em;
  line-height: 1.25;
  color: var(--orch-ink);
}
.orch-modal-sub {
  margin: 3px 0 0;
  font-size: 11.5px;
  line-height: 1.45;
  color: var(--orch-ink-3);
  max-width: 62ch;
}
.orch-modal-body {
  padding: 14px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.orch-modal-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 12px 18px 14px;
  border-top: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
}
.orch-modal-foot-spacer {
  flex: 1 1 auto;
}
.orch-modal-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 11px;
  line-height: 1.45;
  color: var(--orch-danger);
  background: var(--orch-danger-bg);
  border: 1px solid var(--orch-danger-border);
  border-radius: 9px;
  padding: 7px 9px;
}
.orch-modal-error .orch-icon {
  margin-top: 1px;
  flex: none;
}
.orch-mode-cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}
.orch-mode-card {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  text-align: left;
  font: inherit;
  padding: 8px 9px;
  border-radius: 10px;
  border: 1px solid var(--orch-line-strong);
  background: var(--orch-surface);
  color: var(--orch-ink);
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
}
.orch-mode-card:hover {
  border-color: var(--orch-accent-border);
  background: var(--orch-surface-2);
}
.orch-mode-card[aria-pressed="true"] {
  border-color: var(--orch-accent);
  background: var(--orch-accent-soft);
  box-shadow: 0 0 0 2px var(--orch-accent-soft);
}
.orch-mode-card-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  flex: none;
  background: var(--orch-surface-3);
  color: var(--orch-ink-2);
}
.orch-mode-card[aria-pressed="true"] .orch-mode-card-icon {
  background: var(--orch-accent);
  color: var(--orch-btn-ink);
}
.orch-mode-card-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.orch-mode-card-title {
  font-size: 11.5px;
  font-weight: 700;
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.orch-mode-card-desc {
  font-size: 10px;
  line-height: 1.38;
  color: var(--orch-ink-3);
}
.orch-request-tools {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
}
.orch-char-count {
  font-size: 9.5px;
  color: var(--orch-ink-3);
  font-variant-numeric: tabular-nums;
  margin-left: auto;
}

/* Toasts */
.orch-toasts {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 130;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 7px;
  pointer-events: none;
  max-width: min(440px, calc(100vw - 24px));
}
.orch-toast {
  pointer-events: auto;
  display: flex;
  align-items: flex-start;
  gap: 7px;
  max-width: 100%;
  padding: 8px 8px 8px 10px;
  border-radius: 11px;
  border: 1px solid var(--orch-line-strong);
  border-left: 3px solid var(--orch-accent);
  background: var(--orch-surface);
  box-shadow: var(--orch-toast-shadow);
  color: var(--orch-ink);
  font-size: 11.5px;
  line-height: 1.42;
  animation: orch-toast-in 0.22s cubic-bezier(0.2, 0.7, 0.2, 1) both;
}
.orch-toast[data-kind="success"] {
  border-left-color: var(--orch-success);
}
.orch-toast[data-kind="error"] {
  border-left-color: var(--orch-danger);
}
.orch-toast-icon {
  display: inline-flex;
  margin-top: 1px;
  flex: none;
}
.orch-toast[data-kind="success"] .orch-toast-icon { color: var(--orch-success); }
.orch-toast[data-kind="error"] .orch-toast-icon { color: var(--orch-danger); }
.orch-toast[data-kind="info"] .orch-toast-icon { color: var(--orch-accent); }
.orch-toast-text {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.orch-toast-close {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--orch-ink-3);
  cursor: pointer;
  padding: 0;
}
.orch-toast-close:hover {
  background: var(--orch-surface-3);
  color: var(--orch-ink);
}

/* ------------------------------------------------------------------------ */
/* Responsive                                                                */
/* ------------------------------------------------------------------------ */
@media (max-width: 1180px) {
  .orch-role-grid {
    grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  }
  .orch-skills-layout {
    grid-template-columns: minmax(240px, 300px) minmax(0, 1fr);
  }
  .orch-inspector-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 90;
    border: 0;
    padding: 0;
    margin: 0;
    background: var(--orch-backdrop);
    backdrop-filter: blur(3px);
    -webkit-backdrop-filter: blur(3px);
    cursor: pointer;
    animation: orch-fade-in 0.18s ease both;
  }
  .orch-inspector {
    position: fixed;
    top: 10px;
    right: 10px;
    bottom: 10px;
    left: auto;
    width: min(500px, calc(100vw - 20px));
    z-index: 95;
    border-radius: 16px;
  }
}
@media (max-width: 900px) {
  .orch-header {
    padding: 9px 10px 0;
  }
  .orch-main {
    padding: 8px 10px 12px;
  }
  .orch-topbar {
    padding: 8px 9px;
    gap: 8px;
  }
  .orch-run-picker {
    margin-left: 0;
    order: 3;
    flex: 1 1 100%;
    max-width: none;
  }
  .orch-topbar-actions {
    margin-left: auto;
  }
  .orch-subtitle {
    display: none;
  }
  .orch-request-meta {
    display: none;
  }
  .orch-settings-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .orch-role-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .orch-skills-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .orch-skill-list {
    max-height: 280px;
  }
  .orch-empty-points {
    grid-template-columns: minmax(0, 1fr);
    gap: 9px;
  }
  .orch-banner-side {
    max-width: none;
    flex-basis: 100%;
  }
  .orch-panel-intro {
    align-items: flex-start;
  }
  .orch-form-grid-tight {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .orch-form-grid-2 {
    grid-template-columns: minmax(0, 1fr);
  }
  .orch-form-grid-4 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 640px) {
  .orch-root {
    min-height: 560px;
  }
  .orch-header {
    padding: 7px 7px 0;
  }
  .orch-main {
    padding: 7px 7px 10px;
  }
  .orch-brand-mark {
    width: 32px;
    height: 32px;
  }
  .orch-title {
    font-size: 17px;
  }
  .orch-tabbar {
    gap: 6px;
  }
  .orch-tab {
    padding: 6px 8px;
    font-size: 11px;
  }
  .orch-request-line {
    display: none;
  }
  .orch-tabs {
    width: 100%;
    overflow-x: auto;
  }
  .orch-form-grid-tight {
    grid-template-columns: minmax(0, 1fr);
  }
  .orch-tab {
    flex: 1 0 auto;
    justify-content: center;
  }
  .orch-preview-badge {
    display: none;
  }
  .orch-topbar-actions {
    gap: 5px;
  }
  .orch-jev {
    padding: 5px 7px;
    font-size: 10px;
  }
  .orch-conn {
    padding: 5px 7px;
    font-size: 10px;
  }
  .orch-inspector {
    top: 0;
    right: 0;
    bottom: 0;
    left: 0;
    width: 100%;
    max-width: none;
    border-radius: 0;
    border-left: 0;
    border-right: 0;
    border-bottom: 0;
  }
  .orch-empty-card {
    padding: 20px 16px 18px;
  }
  .orch-empty-title {
    font-size: 20px;
  }
  .orch-modal-backdrop {
    padding: 3vh 8px 14px;
  }
  .orch-mode-cards {
    grid-template-columns: minmax(0, 1fr);
  }
  .orch-form-grid-4 {
    grid-template-columns: minmax(0, 1fr);
  }
  .orch-role-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .orch-toasts {
    left: 10px;
    right: 10px;
    align-items: stretch;
  }
  .orch-toast {
    max-width: none;
  }
  .orch-banner-request {
    font-size: 15px;
  }
}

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

/* ------------------------------------------------------------------------ */
/* Reduced motion                                                            */
/* ------------------------------------------------------------------------ */
.orch-chat-existing {
  width: 100%;
  margin-top: 4px;
  padding: 9px 11px;
  border-radius: 11px;
  border: 1px solid var(--orch-line);
  background: var(--orch-card-bg);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  text-align: left;
}
.orch-chat-existing-text { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: var(--orch-ink-2); min-width: 0; }
.orch-chat-existing-text .orch-icon { color: var(--orch-accent); flex: none; }
.orch-chat-existing-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

@media (prefers-reduced-motion: reduce) {
  .orch-root *,
  .orch-root *::before,
  .orch-root *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
    scroll-behavior: auto !important;
  }
}

/* ------------------------------------------------------------------------ */
/* Keyframes                                                                 */
/* ------------------------------------------------------------------------ */
@keyframes orch-card-in {
  from { opacity: 0; transform: translateY(5px) scale(0.992); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes orch-drawer-in {
  from { opacity: 0; transform: translateX(18px); }
  to { opacity: 1; transform: translateX(0); }
}
@keyframes orch-modal-in {
  from { opacity: 0; transform: translateY(10px) scale(0.985); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes orch-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes orch-toast-in {
  from { opacity: 0; transform: translateY(8px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes orch-spin {
  to { transform: rotate(360deg); }
}
@keyframes orch-breathe {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.45; }
}
@keyframes orch-shimmer {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(100%); }
}
@keyframes orch-indeterminate {
  0% { transform: translateX(-120%); }
  100% { transform: translateX(320%); }
}

/* Skill Scout */
.orch-scout-card {
  margin-top: 14px;
  border: 1px solid var(--orch-line);
  background: var(--orch-card-bg);
  border-radius: 14px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  box-shadow: var(--orch-card-shadow);
}
.orch-scout-head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.orch-scout-icon {
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--orch-accent-soft);
  color: var(--orch-accent);
  border: 1px solid var(--orch-accent-border);
}
.orch-scout-head-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.orch-scout-title {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
  font-weight: 650;
  color: var(--orch-ink);
}
.orch-scout-form {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.orch-scout-form .orch-input {
  flex: 1 1 300px;
  min-width: 200px;
}
.orch-scout-form .orch-select {
  flex: 0 1 190px;
  width: auto;
  min-width: 150px;
}
.orch-scout-result { display: flex; flex-direction: column; gap: 8px; }
.orch-scout-list { display: flex; flex-direction: column; gap: 8px; }
.orch-scout-item {
  border: 1px solid var(--orch-line);
  background: var(--orch-surface);
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.orch-scout-item[data-status="rejected"] { border-color: var(--orch-danger-border); background: var(--orch-danger-bg); }
.orch-scout-item-top {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.orch-scout-item-name { font-size: 12.5px; font-weight: 650; color: var(--orch-ink); }
.orch-scout-score {
  margin-left: auto;
  font-size: 11px;
  font-weight: 700;
  color: var(--orch-ink-2);
  font-variant-numeric: tabular-nums;
}
.orch-scout-item-desc { font-size: 12px; color: var(--orch-ink-2); line-height: 1.45; }
.orch-scout-item-why { font-size: 11.5px; color: var(--orch-ink-3); line-height: 1.45; }
.orch-scout-item-foot {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 3px;
}
.orch-scout-link { font-size: 11.5px; color: var(--orch-link); text-decoration: none; font-weight: 600; }
.orch-scout-link:hover { text-decoration: underline; }
.orch-scout-stars { font-size: 11px; color: var(--orch-ink-3); }
.orch-scout-risk { font-size: 11px; color: var(--orch-danger); font-weight: 600; }

/* Final artifact viewer */
.orch-artifact-modal {
  width: min(1220px, 100%);
  max-height: 90vh;
  display: flex;
  flex-direction: column;
}
.orch-artifact-body {
  display: grid;
  grid-template-columns: minmax(0, 1.75fr) minmax(300px, 1fr);
  min-height: 0;
  flex: 1;
  overflow: hidden;
}
.orch-artifact-main {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  overflow-y: auto;
  max-height: calc(90vh - 76px);
}
.orch-artifact-side {
  border-left: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  overflow-y: auto;
  max-height: calc(90vh - 76px);
}
.orch-artifact-toolbar {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}
.orch-artifact-filepath {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10.5px;
  color: var(--orch-ink-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 40ch;
}
.orch-artifact-anchor {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid var(--orch-accent-border);
  background: var(--orch-accent-soft);
}
.orch-artifact-anchor > .orch-icon { color: var(--orch-accent); flex: none; margin-top: 2px; }
.orch-artifact-anchor-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 11.5px;
  color: var(--orch-ink-2);
}
.orch-artifact-anchor-text strong { color: var(--orch-ink); font-size: 11.5px; }
.orch-artifact-anchor-file { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10.5px; color: var(--orch-ink-3); }
.orch-artifact-quote {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  line-height: 1.45;
  color: var(--orch-ink-2);
  border-left: 2px solid var(--orch-accent);
  padding: 2px 0 2px 8px;
  overflow-wrap: anywhere;
}
.orch-artifact-state {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 24px;
  color: var(--orch-ink-3);
  font-size: 12px;
}
.orch-art-reader {
  border: 1px solid var(--orch-line);
  border-radius: 11px;
  background: var(--orch-code-bg);
  overflow: auto;
  min-height: 220px;
  max-height: 42vh;
  padding: 8px 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--orch-ink);
  outline: none;
}
.orch-art-reader:focus-visible { outline: 2px solid var(--orch-focus); outline-offset: -2px; }
.orch-art-reader ::selection { background: var(--orch-accent-soft); }
.orch-art-line { display: flex; align-items: flex-start; gap: 8px; padding: 0 10px 0 4px; }
.orch-art-line:hover { background: var(--orch-surface-2); }
.orch-art-ln {
  flex: none;
  width: 34px;
  min-height: 18px;
  padding: 0 3px 0 0;
  border: 0;
  background: transparent;
  color: var(--orch-ink-3);
  font: inherit;
  font-size: 10px;
  text-align: right;
  cursor: pointer;
  user-select: none;
  border-radius: 4px;
}
.orch-art-ln:hover { color: var(--orch-accent); background: var(--orch-accent-soft); }
.orch-art-text { flex: 1; min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.orch-artifact-compose {
  border: 1px solid var(--orch-line);
  border-radius: 11px;
  background: var(--orch-surface);
  padding: 9px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.orch-artifact-comment-input { min-height: 52px; font-size: 12px; }
.orch-artifact-compose-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.orch-artifact-compose-row .orch-hint { flex: 1; min-width: 160px; }
.orch-artifact-pending { display: flex; flex-direction: column; gap: 7px; }
.orch-artifact-section-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--orch-ink-3);
}
.orch-artifact-pending-item {
  border: 1px solid var(--orch-line);
  border-radius: 10px;
  background: var(--orch-surface);
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.orch-artifact-pending-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.orch-artifact-pending-text { font-size: 12px; line-height: 1.5; color: var(--orch-ink); white-space: pre-wrap; }
.orch-artifact-section { display: flex; flex-direction: column; gap: 7px; }
.orch-artifact-summary { font-size: 12px; line-height: 1.5; color: var(--orch-ink-2); white-space: pre-wrap; }
.orch-artifact-files { display: flex; flex-direction: column; gap: 4px; }
.orch-artifact-file {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  text-align: left;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--orch-ink-2);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  padding: 4px 6px;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.orch-artifact-file:hover { background: var(--orch-surface-3); color: var(--orch-ink); }
.orch-artifact-file[aria-current="true"] { border-color: var(--orch-accent-border); background: var(--orch-accent-soft); color: var(--orch-ink); }
.orch-artifact-open-row { display: flex; gap: 6px; flex-wrap: wrap; }
.orch-artifact-revisions { display: flex; flex-direction: column; gap: 7px; }
.orch-artifact-revision {
  border: 1px solid var(--orch-line);
  border-radius: 10px;
  background: var(--orch-surface);
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.orch-artifact-revision-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.orch-artifact-revision-id { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10.5px; color: var(--orch-ink-3); }
.orch-artifact-revision-meta { font-size: 11.5px; color: var(--orch-ink-2); }
.orch-artifact-revision-why { font-size: 11px; line-height: 1.45; color: var(--orch-ink-3); }
.orch-artifact-revision-comment {
  font-size: 11px;
  line-height: 1.45;
  color: var(--orch-ink-2);
  border-left: 2px solid var(--orch-line-strong);
  padding-left: 7px;
  overflow-wrap: anywhere;
}
.orch-artifact-send { border-top: 1px solid var(--orch-line); padding-top: 10px; }
.orch-artifact-send .orch-btn { align-self: flex-start; }

@media (max-width: 900px) {
  .orch-artifact-body { grid-template-columns: minmax(0, 1fr); overflow-y: auto; }
  .orch-artifact-main, .orch-artifact-side { max-height: none; overflow: visible; }
  .orch-artifact-side { border-left: 0; border-top: 1px solid var(--orch-line); }
  .orch-artifact-modal { max-height: 94vh; }
}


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
  justify-content: flex-end;
  gap: 8px;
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


/* Touch targets: desktop minimums; mobile 44px-ish */
.orch-tab { min-height: 36px; }
.orch-btn { min-height: 36px; }
.orch-btn-sm { min-height: 32px; }
.orch-seg-btn { min-height: 30px; }
.orch-icon-btn { width: 36px; height: 36px; }
.orch-chat-send { height: 40px; }
.orch-insp-close { width: 36px; height: 36px; }
.orch-art-ln { min-height: 22px; }
@media (max-width: 640px) {
  .orch-tab { min-height: 40px; }
  .orch-btn { min-height: 42px; }
  .orch-btn-sm { min-height: 38px; }
  .orch-icon-btn { width: 40px; height: 40px; }
  .orch-chat-send { height: 44px; }
  .orch-seg-btn { min-height: 38px; }
  .orch-insp-close { width: 40px; height: 40px; }
  .orch-art-ln { min-height: 26px; }
}
@media (max-width: 480px) {
  .orch-tabs { overflow: visible; gap: 2px; }
  .orch-tab { flex: 1 1 0; min-width: 0; padding: 8px 3px; font-size: 10.5px; gap: 3px; }
  .orch-tab .orch-icon { display: none; }
  .orch-tab-count { display: none; }
}

`
