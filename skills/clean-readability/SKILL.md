---
name: clean-readability
description: "Readable-code rules: ban single-letter variables and cryptic abbreviations, enforce repository indentation/formatting, naming, imports and top-down structure. Use by frontend/backend developers and reviewers."
version: 1.0.0
roles: [frontend-dev, backend-dev, reviewer, solution-architect]
tags: [clean-code, readability, naming, formatting, indentation, style, lint, id-length, code-review]
source: builtin
trust: curated
---

# Clean readability: names, indentation, formatting, structure

Code is read far more often than written. Make it read like prose. The repo's ESLint/Prettier/editorconfig/tsconfig and the host prompt are authoritative; if a rule below conflicts with configured style, follow the project and stay consistent. Never reformat unrelated files or fight the formatter.

## 1. Naming: no single-letter variables

- **No single-letter variable, parameter, field or destructuring names**: `a`, `b`, `c`, `i`, `j`, `k`, `x`, `y`, `e`, `t`, `s`, `d`, `f`, `p`, `v`, `n`, `m`. Write what the value is: `index`, `rowIndex`, `itemIndex`, `item`, `event`, `error`, `delta`, `node`, `key`, `value`, `count`, `result`, `offset`, `character`, `match`, `entry`, `remaining`, `total`.
- Loops/catches/events are not exceptions: `for (const itemIndex = 0; ...)`, `items.forEach((item, itemIndex) => ...)`, `catch (error)` not `catch (e)`, `event` not `ev`, `request`/`response` not `req`/`res` unless the codebase already uses that convention. Avoid cryptic abbreviations (`usr`, `cfg`, `val`, `idx`, `len`, `str`, `obj`, `arr`, `fn`, `cb`, `btn`, `mgr`); standard domain acronyms (`id`, `url`, `http`, `api`, `ui`, `ctx`) are fine where established.
- **Narrow exceptions:** external API/schema/framework-mandated names you cannot change, or a documented mathematical/coordinate convention (still prefer `rowIndex`/`columnIndex`/`horizontal`/`vertical`). Never use `_` as a lazy alias for real data; omit unused parameters or name them meaningfully.
- Conventions: `camelCase` variables/functions, `PascalCase` types/components/classes, `SCREAMING_SNAKE_CASE` true constants, plural collections, `is`/`has`/`can`/`should` booleans, verb-phrase functions (`buildPreview`, `parsePayload`), nouns for values (`payload`, `draft`); names reveal intent and units (`timeoutMs`, `maxRetries`, `fileCount`); no misleading names, Hungarian notation, shadowing or generic `data`/`info`/`temp`/`helper`/`manager` unless domain-qualified; test names are behaviour sentences; match surrounding vocabulary; rename when a name stops being true (including callers/tests).
- In review, a single-letter/cryptic name is a finding: major for exported/public API or non-trivial logic; nit only for a truly tiny local — default is rename.

## 2. Indentation and formatting (follow the repo)

- Indentation: follow configured style consistently (this repo: **2 spaces** in TS/JS/JSON/CSS/JSX; never tabs or mixed tabs/spaces; no alignment padding). Continuations follow the formatter (Prettier/ESLint) — do not invent alignment. No trailing whitespace; one final newline; at most one blank line; blank line between logical blocks (imports/constants/types/functions) but not after every line; one statement per line; braces always for control blocks; consistent brace/spacing/quotes/semicolon style per project; no semicolon-free/full mixing in a file.
- Line length within configured limit (typically <=100-120; follow lint/Prettier); wrap arguments/objects/JSX props with trailing commas as configured; never compress to dodge a line budget — decompose. Long object/array literals: one key per line and grouped sensibly; no manual column alignment. Imports grouped/ordered per project convention (external → internal → relative → assets → types), no unused/wildcard imports, type-only imports explicit, no cycles. Exports consistent (named unless default is convention).
- Do not hide complexity with formatting, `// eslint-disable`, or ignore comments; fix code/config. Run formatter/lint/typecheck (`pnpm lint`, `pnpm typecheck`) and leave touched files clean; avoid reformat-only noise in unrelated files.

## 3. Structure that reads top-down

- One file, one responsibility; consistent order: imports → types/contracts → constants → helpers → main export/component. Reader understands the file in one pass: entry visible, details grouped below; cohesive helpers near their caller.
- Functions: guard clauses first, happy path last; nesting <=3-4; one abstraction level; no giant JSX — extract named components/helpers by what they show/do (`EmptyState`, `buildRows`), not `renderPart`/`helper`. Comments explain **why** (constraint, invariant, trade-off, link), not what; doc comments for public contracts where used; delete stale/commented-out code; no decorative banners; TODOs need a tracked issue/owner.
- Tests are code too: same naming/formatting rules (no single-letter fixtures), one behaviour per test, descriptive names, clear arrange/act/assert blocks.

## 4. Review and evidence

Reviewers/self-review: check exports and non-trivial locals for single-letter/cryptic names; tab/space mixing, trailing whitespace, brace/semicolon/quote/import consistency, dead code, reformat noise; cite `file:line` and required fix. Formatting/name findings are major when they affect public API, non-trivial logic or project lint/CI; nit for trivial cosmetic drift — but do not ignore a pattern. Report typecheck/lint/formatter results; if the formatter could not run, say so and match surrounding style. Do not claim clean formatting while lint/typecheck fails or suppressions were added.

## Anti-patterns

Single-letter/cryptic names (`i`, `x`, `e`, `tmp`, `data2`), reusing a short name for different things, misleading names, shadowing; tabs/spaces mixing, trailing whitespace, multiple blank lines, aligned-by-hand continuations, format-only diffs, disabled lint rules; giant one-liners, deep nesting, `else` chains that should be guard clauses, commented-out code, stale comments; inconsistent import/export style; test names like `works`/`test1`.

## References

ESLint `id-length` (https://eslint.org/docs/latest/rules/id-length), EditorConfig (https://editorconfig.org/), Prettier, Airbnb JavaScript Style Guide (https://github.com/airbnb/javascript), Google Style Guides, clean-code-javascript (https://github.com/ryanmcdermott/clean-code-javascript), wpank/ai clean-code and Lukk17/agent-standards coding-standards practices, and this repo's lint/tsconfig/formatter config. Project rules and the host prompt take precedence.
