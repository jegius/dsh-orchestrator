---
name: design-system
description: "Define and apply a coherent design system: semantic tokens (color/type/space/radius/elevation/motion), light/dark themes, breakpoints, component anatomy and states, consistency and documentation. Use when adding UI, a token layer or components."
version: 1.0.0
roles: [frontend-dev, solution-architect, reviewer, tester]
tags: [design-system, tokens, components, theming, dark-mode, typography, color, spacing, consistency]
source: builtin
trust: curated
---

# Design system: tokens, components and consistency

Use this skill to express a visual direction as a maintainable system and to keep UI changes consistent with the product. Pair with `ui-ux-design`, `accessibility` and the project's `frontend` rules. The host prompt, existing tokens/conventions and project rules win.

## 1. Token architecture

- **Primitive → semantic → component.** Primitives are raw scales (neutral/ink/accent/status ramps, type sizes, spacing steps). Semantic tokens name intent (background, surface, surface-raised, text, text-muted, border, border-strong, accent, accent-contrast, focus-ring, danger/success/warning/info surfaces and text, overlay, shadow). Component tokens may alias semantics when a component needs a named decision. Components must consume semantic/component tokens, not raw hex/px everywhere.
- **Color:** define light and dark semantic sets; keep contrast pairs explicit (text on background/surface, accent on background, status on surface, focus ring on both themes). Check WCAG 2.2 AA (4.5:1 body text, 3:1 large text and meaningful UI boundaries/icons). Avoid pure black/white glare and low-contrast muted text. Never invert raw ramps mechanically for dark mode — re-map semantics and test.
- **Typography:** a modular scale (e.g., 12/14/16/20/24/32/40/56 with fluid clamp for display), line-heights per role (tight for display, comfortable for body), tracking rules, weights, tabular numbers for tables/metrics, and a body measure of 45-75ch. Font loading must not cause invisible text or layout shift (font-display/fallback metrics).
- **Spacing and layout:** a 4/8-based scale (4, 8, 12, 16, 24, 32, 48, 64), container/gutter tokens, grid columns, max content widths, breakpoints (mobile-first: 320/390, 640, 768, 1024, 1280, 1440) and a density stance (comfortable vs compact). Use CSS custom properties, grid and container queries where they reduce breakpoint hacks.
- **Shape, border, elevation:** radius scale, border widths/styles, shadow levels (prefer borders/flat surfaces before heavy shadows), z-index layers (base, sticky, dropdown, overlay, modal, toast).
- **Motion tokens:** durations (e.g., 120/180/240/320 ms) and easings (standard, entrance, exit); reduced-motion fallback; animate transform/opacity only.
- **Focus and states:** focus-ring token visible on every background; hover/active/selected/disabled/loading/error tokens; never encode state by color alone.

## 2. Component system

- Inventory existing components/tokens first. Reuse and extend before creating new ones; one-off duplicates are debt.
- Define each new/changed component with: purpose, anatomy, variants, sizes, states (default, hover, active, focus-visible, disabled, loading, error, selected/checked), composition rules, content constraints (long/localized text, empty values), keyboard/ARIA contract, and responsive behaviour. Keep the API small and composable; avoid prop explosion and premature abstraction.
- Forms: label/hint/error anatomy, required/optional markers, consistent control sizes and spacing, validation messaging, disabled/readonly distinction. Tables/lists: headers, density, numeric alignment, truncation rules, empty/loading/error states. Dialogs/sheets: focus management, escape/backdrop rules, scroll locking, mobile presentation.
- Use existing project tokens where they exist (for example CSS custom properties in the repo's style layer); add new tokens in the project's token/style module rather than inflating a monolithic styles file, and never import host/server/runtime code into client code.

## 3. Theming and responsiveness

- Support the product's theme model (light/dark/system). Test both themes for surfaces, borders, shadows, imagery, charts and focus rings. Images/illustrations should adapt or have deliberate dark variants; avoid assets that disappear in one theme.
- Mobile-first responsive layout: fluid type/space where appropriate; touch targets at least 44px on mobile (24px CSS minimum for dense controls); inputs >=16px font on mobile to avoid zoom; safe-area insets; no horizontal scroll at 320px/200% zoom; sticky elements must not cover focused content or actions. Test long text, complex locales (RU/EN) and large data sets.

## 4. Consistency, governance and evidence

- Document tokens (name, value/alias, usage, do/don't) and component states in the project's design docs; update docs when the system changes. Prefer a small documented set over an undocumented sprawl.
- Audit for drift: hardcoded colors/spacing/radii, one-off buttons/cards, inconsistent icon stroke, duplicate tokens, mismatched dark-mode styles, unused tokens. Record remaining drift instead of hiding it.
- Evidence: list tokens/components added or changed; contrast ratios for key pairs in both themes; screenshots of representative states at desktop/mobile; long/localized string checks; any gaps. Do not claim theme or contrast verification you did not perform.

## Anti-patterns

- Raw hex/px literals scattered through components; semantic tokens that alias differently in dark mode without testing; pure black/white glare; low-contrast gray text.
- A new component library or CSS framework without need; duplicated buttons/cards/modals; giant monolithic style files; breaking existing tokens for a single screen.
- Styling only default/hover states; forgetting focus-visible, disabled, loading, error, selected, dark mode, mobile and long text.
- Motion that animates width/height/top/left, ignores reduced motion, or delays interaction; elevation/radius used randomly rather than as tokens.

## References

Informed by Vercel Web Interface Guidelines (https://github.com/vercel-labs/web-interface-guidelines), SOTA frontend design skill (https://github.com/martinholovsky/SOTA-skills), W3C WCAG 2.2 (https://www.w3.org/TR/WCAG22/), WAI-ARIA Authoring Practices (https://www.w3.org/WAI/ARIA/apg/) and the project's own tokens/architecture. Project rules and the host prompt take precedence.
