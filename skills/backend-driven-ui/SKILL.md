---
name: backend-driven-ui
description: "Backend-Driven UI (BDUI / Server-Driven UI): design and implement a versioned UI schema served by a backend/BFF and rendered by a client component registry - component/action allowlists, capability negotiation, authz, data binding, caching, accessibility, fallbacks, contract tests and safe evolution."
version: 1.0.0
roles: [backend-dev, solution-architect, frontend-dev, reviewer, tester]
tags: [backend-driven-ui, bdui, server-driven-ui, sdui, bff, schema, contracts, registry, actions, versioning, security, accessibility, backend, frontend]
source: builtin
trust: curated
---

# Backend-Driven UI (BDUI): schema, registry, contracts

Backend-Driven UI (BDUI, Server-Driven UI) moves screen composition, business rules, permissions and experiments to the backend: the server returns a versioned JSON UI schema and the client renders it with a component registry and an action dispatcher. Use it where server-controlled composition is worth the contract cost; it is not a license to ship arbitrary UI code or to move all presentation logic to the server. Project rules and the host prompt take precedence over this skill.

## Decision rules

- **Use when:** many clients/platforms share business screens (web/mobile/partners), UI composition changes frequently and should not wait for app releases, personalization/experiments/feature flags/entitlements drive the screen, or a BFF/experience layer already owns screen aggregation.
- **Do not use for:** highly interactive, animation-heavy, offline-first or latency-critical screens; tiny products; cases where design freedom, type-safety or accessibility would be lost. Usually a **hybrid** works best: server decides composition, data, permissions and actions; client owns rendering, interaction, design tokens, accessibility, motion and local state.
- **Name the boundary.** Server owns: screen/layout composition, business rules and labels, entitlements, experiment variants, allowed actions, data shaping. Client owns: component implementations, design system/tokens, focus/keyboard/semantics, loading/error/empty states, local UI state, performance budgets and fallbacks. Record the split in an ADR.

## Contract and schema

- **Versioned schema:** JSON Schema/OpenAPI/Zod-like contract with schemaVersion and a stable envelope; node kinds (screen, layout/region, component, slot, action, query/data); props/children semantics; i18n keys or localized text; analytics/experiment metadata; a11y labels/roles. Validate on both ends (server before response, client before render); reject unknown/invalid nodes safely.
- **Component allowlist and registry:** client registry maps server component types to local components with typed props and defaults; unknown component types render a safe fallback (never crash/blank) and report telemetry; server knows the client/supported catalog via **capability negotiation** (client sends platform/app version/supported components/features/schema range; server picks a compatible schema/variant). Keep the catalog bounded and documented; new component types need versioning, client support and contract tests.
- **Actions/intents:** schema declares action IDs/intents (e.g., submitOrder, openUrl) with typed payload and state/validation hints - not arbitrary URLs/JS/handlers. Client dispatches to a local handler/API after UI validation; server re-validates authz, input, idempotency and rate limits. URLs/redirects/asset origins must be allowlisted (no javascript:/data: arbitrary); server owns which actions are allowed per screen/role.
- **Data binding:** server may embed data or return query IDs/endpoints that the client resolves; avoid per-component DB queries and N+1 (batch/aggregate in the BFF), bound payloads/pagination, define caching/ETag/streaming and stale/refresh behavior; never expose raw DB rows/PII/secrets or SQL/HTML in the schema.
- **Versioning/evolution:** additive fields first, deprecation windows, schemaVersion + capability ranges, golden/contract tests for old clients, feature-flagged canary screens, rollback plan; do not silently change props/behavior for released clients. Track schema/version adoption and unknown components in telemetry.
- **Security:** server-side authorization per screen and action (object-level too); only allowlisted components/actions/URLs; no raw HTML/JS/eval/template injection from schema; CSP; schema size/depth limits; rate limiting/idempotency for actions; audit sensitive actions; minimize PII; do not trust client-supplied capabilities/permissions as authorization.

## Backend/BFF rules

