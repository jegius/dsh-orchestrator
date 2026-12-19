# Reproduction: nested `orchestrator_run` from subagents is not technically blocked

Run `run-3a00488b` · stage `reproduce` · role tester · 2026-12-20 (MSK) ·
repo `/Users/alfa/IdeaProjects/dsh-orchestrator` @ `main` `87d0716` · Node `v22.21.1`.

## 1. Defect (confirmed reproduced)

`orchestrator_run.execute` performs no delegation-depth check, so a delegated
subagent can start a new orchestrator run (live or demo). The prohibition
"Only the root session agent may call `orchestrator_run`" exists only as prompt
policy and documentation — a model that ignores its prompt is not stopped.

Failing path (`src/host/tools.ts`, `execute`, :105-113):

```ts
async execute(args, exec) {
  const mode = args.mode ?? 'live'
  if (mode === 'live' && !exec.agent) {           // the ONLY current check
    throw new Error('orchestrator_run live mode requires a calling agent; ...')
  }
  const input = buildOrchestratorRunInput({ ...args, mode })
  const parent = mode === 'live' ? exec.agent : undefined
  const created = await service.createRun(input, parent !== undefined ? { parent } : {})
  const run = await service.waitForRun(created.run.id, exec.signal)
```

Facts verified in code:
- `grep -rn 'delegationDepth' src/` → **no matches**; only `docs/STATUS.md:42`
  lists the guard as an open P0 backlog item.
- Prompt policy only: `src/host/session-prompt.ts:15`.
- `service.createRun` starts work eagerly (`src/host/service.ts:607`; driver at
  `:1223`), and `waitForRun` (`:1217`) blocks on it — an unblocked nested live
  call can nest live agent trees (subagents spawning orchestrators →
  teamlead → experts → `orchestrator_run` ...) with no technical bound; a
  nested demo call persists a run and occupies the run board.

## 2. Expected vs actual

