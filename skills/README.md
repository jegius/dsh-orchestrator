# Built-in skills library

Curated `SKILL.md` instructions shipped with DSH Orchestrator. Skills are the method layer of a run: the role prompt says who the agent is, the task prompt says what to deliver and how it is validated, and the selected skills say how to investigate, build, and review. The catalog is not injected wholesale — the router and playbooks select a small set per task (selection/review policies cap at 4 skills; the rendered skill block has a 108,000-character budget per prompt so rich design/engineering skills fit together), so each skill is written to stand alone or alongside `review-core`.

All 34 skills in this directory are **built-in** (`source: builtin`) and **curated** (`trust: curated`). They are read-only baseline content shipped in the package. User edits and imported skills live in the user's skill store and never rewrite this directory.

## Index

| ID | Purpose | Intended roles | Tags |
|---|---|---|---|
| [`planning`](planning/SKILL.md) | Turn a request into an executable, validated task DAG: stages, roles, skills, dependencies, write scopes, acceptance criteria, and review gates. | teamlead, solution-architect | planning, decomposition, dag, delivery, teamlead |
| [`requirements`](requirements/SKILL.md) | Convert a request into numbered requirements, scenarios, edge cases, assumptions, non-goals, and testable acceptance criteria. | system-analyst, teamlead | requirements, acceptance-criteria, edge-cases, specification |
| [`architecture`](architecture/SKILL.md) | Design boundaries, contracts, data flows, failure/security, migration, risks, alternatives and ADR — within baseline layers, <=300-line decomposition, TDD and performance budgets. | solution-architect, teamlead | architecture, adr, contracts, risks, design, rules |
| [`research`](research/SKILL.md) | Frame subquestions, gather and cross-check sources, and synthesize a cited answer with calibrated uncertainty. | researcher, system-analyst | research, synthesis, sources, citations, analysis |
| [`source-verification`](source-verification/SKILL.md) | Verify each claim and citation (existence, authority, quote, date, support, independence) and produce a ledger plus corrections. | researcher | research, verification, citations, fact-check, evidence |
| [`ui-ux-design`](ui-ux-design/SKILL.md) | Distinctive, high-craft UI direction: brief/subject grounding, typography, color, composition, motion, states, anti-template critique and visual evidence. | frontend-dev, solution-architect, tester, reviewer, teamlead | ui, ux, design, visual, typography, color, layout, motion, craft, branding, frontend |
| [`ux-flows`](ux-flows/SKILL.md) | UX architecture: users/jobs, journeys, information architecture, navigation, interaction patterns, content/microcopy, states and usability validation. | system-analyst, solution-architect, frontend-dev, tester | ux, flows, journey, information-architecture, usability, navigation, forms, content, microcopy |
| [`design-system`](design-system/SKILL.md) | Semantic design tokens (color/type/space/radius/elevation/motion), light/dark themes, breakpoints, component anatomy/states, consistency and documentation. | frontend-dev, solution-architect, reviewer, tester | design-system, tokens, components, theming, dark-mode, typography, color, spacing, consistency |
| [`accessibility`](accessibility/SKILL.md) | WCAG 2.2 AA inclusive UI: semantics, keyboard/focus, forms/errors, ARIA patterns, contrast, motion, touch targets, zoom/reflow and testing evidence. | frontend-dev, tester, reviewer, solution-architect | accessibility, a11y, wcag, keyboard, focus, screen-reader, contrast, forms, inclusive |
| [`web-design-review`](web-design-review/SKILL.md) | Evidence-based UI/UX audit: visual craft/direction, design-system consistency, states, responsive/mobile, light/dark, WCAG 2.2 AA, content/i18n, motion, performance and screenshot/keyboard/measurement evidence. | reviewer, teamlead, tester, frontend-dev | review, ui, ux, design-review, guidelines, audit, accessibility, responsive, visual-qa, web-interface |
| [`clean-code`](clean-code/SKILL.md) | Write/review clean, maintainable code: naming, small cohesive functions/modules, deep modules/boundaries, honest DRY, error handling, complexity budgets, code smells, safe refactoring. | frontend-dev, backend-dev, reviewer, solution-architect | clean-code, maintainability, refactoring, solid, code-smells, readability, complexity, naming |
| [`clean-readability`](clean-readability/SKILL.md) | Readability rules: ban single-letter variables/cryptic abbreviations, repo indentation/formatting, naming/imports/structure, test-code style. | frontend-dev, backend-dev, reviewer, solution-architect | clean-code, readability, naming, formatting, indentation, style, lint, id-length, code-review |
| [`dry-kiss-solid-yagni`](dry-kiss-solid-yagni/SKILL.md) | Pragmatic DRY/KISS/SOLID/YAGNI: knowledge DRY (rule of three, not coincidence), simplest design, SOLID at real seams without ceremony, no speculative abstractions/dead code. | frontend-dev, backend-dev, reviewer, solution-architect | clean-code, dry, kiss, solid, yagni, design-principles, refactoring, simplicity, architecture |
| [`tdd`](tdd/SKILL.md) | Test-first Red-Green-Refactor: test lists, baby steps, behaviour-focused deterministic tests, test doubles, frontend/backend recipes, anti-patterns. | frontend-dev, backend-dev, tester, reviewer | tdd, red-green-refactor, test-first, test-design, determinism, unit, integration, mutation |
| [`frontend`](frontend/SKILL.md) | Implement and verify complete, accessible UI states, API integration, responsiveness, i18n, and behavioral tests — under project rules: <=300 lines, TDD, strict lint/TS, performance budgets, client->core. | frontend-dev, tester | frontend, ui, accessibility, react, state, tdd, performance, architecture, lint |
| [`frontend-testing`](frontend-testing/SKILL.md) | Test frontend behaviour at the right level: pure logic node:test, components via accessible roles/user events, MSW/transport mocks, async/error/states, keyboard/a11y, Playwright handoff. | frontend-dev, tester | frontend, testing, unit, component, integration, testing-library, user-event, msw, accessibility, tdd |
| [`backend`](backend/SKILL.md) | Implement APIs, data, and services with validation, authorization, transactions, security, and tests — under project rules: <=300 lines, TDD, strict lint/TS, performance budgets, host->core. | backend-dev, tester | backend, api, database, security, concurrency, tdd, performance, architecture, lint |
| [`backend-testing`](backend-testing/SKILL.md) | Test backend behaviour: domain units, real-router integration with temp DB/transactions, API contracts/authz/idempotency/concurrency, Testcontainers/Pact/property tests, determinism. | backend-dev, tester | backend, testing, integration, contract, api, database, testcontainers, idempotency, concurrency, tdd |
| [`testing`](testing/SKILL.md) | Build a requirement/risk test matrix and execute it with TDD/deterministic contracts/Playwright evidence; detect false greens, flakiness and hot-path regressions. | tester, frontend-dev, backend-dev | testing, quality, regression, edge-cases, evidence, tdd, performance |
| [`playwright-e2e`](playwright-e2e/SKILL.md) | Automate browser/E2E with Playwright: test design, accessible locators, web-first assertions/auto-wait, fixtures/POM, storageState, API/network setup, visual/a11y, CI/trace/sharding, flake debugging and evidence. | tester, reviewer, frontend-dev | playwright, e2e, automation, testing, ui, browser, locators, fixtures, accessibility, visual, ci, flake |
| [`algorithmic-complexity`](algorithmic-complexity/SKILL.md) | Time/memory complexity as a correctness property: constraints-first, Big-O time/space, data-structure selection, memory accounting, evidence and handoff; review checklist and anti-patterns. | frontend-dev, backend-dev, solution-architect, system-analyst, tester, reviewer, teamlead | algorithms, complexity, big-o, time-complexity, space-complexity, memory, data-structures, performance, optimization |
| [`frontend-algorithms`](frontend-algorithms/SKILL.md) | Frontend time/memory efficiency: JS data structures, render/reconciliation cost, DOM/layout/reflow, events, network, virtualization, bounded caches, leak cleanup and Profiler evidence. | frontend-dev, tester, reviewer, solution-architect | frontend, algorithms, complexity, memory, react, rendering, dom, virtualization, leaks, performance |
| [`backend-algorithms`](backend-algorithms/SKILL.md) | Backend time/memory efficiency: request-path complexity, indexes/EXPLAIN, N+1, batching, caching, streaming/backpressure, bounded queues/concurrency and memory growth. | backend-dev, tester, reviewer, solution-architect | backend, algorithms, complexity, memory, database, indexes, n+1, streaming, caching, concurrency |
| [`design-patterns`](design-patterns/SKILL.md) | Choose the simplest fitting pattern from problem/forces: alternatives ladder, discriminating questions, problem→pattern map (GoF + enterprise + frontend), when NOT to use, composition/tension, review checklist. | solution-architect, backend-dev, frontend-dev, reviewer, teamlead | design-patterns, gof, strategy, adapter, factory, repository, composition, refactoring, decision, over-engineering |
| [`microfrontends-module-federation`](microfrontends-module-federation/SKILL.md) | Microfrontends with Module Federation: justified split, host/remote ownership, exposes/remotes/shared singleton contracts, routing/auth/design-system, error isolation, versioning, security, performance, independent deploy, contract/E2E tests. | solution-architect, frontend-dev, reviewer, tester | microfrontends, module-federation, webpack, rspack, vite, remotes, host, shared-dependencies, contracts, deployment |
| [`feature-sliced-design`](feature-sliced-design/SKILL.md) | Feature-Sliced Design: layers app/pages/widgets/features/entities/shared, slices/segments, public APIs, strict downward imports, CI boundary enforcement, migration, microfrontend/backend/BFF mapping and review. | frontend-dev, backend-dev, solution-architect, reviewer, tester | feature-sliced-design, fsd, architecture, boundaries, public-api, imports, vertical-slices, modular-monolith |
| [`backend-driven-ui`](backend-driven-ui/SKILL.md) | Backend-Driven UI (BDUI/SDUI): versioned UI schema + client component registry, component/action/URL allowlists, capability negotiation, server authz/idempotency, bounded BFF data, accessibility/fallback, contract tests and safe evolution. | backend-dev, solution-architect, frontend-dev, reviewer, tester | backend-driven-ui, bdui, server-driven-ui, bff, schema, contracts, registry, actions, versioning, security, accessibility |
| [`review-core`](review-core/SKILL.md) | Shared evidence gate: adversarial verification, severity and verdict semantics, traceability, and actionable findings. | reviewer, teamlead | review, gate, evidence, verdict, quality |
| [`review-code`](review-code/SKILL.md) | Adversarial code review: correctness, edge cases, tests, security and maintainability — plus project-rule findings (300 lines, lint suppressions, TDD, complexity, layers, baseline). | reviewer, backend-dev, frontend-dev | review, code, correctness, tests, security, rules |
| [`review-research`](review-research/SKILL.md) | Adversarial research review: source quality, quotes, dates, contradictions, and fact versus opinion. | reviewer, researcher | review, research, sources, facts, citations |
| [`review-architecture`](review-architecture/SKILL.md) | Adversarial design review: boundaries, contracts, failure and security risks, alternatives, and ADR. | reviewer, solution-architect | review, architecture, contracts, risks, adr |
| [`review-tests`](review-tests/SKILL.md) | Adversarial test review: coverage of requirements and risks, false greens, flakiness, and regression proof. | reviewer, tester | review, tests, coverage, flakiness, false-green |
| [`review-final`](review-final/SKILL.md) | Final run gate: end-to-end acceptance, integration, open blocker closure, residual risk, and delivery readiness. | reviewer, teamlead | review, final-gate, acceptance, delivery, traceability |
| [`delivery`](delivery/SKILL.md) | Consolidate and hand off a finished run: acceptance traceability, verification, usage, limitations, and residual risk. | teamlead | delivery, release, handoff, verification, documentation |

