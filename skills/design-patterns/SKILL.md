---
name: design-patterns
description: "Select the simplest fitting design pattern from the problem and forces, not from the catalog: walk the alternatives ladder, use discriminating questions, compare candidate patterns and a simpler non-pattern option, know when NOT to use a pattern, and record trade-offs. Covers GoF, enterprise/backend and modern frontend/React patterns."
version: 1.0.0
roles: [solution-architect, backend-dev, frontend-dev, reviewer, teamlead]
tags: [design-patterns, gof, strategy, adapter, factory, repository, composition, architecture, refactoring, decision, over-engineering]
source: builtin
trust: curated
---

# Design patterns: choose from the problem, not the catalog

A pattern is a named solution to a recurring problem, valuable for shared vocabulary and studied trade-offs. The most common mistake is applying a pattern without the problem: it adds indirection, layers and ceremony with no benefit. Start from forces and variation, compare against a simpler non-pattern option, then pick. Project rules and the host prompt take precedence over this skill.

## Process (shortlist, then decide)

1. **State the problem without naming a pattern.** What hurts today (change ripples, untestable code, duplication, vendor coupling, complex construction, many subscribers, tangled state)? What varies and what is stable? How many real variants exist now (not hypothetical)? What are the constraints (team conventions, framework, performance/memory, deadlines)?
2. **Walk the alternatives ladder first.** Can the language/framework solve it directly: function value/closure, table/record lookup, composition, dependency injection, options object, generic/type parameter, configuration, middleware chain, React children/context, database constraint/index? If yes, prefer that and stop or keep the pattern as a later refactor.
3. **Classify the force.** Creating objects/families → creational; composing interfaces/structures or crossing boundaries → structural; varying behavior/state/interaction → behavioral; data access/distributed failure → enterprise/integration patterns.
4. **Use the discriminating questions.** What varies and on how many axes? Does something cross a boundary you do not own? Same interface in and out? Who decides the next behavior (caller, object state, chain, hub, unknown subscribers)? Is the structure recursive or a set of stable types with growing operations?
5. **Shortlist 1–2 candidates + the simpler alternative rejected.** For each: fit to forces, cost (indirection, files, test seams), what it makes easy/hard, and how it interacts with existing patterns. If no pattern clearly wins, choose the simpler alternative.
6. **Implement minimally and validate.** Small interfaces/classes/functions at real seams, conventional names, no speculative extension points, tests for both variants, no dead code. Measure/estimate complexity impact (time/memory); patterns must not hide an O(n^2)/N+1 or unbounded cache.
7. **Record the decision.** ADR/design note: problem/forces, candidates, chosen pattern, simpler alternative rejected and why, trade-offs, migration/rollback, affected modules, tests. In code review, verify the pattern still matches the problem.

## Problem → pattern selection map

| Problem / force | Candidate | Simpler alternative to consider first |
|---|---|---|
| Runtime choice among algorithms/rates/validators/exporters | Strategy | map of functions (Record<type, fn>), switch |
| Integrate a third-party API/SDK without leaking it | Adapter (port + adapter) | wrapper function / thin module |
| Create objects whose concrete type depends on config/input | Factory Method / Factory | create() switch/table |
| Complex construction with many optional parts | Builder | options object with defaults |
| Cross-cutting cache/log/retry/auth/validation around an existing interface | Decorator / middleware | higher-order function / wrapper |
| Hide a complex subsystem behind a small API | Facade | a few focused functions |
| Control access, lazy-load or proxy a remote/expensive object | Proxy | lazy getter / explicit loading function |
| Many consumers react to events without knowing each other | Observer / EventEmitter | callback list / framework events |
| Behavior changes with object state; transitions are explicit | State / state machine | enum + switch in one cohesive module |
| Pass a request through candidate handlers | Chain of Responsibility / middleware | ordered array of handlers |
| Recursive part-whole tree (menus, comments, file tree) | Composite | plain nested data + traversal helpers |
| Stable types, growing operations | Visitor | sealed switch / dispatch table |
| Growing types, stable operations | Polymorphism (no Visitor) | interfaces/union methods |
| One axis of variation with whole hierarchies | Bridge | direct composition; often YAGNI |
| Families of related objects without concrete classes | Abstract Factory | Factory + DI; only with multiple families |
| Undo/redo, queue, macro of operations | Command | closures/action objects |
| Simplify interactions among many colleagues | Mediator | direct coordinator module |
| Share one instance globally | Singleton (avoid) | module singleton/DI container; testability first |
| Backend data access from domain | Repository | focused query module/DAO |
| Transaction spanning repositories | Unit of Work | service-level transaction boundary |
| Read/write models diverge heavily | CQRS | same model + projections; only when justified |
| Reliable events across DB + broker | Transactional Outbox | direct publish; only if atomicity needed |
| Multi-step distributed transaction | Saga | single transaction / orchestration; only if required |
| Flaky remote dependency | Circuit Breaker + Retry/Backoff + timeout | simple timeout/retry; measure |
| Reusable UI component API | Composition/compound components, headless primitives | props/options first; composition over boolean explosion |
| Shared UI state across a subtree | Context/Provider + small state slices | lift state/props; local state first |
| UI rendering variants by role/permission | strategy map/policy hook | conditional components |

