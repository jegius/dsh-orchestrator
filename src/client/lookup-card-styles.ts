/**
 * Orchestrator canvas styles — lookup_info trace card.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const LOOKUP_CARD_CSS = `
/* Lookup info (info-from-the-internet) trace card */
.orch-lookup-card { display: flex; flex-direction: column; gap: 6px; }
.orch-lookup-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
/* The untrusted-content badge carries a long localized sentence: unlike compact code chips it must wrap so the card never overflows narrow viewports (320px). */
.orch-lookup-head .orch-pill { white-space: normal; }
/* Status and guard-code chips are meaningful text (WCAG 1.4.3): the compact pill size gets a token foreground instead of the muted default.
   Measured (WCAG relative luminance, fallback tokens): semantic chip colors pass AA in both themes (success #067647→jade-bg 5.40, danger
   #b42318→danger-bg 6.05, warn #b54708→warn-bg 5.20 light; ≥6.9 dark). Error code chips on a plain ok row use --orch-ink (≥12.9) instead
   of the danger ink (2.54 in dark over surface) as a neutral foreground; error tone is carried by text status + icon + row border. */
.orch-lookup-status { font-weight: 750; }
.orch-lookup-row[data-tone="success"] .orch-lookup-row-head .orch-pill { color: var(--orch-ink); }
.orch-lookup-head .orch-pill .orch-icon { flex: none; }
.orch-lookup-title { font-size: 9.5px; font-weight: 750; letter-spacing: .06em; text-transform: uppercase; color: var(--orch-ink-3); }
.orch-lookup-meta { font-size: 9.5px; color: var(--orch-ink-3); font-variant-numeric: tabular-nums; }
.orch-lookup-list { display: flex; flex-direction: column; gap: 5px; margin: 0; padding: 0; list-style: none; }
.orch-lookup-row { display: flex; flex-direction: column; gap: 4px; padding: 7px 9px; border-radius: 9px; border: 1px solid var(--orch-line); background: var(--orch-surface-2); }
.orch-lookup-row[data-tone="success"] { border-color: var(--orch-jade-border); }
.orch-lookup-row[data-tone="danger"] { border-color: var(--orch-danger-border); background: var(--orch-danger-bg); }
.orch-lookup-row-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; min-width: 0; }
.orch-lookup-row-head > .orch-icon { flex: none; color: var(--orch-ink-3); }
.orch-lookup-row[data-tone="success"] > .orch-lookup-row-head > .orch-icon { color: var(--orch-jade); }
.orch-lookup-row[data-tone="danger"] > .orch-lookup-row-head > .orch-icon { color: var(--orch-danger); }
.orch-lookup-host { font-family: var(--orch-mono); font-size: 10.5px; font-weight: 650; color: var(--orch-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
a.orch-lookup-host { color: var(--orch-link); text-decoration: underline; }
a.orch-lookup-host:hover { text-decoration-thickness: 2px; }
/* WCAG 1.4.1 AA: color + underline is the non-color cue; thickness change on hover keeps default decoration (underline-offset moves glyphs — skipped). */
a.orch-lookup-host:focus-visible { outline: 2px solid var(--orch-focus); outline-offset: 2px; border-radius: 4px; }
.orch-lookup-status { font-size: 9px; font-weight: 750; letter-spacing: .02em; font-variant-numeric: tabular-nums; color: var(--orch-ink-2); }
.orch-lookup-status[data-tone="danger"] { color: var(--orch-danger); }
.orch-lookup-note { display: flex; align-items: flex-start; gap: 7px; padding: 8px 10px; border-radius: 9px; background: var(--orch-surface-2); border: 1px solid var(--orch-line); font-size: 11px; line-height: 1.5; color: var(--orch-ink-2); }
.orch-lookup-note .orch-icon { flex: none; margin-top: 2px; color: var(--orch-ink-3); }
.orch-lookup-text > summary:focus-visible { outline: 2px solid var(--orch-focus); outline-offset: 2px; border-radius: 4px; }
@media (max-width: 760px) {
  .orch-lookup-row { padding: 8px 9px; }
  .orch-lookup-host { max-width: 190px; }
}
`;
