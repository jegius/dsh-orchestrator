/**
 * Orchestrator canvas styles — Run banner.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const RUN_BANNER_CSS = `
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
`