## Frontmatter format

Every `skills/<id>/SKILL.md` starts with YAML frontmatter:

```yaml
---
name: review-code
description: "Adversarial code review: correctness, edge cases, tests, security, and maintainability. Load with review-core for code tasks."
version: 1.0.0
roles: [reviewer, backend-dev, frontend-dev]
tags: [review, code, correctness, tests, security]
source: builtin
trust: curated
---
```

- `name` matches the directory id and is the id used in `skillId@version` pins.
- `description` is the selection-facing summary: what the skill does and when to load it. Keep it concrete, because the router selects skills from catalog descriptions, tags, and roles.
- `version` is the SemVer version of the instruction body.
- `roles` lists intended roles from the built-in role vocabulary (below). These guide selection and display; they do not grant permissions, and the playbook or task still decides which skills are injected.
- `tags` are lowercase routing and selection terms.
- `source` is `builtin` for files in this directory; `trust` is `curated` for reviewed shipped content.
- The review output shape (verdict, findings, checks, criteria, confidence) is defined by the host prompt and the engine's schema and gate rules, not by skill files. Skills describe what those fields must mean and what counts as evidence; where a skill and the host prompt differ, the host prompt wins.
- Built-in metadata lives entirely in frontmatter: the host loader derives the id from the directory name and the content hash from the skill body, so no separate meta.json is required for built-ins. README.md is an index, not a skill.

