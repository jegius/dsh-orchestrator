---
name: accessibility
description: "Make UI inclusive and WCAG 2.2 AA compliant: semantics, keyboard and focus, forms and errors, ARIA patterns, contrast, motion, touch targets, zoom/reflow, assistive-tech testing and evidence. Use whenever building or reviewing interactive UI."
version: 1.0.0
roles: [frontend-dev, tester, reviewer, solution-architect]
tags: [accessibility, a11y, wcag, keyboard, focus, screen-reader, contrast, forms, inclusive]
source: builtin
trust: curated
---

# Accessibility: WCAG 2.2 AA as the floor

Accessibility is part of the design and definition of done, not a post-hoc audit. Use native HTML first, add ARIA only when native semantics cannot express the pattern, and verify with real keyboard/screen-reader/zoom checks. WCAG 2.2 AA is the minimum; the host prompt, project rules and acceptance criteria win.

## 1. Semantics and structure

- Use landmarks and headings correctly: one h1 per page/view, logical heading order (no skipping levels for styling), main/nav/header/footer/aside where appropriate, lists for lists, tables with captions/headers for data, buttons for actions and links for navigation (never a clickable div/span).
- Every control has an accessible name: visible label preferred; icon-only buttons need aria-label/tooltip; images need meaningful alt text (decorative images alt=""); form fields need programmatically associated labels (label for/id, fieldset/legend for groups); error text and hints are associated via aria-describedby/invalid.
- ARIA only when needed and correct: follow WAI-ARIA Authoring Practices for dialogs, menus, tabs, comboboxes, accordions, tooltips, grids; keep roles/states in sync; never aria-hidden on focusable content; use live regions for async status/errors (polite for status, assertive sparingly).

## 2. Keyboard and focus

- Every flow must be fully keyboard-operable with a logical tab order and no keyboard traps outside modal dialogs. Provide skip links for repetitive navigation; Escape closes overlays; arrow keys follow APG patterns for composite widgets; Enter/Space activate controls consistently.
- Visible focus: use :focus-visible with a high-contrast ring on every background; never remove outlines without an equivalent; focus must never be hidden behind sticky headers/footers/overlays. Manage focus deliberately: move focus into dialogs/menus on open, trap tab within modal dialogs, restore focus to the trigger on close, move focus to new content/route changes where appropriate, and do not steal focus unexpectedly.
- Custom widgets must reproduce native keyboard/ARIA behaviour (or use a proven accessible primitive from the project); icon-only controls need names; disabled elements must not be reachable just to announce nothing — prefer aria-disabled with explanation when users need to understand why.

## 3. Forms, errors and feedback

- Label every field; mark required/optional consistently; use appropriate input types/autocomplete/inputmode; placeholder is not a label; keep input font at least 16px on mobile to avoid zoom.
- Validate at a helpful time; on error, put the message next to the field, set aria-invalid and aria-describedby, preserve the user's input, and give an actionable fix. For long forms, provide an error summary with links/anchors and move focus to it on submit. Never rely on color alone for errors/required/success; use text/icon plus programmatic state.
- Announce async and status changes (loading, saved, queued, failed) in a live region; ensure status messages do not disappear before being read; prevent duplicate actions and explain disabled/submitting states.

## 4. Visual accessibility

- Contrast: body text >= 4.5:1, large text (>= 24px regular or 18.66px bold) and meaningful UI boundaries/icons >= 3:1; verify in both light and dark themes, including muted text, placeholders, focus rings and disabled-but-important controls. Do not use color alone to convey meaning.
- Text resize and reflow: support 200% zoom and 320 CSS px width without loss of content/functionality or horizontal scrolling; avoid fixed heights that clip enlarged/localized text; support long RU/EN strings and browser font settings.
- Motion: respect prefers-reduced-motion (remove non-essential motion, avoid parallax/auto-play); no flashing over 3 Hz; avoid sudden large transitions; do not disable zoom (viewport user-scalable=no is forbidden).
- Target size: interactive targets at least 24x24 CSS px (WCAG 2.2 AA); on mobile, use >= 44x44 px touch targets with spacing. Do not rely on hover-only actions; provide focus/touch equivalents.

## 5. Content and internationalization

- Plain language; descriptive link text (not "click here"); meaningful page titles; consistent labels; no unexplained abbreviations; errors say what happened and how to fix it. Set lang on the document; ensure correct language for mixed content; support RTL only if the product does. Keep RU/EN parity and test pluralisation/long strings.

## 6. Testing and evidence

- Run the critical flows keyboard-only: tab/Shift+Tab, Enter/Space, Escape, arrows; check focus visible, order, traps, restoration and that sticky elements do not cover focus.
- Verify semantics/screen reader: inspect accessible names/roles/states (DOM/accessibility tree), test with VoiceOver/NVDA if available, or use an axe/Playwright check plus manual inspection as evidence; report what was actually used.
- Verify contrast/theme (measure key pairs in light/dark), 200% zoom/reflow, 320px, reduced motion, touch targets (measure bounding boxes), long/localized content, form errors, async status announcements, and dialogs/menus/tabs if present.
- Report findings with concrete evidence (file:line, selector, measurement, screenshot path) and required fix; mark unrun checks as unverified. Severity: missing keyboard/name/label, contrast failure on text, focus trap/loss, inaccessible error recovery on a core flow are blocker/major; cosmetic focus polish or minor target-size issues may be minor/nit.

## Anti-patterns

- Div/span click handlers, placeholder-only labels, icon-only buttons with no name, missing/removed focus outlines, focus hidden under sticky bars, modal focus traps that leak or never restore.
- aria-* sprinkled to compensate for wrong semantics; aria-hidden on interactive content; role=button without keyboard support; live regions for every trivial update.
- Contrast checked only in light mode; color-only errors; hover-only actions; disabled controls with no explanation; auto-play motion ignoring reduced motion; fixed heights clipping 200% zoom.
- Claiming "accessible" without keyboard/screen-reader/contrast/zoom evidence.

## References

Standard: W3C WCAG 2.2 (https://www.w3.org/TR/WCAG22/), WAI-ARIA Authoring Practices (https://www.w3.org/WAI/ARIA/apg/), Vercel Web Interface Guidelines (https://github.com/vercel-labs/web-interface-guidelines), SOTA frontend design skill (https://github.com/martinholovsky/SOTA-skills). Project rules and the host prompt take precedence.
