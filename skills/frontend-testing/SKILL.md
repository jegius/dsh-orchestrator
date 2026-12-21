---
name: frontend-testing
description: "Test frontend behaviour at the right level: pure logic in node:test, components via accessible roles/user events, network mocks at boundaries, async/error/states, keyboard/a11y and Playwright handoff. Use by frontend developers and QA."
version: 1.0.0
roles: [frontend-dev, tester]
tags: [frontend, testing, unit, component, integration, testing-library, user-event, msw, accessibility, tdd]
source: builtin
trust: curated
---

# Frontend testing: behaviour, accessibility, states

Prove what the user can do and see, not how components are wired. Pair with `tdd`, `frontend`, `accessibility` and `playwright-e2e`; host prompt and project rules (node:test, Playwright, 300-line/TDD/lint/arch) win.

## 1. Pick the right level

- **Pure logic** (selectors, reducers, validation, formatters, parsers, state machines) → fast `node:test` units with edge cases/table tests.
- **Component behaviour** (render, interaction, visible state, errors, loading/empty/disabled/success, keyboard/focus, accessible names) → render test with accessible queries and real user events; mock only network/browser boundaries.
- **Integration** (component + state/API client/router) → realistic providers/fixtures; assert user-visible outcomes and request contracts.
- **Critical journeys** (auth, checkout, destructive actions, deep links, responsive/dark) → Playwright E2E (see `playwright-e2e`); don't duplicate every component test there.
- Not worth testing: CSS details, third-party internals, private call counts, trivial getters; visual/design quality goes through screenshot review + web-design-review.

## 2. Component recipe

1. Arrange smallest realistic state; render with project harness; wait for initial state via role/text, not delays.
2. Interact as a user: roles/names/labels; keyboard (Tab/Enter/Escape/arrows); avoid synthetic handler calls and CSS/data-testid when a role/label exists.
3. Assert observable outcomes: visible text/role/state, accessible name/aria state, focus location, URL/callback/output; error association; input preserved on failure; loading→success/error transitions; disabled/submitting guards.
4. Cover negative paths: validation, API failure/timeout/abort, empty results, stale response ignored, double-submit prevented, unmount cleanup.
5. Deterministic: fake timers/clock for debounce/date; unique fixtures; reset handlers/state; await promises/UI transitions; no sleeps/real network; `findBy*`/`waitFor` with meaningful conditions.

## 3. Network, state, mocks

- Mock at transport boundary (MSW/fetch/API-client stub) so real parsing/state/error handling runs; assert request contract (method/path/body) when required; never mock the component/selector under test.
- Cover the API error model: non-2xx shape, network failure, timeout/abort, malformed payload, 401/403, empty list; show actionable error + recovery.
- Small typed factories/fixtures; no shared mutable fixtures or order dependence; render from real route/state objects, not private internals.
- Accessibility in tests where practical: accessible names/roles, focus move/restore in dialogs, error aria-describedby/invalid, keyboard paths, live regions; run axe/Playwright a11y where available and report what ran.

## 4. Tests that mean something

A test must be able to fail: break behaviour mentally or run mutation testing and confirm the test catches it. Avoid snapshot-only assertions, asserting a mock was called as the main outcome, or tests passing with the feature removed. Cover acceptance criteria/risks; green suite missing the core flow is not evidence. Report RED→GREEN for TDD/fixes; mark visual/responsive/a11y aspects not covered here as unverified and point to Playwright/web-design-review.

## 5. Anti-patterns

Implementation-detail tests (state vars, private hooks, CSS classes, call order); brittle selectors when roles/labels exist; snapshot-everything; mocking the unit/every child; tautological assertions; no negative/async/error coverage; fixed sleep/long timeouts; shared mutable fixtures; order-dependent tests; unawaited effects; happy-path-only; claiming a11y/responsive/visual verification from jsdom; duplicating E2E for every component; skipping tests.

## 6. Evidence

Report: levels covered and why; behaviours/risks→tests; commands/output; RED→GREEN; determinism checks; a11y/keyboard checks performed; what remains unverified and where covered (playwright-e2e/web-design-review).

## References

Testing Library guiding principles (https://testing-library.com/docs/guiding-principles), Testing Trophy (https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications), MSW (https://mswjs.io/docs/), Playwright component testing (https://playwright.dev/docs/test-components), project TDD/testing docs. Project rules and the host prompt take precedence.