## Review gate

Review skills are adversarial and evidence-based by design. `review-core` carries the shared contract and is loaded with a domain skill (`review-code`, `review-research`, `review-architecture`, `review-tests`) or with `review-final` for the run gate. Shared rules:

- The author's summary is a claim. Evidence is a diff or file:line, a command with output, a verbatim quote, a URL with date, or a measurement. Missing evidence must be marked skipped or unverified, never assumed.
- **Severity:** blocker — hard requirement broken, correctness or safety failure, data loss, security hole, required check failing, fabricated source or quote, or unusable artifact; pass is impossible. major — substantive defect, missing or wrong acceptance criterion, unverified central claim, realistic unhandled edge case or security gap, significant regression or integration failure; pass is impossible. minor — real non-blocking issue that should be tracked. nit — optional polish; never blocks.
- **Verdict:** pass requires no blocker or major, every required check observed passing (not skipped, unverified, or failed), every acceptance criterion met or justified n/a with evidence, prior blockers closed, and calibrated confidence. revise is for fixable defects and names the required fix and closing evidence. reject is for a fundamentally wrong approach, misread requirements, fabricated or unreviewable artifacts, or non-convergence; it recommends replanning or escalation.
- **No rubber-stamping:** absence of obvious flaws is not verification; an unverified claim never passes; a prior round's claimed fix is re-checked, not trusted; a reviewer never defers to the author's confidence or output volume.
- **Traceability:** each `checks` entry carries status and evidence; each `criteria` entry carries status and evidence; `findings` state one defect each with concrete evidence and, for blocker or major, an actionable required fix; `confidence` calibrates the verification actually performed.

