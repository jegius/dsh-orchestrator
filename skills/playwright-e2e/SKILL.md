---
name: playwright-e2e
description: "Automate browser/E2E testing with Playwright: test design, role/label locators, auto-waiting and web-first assertions, fixtures/POM, auth storageState, network mocking/API request, visual/a11y checks, isolation/parallelism, CI sharding/trace, flake debugging and evidence. Use by QA, frontend and reviewers."
version: 1.0.0
roles: [tester, reviewer, frontend-dev]
tags: [playwright, e2e, automation, testing, ui, browser, locators, fixtures, accessibility, visual, ci, flake]
source: builtin
trust: curated
---

# Playwright E2E automation: reliable, readable, evidence-backed

Use Playwright to automate critical user journeys and browser-level risks — not to duplicate unit/component tests. Pair with `testing`, `tdd`, `frontend-testing`, `web-design-review` and `accessibility`; project rules (app must be runnable, runtime artifacts in test-results/tmp/data, stop servers, evidence) and host prompt win.

## 1. Test design first

- Derive scenarios from requirements/acceptance criteria, user journeys and risks: happy path, auth/permissions, validation/errors, empty/loading/partial, destructive actions, deep links/refresh/back, responsive/keyboard, critical API/UI integration. Keep E2E focused on journeys that need a real browser; leave logic/component detail to unit/component tests.
- One scenario per test, explicit given/when/then in arrange/act/assert; unique test data (per run/worker) and seed via UI or API; clean up or isolate data. Avoid depending on other tests or execution order.
- Run against a real app/server (dev/preview/test build) on an ephemeral port or configured baseURL; wait for readiness; isolate per worker (separate user/db/namespace); never write into production data.

## 2. Locators and assertions (Playwright way)

- Prefer user-facing, accessible locators: `getByRole`, `getByLabel`, `getByPlaceholder`, `getByText` (exact where needed), then stable test ids as last resort; avoid CSS/XPath tied to DOM structure, nth-child and brittle class names. Locators are lazy and auto-wait — never add arbitrary `waitForTimeout`/sleeps.
- Use web-first assertions: `await expect(locator).toBeVisible()/toHaveText()/toHaveValue()/toHaveCount()/toBeEnabled()/toBeChecked()/toHaveURL()/toHaveTitle()/toHaveAccessibleName()/toHaveAttribute()`, and `expect.poll`/`expect(...).toPass()` for eventual conditions. Assert user-visible outcomes and state transitions, not implementation details; check error messages/association, disabled/submitting guards, focus and navigation.
- Interact as a user: `click`, `fill`, `press`, `check`, `selectOption`, keyboard shortcuts (Tab/Shift+Tab/Enter/Escape/Arrows), `hover` only when the feature is hover-driven; test keyboard-only paths for critical flows.
- For async/network: wait on the UI state/locator or `waitForResponse`/`expect.poll` with a clear condition; avoid race-prone patterns like asserting immediately after navigation without a web-first assertion. Handle dialogs/downloads/popups explicitly (`page.on('dialog')`, `waitForEvent('download')`, `context.waitForEvent('page')`).

## 3. Structure: fixtures, POM, auth, data

- Prefer custom fixtures (`test.extend`) over a deep page-object hierarchy: fixtures for app/page, authenticated user, seeded data, API client and cleanup; page objects are justified for complex reusable screens/flows, not for every click. Keep helpers small, typed and intention-revealing.
- Auth: create the session once (API login/register via `request` or UI setup), save with `storageState` and reuse across tests/projects; test login/logout/permission flows explicitly in dedicated tests; never commit real credentials; use env/config and unique test users.
- API setup/teardown via `request`/`APIRequestContext` (seed data, create user, assert backend state) is faster and more reliable than clicking setup flows; verify key API/UI integration by mixing request setup + UI assertions.
- Network: mock third-party/unstable endpoints with `page.route`/`context.route` (fulfill or abort) and assert request shape where contract matters; keep your own backend real where integration is the point; fail on unexpected console errors/5xx via fixtures where useful. Do not mock the feature under test away.
- Config/projects: projects for browsers/viewports (desktop Chromium + mobile viewport; add WebKit/Firefox when supported), `baseURL`, base test id, retries only for known infra flake (never to hide real races), workers/parallel isolation, test timeout with explicit assertion timeouts (not global sleeps).

## 4. Visual, accessibility, responsive

- Screenshots/visual comparisons for critical screens or design-sensitive changes: capture at desktop/mobile and light/dark where supported; compare to baseline only when stable (disable animations/caret, mask dynamic data, deterministic fonts/data), and review diffs — do not auto-accept changed snapshots. Screenshots also serve as evidence for design review.
- Accessibility: run axe via `@axe-core/playwright` where available, plus targeted keyboard/focus/accessible-name/contrast checks and manual inspection; report what ran (axe is not a full audit). Test WCAG 2.2 AA-relevant flows: keyboard-only, focus visible/restored, dialog focus trap, form errors, no color-only state.
- Responsive/layout: viewport projects 390px/320px mobile + desktop; assert no horizontal scroll/clipping, critical controls visible, long/localized text; verify states (loading/empty/error/partial/disabled/submitting/success) where feasible via network interception or real data.

## 5. CI, debugging, flake prevention

- Run headless in CI, shard (`--shard`), `forbidOnly`, retries limited to infra flake with quarantine tracking; upload `playwright-report/` + `test-results/` (screenshots, videos, traces) as artifacts; use `trace: on-first-retry`/retain-on-failure; HTML/JUnit reports for evidence; keep secrets out of artifacts.
- Diagnose failures with trace viewer, screenshots/video and console/network logs; fix root causes (bad locator, race, shared data, fixed port, animation, timezone/locale, external network). Never mask flake with `waitForTimeout`, retries, `.only`/`.skip` left behind or weakened assertions.
- Performance: keep suite fast (parallel workers, isolated contexts, API setup, only critical E2E); target smoke suite for PRs and fuller suite for release/nightly; no ordering dependencies; report duration/flake rate.

## 6. What good E2E evidence looks like

Report: scenarios/risks covered; commands + config (browsers/viewports/workers); pass/fail output; artifacts (trace/screenshot/report paths); flake check (repeat run); visual/a11y checks actually performed; known gaps and manual checks. Tests must be able to fail: break the flow/assertion and confirm failure (or mutation). Do not claim E2E coverage from unit tests, and do not claim app-run evidence without actually starting and driving the app.

## Anti-patterns

Sleeps/`waitForTimeout`; CSS/XPath/nth-child locators; asserting implementation state instead of user-visible outcomes; tests depending on order/shared data; mocking the feature under test; fixed ports and real external services; retries/skips hiding flake; snapshot auto-accept; giant slow E2E for everything; no cleanup/unique data; hardcoded credentials/timezones; running only headed/manual and calling it automated; no artifacts on failure.

## References

Playwright best practices (https://playwright.dev/docs/best-practices), locators (https://playwright.dev/docs/locators), assertions (https://playwright.dev/docs/test-assertions), fixtures (https://playwright.dev/docs/test-fixtures), auth (https://playwright.dev/docs/auth), network (https://playwright.dev/docs/network), API testing (https://playwright.dev/docs/api-testing), visual comparisons (https://playwright.dev/docs/test-snapshots), accessibility (https://playwright.dev/docs/accessibility-testing), trace viewer (https://playwright.dev/docs/trace-viewer), CI (https://playwright.dev/docs/ci); Testing Library principles (https://testing-library.com/docs/guiding-principles); project app-run/QA rules. Project rules and the host prompt take precedence.
