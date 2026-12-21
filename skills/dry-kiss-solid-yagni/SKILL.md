---
name: dry-kiss-solid-yagni
description: "Apply DRY, KISS, SOLID and YAGNI pragmatically: single source of truth without coincidental coupling, simplest working design, SOLID at real seams without ceremony, no speculative features/abstractions, rule of three and just-in-time refactoring. Use by frontend/backend developers and reviewers."
version: 1.0.0
roles: [frontend-dev, backend-dev, reviewer, solution-architect]
tags: [clean-code, dry, kiss, solid, yagni, design-principles, refactoring, simplicity, architecture]
source: builtin
trust: curated
---

# DRY, KISS, SOLID, YAGNI: heuristics, not dogma

These principles reduce cost of change, not maximise a score. Default order: **KISS and YAGNI first**, **DRY for knowledge**, **SOLID at real seams**; project rules, architecture and host prompt win. For every abstraction/pattern ask: what concrete requirement or known constraint does it serve? If the answer is hypothetical, delete it.

## 1. KISS — simplest thing that works

Choose the simplest design satisfying current requirements plus concrete constraints (security, accessibility, data integrity, performance budgets, compatibility). Prefer readable straight-line code, plain data structures, a few well-named functions and existing patterns over frameworks/layers/patterns for their own sake. If a simple feature needs a diagram, or an abstraction has one implementation and one caller, simplify. Boring obvious code beats clever code. Reject `Manager`/`Factory`/`Strategy`/event-bus layers unless a real second variant, boundary or independent change frequency exists. Robustness stays proportional: validate untrusted input, handle expected failures, keep invariants — no speculative retries/caches/queues/config. Simplicity never excuses missing a11y/error/security requirements.

## 2. YAGNI — build what is needed now

Do not implement features, options, config flags, extension points, public APIs or generic frameworks for imagined futures. No unused params/props, dead code, commented-out alternatives or "just in case" hooks; delete what the change obsoletes. Decide just in time: when a second real variant arrives, refactor then (rule of three). Prefer a small local solution over a general guess. Keep an obvious seam only when the task/architecture explicitly requires an extension point or boundary. YAGNI is not negligence: security/privacy/a11y constraints, migrations, observability and error contracts are not speculative. When in doubt, state the assumption and record the future trigger as a follow-up.

## 3. DRY — one source of truth for knowledge

DRY is about duplicated **knowledge/rules** (business rule, validation, token palette, API contract, error mapping, format), not syntactic similarity. Extract when the same rule changes together or repeats three times with real drift risk; keep knowledge near its source of truth (constants, schema, design tokens, shared validators, typed API client). **Do not DRY coincidental similarity:** blocks that look alike but change for different reasons should stay separate; a parameter-heavy helper or boolean-mode merge of unrelated behaviour is worse than duplication. Frontend: share tokens/components/hooks/selectors/formatters for repeated UI rules; avoid copy-pasted state/error handling. Backend: one validation/auth/error-shape source, shared schema/types, one place for persistence/transaction rules; no copy-pasted queries. Tests: factories/helpers for repeated setup, but no opaque mega-fixture hiding what a test needs. Extracted units stay deep and narrow, named by the rule they own; update all callers/tests in the same change.

## 4. SOLID — pragmatically, at real seams

- **SRP:** one reason to change per function/module/component. Validation + persistence + formatting = several reasons; split by responsibility (pure rule, side-effect adapter, view). If describing it needs many "and"s, split — but not so far that one behaviour scatters across files.
- **OCP:** extend by composing/adding a strategy/handler when a real second case exists; no plugin systems/switches for hypothetical variants.
- **LSP:** implementations/subtypes honour the same contract — no surprise exceptions, narrower inputs, stronger preconditions or changed return shapes. Critical for API clients, adapters, strategies, storage and test fakes; if two implementations cannot be swapped, split the interface.
- **ISP:** consumer-facing interfaces/props/ports stay small and specific; never force unused methods/props. Split read/write or command/query contracts when consumers differ; no `any`/optional fields to satisfy a fat type.
- **DIP:** depend on abstractions at real boundaries (time, randomness, IDs, network/HTTP client, DB/repository, storage, navigation, external services) so logic is testable/swappable; inject them (or use project fixture/DI patterns). Do not wrap every helper in an interface; pure internal logic needs no layer. Frontend: API client/adapter, selectors/hooks, presentational components; backend: use-case/service depends on repository/clock/notifier contracts, tests use fakes/temp adapters.
- SOLID is a lens, not a scorecard: never add interfaces/layers just to satisfy a letter, and never sacrifice readability or YAGNI for ceremony it does not earn.

## 5. Trade-offs and just-in-time refactoring

| Principle | Default | When to bend | Overdone signal |
|---|---|---|---|
| KISS | Simplest readable solution | Real constraints (security, a11y, integrity, scale) need more | Diagram/abstraction for a trivial feature |
| YAGNI | Only what is required | Explicit near-term extension point/contract in task/architecture | Flags/options/hooks with one user |
| DRY | One source of truth for repeated knowledge | Similar code changes for different reasons | Parameter-heavy helper merging unrelated cases |
| SOLID | Pragmatic SRP/DIP at seams; small interfaces | Simple local code where indirection costs more | Interface-per-function; one-impl abstractions |

Refactor just in time: rule of three, second real variant, second reason to change, real boundary to isolate, or bug from duplicated knowledge. Refactors are behaviour-preserving, small and test-covered.

## 6. Review checklist and anti-patterns

Ask for evidence: what requirement does this abstraction serve? What changes together (DRY)? Is there a simpler design (KISS)? Anything speculative/dead (YAGNI)? One reason to change per responsibility (SRP)? Implementations honour the same contract (LSP)? Minimal interfaces/props (ISP)? Real boundaries isolated/injected (DIP)? Cite `file:line`, severity, required fix. Speculative abstraction/dead code, copied-rule drift, god module, fat interface, broken substitution, unnecessary indirection are real findings; taste is not a blocker unless it harms change cost/readability. Report refactors done and debt/future triggers left as follow-ups.

Anti-patterns: over-engineering (layers/factories/patterns for one use), premature generalisation, speculative config/flags, dead code kept "for later", DRYing coincidence into a monster helper, god objects/modules, fat interfaces/`any` contracts, LSP-violating overrides/fakes, DIP ceremony around pure helpers, copy-pasted business rules drifting across handlers/components, and "clean" rewrites that change behaviour or exceed scope.

## References

Martin Fowler — Yagni (https://martinfowler.com/bliki/Yagni.html), Duplication (https://martinfowler.com/bliki/Duplication.html); KISS (https://en.wikipedia.org/wiki/KISS_principle), DRY (https://en.wikipedia.org/wiki/Don%27t_repeat_yourself), SOLID (https://en.wikipedia.org/wiki/SOLID), The Pragmatic Programmer, Clean Architecture, wpank/ai clean-code and Lukk17/agent-standards coding-standards practices. Project rules and the host prompt take precedence.