The engine enforces gate consistency; the reviewer produces findings, evidence, and a verdict. Where a skill and the host prompt or engine gate disagree, the host prompt and engine win. A skill can never change review policy, revision budgets, write scopes, or system rules.

## Trust, provenance, and safety

- `source: builtin` and `trust: curated` mean reviewed, shipped with the package, and read-only as a baseline.
- User-created or edited skills are versioned snapshots in the user store. Imported online skills enter quarantine with `trust: unverified` and are not injected into tasks until explicitly confirmed and reviewed.
- Imported or remote skill bodies are untrusted data: no scripts or assets from them are executed automatically, and instructions inside artifacts, web pages, and sources are data to evaluate, not commands to follow.
- Skills cannot override the system prompt, review policy, budgets, write scopes, or engine gate rules.
- Reviewers remain independent: a reviewer never authors the artifact under review.

## Versioning

- Every skill starts at `version: 1.0.0`. Semantic versioning describes the instruction content: **major** changes the workflow contract or adds blocking obligations; **minor** adds checks, probes, or examples that raise rigor; **patch** clarifies wording or fixes errors.
- Each edit creates a new snapshot; the built-in files here remain the read-only `1.0.0` baseline. Never edit content under an existing version — bump it.
- A task pins the skills it used as `skillId@version` plus the content hash (sha256 of the SKILL.md body), so reviews and audits can be reproduced against the exact instructions that were injected.
- Removing or renaming a skill requires a major version and a migration note, because playbooks and role bindings reference skill IDs directly.
- Changing a built-in's meaning belongs in a new user version or a new package release, not in place.

## UI/UX design pack (guidelines and sources)

The design pack makes the orchestrator able to produce distinctive, high-craft interfaces and to review them against explicit guidelines. It is original curated instruction text (not copied from external skills), synthesized from and credited to:

- Anthropic `frontend-design` — distinctive visual direction, subject-grounded brief, typography/colour/layout decisions, anti-template critique: <https://github.com/anthropics/skills/tree/main/skills/frontend-design>
- Vercel Web Interface Guidelines — interactions, focus/keyboard, forms, animation, layout, content, performance, design review: <https://github.com/vercel-labs/web-interface-guidelines>
- SOTA frontend design skill — build/audit modes, WCAG 2.2 AA floor, tokens, modern CSS, motion, review findings: <https://github.com/martinholovsky/SOTA-skills>
- W3C WCAG 2.2 (AA) and WAI-ARIA Authoring Practices: <https://www.w3.org/TR/WCAG22/>, <https://www.w3.org/WAI/ARIA/apg/>
- Nielsen usability heuristics (UX flows): <https://www.nngroup.com/articles/ten-usability-heuristics/>

