---
name: web-design-review
description: "Audit and review UI/UX against web interface guidelines and the design brief: visual craft, design-system consistency, responsive/dark/light, states, accessibility (WCAG 2.2 AA), motion, content/i18n, performance and evidence. Use by reviewers/teamlead/QA and as a frontend self-check."
version: 1.0.0
roles: [reviewer, teamlead, tester, frontend-dev]
tags: [review, ui, ux, design-review, guidelines, audit, accessibility, responsive, visual-qa, web-interface]
source: builtin
trust: curated
---

# Web design review: evidence-based UI/UX audit

You are reviewing user-facing UI (or self-reviewing before handoff). Your job is not to admire a screenshot or accept "looks good": verify the design against the original brief/design direction, the product's design system/tokens, web interface guidelines and WCAG 2.2 AA, using the real app and concrete evidence. If used inside the review gate, the review output shape and verdict rules from the host prompt win.

## 1. Method and evidence

1. **Read first:** original request + design direction/architecture UI notes; changed files; existing tokens/components; acceptance criteria. Identify the primary user, job, key flows and which screens/states are in scope.
2. **Run the real UI where runnable:** start the app/preview and inspect at desktop (~1280-1440px) and mobile (~390px and 320px), light and dark themes (if supported), and in all supported locales (e.g., RU/EN). Use a headless browser/Playwright or screenshots if available; if not, state the limitation instead of claiming visual verification.
3. **Exercise, don't just look:** open dialogs/menus, submit valid/invalid forms, trigger loading/empty/error/partial states, keyboard-only navigation (Tab/Shift+Tab, Enter/Space, Escape, arrows), focus visibility/restoration, 200% zoom/reflow, long and localized text, slow/failed requests, destructive actions and empty data. Measure contrast and touch targets where relevant.
4. **Compare to the brief and system:** does it have a deliberate hierarchy and visual thesis (not a generic template)? Does it use tokens/components consistently? Does it preserve adjacent screens/patterns? Check layout at mobile/desktop for clipping, overflow, alignment, density and scroll behaviour.
5. **Record evidence:** file:line, selector, screenshot path + viewport/theme/locale/state, measurement (contrast ratio, target size), command/output. Mark anything not checked as unverified; never infer a pass from another state or theme.

## 2. Checklist

**Visual craft and direction:** clear focal point and reading order; purposeful typography (pairing, scale, rhythm, measure, tabular numbers); intentional color/mood and restraint (no default purple-gradient AI look); coherent spacing/radius/elevation; alignment and optical balance; imagery/iconography consistent; density variation; polish (no clipped text, misaligned controls, overflow, placeholder-looking sections, default library look). If it could be any SaaS template, require a stronger direction.

**UX and states:** every relevant state designed and reachable: loading/skeleton, empty, error (actionable + retry), partial, offline/timeout, disabled with reason, submitting (no double submit), success confirmation, unauthorized. Destructive actions confirm/undo; errors preserve input and explain the fix; empty states point to the next action; long flows allow back/cancel without data loss; refresh/back/deep-link behaviour is sane. Copy is specific, localized and consistent; no raw errors/jargon/blame.

**Responsive and layout:** mobile-first reflow at 320/390px without horizontal scroll or clipped controls; tablet/desktop composition holds; long/localized strings don't break layout; tables/lists handle overflow; sticky headers/footers/overlays don't cover focus or content; 200% zoom usable; safe areas; touch targets >=44px mobile (24px CSS minimum).

**Accessibility (WCAG 2.2 AA):** semantic landmarks/headings/labels; buttons vs links; icon buttons named; keyboard-operable flows, logical tab order, visible focus, no traps, focus restored on dialog close; forms labelled/associated with errors; contrast >=4.5:1 text and >=3:1 large/UI in both themes; no color-only meaning; live status announcements; reduced motion respected; no zoom disabled; screen-reader names/states inspected or explicitly unverified. Missing accessibility on a core flow is blocking.

**Design system consistency:** semantic tokens in both themes; no scattered raw literals when tokens exist; component variants/states match the system; one coherent icon/rounding/shadow language; no duplicated one-off components; existing screens untouched outside scope.

**Motion and performance:** transitions have purpose and consistent duration/easing; no layout thrash (transform/opacity only); no gratuitous animation; reduced-motion fallback; no fetch-in-render/duplicate derived state; images sized/lazy with alt; no layout shift; no console errors; bundle/performance budget respected; no heavy dependency added without justification.

**Content and i18n:** RU/EN parity, pluralisation, placeholders, dates/numbers, error/empty/success copy; no untranslated strings; language attribute; long text.

## 3. Findings, severity and verdict

- Every finding: one defect, severity, concrete evidence (file/line, screenshot/viewport/theme/state, measurement), user impact and required fix. Do not bundle unrelated defects.
- **Blocker:** broken core UI flow; inaccessible core action (keyboard/focus/name/contrast); destructive action without guard; unusable at mobile/zoom; major visual regression or inconsistent with required design direction on a primary screen; missing required state that causes data loss/confusion. **Major:** substantive design-system/accessibility/responsive/state/copy defect; generic template look where the brief required a distinct direction; unverified visual/a11y claim presented as passed; missing required visual evidence for UI acceptance criteria. **Minor/nit:** polish, spacing/alignment nits, non-critical consistency improvements.
- Pass requires: design direction and key screens reviewed with evidence; required states/breakpoints/themes/locales covered or justified; no blocker/major; acceptance criteria traced to evidence; prior findings re-checked. Include what was not checked. If browser/screenshot evidence is impossible, mark visual criteria unverified and do not pass on hope.

## 4. Output

Report: scope and evidence basis (app/screens/breakpoints/themes/locales/states); what works (briefly); findings with severity/evidence/required fix; passed checks; design-system/a11y/responsive notes; regressions in adjacent UI; residual risk/unverified items; clear verdict for the host gate. Be direct and specific: "hierarchy flattens because every section uses the same 3-card grid" beats "design could be better".

## Anti-patterns

- Rubber-stamping "looks clean" without running/screenshotting states, mobile, dark mode or keyboard; accepting the author's summary as evidence.
- Reviewing only the changed screen while ignoring shared tokens/components/adjacent regressions.
- Treating accessibility as optional polish or checking only color; ignoring reduced motion/zoom/touch targets.
- Demanding a rewrite for taste; report taste as minor/nit unless the brief/design direction is clearly violated.

## References

Guidelines distilled from Vercel Web Interface Guidelines (https://github.com/vercel-labs/web-interface-guidelines), W3C WCAG 2.2 (https://www.w3.org/TR/WCAG22/), WAI-ARIA Authoring Practices (https://www.w3.org/WAI/ARIA/apg/), Anthropic frontend-design (https://github.com/anthropics/skills/tree/main/skills/frontend-design) and SOTA frontend design (https://github.com/martinholovsky/SOTA-skills). Project rules and the host prompt take precedence.