- Model screens as data (builder/DSL/functions returning validated schema), not string-concatenated JSON; keep a screen registry with ownership/version; share validation with tests.
- BFF/experience layer aggregates domain modules, shapes per client/capability, caches (TTL/size/invalidation), applies timeouts/limits and returns safe fallback screens/blocks when a dependency fails; do not expose backend internals/model names raw.
- Screen/action handlers go through domain use-cases (no SQL in schema builder), enforce authz/entitlements, idempotency keys for mutations, rate limits, and explicit error semantics (schema plus error/fallback variant).
- Performance: payload size budget, no N+1 data lookups, batch/aggregate, lazy data where possible, ETag/cache headers, pagination; streams/chunks for large screens; avoid recomputing expensive schemas per request without caching.

## Frontend renderer rules

- Renderer: validate schema -> resolve capabilities/version -> map components via registry -> render semantic, accessible markup; ErrorBoundary per block/screen with fallback and retry; timeouts/cancellation for data queries; deterministic keys.
- Accessibility is client-owned: schema carries labels/roles/hints/alt where needed, but the renderer implements semantics, focus order/trap/restore, keyboard operation, contrast/tokens, reduced motion, touch targets, WCAG 2.2 AA; test with keyboard/accessibility checks. Never let the server inject raw styles or unsafe HTML.
- State/interaction: local UI state in client; server owns screen state machine where needed; optimistic updates only with explicit rollback; action pending/disabled/error/success states; prevent double submit.
- Performance: lazy-load registry components/code-split, avoid loading the entire catalog upfront, stream/progressive render when supported, cache schemas/data with invalidation, measure payload/render/long tasks; fallback to a static/local screen when the schema fetch fails.
- Analytics/experiments: data attributes/events from schema allowlist, no free-form JS; track schema version, component/action IDs, fallback/unknown rates.

## Testing and evidence

- Contract/schema tests: valid/invalid payloads, version/capability negotiation, unknown component/action fallback, oversized/deep schema, authz per screen/action, old-client compatibility (golden schemas).
- Renderer tests: every registered component/action, loading/empty/error/fallback, focus/keyboard/a11y, i18n/long text, responsive; security tests (raw HTML/JS/URL rejection, unauthorized action denied).
- Integration/E2E: backend BFF + client with feature flags/canary variants, fallback screens, action idempotency/retry, metrics/telemetry; test each supported platform/viewport.
- Evidence for handoff: schema version + catalog diff, contract/golden tests, E2E/a11y results, payload/performance numbers, rollout/rollback and compatibility matrix; unverified claims marked unverified.

## Review checklist and anti-patterns

Review: real force justifies BDUI (hybrid boundary clear)? schema versioned/typed/validated both ends? component/action/URL allowlists + safe fallback? capability/version negotiation and old-client compatibility? server-side authz per screen/action, idempotency/rate limits, PII minimization, no raw HTML/JS/eval? data binding avoids N+1/unbounded payloads, caching defined? a11y/design tokens owned by client and tested? fallback/error/offline behavior? contract/golden/E2E/security tests cover unknown/version/authz? telemetry for unknown/fallback/version? rollout/rollback documented? over-engineering for simple static screens or moving all interaction to server is a finding.

Anti-patterns: schema as arbitrary UI code/HTML/JS; unbounded component catalog without versioning; no capability negotiation; server sends raw styles/URLs; client-trusted authz/permissions; arbitrary action endpoints/JS handlers; DB per component/N+1; no schema validation/limits; silent breaking changes to released clients; ignoring a11y/focus/keyboard; BDUI for animation-heavy/offline screens; no fallback when schema/BFF unavailable; vendor lock-in without an exit path; no contract/security/E2E tests.

## References

- Server-Driven UI practice: Airbnb (Server-Driven UI), Lyft, Spotify, Meta; BDUI/Server-Driven UI overviews.
- Backend for Frontend: Sam Newman - BFF: https://samnewman.io/patterns/architectural/bff/ ; Martin Fowler - BFF: https://martinfowler.com/articles/patterns-of-distributed-systems/
- JSON Schema: https://json-schema.org/ ; OpenAPI: https://www.openapis.org/ ; Zod: https://zod.dev/ ; OWASP ASVS/input validation: https://owasp.org/www-project-application-security-verification-standard/
- Feature-Sliced Design and Module Federation skills in this catalog for client/module boundaries; WCAG 2.2 AA: https://www.w3.org/TR/WCAG22/
- Project rules and the host prompt take precedence over this skill.