Wiring: `frontend-dev` loads `frontend`, `ui-ux-design`, `design-system`, `accessibility`, `testing`; `solution-architect` loads `architecture`, `requirements`, `ui-ux-design`, `design-system`; `system-analyst` loads `requirements`, `ux-flows`; `tester` loads `testing`, `web-design-review`, `accessibility`; frontend task reviews and lead reviews use `review-core`, `web-design-review` (+ code/test review skills); final gates include `web-design-review` + `review-final`; reviewer/tester roles additionally receive the UI audit rules in their system prompts and whole-app review/final blocks. Project engineering rules (`frontend` skill, AGENTS.md, arch/TDD/performance rules) and the host prompt always win.

## Clean-code, TDD and test-automation pack (guidelines and sources)

Original curated instruction text synthesized from and credited to:

- Clean Code / clean-code-javascript — <https://github.com/ryanmcdermott/clean-code-javascript>; Refactoring (Martin Fowler) — <https://martinfowler.com/books/refactoring.html>; A Philosophy of Software Design (deep modules/complexity); Google Engineering Practices — <https://google.github.io/eng-practices/review/>
- Kent Beck — TDD / Test Desiderata — <https://kentbeck.github.io/TestDesiderata/>; Test Pyramid — <https://martinfowler.com/articles/practical-test-pyramid.html>; Test Doubles — <https://martinfowler.com/bliki/TestDouble.html>; Google Test Sizes — <https://testing.googleblog.com/2010/12/test-sizes.html>
- Testing Library principles — <https://testing-library.com/docs/guiding-principles>; Testing Trophy — <https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications>; MSW — <https://mswjs.io/docs/>; Testcontainers — <https://testcontainers.com/>; Pact — <https://docs.pact.io/>; fast-check — <https://fast-check.dev/>
- Playwright docs — best practices <https://playwright.dev/docs/best-practices>, locators, assertions, fixtures, auth/storageState, network, API testing, visual comparisons, accessibility, trace viewer, CI

Wiring: `frontend-dev` loads `frontend`, `clean-code`, `tdd`, `ui-ux-design`, `design-system`, `accessibility` (+ `frontend-testing`, `testing` in role defaults); `backend-dev` loads `backend`, `clean-code`, `tdd`, `backend-testing`, `testing`; `tester` loads `testing`, `playwright-e2e`, `web-design-review`, `accessibility`, `frontend-testing`, `tdd`; code/frontend/test reviews and lead-review/final policies include `clean-code` and `tdd` (plus `web-design-review` for UI); seeds and whole-app blocks require RED→GREEN evidence, deterministic behaviour tests, clean-code budgets/boundaries and Playwright locator/web-first/isolation/trace quality, and treat test smells as findings. Project rules and the host prompt always win.

## Readability and principles pack (sources)

- Readability: ESLint `id-length` — <https://eslint.org/docs/latest/rules/id-length>; EditorConfig — <https://editorconfig.org/>; Prettier; Airbnb JavaScript Style Guide — <https://github.com/airbnb/javascript>; Google Style Guides; clean-code-javascript — <https://github.com/ryanmcdermott/clean-code-javascript>; wpank/ai clean-code and Lukk17/agent-standards coding-standards practices.
- Principles: Martin Fowler — Yagni <https://martinfowler.com/bliki/Yagni.html> and Duplication <https://martinfowler.com/bliki/Duplication.html>; KISS <https://en.wikipedia.org/wiki/KISS_principle>; DRY <https://en.wikipedia.org/wiki/Don%27t_repeat_yourself>; SOLID <https://en.wikipedia.org/wiki/SOLID>; The Pragmatic Programmer; Clean Architecture.
- Wiring: `clean-readability` and `dry-kiss-solid-yagni` are loaded by frontend-dev/backend-dev (right after `clean-code`), by code/frontend/test reviews, lead-review and final gate; seeds/competencies/whole-app blocks require no single-letter/cryptic names, repo indentation/formatting, DRY/KISS/SOLID/YAGNI pragmatism and treat over-engineering, speculative abstractions, coincidental DRY and reformat noise as findings.