## Composition and tension

Patterns combine when forces are independent: Adapter + Strategy (swap provider/algorithm), Factory + Strategy (construct policies), Decorator + Factory (wrap built handlers), Repository + Unit of Work, Observer + Mediator (event hub), Chain + Strategy (middleware), State + Strategy (transitions delegate behavior). They fight when overlaid without need: Singleton/Service Locator vs testable DI; Visitor vs frequently added types; Abstract Factory with one family; Repository hiding query needs behind generic CRUD; Decorator stacks that obscure ordering; Observer graphs that make data flow untraceable. Prefer composition over inheritance; depend on abstractions at real seams only.

## When NOT to use a pattern

No real present variation or force; only one implementation and no near-term second; the framework already provides it; a language feature/function/table/DI/composition is simpler; the pattern would add indirection, files or interfaces without removing a concrete pain; you cannot name the simpler alternative rejected; the team cannot test or operate it. Pattern names are vocabulary, not goals: never add a pattern because it is "best practice" or for a hypothetical future.

## Review checklist

Problem/forces and rejected simpler alternative documented? Pattern fits the actual variation axis? No speculative abstractions/extension points? Interfaces small and at real seams? Dependency direction/testability improved? No hidden O(n^2)/N+1/memory growth or lock/coupling introduced? Names/structure conventional and discoverable? Tests cover variants and failure paths? Composition/relationships coherent (no Singleton/Service Locator, no redundant layers)? If no pattern: is the simple solution still cohesive and testable? Missing justification or pattern ceremony without force is a finding (major if it adds complexity/untestability/speculative API).

## Anti-patterns

Pattern-driven development; Abstract Factory with one family; Factory for trivial objects; Singleton/Service Locator global state; god interfaces or leaky adapters; Repository that hides needed queries or forces N+1; Observer/event spaghetti with untraceable flows; premature CQRS/event sourcing/Saga; Decorator stacks no one can reason about; Visitor for growing types; Strategy class per trivial one-line function; copying a pattern from a blog without matching forces; claiming "SOLID" while adding speculative layers (KISS/YAGNI still apply).

## Output

Shortlist (candidate patterns + simpler alternative), chosen decision with reasons, trade-offs, module/file seams and contracts, impact on complexity/memory and tests, rejected alternatives; ADR reference when architecture-relevant.

## References

- GoF, Design Patterns; Refactoring.Guru catalog: https://refactoringguru.cn/design-patterns ; https://refactoring.guru/design-patterns
- patterns.dev (rendering, composition, React patterns): https://www.patterns.dev/
- Martin Fowler — PoEAA and distributed patterns: https://martinfowler.com/eaaCatalog/ ; https://martinfowler.com/articles/patterns-of-distributed-systems/
- Agent-skill sources found and adapted for selection discipline (not copied): https://github.com/bryanus1/agent-skills (design-patterns) ; https://github.com/robsonkades/agent-skills (gof-pattern-selection) ; https://github.com/patternsdev/skills (react-composition)
- Project rules and the host prompt take precedence over this skill.
