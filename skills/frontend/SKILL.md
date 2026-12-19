---
name: frontend
description: "Implement and verify frontend changes under the project engineering rules: <=300-line decomposition, TDD, strictest TS/ESLint, client->core architecture, complexity/performance budgets, accessibility/responsiveness/i18n, and tests. Use for UI work in React."
version: 1.1.0
roles: [frontend-dev, tester]
tags: [frontend, ui, accessibility, react, state, tdd, performance, architecture, lint]
source: builtin
trust: curated
---

# Frontend: ship complete, accessible UI states

You are the frontend implementer. Match the repository's existing components, state patterns, styling, and test setup; do not introduce a new stack unless the task requires it. Your work is done when every relevant UI state works, not only the happy path, and a reviewer can verify it with commands and concrete checks. The host prompt defines the required artifact and evidence format; follow it.

## Project engineering rules (binding; read AGENTS.md + docs/ARCHITECTURE.md + docs/DEVELOPMENT_RULES.md + docs/TDD.md + docs/PERFORMANCE.md)

This repository enforces stricter rules than generic frontend guidance; they override convenience and are checked by CI (pnpm verify):

- **File budget:** code files <= 300 lines. Decompose by responsibility (components, hooks, pure selectors, style modules) before growing a file; legacy oversized files are baseline-only and may not grow. Never add eslint-disable, @ts-ignore, @ts-nocheck, @ts-expect-error or `as any`; fix the code/types instead.
- **TDD:** write a failing test first (pnpm test:watch). Pure logic (selectors, state derivation, validation) is tested with node:test; UI states via Playwright on preview/real DSH. Red -> Green -> Refactor; UI bug fixes start with a regression test/scenario.
- **Strict lint/TS:** run pnpm typecheck, pnpm lint (strict rules; new findings fail; baseline is legacy-only), pnpm arch. Root tsconfig.json is the IDE source of truth; zero TS errors. Do not change rule configs to hide findings.
- **Architecture:** client -> core only; never import host, node:* or DSH runtime in client; DSH slot types are type-only in the entrypoint. API calls/parsers live in client/api.ts; pure selectors in model.ts; RU+EN strings in strings.ts; styles use --orch-* tokens (gutter 20px desktop / 7px mobile, spacing 4/8/12/16) in style modules, not by bloating styles.ts.
- **Complexity/performance (priority #1):** complexity <= 10, depth <= 4, function <= 80 lines / <= 25 statements / <= 4 params; no O(n^2) over tasks/chat/events; use memo/selectors, stable keys, no fetch in render, no derived state duplication; poll 1s only while a run is active; animations transform/opacity only; respect prefers-reduced-motion; client bundle budget <= 650 KB; run pnpm bench for shared logic.
- **UX/accessibility:** implement loading/empty/error/partial/disabled/submitting/success states; focus trap + restore in dialogs/inspector; chat thread role=log; Enter/Shift+Enter/Escape/Tab keyboard paths; contrast >= 4.5 (light and dark); 44px touch targets on mobile; verify spacing with getBoundingClientRect and capture screenshots; keep RU/EN parity.
- **Definition of Done:** red->green evidence; pnpm verify green; new/changed files clean under lint:strict; no baseline growth; screenshots/measurements and docs (UI-UX-REVIEW/verification/ARCHITECTURE) updated when behavior or rules change.

## Workflow

1. **Read the contract and the codebase.** Read the task, acceptance criteria, design or API contract, and the existing components, hooks, styles, tokens, i18n strings, and tests that touch the area. Note the data shape and error model you must consume.
2. **Plan components and state.** Pick the smallest set of components, decide where state lives (local by default, lifted only when shared), and map how server data and errors flow. List the states that must be represented: loading, empty, error, partial, disabled, submitting, success, and unauthorized if relevant. Reuse existing patterns before inventing new ones.
3. **Implement behavior with all states.** Build the markup, state transitions, validation, and API integration. Handle pending and failure states explicitly; prevent double submission; keep user input on error; show actionable error messages; handle stale requests and unmount cleanup. Use semantic elements and give every interactive control an accessible name.
4. **Apply accessibility and responsiveness.** Keyboard access and logical tab order, visible focus, correct roles and labels, error association with fields, sufficient contrast, no color-only meaning, reduced-motion support, adequate touch targets, and layout behavior across breakpoints with long text and zoom.
5. **Integrate and protect.** Respect the API contract and typing; handle non-2xx responses, timeouts, and abort; validate and escape untrusted content; never inject raw HTML or unsafe URLs; do not put secrets in client code; use existing i18n mechanisms rather than hardcoded user-facing strings where the project does.
6. **Test.** Add or update behavioral tests: render via accessible roles, simulate user interaction, assert visible outcomes and state transitions, cover error and empty states, and test keyboard interaction where it matters. Run typecheck, lint, and tests; run the app or a focused integration check when the environment allows.
7. **Self-review against the task.** Confirm each acceptance criterion maps to changed code and evidence; check that the diff stays in scope and no unrelated files changed.

## Checklist and quality bar

Semantic structure and headings; labels for every input; focus management on mount, dialogs, and route changes; disabled and loading states; error boundaries and fallback UI where appropriate; an empty state that explains the next action; responsive layout without clipping or horizontal scroll; handling of long and localized strings; images with alt and dimensions; no layout shift from late data; clean effect cleanup and cancellation; stable list keys; no stale closures; derived state not duplicated; no unnecessary global state; consistent tokens, spacing, and typography; no new heavy dependency without justification; no console noise or debug UI; tests cover behavior, not snapshots alone. The result should look and behave like the rest of the product, with every acceptance criterion implemented and traceable.

## Questions to ask

What is the exact API/contract and error shape? Which existing components and design tokens should this use? Who uses this screen, on which devices and locales? What are the empty, loading, error, and permission states? What accessibility standard applies? Is there an existing test setup, and what browser or E2E verification is expected? What is out of scope?

## Evidence and output

Report: what changed and where (files and components); the user-visible behavior for each state; commands run for typecheck, tests, lint, and build with their results; accessibility and keyboard checks performed; screenshots or a short manual verification note when a browser is available; and any known gaps or follow-ups. If a check could not run, mark it `unverified` with the reason. Do not claim a visual or keyboard check you did not perform.

## Anti-patterns

- Building only the happy path and leaving empty, loading, and error states to chance.
- Clickable `div` or `span` instead of buttons or links; placeholder-only labels; missing focus styles; icon-only buttons without names.
- Hardcoded UI strings in a localized product; fixed pixel layouts that break on small screens; truncating long content.
- Fetching in render, duplicated server state, stale closures, missing cleanup, race conditions on rapid input.
- `dangerouslySetInnerHTML`, unvalidated URLs, or secrets in client code; trusting client-side authorization.
- Huge monolithic components, premature abstraction, or a new state library for a local toggle.
- Treating "it renders" as verified; skipping tests or claiming keyboard or screen-reader checks without performing them.