| Call to `orchestrator_run.execute` | Expected (acceptance #1) | Actual (pre-fix) |
|---|---|---|
| `mode:'live'` (default), `exec.agent.session.header.delegationDepth = 1` | reject before `createRun`/`waitForRun`: "Nested orchestrator_run calls from subagents are not allowed (delegation depth 1). Only the root session agent may start a run."; `createRun` not called | **no rejection; `createRun` called** |
| same, depth = 2 | reject (depth 2) | **no rejection; `createRun` called** |
| `mode:'demo'` with depth-1 agent | reject | **no rejection; `createRun` called** |
| root: depth 0 / `delegationDepth` absent / sessionless fake agent / demo without agent | allowed | allowed (control test passes) |

Severity: P0 security — prompt-only control of a resource-spawning capability;
unbounded nesting of live model-driven agent trees. Reproducible deterministically.

## 3. Minimal reproduction (regression-ready)

Added `test/nested-orchestrator-run-repro.test.ts` (104 lines, inside my write
scope): `registerOrchestratorTools` against a fake ctx + counting fake service;
fake agent mirrors the real type as `agent.session.header.delegationDepth`
(no `as any`/`as never` on the agent).

    node --import tsx --test test/nested-orchestrator-run-repro.test.ts

RED output (verbatim, exit shows 3 failures):

    not ok 1 - REPRO: nested orchestrator_run from a delegation-depth-1 subagent must reject without createRun   (error: 'Missing expected rejection.')
    not ok 2 - REPRO: nested orchestrator_run from a delegation-depth-2 subagent must reject without createRun   (error: 'Missing expected rejection.')
    not ok 3 - REPRO guard: nested demo-mode call from a depth-1 subagent must also reject                        (error: 'Missing expected rejection.')
    ok 4 - control: root callers (depth 0/undefined, sessionless fake agent, demo without agent) stay allowed
    # tests 4 / # pass 1 / # fail 3

The three failures ARE the defect; test 4 is the non-regression control proving
root paths already work, so the guard must be written narrowly. Turn these into
the permanent regression tests (keep or move into `test/session-integration.test.ts`
as the fix task prefers); they fail before the fix and pass after it.

## 4. Type facts for the fixer (verified, no `as any` needed)

- `exec.agent?: Agent` — `node_modules/@deepseek-ai/dsh-tools/src/executor.ts:32`
  and `contracts.ts:188`; type-only re-export from `@deepseek-ai/dsh-agent`
  (`export * from './runtime-types.ts'`), where `interface Agent` is augmented
  with `readonly session: Session` (`dsh-agent/src/runtime-types.ts:195`),
  and `Session.header: SessionHeader` (`dsh-session/src/index.ts:574`).
- `SessionHeader.delegationDepth?: number` (`dsh-session/src/types.ts:128`):
  absent (zero) for top-level, parent+1 for a subagent; validated non-negative
  safe integer at the session boundary (`dsh-session/src/index.ts:132-134`).
  So `exec.agent?.session?.header?.delegationDepth` type-checks with no casts;
  the fixer may optionally also consider the runtime floor
  `agent.options.subagentDepth` (`dsh-subagent/src/depth.ts:28-36` mirrors
  `delegationDepthOf`).
- Existing fakes are safe for the root branch:
  `test/session-integration.test.ts:92` and `test/live-parent.test.ts:101` use
  `{ id: ... }` with no `session`.

## 5. Affected files

- Fix: `src/host/tools.ts` (guard before `buildOrchestratorRunInput`/`createRun`/`waitForRun`).
- Tests: `test/session-integration.test.ts` and/or the new test file (already RED here).
- Docs: `src/host/session-prompt.ts:15` (mention host also rejects), `docs/STATUS.md:42`,
  `docs/DESIGN.md` C.3 (`:1305`), `docs/verification.md` (new §3.18 — file ends at §3.17),
  `docs/review/M0-REVIEW.md` (Lead addendum 14 — last is 13), README if needed.

## 6. Commands run (this stage)

| Command | Result |
|---|---|
| `git status` / `git diff --stat` | clean baseline `87d0716`; only untracked `test/nested-orchestrator-run-repro.test.ts` |
| `grep -rn delegationDepth src/` | no matches (gap confirmed) |
| `node --import tsx --test test/nested-orchestrator-run-repro.test.ts` | 3 fail (RED = defect) / 1 pass (control) |
| `pnpm test` excluding the repro file | 103 pass / 0 fail (pristine baseline) |
| `pnpm test` with the repro file | 104 pass / 3 fail (only the repro tests) |
| `pnpm lint` | PASS, new: 0 (695→694 baseline findings unchanged; my test file is lint-clean) |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `pnpm arch` | PASS (no new oversize/growth; repro file 104 lines ≤300) |

Not run/skipped here: `pnpm build`, `pnpm verify` (no production change in this
stage; full suite after fix per acceptance #4), real nested live call in Desktop
DSH (needs a model+live deployment; the host-side unit reproduction is
deterministic and sufficient for the guard branch).

## 7. Out-of-scope note

Production guard + docs are outside `tests/` and were deliberately NOT made
(per task rules). The host rejection must be added in `src/host/tools.ts` by the
implementation stage; this artifact supplies the failing tests and exact contract.

## Result

- Reproduced: `orchestrator_run` accepts calls from delegation-depth 1/2 agents
  (live and demo) and calls `createRun`; only prompt policy forbids it.
- Evidence: `test/nested-orchestrator-run-repro.test.ts` (RED 3/4) + commands above.
- Baseline preserved: 103 existing tests green, lint/arch/typecheck green, no
  tracked-file changes; only the new test file added in `tests/` scope.
- Fix contract + verified type path recorded for the implementation stage.

## Post-fix status (lead, 2026-12-20 00:58 MSK)

Guard implemented in `src/host/tools.ts` (`delegationDepthOf` + reject before `createRun`); this RED test is now GREEN (4/4). Reviewer timeout raised to 360 s; see `docs/verification.md` §3.18 and `docs/review/M0-REVIEW.md` addendum 14. `run-3a00488b` itself was blocked at review (timeout), so the fix stages did not run in that run.