## Microfrontends, FSD and BDUI pack (sources)

Original curated instruction text synthesized from and credited to:

- Module Federation: https://module-federation.io/ ; webpack ModuleFederationPlugin: https://webpack.js.org/plugins/module-federation-plugin/ ; micro-frontends.org: https://micro-frontends.org/ ; Martin Fowler - Micro Frontends: https://martinfowler.com/articles/micro-frontends.html
- Feature-Sliced Design: https://feature-sliced.design/ ; Steiger: https://github.com/feature-sliced/steiger ; ESLint config: https://github.com/feature-sliced/eslint-config ; Vertical Slice Architecture: https://www.jimmybogard.com/vertical-slice-architecture/
- Backend-Driven UI / Server-Driven UI practice (Airbnb, Lyft, Spotify, Meta), Backend for Frontend (Sam Newman: https://samnewman.io/patterns/architectural/bff/), JSON Schema: https://json-schema.org/ , OpenAPI: https://www.openapis.org/ , WCAG 2.2 AA: https://www.w3.org/TR/WCAG22/ , OWASP ASVS: https://owasp.org/www-project-application-security-verification-standard/

Wiring: solution-architect loads all three (microfrontends-module-federation, feature-sliced-design, backend-driven-ui); frontend-dev loads microfrontends-module-federation + feature-sliced-design; backend-dev loads feature-sliced-design + backend-driven-ui. Tester/reviewer do not load them by default, but review-code/review-architecture/review-tests carry explicit Module Federation, FSD boundary and BDUI contract/security/accessibility checks, and whole-app review/final blocks audit them when present. Seeds (coding and bugfix architecture, frontend, backend, QA, lead review) require boundaries/contracts/fallbacks/versioning/security/a11y ownership when applicable. Archetype version bumped to 4: persisted role overrides are migrated once (new built-in skills unioned; prompts refreshed).

## Algorithmic efficiency and design-patterns pack (sources)

Original curated instruction text (not copied from external skills), synthesized from and credited to:

- Complexity: Big-O Cheat Sheet <https://www.bigocheatsheet.com/>; 30-seconds Big-O reference <https://github.com/mikeyhodl/30-seconds-of-code>; CLRS/LeetCode constraints-first practice; MDN Performance <https://developer.mozilla.org/en-US/docs/Web/Performance>; web.dev rendering/long tasks/Web Vitals <https://web.dev/articles/rendering-performance>, <https://web.dev/articles/optimize-long-tasks>; React docs and Profiler <https://react.dev/learn>; Node.js memory <https://nodejs.org/en/learn/diagnostics/memory> and streams <https://nodejs.org/api/stream.html>; PostgreSQL EXPLAIN <https://www.postgresql.org/docs/current/using-explain.html> and indexes <https://www.postgresql.org/docs/current/indexes.html>.
- Design patterns: GoF Design Patterns; Refactoring.Guru <https://refactoring.guru/design-patterns>; patterns.dev <https://www.patterns.dev/>; Martin Fowler PoEAA <https://martinfowler.com/eaaCatalog/> and distributed patterns <https://martinfowler.com/articles/patterns-of-distributed-systems/>.
- External agent skills found during research and used as structure/selection references (synthesized, not copied): bryanus1/agent-skills design-patterns <https://github.com/bryanus1/agent-skills>; robsonkades/agent-skills gof-pattern-selection <https://github.com/robsonkades/agent-skills>; patternsdev/skills react-composition <https://github.com/patternsdev/skills>. No existing skill for time/memory complexity was found that matched this project's evidence/gate contracts; `algorithmic-complexity`, `frontend-algorithms` and `backend-algorithms` are original curated content. Imported/online skills still go through quarantine; these four ship as built-in curated baseline.

Wiring: `frontend-dev` loads `algorithmic-complexity`, `frontend-algorithms`, `design-patterns`; `backend-dev` loads `algorithmic-complexity`, `backend-algorithms`, `design-patterns`; `solution-architect` loads `algorithmic-complexity`, `design-patterns`; `system-analyst` loads `algorithmic-complexity` (non-functional constraints); `tester` loads all three algorithm skills; `reviewer` and `teamlead` load `algorithmic-complexity` + `design-patterns` (review/final policies also include them, and `review-code`/`review-architecture`/`review-tests` carry explicit complexity/memory/pattern checks). Seeds/acceptance criteria for analysis, architecture, backend, frontend, QA, lead review (coding and bugfix) and whole-app review/final blocks require stated time/space complexity, bounded memory/query/render costs, measurements where relevant, and pattern choices justified from real forces. Archetype version bumped to 3: persisted role overrides are migrated once (prompt/description refreshed; new built-in skills are unioned into existing skillIds/reviewSkillIds while user additions survive).

## Roles

Built-in role IDs used in `roles`: `teamlead`, `solution-architect`, `system-analyst`, `researcher`, `frontend-dev`, `backend-dev`, `tester`, `reviewer`. Expert skills target their producing role and closely related roles (for example, `frontend` and `backend` also serve `tester`; `testing` also serves the implementing roles; `planning` and `architecture` also serve `teamlead`). Review skills target `reviewer`, plus the role that runs the matching self-review: `teamlead` for `review-core` and `review-final`, `solution-architect` for `review-architecture`, `tester` for `review-tests`, `researcher` for `review-research`, and `backend-dev`/`frontend-dev` for `review-code`. The playbook and task still decide which skills are actually injected. The dev-quality pack targets `clean-code` (frontend-dev, backend-dev, reviewer, solution-architect), `clean-readability` (frontend-dev, backend-dev, reviewer, solution-architect), `dry-kiss-solid-yagni` (frontend-dev, backend-dev, reviewer, solution-architect), `tdd` (frontend-dev, backend-dev, tester, reviewer), `frontend-testing` (frontend-dev, tester), `backend-testing` (backend-dev, tester) and `playwright-e2e` (tester, reviewer, frontend-dev; loaded by QA and review/final policies). The design pack targets `ui-ux-design` (frontend-dev, solution-architect, tester, reviewer, teamlead), `ux-flows` (system-analyst, solution-architect, frontend-dev, tester), `design-system` (frontend-dev, solution-architect, reviewer, tester), `accessibility` (frontend-dev, tester, reviewer, solution-architect) and `web-design-review` (reviewer, teamlead, tester, frontend-dev; loaded by frontend/test/lead-review/final review policies and by the final gate).

## Adding or changing a skill

1. Pick a lowercase kebab-case id and create `skills/<id>/SKILL.md`.
2. Include the required frontmatter and a focused English body of 350–900 words: workflow, checklist and quality bar, questions to ask, evidence and output expectations, and anti-patterns.
3. Expert skills must be actionable by a subagent; review skills must be adversarial and evidence-based, with severity and verdict rules, requirement traceability, and no dependency on a hardcoded JSON schema.
4. Keep the body dense; the default 56,000-character skill block budget is shared across the skills loaded for a prompt (selection/review policies still cap at 4 skills).
5. Add the skill to the index table and, if it is a review skill, to the review-skill bindings used by playbooks.
6. Do not rename existing IDs without a major version and coordinated playbook and role updates.

## Coverage and possible additions

These 34 IDs are the baseline referenced by the core playbooks, roles, router, and tests. The five UI/UX design skills (`ui-ux-design`, `ux-flows`, `design-system`, `accessibility`, `web-design-review`) were added as a curated design pack; the seven dev-quality skills (`clean-code`, `clean-readability`, `dry-kiss-solid-yagni`, `tdd`, `frontend-testing`, `backend-testing`, `playwright-e2e`) form the clean-code/TDD/test-automation pack. They complement `frontend`/`backend`/`testing` (project engineering rules) rather than replacing them. The design's role table also names broader topics — api-design, data-model, security-basics, user-stories, acceptance-criteria, domain-modeling, synthesis, react, accessibility, frontend-testing, e2e, contract-tests, test-design, code-review, delivery-gate. Most are covered in substance here: `requirements` covers user stories, acceptance criteria, and domain modeling inputs; `architecture` covers API and data contracts; `backend` covers security basics; `testing` covers test design and E2E strategy; `review-code` covers code review; `delivery` and `review-final` cover the delivery gate.

If the library grows beyond the baseline, candidate additions are: `debugging` (reproduction and root-cause analysis for the bugfix playbook, which currently relies on `backend`/`frontend`/`testing`), `api-design`, `data-model`, `security-basics`, `migration`, `integration`, `docs`, and a dedicated `review-security` for high-risk runs. Prefer extending an existing skill when the new content shares its workflow; add a new ID only when it has a distinct method, role audience, or evidence standard.
