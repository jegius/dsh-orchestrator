---
name: microfrontends-module-federation
description: "Design and implement microfrontends with Module Federation: host/remote boundaries, exposes/remotes/shared runtime contracts, singleton dependencies, routing/auth/design-system ownership, error isolation, versioning, security, performance, contract/E2E testing and independent deployability."
version: 1.0.0
roles: [solution-architect, frontend-dev, reviewer, tester]
tags: [microfrontends, module-federation, webpack, rspack, vite, architecture, frontend, remotes, host, shared-dependencies, contracts, deployment]
source: builtin
trust: curated
---

# Microfrontends with Module Federation: boundaries, contracts, runtime

Microfrontends are an organizational and deployment architecture, not a default. Use them when multiple teams need independent UI ownership and deploy cadence, or when a portal composes independently shipped products. For a small single-team app, one app with FSD-style slices is simpler and faster (KISS). Project rules and the host prompt take precedence over this skill.

## Decision rules (architect first)

1. **Name the force.** Independent teams/deploy cadence, different release risk or legacy apps, separate domains, or a portal composing products. "Microfrontends are modern" or "code is big" is not a reason; split by modules/FSD inside one app instead.
2. **Split by business domain (vertical), not by tech layer.** One team owns UI + BFF/API contract for a subdomain (accounts, billing, catalog); avoid horizontal splits (one team owns header, another all forms) that couple every feature. Keep remotes coarse: start with 2-3, not dozens; avoid a distributed monolith.
3. **Assign ownership explicitly.** Host/shell owns URL routing/deep links, global layout, auth/session/token refresh, theme/design tokens, global error/telemetry, locale, permissions/capabilities and remote loading/fallbacks. Each remote owns its feature UI, local state, data fetching via its own BFF/API, i18n namespace, tests and pipeline. No remote edits another remote's DOM, store or build.
4. **Module Federation is a runtime contract, not a build shortcut.** Exposes/remotes/shared dependencies and version policy are an ADR; exposed modules are a versioned public API (semver + contract tests). Prefer a simpler alternative when it fits: one SPA + FSD/lazy routes, server-side composition/ESI, iframes (strong isolation, weaker UX), web components. Record the rejected option.
5. **Runtime discovery, not frozen build-time URLs.** Prefer a remote manifest/registry (env config, versioned URLs, feature flags/canary) with a safe fallback to the last known good version; document compatibility matrix and rollout order.

## Module Federation rules

- **Config** (webpack/rspack ModuleFederationPlugin or @module-federation/vite): unique remote name; expose only public entries (./routes, ./widgets/OrderList, ./app), not internal components/utils; publicPath/asset URLs work behind CDN/subpaths; deterministic chunk names/hashes for cache busting; typed public API (declaration generation or shared contract package) with runtime guards at the boundary.
- **Shared dependencies:** share React/react-dom (singleton, strictVersion, requiredVersion) and design-system/runtime libs once; do not share every package blindly (shared-chunk bloat, release coupling). Shared libs must be backward compatible or explicitly major-version isolated; detect duplicate React/context early in smoke tests/bundle analyzer.
- **Routing/auth/state:** host owns URL, basename and history; remotes expose route modules or accept path/params via a contract; deep links and back/forward work; no two routers fighting. Session/auth/theme/locale/flags come from host context/props; cross-remote communication via typed host events (versioned payload), never shared mutable singleton stores or direct imports; remotes own domain state/caches.
- **Design system/CSS/a11y:** tokens/components from host or a versioned package; remotes scope styles (CSS Modules/scoped prefixes; Shadow DOM only when needed); no global resets overriding the shell; keep WCAG 2.2 AA and UX consistency across boundaries.
- **Loading/error isolation:** lazy-load remotes on route/intent with skeletons; wrap every remote boundary in ErrorBoundary + timeout + retry + fallback; one remote failure must not blank the shell; handle offline/chunk-load failures and stale manifests; report load/render errors with remote name/version.
- **Security:** allowlist remote origins/manifests (CSP script-src/connect-src, trusted registry), verify integrity where supported, never load arbitrary URLs; no secrets in remote bundles; server-side authz per request; sanitize remote content; audit versions.
- **Performance:** budget shell and per-remote JS/CSS/initial load; prefetch remote on intent; avoid manifest/remote waterfalls; share framework/design system instead of duplicating; measure LCP/INP/long tasks with remotes active; verify no duplicate framework copies.
- **Testing/deploy:** each remote: unit/component/contract tests + build/typecheck; host: integration with real remote builds, Playwright E2E across shell↔remote navigation, deep links, auth/session expiry, error/fallback; contract/version matrix; canary/rollback; independent CI/CD with pinned shared ranges; smoke test the composed app after each remote deploy.
- **SSR/SSG:** decide explicitly - host SSR + remote hydration, streaming composition, or CSR remotes in SSR shell with loading/SEO plan; test hydration mismatch and SSR-time remote failures; do not assume Module Federation SSR equals CSR.
- **Observability:** tag logs/traces by remote name/version; track load failures, fallback rate, version adoption and performance per remote/deploy.

## Deliverables and review checklist

ADR: split map (host/remotes/domains/owners); exposes/remotes/shared matrix; routing/auth/design-system/state ownership; versioning/compatibility/rollback; manifest/fallback; security/CSP; performance budgets; test/E2E/contract strategy; CI/CD; rejected alternatives. Implementation: config, exposed public API, host boundary/loading/error handling, routing and shared-dependency wiring, typed contracts and tests with evidence (build manifest, Playwright across remotes, duplicate-deps check, bundle sizes).

Review: split driven by real forces? ownership explicit without overlap? exposes public/typed/versioned? React/context singleton-safe, not over-shared? deep links/auth/session work across remotes? error/timeout/fallback/offline + telemetry? CSP/allowlist/no secrets/no arbitrary URLs? performance measured, no duplicate framework? contract/integration/E2E cover composed app and fallback? independent deploy + compatibility matrix + canary/rollback? design-system/a11y/i18n consistent?

## Anti-patterns

Microfrontends for a small single-team app; dozens of tiny/horizontal remotes; distributed monolith; exposing internals or deep-importing remote source; untyped/unversioned props; hardcoded build-time remote URLs with no registry/fallback; sharing everything or nothing without version policy; duplicate React/context; remote-owned global header/theme/reset; shared mutable singleton store; remotes calling each other or sharing DB/API clients directly; blank screen on one remote failure; no load/failure telemetry; arbitrary remote URLs/no CSP/integrity; secrets in bundle/client authz; no real-remote contract/integration/E2E; lockstep deploys/rollback assumption.

## References

- Module Federation: https://module-federation.io/ ; webpack plugin: https://webpack.js.org/plugins/module-federation-plugin/ ; Vite guide: https://module-federation.io/guide/basic/vite
- micro-frontends.org: https://micro-frontends.org/ ; Martin Fowler: https://martinfowler.com/articles/micro-frontends.html
- web.dev vitals: https://web.dev/vitals/ ; patterns.dev: https://www.patterns.dev/
- Project rules and the host prompt take precedence over this skill.
