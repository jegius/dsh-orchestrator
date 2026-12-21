---
name: clean-code
description: "Write and review clean, maintainable code: naming, small cohesive functions/modules, boundaries, duplication vs DRY, error handling, complexity budgets, code smells and safe refactoring. Use by frontend/backend developers and reviewers."
version: 1.0.0
roles: [frontend-dev, backend-dev, reviewer, solution-architect]
tags: [clean-code, maintainability, refactoring, solid, code-smells, readability, complexity, naming, design]
source: builtin
trust: curated
---

# Clean code: make the next change easy

Clean code is easy to read, change, test and delete. Optimise for the next engineer, not for cleverness. Project rules (files <=300 lines, functions <=80 lines / <=25 statements / <=4 params, complexity <=10, nesting <=4, strict lint/TS, architecture layers, no eslint-disable/@ts-ignore/as any) are binding and win; read AGENTS.md, DEVELOPMENT_RULES and the surrounding code first.

## 1. Read, then fit the design

- Read the task/acceptance criteria and the code you will touch plus callers, neighbours, tests and conventions. Match the existing naming, error model, patterns and tokens; no parallel style or new dependency for a local problem.
- Put logic in the layer that owns it (pure domain/selector/service vs UI vs transport); keep dependency direction and boundaries intact. If the change does not fit, report the gap instead of forcing it.
- Prefer deleting/simplifying/reusing existing helpers over adding; check whether the behaviour already exists before duplicating.

## 2. Naming and readability

- Intention-revealing, pronounceable, searchable names in the domain vocabulary. Booleans read as questions (isReady, canRetry); functions are verb phrases; avoid misleading, generic (data, info, temp, helper, manager) or abbreviated names.
- Flat nesting (<=3-4 levels), early returns, top-down flow, one level of abstraction per function, no clever one-liners, no hidden side effects. Comments explain **why** (invariant, constraint, trade-off, decision) — not what the code says. Delete commented-out code and stale TODOs.
- If a function needs section comments to explain it, extract the sections.

## 3. Functions, modules, data

- Small cohesive functions (~5-30 lines; hard caps are ceilings): <=3 params (max 4), options object when genuinely needed, no boolean flag parameters that switch behaviour — split functions.
- Command-query separation: compute/return **or** mutate explicitly, not both silently; make side effects obvious in names (save/send/set); keep pure logic pure (easy to test). Return values/errors rather than mutating shared state.
- Deep modules, narrow interfaces: hide complex logic behind a small stable contract; do not leak DB rows, transport types or internal flags across boundaries. Compose small pieces; composition over inheritance; no premature abstraction for one caller.
- Honest duplication: extract when the same knowledge changes together or a rule repeats; never DRY coincidental similarity into a parameter-heavy helper. Three similar lines beat the wrong abstraction.
- Errors: fail fast on invariants/programmer errors; typed, actionable errors for expected failures; never swallow exceptions or silently return null when absence is an error; no exceptions for normal flow; clean up resources (try/finally, AbortSignal, dispose).
- Data: minimal mutable state, single source of truth, copy at boundaries, no derived-state duplication, stable keys/IDs; validate untrusted input at entry, escape at output, never trust client-side authorization.

## 4. Complexity and code smells

Stay within project budgets; never suppress lint/type/arch rules. Fix the cause of: long functions/blocks, deep nesting, god objects/modules, feature envy, primitive obsession, long parameter lists, boolean traps, duplicated conditionals, shotgun surgery, divergent change, speculative generality, dead code, magic numbers/strings, hidden temporal coupling, catch-all errors, leaky abstractions, inconsistent patterns. If a file grows past budget, decompose by responsibility (pure logic, hook/service, adapter, view) — do not compress lines.

## 5. Refactoring discipline

- Refactor in small behaviour-preserving steps under green tests; never mix a risky refactor with a behaviour change in one opaque diff. Missing tests? Add characterisation tests first. Keep diffs focused: no drive-by renames/reformats; small PRs (<=5 files, <=300 changed lines/file).
- Safe moves: extract function/module, inline, rename, introduce parameter object, guard clauses, replace magic literal with token, replace conditional with polymorphism only when it earns it. Run focused + relevant tests, typecheck, lint after each step; keep the build green.
- Boy-scout improvements stay inside the touched scope; report unrelated debt as follow-up.

## 6. Evidence and review

Report: what changed and why; key design decisions; duplication/debt intentionally left; behaviour-preserving refactors; typecheck/lint/arch/test commands and results; gaps. Reviewers cite file:line, severity and required fix; stylistic preferences are not blockers unless they violate project rules or genuinely harm maintainability; never claim clean code while budgets/lint fail or suppressions were added.

## References

Clean Code (Robert C. Martin), clean-code-javascript (https://github.com/ryanmcdermott/clean-code-javascript), Refactoring (Martin Fowler, https://martinfowler.com/books/refactoring.html), A Philosophy of Software Design (Ousterhout — deep modules/complexity), Google Engineering Practices — Code Review (https://google.github.io/eng-practices/review/), SOLID/composition principles, and this repo's AGENTS.md/DEVELOPMENT_RULES/TDD/architecture docs. Project rules and the host prompt take precedence.
