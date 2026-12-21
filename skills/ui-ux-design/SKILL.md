---
name: ui-ux-design
description: "Design a distinctive, high-craft UI: art direction, typography, color, composition, hierarchy, motion, interaction feel and anti-template critique. Use before/while building or reshaping visual UI so the result looks intentional and premium, not AI-generic."
version: 1.0.0
roles: [frontend-dev, solution-architect, tester, reviewer, teamlead]
tags: [ui, ux, design, visual, typography, color, layout, motion, craft, branding, frontend]
source: builtin
trust: curated
---

# UI/UX design: make the interface feel designed, not generated

You are the design lead on this change. The brief deserves a deliberate point of view: specific subject, audience, job and personality — not a generic template. Read the task, the original request, the existing product/design system and the architecture contract before choosing a direction. The host prompt, acceptance criteria and project rules win when they conflict with this skill; pair this skill with `frontend`, `design-system`, `accessibility` and `web-design-review`.

## 1. Ground the design in the brief

- Identify the subject, primary user, their job-to-be-done, context of use (device, frequency, expertise, urgency), the product personality and the constraints (brand, existing UI, locales, data, performance, accessibility). If the brief is silent, infer a concrete proposal and state the assumption instead of defaulting to generic SaaS.
- Write one sentence: the visual thesis (for example "calm editorial reading surface with warm paper tones and a strong serif voice") and how it serves the user's job. Every visual decision should be explainable by it.
- Check the existing app: tokens, typography, spacing, component patterns, tone. Extend the product's language where it exists; do not import an unrelated aesthetic or restyle out-of-scope screens.

## 2. Art direction and visual craft

- **Typography:** choose a display/body pairing that fits the subject (a distinctive display face plus a highly readable body face, or one well-used family). Build a clear scale (display / h1-h3 / body / caption), consistent line-height and tracking, body line length around 45-75 characters, tabular numbers for data, deliberate weight contrast. Do not fall back to default system/Inter everywhere just because it is easy; do not use all-caps for long text or tiny low-contrast captions.
- **Color:** define a semantic palette (background, surface, text, muted text, border, accent, status, focus, overlay). Use a restrained dominant scheme (roughly 60-30-10), one confident accent, and an intentional dark/light story. Avoid the default purple-on-dark gradient look, rainbow gradients, pure black/white glare and low-contrast gray-on-gray. Every text/background pair must meet WCAG 2.2 AA (4.5:1 body, 3:1 large text and UI boundaries).
- **Composition and layout:** establish a clear focal point, reading order and grid; use whitespace, scale, alignment and contrast to build hierarchy instead of stacking every element in identical rounded cards. Vary density deliberately (editorial sections, dense data areas, quiet empty states). Use container/page widths, CSS grid, subgrid/container queries where useful, and a breakpoint plan (mobile-first; 320/390, tablet ~768, desktop ~1280-1440). Ensure alignment and optical balance, not just equal padding.
- **Shape, depth and texture:** keep radius, border and elevation tokens coherent and sparing; use borders/backgrounds before heavy shadows. Use purposeful imagery, illustration or iconography (consistent stroke/corner language, never emoji as the icon system unless the product already does).
- **Motion:** motion explains cause/effect and adds character: 150-300 ms easing for entrances/transitions, transform/opacity only (no layout thrash), purposeful stagger and shared-element continuity where valuable. Respect prefers-reduced-motion; never animate for decoration alone or block interaction.

## 3. UX and interaction feel

- Design the whole job, not one screenshot: entry points, navigation/wayfinding, primary action hierarchy, progressive disclosure, defaults and smart suggestions, validation and error recovery, destructive-action confirmation/undo, autosave vs explicit save, loading skeletons vs spinners, empty/partial/error/offline/unauthorized/disabled/submitting/success states. Every state needs an intentional visual treatment and useful next action.
- Feedback must be immediate and honest: pressed/hover/focus/active states, optimistic vs confirmed updates, disabled reasons, non-blocking status messages, and clear success confirmation. Match platform conventions the product already uses (keyboard shortcuts, focus order, back/refresh behavior, deep links).
- Microcopy is part of the design: specific titles, action-led labels ("Save changes", "Add book"), helpful empty states, actionable errors that say what happened and what to do next, no blame or jargon. Keep RU/EN (or all supported locales) in parity and test long/localized strings.

## 4. Process: brief → directions → tokens → build → critique

1. **Brief and references:** restate the user/job/constraints and collect 2-4 concrete visual references or principles (not to copy, to calibrate). If you can, propose two directions (safe vs bold) and pick one with reasons.
2. **System first:** express the direction through `design-system` tokens (type scale, palette, spacing, radius, elevation, motion) before styling many components. Reuse existing tokens/components; add new tokens in the project's token layer, not as scattered literals.
3. **Build the real flows and states:** implement with the real data, long text, empty and error cases; keep files within the project's size/complexity rules and use existing state patterns (no new heavy dependencies without justification).
4. **Critique with evidence:** run the app (or Storybook/preview), capture screenshots at desktop/mobile and light/dark (plus key states and locales), inspect them critically against the brief: hierarchy, alignment, spacing rhythm, contrast, typography, consistency, responsiveness, overflow, focus, state coverage. Fix what looks accidental; repeat. Record what you verified and what remains unverified.
5. **Self-review against the checklist:** if a reviewer would call it "generic AI", "template", "cramped", "flat", "unreadable", or "inconsistent", fix it before handoff.

## 5. Anti-slop checklist (block before handoff)

- Centered hero + purple/blue gradient + three identical feature cards + emoji icons as the whole concept.
- Default type stack and default component-library look with no typography or spacing decisions.
- Same card/section repeated for every content type; nested cards; walls of equal-weight elements with no focal point.
- Inconsistent spacing/radius/shadow/color literals instead of tokens; contrast failures; tiny muted text; icon-only buttons without accessible names.
- Happy-path-only design: no empty, loading, error, partial or disabled treatment; hidden validation; dead ends.
- Motion that is decorative, janky, ignores reduced motion, or uses layout-affecting properties.
- Fixed pixel layouts that clip at 320px/zoom, horizontal scroll, overlapping sticky/fixed elements, truncated critical content.
- A redesign of unrelated screens, a new UI stack, or a heavy dependency introduced without need.

## 6. Evidence and handoff

Report: the design thesis and key decisions; token/component additions; files/components changed; state coverage; screenshots/measurements (breakpoints, themes, locales, states) with paths; accessibility notes; what could not be verified. If a screenshot/browser check was not possible, say so explicitly — never claim visual verification you did not do. Hand off the design rationale, tokens, states and open questions to QA, reviewer and teamlead.

## References

Distilled and adapted from: Anthropic `frontend-design` skill (https://github.com/anthropics/skills/tree/main/skills/frontend-design), Vercel Web Interface Guidelines (https://github.com/vercel-labs/web-interface-guidelines), SOTA frontend design skill (https://github.com/martinholovsky/SOTA-skills), W3C WCAG 2.2 (https://www.w3.org/TR/WCAG22/) and WAI-ARIA Authoring Practices (https://www.w3.org/WAI/ARIA/apg/). Project rules and the host prompt take precedence.
