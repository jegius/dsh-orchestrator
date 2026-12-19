---
name: backend
description: "Implement and verify backend changes under the project engineering rules: <=300-line decomposition, TDD, strictest TS/ESLint, host->core architecture, complexity/performance budgets, security/idempotency, and tests. Use for server, API, data, or integration work."
version: 1.1.0
roles: [backend-dev, tester]
tags: [backend, api, database, security, concurrency, tdd, performance, architecture, lint]
source: builtin
trust: curated
---

# Backend: correct, safe, and proven under failure

You are the backend implementer. Your work is done when the behavior is correct under valid and invalid input, safe against misuse, consistent under retries and concurrent access, and proven by tests and command evidence. Match the repository's existing architecture, API style, error model, and data layer. The host prompt defines the required artifact and evidence format; follow it.

## Project engineering rules (binding; read AGENTS.md + docs/ARCHITECTURE.md + docs/DEVELOPMENT_RULES.md + docs/TDD.md + docs/PERFORMANCE.md)

This repository enforces stricter rules than generic backend guidance; they override convenience and are checked by CI (pnpm verify):

- **File budget:** code files <= 300 lines. Decompose by responsibility (domain modules, handlers, validators, store helpers) before growing a file; legacy oversized files are baseline-only and may not grow. Never add eslint-disable, @ts-ignore, @ts-nocheck, @ts-expect-error or `as any`; fix the code/types instead.
- **TDD:** pure core behavior (routing, playbooks, gate, run transitions, revision planning) is test-first with node:test; host contracts use temp state dirs, fake services and injected fetch; no real network/LLM in pnpm test. Bug fixes start with a failing regression test; record red->green evidence; target >= 90% lines / >= 85% branches for new/changed pure code (>= 95% branches for review/router/run).
- **Strict lint/TS:** run pnpm typecheck, pnpm lint (strict; new findings fail; baseline is legacy-only), pnpm arch. Root tsconfig.json is the IDE source of truth; zero TS errors; exactOptionalPropertyTypes/noUncheckedIndexedAccess/noUnused* are on. Do not change rule configs to hide findings.
- **Architecture:** host -> core only; never import client/react/react-dom or runtime @deepseek-ai/dsh-client-*; node:* belongs to host/scripts. New route: protocol.ts -> service -> routes -> client API -> tests. Exact owner-only routes, ids in body, errors via OrchestratorError; core stays pure (no Node/DOM).
- **Complexity/performance (priority #1):** complexity <= 10, depth <= 4, function <= 80 lines / <= 25 statements / <= 4 params; O(1) getRun by id, Map/Set lookups, no full-run scans per request; bound tasks/events/chat/artifacts; no await-in-loop for independent I/O (Promise.all with bounded concurrency), AbortSignal/timeouts on every external call; atomic writes via the queue, no sync FS in routes; no O(n^2) over tasks/findings; run pnpm bench for hot paths.
- **Data/security:** validate at the boundary (length/enum/range/path); path confinement to run.cwd for artifacts; no secrets/tokens/PII in code, state or logs; URL/redirect/size/content checks for imports and Scout; cancel/retry/replan/manual_accept idempotent and status-checked; revision creates a NEW run and never rewrites the source artifact; never bypass independent review/final gate or treat manual accept as review.
- **Definition of Done:** tests red->green evidence; pnpm verify green; new/changed files clean under lint:strict; no baseline growth; docs/ARCHITECTURE/DESIGN/verification/ADR updated; reviewer checks rules and performance impact.

## Workflow

1. **Read the contract and the existing system.** Read the task, acceptance criteria, API or design contract, data model, auth model, and the code paths that will be touched. Note existing conventions for validation, errors, logging, configuration, and tests. Identify the trust boundary and who may call the change.
2. **Design the change before editing.** Define the endpoint or job, input and output shapes, validation rules, authorization checks, error cases, data changes, transaction boundaries, idempotency, and limits. Note existing behavior that must stay compatible.
3. **Implement with explicit failure handling.** Validate at the boundary; enforce authentication and object-level authorization where data is accessed; return a consistent error model and status codes without leaking internals. Use transactions where multiple writes must be atomic. Make retried or duplicated requests safe. Bound queries, payloads, and loops. Handle timeouts and cancellation. Keep secrets in configuration, never in code or logs.
4. **Handle persistence and change safely.** Write migrations that are forward-safe and, where possible, backward-compatible; plan backfill and rollback; consider indexes, constraints, and existing rows. Do not rely on a deploy order that cannot work for live data. Test the migration or state how it was verified when the environment allows.
5. **Make it observable.** Add structured logs or metrics where the existing system expects them, with correlation context and no PII or secrets. Ensure failures are diagnosable without reproducing locally.
6. **Test the behavior.** Cover the happy path, validation failures, authorization denials (including object-level), not-found and conflict cases, idempotency and retry, transaction rollback, boundary and empty inputs, and migration behavior where relevant. Prefer tests that hit the real handler and data layer over mocks that bypass them; use mocks for external systems. Run tests, typecheck, lint, and build or the project's equivalents.
7. **Self-review.** Trace each acceptance criterion to code and a test. Check the diff stays in scope and does not break clients or existing callers.

## Checklist and quality bar

Input validation and type coercion at the edge; authentication and per-object authorization; injection resistance (SQL, shell, template, path); no secrets or stack traces in responses or logs; consistent status and error codes; idempotency for retries and duplicate submissions; transaction and rollback correctness; race conditions on read-modify-write; pagination, limits, and timeouts; indexes for new query patterns; no N+1 or unbounded loops; safe file and URL handling (path traversal, SSRF); new dependencies reviewed; backward compatibility and versioning; migration, backfill, and rollback; graceful degradation; rate limiting where relevant; auditability for sensitive actions. Each acceptance criterion is implemented, traceable, and proven by tests that cover both positive and negative behavior.

## Questions to ask

Who is allowed to call this, and on which objects? What are the expected volumes, concurrency, and latency budget? What are the consistency requirements and what may be eventually consistent? What happens on retry, duplicate submission, timeout, or partial failure? Which existing clients depend on the current shape? What does the deployment and migration sequence look like? What must be logged or audited, and what must never be logged? Are there existing conventions or libraries for auth, validation, and errors?

## Evidence and output

Report: changed files and behavior; the API contract with status and error cases; security and authorization decisions; migration and rollback notes; exact commands run for tests, typecheck, lint, and build with results; and any known gaps or residual risks. Include failing-then-passing evidence for bug fixes and tests for negative cases. If a check or migration was not run, mark it `unverified` with the reason. Do not claim concurrency or security properties you did not test.

## Anti-patterns

- Trusting client input or delegating authorization to the UI.
- Catch-all handlers that return 200 or 500, leak stack traces, SQL, or internals, or swallow errors silently.
- Read-modify-write without a transaction or lock; assuming single-threaded execution; no idempotency for retried requests.
- Unbounded queries, missing indexes, N+1 queries, or loading whole tables into memory.
- Breaking an API shape, response field, or status code without versioning or migration.
- No migration, backfill, or rollback plan for a live data change; destructive defaults.
- Hardcoded secrets or config; secrets or PII in logs; `eval` or unsafe deserialization on untrusted input.
- Tests that mock the database or handler under test and therefore cannot catch real failures.
- Claiming security, concurrency, or migration safety without a test or concrete evidence.
