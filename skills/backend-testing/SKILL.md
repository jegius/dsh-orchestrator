---
name: backend-testing
description: "Test backend behaviour at the right level: domain units, integration against real router with temp DB/transactions, API contracts, authz, idempotency, concurrency, migrations and deterministic fixtures. Use by backend developers and QA."
version: 1.0.0
roles: [backend-dev, tester]
tags: [backend, testing, integration, contract, api, database, testcontainers, idempotency, concurrency, tdd]
source: builtin
trust: curated
---

# Backend testing: contracts, data, failure modes

Prove the server's observable contract and side effects — not private helpers. Pair with `tdd`, `backend`, `testing` and `playwright-e2e` (for UI/API journeys); host prompt and project rules win.

## 1. Levels and where the risk is

- **Domain/unit:** pure rules, validation, state machines, calculations, parsers — fast `node:test` tables; no I/O, injected clock/IDs.
- **Integration:** real app/router + temp DB/schema/in-memory adapter + real middleware (auth, validation, error mapping); assert HTTP status/body/headers, persisted rows, side effects, transactions/rollback.
- **Contract:** request/response schema, validation rules, error model, authz/ownership, pagination/filtering/limits, idempotency keys, versioning; keep in sync with frontend/API consumers; consumer-driven contract tests (Pact) where separate services exist.
- **Failure/edge:** invalid/oversized/malformed payloads, missing/forbidden/expired auth, conflicts/duplicates, concurrent writes, retries/timeouts, partial failure, DB constraint/unique violations, rate limits, migration/rollback.
- **E2E journey:** critical user/API flows end-to-end (Playwright `request` or UI) with isolated data; don't duplicate every unit at E2E level.

## 2. Test data and isolation

- Temp DB/schema or Testcontainers/ephemeral store per suite/worker; migrate via real migrations; seed factories with unique values; clean/reset deterministically; never point tests at dev/prod data or fixed ports without conflict handling.
- No shared mutable fixtures or order dependence; each test arranges its own preconditions; parallel-safe unique keys; clean up servers/handles so the process exits.
- Fake external boundaries (payment, mail, third-party API, queue) at the adapter; assert the outbound contract where it matters; no real network in unit/integration tests.

## 3. What to assert

- Status + response body/headers/error shape and stable codes; user-visible outcome and persistence (query the DB through a fresh read); authorization (object-level ownership, not just login); validation field/association; idempotency (replay returns same effect); transaction atomicity/rollback on failure; concurrency (no lost update/double spend) where relevant; audit/log/event emission; no secrets/PII in logs or response.
- Property-based tests for parsers/validators/round-trips/serializers when cheap (fast-check/Hypothesis): invariants, malformed input never throws untyped, encode/decode round-trip.
- Tests must be able to fail: break the rule mentally or run mutation/fault injection; a test that only checks `200` without state/contract assertions is weak. No sleeps for async work: await jobs/events/poll with deadlines; inject clock for time-based logic.

## 4. TDD and bug fixes

- New behaviour: RED test at the lowest useful level (domain or HTTP contract) → minimal GREEN → refactor (clean-code). Bug: failing reproduction at API/integration level first; fix root cause; keep the regression test. Migration changes: test upgrade/downgrade or compatibility path; verify data preservation.
- Keep tests readable and deterministic; fixtures/factories small and typed; test names describe the contract. Mock only external boundaries; do not mock the DB in integration tests where transactions/constraints are the risk.
- Run focused tests, then full suite + typecheck + lint; verify start/stop isolation and that tests are repeatable/reorderable/parallel-safe.

## 5. Anti-patterns

Mocking every dependency and DB so only wiring is tested; asserting private calls; hit-and-run API tests without persistence/authz checks; shared DB/state between tests; order dependence; real external network; fixed ports/timeouts/sleeps; brittle fixtures copied between files; testing only happy path; ignoring concurrency/idempotency for writes; skipped tests or retries hiding flakiness; coverage gaming.

## 6. Evidence

Report: behaviours/risks→tests and level; commands/output; RED→GREEN for TDD/fix; DB/isolation strategy; failure/concurrency/idempotency coverage; determinism/parallel checks; skipped/unverified with reasons; any contract changes and consumers.

## References

Martin Fowler — Test Pyramid (https://martinfowler.com/articles/practical-test-pyramid.html) and Test Doubles (https://martinfowler.com/bliki/TestDouble.html); Google Testing Blog — Test Sizes (https://testing.googleblog.com/2010/12/test-sizes.html); Testcontainers (https://testcontainers.com/); Pact contract testing (https://docs.pact.io/); fast-check (https://fast-check.dev/); project TDD/backend docs. Project rules and the host prompt take precedence.
