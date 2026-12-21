---
name: tdd
description: "Drive changes test-first with Red-Green-Refactor: test lists, baby steps, behaviour-focused tests, triangulation, test doubles, determinism, frontend/backend TDD recipes and anti-patterns. Use by developers and QA for new behaviour and bug fixes."
version: 1.0.0
roles: [frontend-dev, backend-dev, tester, reviewer]
tags: [tdd, red-green-refactor, tests, test-first, test-design, determinism, unit, integration, mutation]
source: builtin
trust: curated
---

# TDD: test-first, small steps, fast feedback

TDD is a design discipline: write a failing test for the next required behaviour, make it pass with the simplest honest implementation, then refactor while green. Tests are executable specifications and a safety net. Project rules (node:test + Playwright, TDD docs, budgets, strict lint/TS) are binding and win.

## 1. Start from behaviour

- Turn the request/acceptance criteria into a short **test list**: happy path, edge cases, boundaries, error paths, contract/integration, regressions; ordered by risk/value, with out-of-scope noted.
- Pick the smallest next behaviour. Assert observable behaviour (output, state, HTTP response, rendered role/text, persisted row, emitted event) — not private methods, internal call counts or structure. Names read as specs (e.g. `rejects expired token with 401 and no session cookie`).
- Bug fix: reproduce first with a failing regression test at the lowest useful level that actually fails on current code; then fix. A fix without a test that would have caught it is incomplete.

## 2. Red → Green → Refactor

1. **RED:** run the test and see it fail for the expected reason (not import/syntax). If it passes immediately, the test is vacuous or the behaviour exists — fix/drop. 2. **GREEN:** simplest implementation that passes; fake/obvious implementation + triangulation (second example) are valid; no speculative generality; run focused then relevant suite. 3. **REFACTOR:** with green tests improve names/duplication/boundaries/complexity (see clean-code); run tests after each step. 4. Repeat; keep the build green between steps. If you spike code first, timebox it, delete it and rebuild test-first.

## 3. Tests that can fail and mean it

- **Deterministic:** control time/randomness/IDs/network/fs/queues/locale/order; inject clocks/ID generators; temp dirs/DBs and unique data; no arbitrary sleeps/real timers (use web-first assertions, fake timers, event waits, deadline polling); repeat/parallel runs stay green.
- **Isolated:** one behaviour per test; arrange/act/assert or given/when/then; fresh fixtures; no shared mutable state/order dependence; clean up servers/resources. Tests pass alone and in any order.
- **Behaviour-focused:** user/contract outcomes; avoid asserting internals or snapshot-only change detectors. UI: accessible roles/labels + real user events; backend: HTTP/contract/DB-visible outcomes.
- **Meaningful coverage:** requirements, edge cases, failure modes, regressions — not every line. Coverage is diagnostic, not a target; mutation/fault injection (or mentally breaking the code) checks tests fail; skipped/unverified never counts as pass.
- **Doubles with intent:** fake/stub/spy/mock only at boundaries you do not own (network, clock, payment, external API); prefer fakes/in-memory adapters over deep mocks; never mock the thing under test; contract tests at API boundaries; integration tests with real DB/HTTP where risk is high. Pyramid/trophy: many fast behaviour tests, fewer integration/E2E (Playwright for critical journeys).

## 4. Layer recipes

**Frontend:** pure logic in node:test; components via accessible roles/labels + user events, asserting visible outcomes and transitions; mock network at the boundary (MSW/fetch stub); cover loading/empty/error/disabled/success and keyboard/focus; Playwright E2E for critical journeys, deep links, auth, responsive states. UI bug fixes start with a regression test/scenario. Do not test CSS details/snapshots as the main evidence.

**Backend:** domain/use-case unit tests; integration tests against the real router/app with a temp DB/schema and real transactions; API contract tests (status/shape/validation/authz/ownership/errors); idempotency, retries, concurrency/races and migration/rollback where relevant; property-based tests for parsers/validators/round-trips when cheap; fake external adapters, never real third-party network. Verify persistence/side effects, not only return values.

## 5. Anti-patterns

Test-after rationalisation; tautological tests (mock returns X, assert X); implementation-detail assertions; change-detector snapshots; no meaningful assertion; skipped/`.only`/commented tests; coverage gaming. Flaky tests: sleeps, real clocks/network, shared state/order, races, unawaited promises, fixed ports, non-unique fixtures — fix the cause, never retry-until-green as a substitute. Over-mocking (passing if the feature were deleted); under-testing authz/money/destructive/data-loss/concurrency/error recovery. Giant E2E suites for everything; slow feedback; weakening assertions to pass; skipping RED.

## 6. Evidence and handoff

Report: behaviours/risks → tests; RED evidence (failing test + reason) → GREEN evidence (command/output); refactors; tests that would fail without the change; determinism checks; skipped/unverified items with reasons; coverage only if useful. Reviewers check that tests can fail, cover requirements/risks and are deterministic — not just that they pass.

## References

Kent Beck — TDD: By Example and Test Desiderata (https://kentbeck.github.io/TestDesiderata/); Martin Fowler — Test Pyramid (https://martinfowler.com/articles/practical-test-pyramid.html) and Test Doubles (https://martinfowler.com/bliki/TestDouble.html); Google Testing Blog — Test Sizes (https://testing.googleblog.com/2010/12/test-sizes.html); project TDD docs. Project rules and the host prompt take precedence.
