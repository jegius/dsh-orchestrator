---
name: feature-sliced-design
description: "Feature-Sliced Design (FSD) for frontend architecture and backend/BFF module alignment: layers app/pages/widgets/features/entities/shared, slices and segments, public APIs, strict downward import rules, boundary enforcement, migration, testing, and mapping FSD boundaries to modular backend/vertical slices and API contracts."
version: 1.0.0
roles: [frontend-dev, backend-dev, solution-architect, reviewer, tester]
tags: [feature-sliced-design, fsd, architecture, frontend, modules, boundaries, public-api, imports, vertical-slices, modular-monolith, bff]
source: builtin
trust: curated
---

# Feature-Sliced Design: layers, slices, public APIs

FSD is a method for splitting an application by business meaning and dependency direction. It is not a folder-name contest: its value is explicit boundaries, one-way imports, isolated slices and stable public APIs that keep changes local. Project rules and the host prompt take precedence over this skill.

## When to use (and when not)

- Use for medium/large frontends with multiple features/teams, growing pages and cross-cutting entities; for a new app from the start, or as a migration path for a tangled codebase (migrate feature by feature, not a big-bang rename).
- Do not cargo-cult it for a tiny app (KISS) or as a reason for dozens of one-file slices; avoid mixing FSD with a different architecture (e.g., random global stores or pages importing each other's internals).
- FSD is a frontend method. Backend teams should adopt the **principles** (vertical feature modules, public API, no cross-module internals/DB, shared kernel) and align API/BFF contracts with frontend slices/features; do not blindly copy frontend layer names onto server code.

## Layers and dependency direction

Top (app) may depend on lower layers; lower layers never import higher ones; modules on the same layer must not cross-import each other's internals.

| Layer | Owns | May import |
|---|---|---|
| app | providers, routing, global styles/tokens, error boundary, entry, auth bootstrap | everything below |
| pages | route-level composition, page data loading/params | widgets, features, entities, shared |
| widgets | composite UI blocks (header, sidebar, feed) | features, entities, shared |
| features | user actions/business scenarios (add-to-cart, login, export) | entities, shared |
| entities | business entities (user, order, product) model/UI/API | shared |
| shared | framework-agnostic primitives: UI kit, lib, API client, config, i18n, assets - **no business logic** | only external packages/shared |

- **Slices** are business units inside a layer (e.g., features/export-report, entities/order, widgets/order-table). Keep a slice cohesive; one slice = one responsibility.
- **Segments** inside a slice: ui (components), api (requests/contracts), model (types, state, selectors, business rules), lib (helpers), config, assets. Use only segments that exist; delete empty ones.
- **Public API:** every slice exposes index.ts (and optional route/public entry) with only what other slices may use; import from the slice public API (alias like @features/export-report), never deep paths/components/model internals; keep exports minimal and documented; public API is a contract (breaking it is a cross-team change).
- **Cross-imports:** same-layer slices do not import each other (neither by relative deep path nor public API) unless a documented composition layer (app/pages) wires them; avoid @x cross-import hacks; extract shared entity/feature or compose at a higher layer.

## Structure and enforcement

Indented example (adapt names to the repo):
    src/app/            providers, router, styles, entry
    src/pages/          dashboard/, order-details/
    src/widgets/        app-header/, order-table/
    src/features/       export-report/{ui,api,model,lib,index.ts}
    src/entities/       order/{ui,api,model,index.ts}
    src/shared/         ui/, lib/, api/, config/, i18n/, assets/

- Use path aliases + a boundary checker in CI: ESLint @feature-sliced/eslint-config or steiger, dependency-cruiser rules, or a custom import-lint; forbid upward imports, same-layer cross-imports, deep imports into another slice, cycles and forbidden shared business logic. Enforcement must fail CI, not live in a wiki.
- Keep shared/ui genuinely reusable/presentational (tokens/components), shared/api transport/contract primitives; business rules belong to entities/features/model. A growing "shared/utils" dumping ground is a smell.
- State: local state in slices; cross-feature orchestration in app/pages or a documented store slice; no hidden global singletons; selectors/derived state in model; keep server state at the slice that owns the data/contract.
- Routes: pages own route composition; widgets/features receive props/context and do not read the router arbitrarily; deep links/back/forward still work.
- Tests: unit tests next to slice model/lib; component/integration tests through the slice public API; page/feature E2E via Playwright covering routes, states, errors; boundary/import tests in CI; fixtures stay deterministic.

## Mapping to backend, BFF and microfrontends

- **Backend / BFF:** map each frontend feature/slice to a backend module or vertical slice with its own public API (routes/service/contracts), model/domain and persistence boundary; one module's tables/repositories are not accessed by another module directly; share only a kernel (auth, errors, logging, ids). Align endpoint names/DTOs with frontend features/entities; versioned contracts/types (OpenAPI/JSON Schema/Zod/generated clients); avoid a single god-service with cross-module joins; transactions that span modules are explicit orchestration, not hidden coupling.
- **BFF:** one BFF/experience API per client/feature group aggregates backend modules and shapes responses for the UI; do not leak backend DB models to slices; cache/limits/timeouts belong to BFF.
- **Microfrontends:** a remote is usually an app/pages group or a business domain; put only framework/design-system primitives in a shared package; never share business entities/features across remotes via deep imports - use versioned contracts/events; each remote keeps its own FSD layers/slices.
- **Architecture deliverables:** layer/slice/segment map, dependency/import matrix, public APIs, route/ownership map, shared/uikit boundaries, backend/BFF module mapping and contracts, migration plan (strangler: new features FSD-first, move old code behind public APIs), enforcement tooling, tests, rejected alternatives.

## Review checklist

Layers respected (no upward/same-layer cross-imports, no deep imports)? Public APIs minimal and stable; barrels do not leak internals? Business logic in entities/features/model, not shared/ui or pages? Shared is presentational/framework primitives only? Slices cohesive, not one-file fragmentation; no cycles? Boundary enforcement wired in CI and passing? State/local ownership and server contracts aligned? Tests through public API + E2E for routes/states? For backend: module public APIs, no cross-module DB, contracts aligned with features, transaction boundaries explicit? For microfrontends: shared package limited to primitives, no cross-remote business imports? Migration plan incremental, not a big-bang rename? Over-engineering/pattern ceremony is a finding; missing boundaries where coupling already hurts is a finding too.

## Anti-patterns

Folder names without import enforcement; pages importing other pages' internals; features importing features/entities importing features; shared as a dumping ground or with business rules; giant index barrels exposing everything; entities owning page-specific UI; global store/event spaghetti hiding dependencies; one-file slice explosion; cargo-culting FSD onto backend folder names; cross-module DB access or god services; mixing designs/fallbacks mid-migration; using public API as a pass-through to internals.

## References

- Feature-Sliced Design: https://feature-sliced.design/ ; docs/import rules: https://feature-sliced.design/docs/reference/layers ; https://feature-sliced.design/docs/reference/slices-segments
- Steiger linter: https://github.com/feature-sliced/steiger ; ESLint config: https://github.com/feature-sliced/eslint-config ; dependency-cruiser: https://github.com/sverweij/dependency-cruiser
- Vertical Slice Architecture (Jimmy Bogard): https://www.jimmybogard.com/vertical-slice-architecture/ ; Martin Fowler - Modular Monolith / BFF: https://martinfowler.com/articles/patterns-of-distributed-systems/ ; https://samnewman.io/patterns/architectural/bff/
- Project rules and the host prompt take precedence over this skill.
