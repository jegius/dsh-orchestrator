# M0 Independent Review — DSH Orchestrator

**Auditor:** reviewer (independent, read-only over product code)
**Final snapshot audited:** 2026-12-19 20:50 MSK — src at 20:43–20:48 (`src/core/review.ts` 20:47, `src/core/run.ts` 20:43, `src/core/router.ts` 20:48, `src/host/service.ts` 20:48, `src/host/store.ts` 20:48, `test/core.test.ts` 20:48), docs at 20:49–20:50 (`docs/DESIGN.md` 20:50, `docs/verification.md` 20:49, `README.md` 20:50); 32 tests; scratch DSH host on 127.0.0.1:38991 (new build, PID 32735, started 20:48:49).
**Earlier snapshot:** an interim audit at 20:48 found five major defects (M1–M5); the lead fixed them (and the relevant minors) in 20:47–20:49. This report reflects the final snapshot; §3.5 records the fixes and what I re-verified. I wrote only this file.
**Scope:** `src/core/*`, `src/host/*`, `src/client/*`, `test/*`, `scripts/verify.mjs`, `package.json`, `README.md`, `docs/DESIGN.md`, `docs/verification.md`, `docs/research/*` (contracts), scratch DSH state at `/tmp/dsh-orch-home`.

---

## 0. Verdict

**ship-ready-for-scaffold** (M0). **No blocker and no major defects remain** on the audited snapshot. The review gate, budget escalation, final gate, manual-override semantics, quarantine, reviewer independence, route auth, secret handling and client polling/error handling all hold; `pnpm build`, `pnpm typecheck`, `pnpm test` (32/32) and `node scripts/verify.mjs` (10/10) pass; the real-DSH demo path and live HTTP regressions are corroborated by persisted state and the screenshot.

The audit found five genuinely serious defects in the 20:48 snapshot (zero-evidence pass, quarantine bypass, manual override counted as reviewer pass, cancel no-op on `needs_human`, reviewer self-review); all five are now fixed and re-verified. What remains is a short list of **minor/latent** items and **accepted, documented M0 limitations** (§3.3–§3.4), none of which blocks the M0 scaffold/demo sign-off. The main scoping caveats remain as documented: live DSH subagent execution and real Jev are not verified (M1), and `OrchestratorService` itself has no unit tests (covered by core tests + live HTTP + scratch E2E).

---

## 1. What I ran and verified on the final snapshot

| Check | Command / source | Result |
|---|---|---|
| Build | `pnpm build` (20:50) | PASS |
| Typecheck | `pnpm typecheck` | PASS |
| Tests | `pnpm test` | **32/32 PASS** (core 25, host 7) |
| Artifact verification | `node scripts/verify.mjs` | **10/10 PASS** |
| Scratch host auth | `GET /api/orchestrator/state` without cookie | **401 unauthorized** |
| Cross-site fence | `POST /api/orchestrator/actions` with `Origin: https://evil.example` | **403** |
| Secret scan | grep of `/tmp/dsh-orch-home/orchestrator` for api key/bearer/secret/password/token/sk-* | **no matches** |
| Live HTTP regression evidence (new build) | `run-13864e07` persisted state | 4 tasks done, reviews `revise/demo → pass/manual` on `impl-frontend`, final review `pass`, final gate decision **`escalate`** ("tasks without an independent reviewer pass (manual acceptance is not a reviewer pass): impl-frontend"), run `cancelled` ("Owner closed the escalated run") — matches the lead's live-HTTP description |
| Earlier completed runs | `run-6f52f514` (fullstack), `run-b888fb53` (coding) | `completed`, final gate `pass`; `run-77917f06` (20:46, pre-fix build) shows a manual-only task completing — superseded by the 20:48 build / `run-13864e07` |
| Visual evidence | `docs/assets/dsh-real-canvas.png` | Real DSH Web GUI, Orchestrator panel, run `run-b888fb53`, 4/4 done, 6 rounds, 2 revisions, final gate pass — consistent with run.json |

**Reproductions:** gate/manual/import/independence behaviors were re-run on the final source with throwaway scripts in `/tmp` (`node --import tsx`), outputs in §7. I did not independently re-run plugin install/--dump-config, the with-cookie Playwright run, or the manual/cancel HTTP calls against the live host; I inspected persisted run state + screenshot and the lead's live-HTTP evidence instead. The scratch host is an external process; I only probed it read-only (401/403).

---

## 2. Severe failure modes — checklist (final snapshot)

| Requirement / failure mode | Result | Evidence |
|---|---|---|
| Reviewer invalid output must never auto-pass | **PASS** | Invalid output retried once then task blocked/needs_human (`service.ts:804-840`, final `946-980`); exceptions now also retry once (`catch → continue` in task loop; final loop retries); `buildReview` validates verdict/shape (`service.ts:877-913`); `evaluateGate` unknown verdict → escalate (`review.ts:436-445`); test `core.test.ts:686-694`. |
| Budget exhaustion must escalate | **PASS** | `review.ts:376, 396-414`; `run.ts:257-272`; tests `core.test.ts:510-531`; manual override uses `maxRevisions:0`. |
| Pass with blocking findings must not pass | **PASS** | `review.ts:322-325, 432-434`; test `core.test.ts:407-411`. |
| Missing criteria must not pass | **PASS** | Every `passed` check and every `met`/`n/a` criterion now requires non-empty evidence (`review.ts:333-353`); required verification commands must match `required: true` checks (`review.ts:381-389`); task coverage (`review.ts:350-355`), final-gate per-task coverage (`review.ts:480-490`); tests `core.test.ts:422-425, 624-632, 636-683`; zero-evidence repro now returns **revise**. |
| Final gate cannot pass with unfinished/unreviewed tasks | **PASS** | Unfinished + no independent pass blocked (`review.ts:466-471`, `hasIndependentPass` excludes `source:'manual'`); final review criteria trace every task criterion (`review.ts:480-490`); no-final-gate branch refuses manual-only runs (`service.ts:1008-1020`); live `run-13864e07`: final verdict `pass` + manual-only task → **escalate**; tests `core.test.ts:696-709`. |
| Jev low confidence / abstain falls back | **PASS** | `router.ts:401-408`; `service.ts:590-629`; tests `core.test.ts:325-383`; choice confidence uses top probability (`jev-client.ts:158-167`), `noul` confidence `max(p,1-p)`. |
| AutoJev 9527 is not Jev | **PASS** | `jev-client.ts:55-58, 73-80, 321-355`; test `host.test.ts:168-218`; DESIGN §8.1/§8.2 corrected. |
| Role/skill overrides cannot remove mandatory reviewer | **PASS** | Gate forced (`run.ts:115-116`), Jev/heuristic keep reviewer, overrides additive; `updateRole` rejects disabling reviewer / `canReview:false` / empty `reviewSkillIds` (`service.ts:1327-1331`); `reviewerRoleFor` never returns the author and has no unsafe fallback (`service.ts:450-457`); `expertRoleId:'reviewer'` ignored/rejected (`router.ts:279-283, 486-488`; `playbooks.ts:134-140`); test `core.test.ts:725-735`; repro now author=`system-analyst`, reviewer=`reviewer`. |
| Imported skills are quarantined | **PASS** | Store always sets `quarantine=true` and ignores `activate` (`store.ts:311-323`); service passes it but store ignores (`service.ts:1389-1396`); UI sends `activate:false`; quarantined excluded from prompts/routing (`skills.ts:7-8`, `service.ts:432-443`, `router.ts:355,373,435`); repro: default + `activate:true` both `quarantined`, not in catalog. |
| Routes owner-auth via DSH | **PASS** | Registered only under `ctx.inject(['connection'])` via `connection.fetch.register` (`routes.ts:184-192`); verified unauth 401 + cross-site 403; DSH contract §5.2. |
| No secrets leak | **PASS with accepted caveat** | Scan clean; `apiKeyEnv` name only in settings; Bearer only to explicit origin (`jev-client.ts:242-256`); `apiKeyEnv` restricted to JEV*/JEVSTYLE*/TYPESAFE*/AUTOJEV*/KEV* on settings patch (`service.ts:204-206`); Jev error body truncated (`jev-client.ts:121-128`). Residual: allowlist is not applied to bootstrap `cordis.patch.yml` config or role `openai.apiKeyEnv` (unused in live adapter); accepted/documented. |
| Client polls and handles errors | **PASS** | Adaptive 1 s/4 s polling, in-flight + abort + sequence guards, last-good snapshot, offline banner/retry (`App.tsx:122-162`); shape-validated responses/errors (`api.ts:177-285`); API matches exact routes; action predicates now match host (`model.ts:147-154`: manual accept blocked/changes_requested, cancel planning/running/needs_human); `canCancelRun` on `needs_human` is now real (M4). |
| Docs internally consistent | **PASS with trivial residuals** | DESIGN/README/verification were updated at 20:49–20:50; §9.5 routes, §10.1 store layout/events, §14 tree, §8.5 fallbackReason, final-gate exception, manual semantics, test counts (32), audit fixes and accepted limitations are now accurate. Two tiny residuals in §3.3 R3. |

---

## 3. Findings (final snapshot)

### 3.1 Blockers

**None.**

### 3.2 Major

**None remaining.** The five majors from the 20:48 snapshot (M1 zero-evidence pass; M2 `activate` quarantine bypass; M3 manual counted as reviewer pass; M4 cancel no-op on `needs_human`; M5 reviewer self-review/role guardrails) are fixed and re-verified — see §3.5.

### 3.3 Residual minor / latent findings (non-blocking)

- **R1 (latent, core API): `evaluateFinalGate` still treats an unknown verdict as pass.** `src/core/review.ts:497-523` branches on `reject`/`revise`, then returns pass if no reasons; task gate was fixed (`review.ts:436-445`, test `core.test.ts:686-694`) but the final gate was not. Reproduced directly: a final review with `verdict:'approved'`, all tasks done with independent pass, and traced criteria → `evaluateFinalGate` **pass**. Not reachable through the host today (final review goes through `buildReviewFromPayload`, which rejects invalid verdicts; `service.ts:877-913`), so latent/defense-in-depth. **Fix:** add an explicit `if (review.verdict !== 'pass') return escalate` before the pass return in `evaluateFinalGate` + test.
- **R2 (minor, retry budget semantics): `retry_task`/`replan`/`unblock` do not reset the per-task revision budget.** `service.ts:1212-1245` puts blocked tasks back to `ready` but keeps `attempts` and `run.counters.revisions`; a budget-exhausted task (attempts 3) retried by the owner gets one expert attempt, and any reviewer `revise` immediately re-escalates (canRevise false). Also `retry_task` does not clear `finishedAt` on the task (unlike core `retryTask`). One more attempt is still possible and a clean pass succeeds; document the semantics or reset the task budget on explicit owner retry.
- **R3 (trivial docs residuals):** DESIGN §12 line 891 still says overlapping write scopes "получают предупреждение/эскалацию", while Appendix C (line 1163) and README say write scopes are advisory and overlaps are not blocked (not implemented; M1). DESIGN §13.1 line 911 shows `types` for `./client` and §13.4 line 958 says `engines.dsh: ">=0.2.2-rc.3 <0.3.0"`, while actual `package.json:13-15,33` has no client types entry and `<0.3.0-0`. README:218 still says "(если отчёт уже создан)" although this report now exists. Cosmetic.
- **R4 (minor, accepted test gaps):** no unit tests instantiate `OrchestratorService`; the new import-`activate` quarantine, reviewer-role protection (400s), retry-on-exception and manual-accept live HTTP paths are covered by code inspection + live HTTP/scratch state rather than automated tests (explicitly noted in DESIGN C.3/README). Task-gate unknown verdict is tested; final-gate unknown verdict is not (R1). Route auth remains manual curl + DSH contract; client polling/action predicates have no automated tests. The suite is otherwise strong (32 tests: core 25, host 7).
- **R5 (product/UX note, accepted by design):** manual acceptance has no path to run delivery. A `manual_accept` sets the task done, then the final gate (or the no-final-gate branch) refuses completion without an independent pass → run returns to `needs_human`; the owner can only cancel or rerun (reproduced in live `run-13864e07`, where the owner cancelled). This is now explicitly documented (README:130/198–205; DESIGN §4.3/§4.6/Appendix C) and is consistent with the requirement that the final gate not pass unreviewed work. If the product later wants "accept and deliver", add an explicit human delivery override (recorded as a separate human mode, not as a reviewer pass) — not required for M0.
- **R6 (low residual notes / accepted limitations):**
  - Jev choice confidence is `max(probabilities)` (`jev-client.ts:158-167`), not the probability of the chosen option; a malformed gateway returning `choice` ≠ argmax could be over-confident. Low risk (guardrails still apply); optionally use `probabilities[choice]` when present.
  - URL import still follows redirects and does not block private/loopback targets; body is fully buffered before the 250k cap (content-length precheck, NUL/HTML/octet-stream checks added). Owner-only route; accepted/documented in README/Appendix C.
  - Write-scope overlap detection is not implemented (advisory in M0, built-in plans avoid overlap); documented.
  - Manual override bypasses code/source/prior-blocker checks inside `evaluateGate` (`GateOptions.manual`); remaining criteria evidence is supplied by the human reason. Intentional explicit override; final gate still refuses manual-only delivery.

### 3.4 Fixed during the audit (re-verified on final snapshot)

| ID | Defect (20:48 snapshot) | Fix + verification |
|---|---|---|
| M1 | Pass with zero evidence (n/a criteria, non-required checks, optional checks satisfying required commands) | `review.ts:333-353, 381-389, 436-445`; tests `core.test.ts:636-694`; repros now return **revise** for all zero-evidence variants and **escalate** for unknown verdict. |
| M2 | `activate:true` bypassed quarantine | `store.ts:311-323` always quarantines and ignores `activate`; `protocol.ts:137` marks it legacy; repro: `activate:true` → quarantined, not in catalog; live HTTP confirmed by lead. |
| M3 | Manual override counted as a reviewer pass / manual-only run could complete | `review.ts:460-471` (`hasIndependentPass` excludes manual; final gate reason), `service.ts:1008-1020` (no-final-gate branch refuses manual-only), `service.ts:1254-1266` (run must not be settled); tests `core.test.ts:696-709`; live `run-13864e07` shows manual + final pass → escalate → cancelled; docs updated. |
| M4 | Cancel on `needs_human` was a no-op; UI showed success | `service.ts:1175-1176` now only skips completed/failed/cancelled; core cancel test + board archive test `core.test.ts:711-723`; `model.ts:147-154` predicates aligned; live HTTP cancel confirmed by lead. |
| M5 | Reviewer could be disabled/self-review; `expertRoleId:'reviewer'` made reviewer the author | `service.ts:1327-1331` rejects disabling/canReview:false/empty review skills for `reviewer`; `service.ts:450-457` excludes author with no unsafe fallback; `router.ts:279-283, 486-488` ignores reviewer as expert; test `core.test.ts:725-735`; repro now author `system-analyst` / reviewer `reviewer`. |
| m1 | Reviewer timeout/exception was not retried | Task loop catch now emits + `continue` (retry once), final loop retries on exception too; eventually blocks/needs_human. |
| m4 | Unknown task verdict fell through to pass | `review.ts:436-445`; test `core.test.ts:686-694`. |
| m5 | Artifact `files` came from write scopes | `service.ts:1023-1031` now uses `task.artifact.files`; demo uses a note for planned scopes. |
| m6 | Jev choice confidence used wire confidence before top probability | `jev-client.ts:158-167` prefers top probability. (Chosen-option nuance in R6.) |
| m7 | Client action predicates mismatched server | `model.ts:147-154` manual accept only blocked/changes_requested; cancel planning/running/needs_human. |
| m9 | Core board mapped `cancelled` into Blocked | `board.ts:13-19` excludes cancelled; test `core.test.ts:711-723`. |
| m11 | Test counts/doc coverage stale | 32/32 in README:54, verification.md:24, DESIGN:999/1167; new tests list updated; `task.artifacts` typo removed. |
| docs | §9.5 routes, §10.1 store/audit, §14 tree, §8.5 fallbackReason, final-gate exception, manual semantics, audit-fix section | Updated at 20:49–20:50; only residuals R3 remain. |

### 3.5 Audit history

The first report draft (written 20:48) flagged M1–M5 and several minors against the 20:46 snapshot. The lead's 20:47–20:49 fixes landed while I was finishing; I re-ran the reproductions, rebuilt/re-tested, inspected the new live-HTTP run `run-13864e07` and updated this report. No M1–M5 defect is reported as open; only R1–R6 remain (minor/latent/accepted).

---

## 4. Tests — coverage and gaps (final)

**Covered (32):** settings/roles; all 7 playbooks' DAG/closures; heuristic routing RU/EN + guardrails/overrides; skill quarantine/caps/rendering; Jev questionnaire + mapping/fallback/llm-router; review payload parsing/validation; gate matrix (blocking findings, failed/skipped/unverified checks, missing criteria, zero-evidence pass, required-command matching, unknown verdict, code evidence, per-task/run budgets, reject, prior blockers); final gate (unfinished, independent-pass requirement, missing code check, criteria trace, manual-only); manual acceptance; cancel/archive; reviewer-author independence; demo lifecycles (fullstack/research); budget exhaustion; recovery; board; prompts; store round-trip/quarantine/corruption; Jev client auto/openai/9527/errors; DemoAdapter; exact routes/dispatch.

**Gaps / notes:** R4 (no `OrchestratorService` unit tests; import-`activate`, reviewer-role 400s and retry-on-exception not automated; auth manual; client polling/predicates untested); R1 (final-gate unknown verdict). These are documented as M0 limitations or are low-risk latent items; they do not block M0.

---

## 5. Prioritized remaining actions

**P3 (optional / next iteration) — nothing blocks M0:**
1. R1: explicit `verdict==='pass'` guard in `evaluateFinalGate` + test (one-line hardening; also closes the only latent engine inconsistency).
2. R2: decide retry/replan budget semantics; either reset per-task budget on explicit owner retry or document one-attempt behavior; clear `finishedAt` in `retry_task`.
3. R3: fix the three trivial docs residuals (overlap wording; package manifest example; "если отчёт уже создан").
4. M1-scope follow-ups already listed in DESIGN C.3/README: live DSH subagent run + golden set, real Kev/JevStyle, verification commands in playbooks, LLM planner, SkillScout/SSE/worktree/remote workers; consider service-level tests and an explicit human delivery override if "manual accept and deliver" is desired.

---

## 6. What was NOT verified (and is honestly disclosed)

- **Live DSH subagent execution** (`DshSubagentAdapter`, real models, structured reviewer output): not run; disclosed in README, DESIGN C.3, verification §6.
- **Real Jev/Kev/JevStyle**: not running; mocks/unit tests + fallback only; AutoJev :9527 correctly excluded from `auto`.
- **With-cookie Playwright UI / Electron/Desktop profile / `--dump-config` / plugin install**: not independently re-executed by me; corroborated by docs/verification, the real-DSH screenshot and persisted runs. Unauth 401 / cross-site 403 were independently verified.
- **Live manual/cancel HTTP calls**: performed by the lead on the scratch host; I verified the persisted `run-13864e07` result, core reproductions and service code.
- **No product code/tests/design docs modified by me** other than this report.

---

## 7. Appendix — final reproduction outputs (20:50 MSK)

```text
[gate evidence holes — FIXED]
1. all criteria n/a with NO evidence => revise (criterion marked n/a without evidence ...)
1b. second criterion n/a NO evidence => revise
2. code task, single passed check required=false, NO evidence => revise (passed check has no evidence; code task ...)
zero-evidence quick_answer pass => revise
3. evaluateGate with verdict "approved" => escalate (invalid reviewer verdict)
[manual override + final gate — FIXED]
manual accept => pass task=done reviews=[{"verdict":"pass","source":"manual"}]
final gate with ONLY manual pass review => escalate (tasks without an independent reviewer pass ...)
[reviewer self-review via override — FIXED]
route.expertRoleId = system-analyst roleIds = system-analyst,reviewer source = user
task.roleId = system-analyst task.review.reviewerRoleId = reviewer
[import quarantine — FIXED]
6a. default import => quarantined quarantine=true visibleInCatalog=false
6b. import with activate:true => quarantined quarantine=true visibleInCatalog=false
[remaining latent, R1]
final gate with unknown verdict "approved" => pass  (host validates first; not reachable over HTTP)
```

*Report updated by reviewer; final evidence snapshot 2026-12-19 20:50 MSK. Earlier 20:48 draft findings M1–M5 are resolved and tracked in §3.4.*

---

## Lead addendum (post-review, 2026-12-19 21:05 MSK)

This addendum records work done after the reviewer signed off on the 20:50 snapshot; the review body above remains the reviewer's independent snapshot.

- **R1 closed:** `evaluateFinalGate` now explicitly rejects any verdict other than `pass`/`revise`/`reject` and escalates; test added (`final gate: an unknown verdict never falls through to pass`).
- **R2 closed:** `retry_task`/`replan`/`unblock` clear `task.finishedAt`; retry budget semantics documented (one extra expert attempt, revision budget not reset; clean pass accepted).
- **R3 closed:** write-scope overlap documented as advisory/M1; DESIGN `./client` export and `engines.dsh` example corrected; README link/claims updated.
- **R6 closed:** Jev choice confidence now uses the chosen option probability when present, falling back to top probability; test updated. Final count: **33/33 tests** (core 26 + host 7); build/typecheck/verify PASS.
- **Live mode verified after install into the live `desktop` profile:** plugin linked in `~/.dsh/profiles/desktop`, loaded via HMR without restart; real DSH subagents executed. `run-b11d7459` (review_only: reviewer deepseek-account/deepseek-flash → teamlead deepseek-account/deepseek-flash) completed with an independent pass; `run-98b12b77` (quick_answer: system-analyst qwen-tailscale/Qwen3.8-Flash-Next → reviewer deepseek-account/deepseek-flash) completed with a cross-model independent pass. First live run `run-e1d29d31` (review_only, gateway) hit DNS/TRANSPORT, was correctly blocked → `needs_human` (no auto-pass), and was cancelled; role defaults were then switched to reachable providers (`deepseek-account` for strong roles, `qwen-tailscale` for experts) and the live runs above succeeded.
- **Still open / M1:** live coding/fullstack/bugfix/design/research pipelines; real Jev/Kev/JevStyle; service-level unit tests; URL-import SSRF/redirect policy; `gateway` and LAN `qwen-station` reachability from this network (DNS).

---

## Lead addendum 2 (post-review, 2026-12-19 21:25 MSK): JEV-9B, DeepSeek 4.1 Flash / Qwen defaults, model fallback

- **Jev integrated and verified live.** The deployed Jev is **JEV-9B Core ML** on the Qwen Station host (`http://100.69.142.107:8011`, `GET /health`, `POST /decide`), a different wire protocol from TypeSafe `/v1/systemone`. Added `mode: decide` plus auto-detection from `/health`; the `/decide` questionnaire is compacted to fit the 256-token bucket; `choice`/`noul`/`score` decisions are normalized into the existing guarded router. Live run `run-6bbad6da`: `routing.source=jev`, `mode=decide`, endpoint `:8011/decide`, model `JEV-9B-CoreML`, confidence 0.9735, latency 2818 ms; route `quick_answer`; expert `qwen-tailscale`, reviewer via fallback `deepseek-account`; round 1 blocker (truncated answer) → revise → round 2 pass; `completed`.
- **Models:** smart roles (`teamlead`, `reviewer`, `solution-architect`) primary **`gateway / gateway-model-1`** (DeepSeek 4.1 Flash), fallback `deepseek-account/deepseek-flash`; working roles (`system-analyst`, `researcher`, `frontend-dev`, `backend-dev`, `tester`) primary **`qwen-tailscale / Qwen3.8-Flash-Next-MLX-Serve-iQ-MLX-4.7bpw`**, fallback `deepseek-account/deepseek-flash`. Added `RoleConfig.fallbackModel`; the DSH adapter retries on the fallback when primary fails and records evidence + `task.model_fallback`/`run.model_fallback` events. `run-c12fbc80` (`review_only`) verified task and reviewer fallback + evidence + pass.
- **Gateway primary is not yet live-verified:** `trac info` shows the Check Point VPN `Idle`; `gateway-ip` DNS does not answer; `gateway.internal` does not resolve. Therefore these live runs exercised the documented fallback, not DeepSeek 4.1 Flash primary. Connect corporate VPN (`Endpoint Security VPN`, site `corporate-vpn.example`) and rerun a live task to validate primary.
- **Router bug fixed:** a confident `false` for `needs_code`/`needs_research` was treated as `true` and escalated `quick_answer` to `coding`; now only confident `true` escalates; regression test added.
- **Tests:** 36/36 PASS (`core` 27 + `host` 9); build/typecheck/verify PASS. Still open: live coding/fullstack/bugfix/design/research, primary Gateway with VPN, Kev/JevStyle/AutoJev/TypeSafe live, service-level unit tests, URL-import SSRF policy.

---

## Lead addendum 3 (post-review, 2026-12-19 21:47 MSK): UI fixes, DSH model picker and Skill Scout

- **Dark theme buttons fixed.** Root cause in real DSH dark: `--dsw-alias-button-primary-fill=#f9fafb` + `--dsw-alias-label-on-color=#fff`; `.orch-btn-primary` mapped to both → white-on-white. Primary buttons, switch thumbs and selected mode-card icons now use our own `--orch-accent` / `--orch-on-accent` (dark: `#818cf8` + `#0b1020`). Real DSH dark audit across board, inspector, Team, Skills, Settings and New Run modal: zero white-on-white pairs; screenshots in `docs/assets/canvas-preview-team.png`, `docs/assets/dsh-skills-scout.png`.
- **DSH model selector.** New `GET /api/orchestrator/models` reads `ctx.llm.listProviders()` / `listModels()` (`llm` is now an injected service). In the desktop-equivalent profile it returns 4 providers / 5 models: `deepseek-account` (`deepseek-flash`, `deepseek-v4-pro`), `gateway` (`gateway-model-1`), `qwen-station` and `qwen-tailscale` (`Qwen3.8-Flash-Next-MLX-Serve-iQ-MLX-4.7bpw`). Team tab now uses Provider/Model selects with a refresh action, catalog summary and fallback hint; manual fields remain only when the catalog is unavailable. `solution-architect` moved to Qwen to keep the reviewer (DeepSeek) independent from authors; the teamlead overlap warning remains advisory.
- **Skill Scout implemented and verified live.** Skills tab → Skill Scout / `POST /api/orchestrator/skills/scout`: GitHub repository/tree search → raw `SKILL.md` fetch → heuristic relevance/quality/risk scoring + LLM ranking (`deepseek-account/deepseek-flash`, temperature 0) → best safe candidates imported into quarantine (backfill when already imported; `sourceUrl` dedupe). Risk patterns (prompt-injection, credential exfiltration, pipe-to-shell, destructive commands, hardcoded secrets, external scripts) are rejected and never imported. Live: `postgresql migrations` → 8 candidates, `analysis=llm`, 2 imported; `react accessibility` via real UI → 7 candidates, `analysis=llm`, 3 imported, 1 rejected; “Open” opened the quarantined skill in the editor. Heuristic fallback works when the LLM is unavailable/invalid.
- **Tests:** 38/38 PASS (core 27 + host 9 + scout 2); build/typecheck/verify PASS. Still open: primary Gateway with VPN, live coding/fullstack/bugfix/design/research, non-GitHub scout sources, live Kev/JevStyle/AutoJev, service-level unit tests, URL-import SSRF policy.

---

## Lead addendum 4 (post-review, 2026-12-19 22:35 MSK): final artifact viewer, editor launch, pinpoint comments and teamlead revision

- **Artifact viewer:** topbar «Итоговый артефакт» opens a README/text reader with line numbers, file switcher, summary, revision history and editor actions; `POST /artifacts/read`, `POST /artifacts/open`, `POST /artifacts/revisions` added (owner-only exact routes).
- **README/text:** `README.md`/`README.txt` from `artifact.files` is read inside `run.cwd` (path-checked); otherwise `artifact.content`/`summary` is shown as `README.md`.
- **VS Code / IDEA:** `editor.default` setting (`vscode` | `idea`, default `vscode`) added to settings/UI; `openArtifact` resolves the app in `/Applications` or `~/Applications`, materializes text artifacts to `$stateDir/artifacts/<runId>/README.md`, and launches via `open -a`; `dryRun` verified both editors (both installed), `opened:false`; real launch not exercised in automation to avoid opening apps.
- **Pinpoint comments → teamlead revision:** selection/line/general anchors, up to 12 comments; `requestArtifactRevision` creates a new revision run linked via `run.revisionOf`, records `sourceRun.artifactRevisions[]`, and lets the teamlead (LLM planner with provider fallback, else heuristic for demo) pick one subagent role + 1–4 skills. The revision task uses `stage: revision` (no code-evidence misfire), comments become acceptance criteria, and normal independent review + final gate apply. Demo UI E2E: comment → send → revision run completed (`frontend-dev`, `frontend/testing/planning`, final pass); source record `rev-…` completed; screenshots `docs/assets/dsh-artifact-viewer.png`.
- **Tests:** 38/38 PASS (route/settings assertions added; no new test files); build/typecheck/verify PASS. Live LLM-planner verification in the isolated temp profile was limited by `deepseek-account` network errors and concurrent test runs; the fallback route to qwen is implemented. Real file writes/commit during revision and actual editor launch remain M1/manual checks.

---

## Lead addendum 5 (post-design-review, 2026-12-19 22:55 MSK): chat with teamlead, independent UI/UX audit and second-round fixes

- **Chat with teamlead (default):** new first/default tab with ordinary chat surface; POST /api/orchestrator/chat creates a normal orchestrated run (origin chat; live default, demo toggle), persists turns in chat.json/state.chat; lead replies derived from the linked run (route/team/review, progress, result, revision sub-state); Open process / Final artifact; existing-run card in empty chat; E2E in real DSH (demo): coding run 4 tasks, final pass, reload persistence, artifact, board.
- **Independent UI/UX audit (ui-reviewer, message findings):** P0 focus traps/restore in Artifact/New Run/Inspector; P0 chat revision loop dead-end; P1 inspector grid overflow, mobile tab overflow, touch targets, light contrast, chat busy/geometry, landing/live mode, chrome duplication, spacing/radius drift, Team scanability; P2 copy/autoscroll. Integrated in docs/UI-UX-REVIEW.md §8 with statuses.
- **Second-round fixes:** useDialogFocus (trap+restore, Inspector dialog semantics); revision reflected as chat sub-state without leaving Chat and targeting latest run/artifact; board container moved to scroll so 6 columns fit beside inspector (1078/1074); mobile 5 tabs fit 420 (cw=sw=404, x 11..409); chat header/composer 980 axis; pinned autoscroll; busy Enter no-op + error cleanup; light ink-3 fallback #5b667a; chat meta 10.5/0.9; complete suggestion prompts; request-line hidden on Board/Chat; touch-target minimums (partial 44); 38/38 tests, build/typecheck/verify PASS.
- **Remaining:** collapsed Team roles, full radius scale, mobile topbar 3 rows, some touch targets <44, real-DSH light-token contrast verification, live chat E2E, role-title localization (M1).

---

## Lead addendum 6 (post-IDE-fix, 2026-12-19 23:35 MSK): strict TS/IDE fix, engineering rules, architecture, TDD, strict lint/arch ratchet, developer skills

- **IDE errors fixed:** root `tsconfig.json` was host-only (excluded client/preview/test, no DOM/JSX) → IntelliJ showed dozens of errors. New `tsconfig.base.json` + solution root (all src/preview/test, DOM+JSX+strictest) + `tsconfig.build.json` (host, no DOM) + `tsconfig.client.json` (client, no Node). Strictest flags (exactOptionalPropertyTypes, noPropertyAccessFromIndexSignature, noImplicitReturns, noUnused*, etc.) yielded 71 real errors; all fixed in code/types; `tsc -p tsconfig.json --noEmit` = 0; `pnpm typecheck` = 0. No suppressions.
- **Rules/architecture:** AGENTS.md, docs/ARCHITECTURE.md, docs/DEVELOPMENT_RULES.md, docs/TDD.md, docs/PERFORMANCE.md, CONTRIBUTING.md, .editorconfig. 300-line limit, strict TS/ESLint, complexity/performance budgets, layer boundaries, TDD, security, DoD, baseline policy; ADR table + legacy decomposition plan.
- **Enforcement:** eslint.config.mjs (strictTypeChecked + stylistic + unicorn + react/hooks/a11y + complexity/max-lines/no-await-in-loop + import boundaries + no inline suppressions); scripts/check-architecture.mjs + scripts/lint.mjs ratchets; scripts/bench.mjs; package scripts lint/arch/bench/test:watch/test:coverage; `pnpm verify` includes lint+arch. `TeamPanel` inline eslint-disable removed. Auto-fix legacy (31 files; 2 type regressions fixed); baselines: 727 legacy lint findings, 28 files >300 lines; 0 new violations.
- **TDD/tests:** test/rules.test.ts (5) — arch ratchet, suppressions, core purity, new-file lint cleanliness, skills rules; 43/43 pass. bench: all hot paths within budgets.
- **Skills:** frontend/backend (adapted rules: React states/render/a11y vs contracts/idempotency/limits), architecture, review-code, testing, delivery; skills/README updated; tests assert rules presence.
- **Open:** legacy debt (28 oversized files, 727 lint findings) remains baseline; full decomposition/burn-down is M1; coverage threshold not gated; IntelliJ restart not performed (user should restart TS service); live E2E not re-run after auto-fix (build/tests/rules pass; HMR smoke pending).

---

## Lead addendum 7 (2026-12-19 23:20 MSK): teamlead skill review (skill_review) with verdict, recommendations and owner approve/delete

- **Feature:** quarantined/user skill → «Анализ скила тимлидом» starts `playbook: skill_review` (analyze=teamlead → verify=reviewer → final gate=teamlead). Teamlead returns structured JSON verdict `approve|revise|reject` + summary/answer/recommendations/risks; SKILL.md treated as untrusted data and clipped to 14k; independent reviewer + final gate validate the review. UI shows progress, verdict, recommendations/risks, run meta; owner can agree: approve → `trust: community`, or delete (confirm); reject verdict → agree-delete; approve requires completed run + final pass + structured non-reject verdict; built-ins read-only.
- **API/routes:** POST /skills/review, POST /skills/review/decision; owner-only; connection by request marker + playbookId; starts via existing createRun with explicit playbook/overrides; run remains in history.
- **TDD:** core 5 + host 4 tests (red→green): prompt/parser/playbook, approve/reject/unparsed/not-completed/wrong-skill, delete, store remove/promote. Preview Playwright E2E verified approve (community, 0 quarantined) and delete confirmation. Real DSH HTTP demo-mode: 201 run-0320b765 completed pass; approve without structured verdict → 400 and stays quarantined; delete → 200 removed. Live run-2cab2984 started but analyze did not finish >120 s in temp (qwen-tailscale; deepseek-account network errors in temp); cancelled — live completion not verified.
- **Decomposition/ratchet:** playbooks.ts → playbooks-catalog; api.ts → api-errors/api-parsers/skill-review-parsers; SkillsPanel → SkillLibraryList + SkillReviewPanel/Report; mock-client → mock-wait/mock-skill-review; panel split (view/actions/report/hook). Baselines shrunk: 28→27 oversized files, 727→710 lint findings; 0 new lint/arch; 52/52 tests; build/typecheck/verify PASS.
- **Open:** live completion of skill_review in temp/desktop (needs working model; same infra as live pipelines); playbook visible in New Run; Jev does not auto-route to skill_review; sync analysis not supported (wait for run).

---

## Lead addendum 8 (2026-12-19 23:30 MSK): add team member — manual form + teamlead role_design (skills, models, competencies)

- **Manual:** Team → «Добавить участника» → manual tab: title, description, kind, competencies, skills/review skills, DSH model + fallback, system prompt, accent. `POST /roles/create` validates skills (no quarantine), model, reviewer canReview, title uniqueness; store creates slug id (suffix on collision, built-ins untouched), custom=true, competencies; role appears in Team and is editable via existing card (custom/competencies/origin preserved).
- **Teamlead:** `POST /roles/design {description, lang?}` starts `playbook: role_design` (analyze teamlead designs JSON draft from owner description + available skills + DSH model catalogue; verify reviewer independently checks skills/models/competencies/safety/duplication; final gate teamlead). On completed+pass, service.drive finally `applyRoleDesignRun` validates and applies the draft once (idempotent by originRunId) → role in team; UI shows progress and «Тимлид добавил роль «…»», with manual draft fallback if auto-apply fails.
- **TDD/UI/HTTP:** 14 role-design tests; preview E2E manual (9 roles, competencies on card) and teamlead (10 roles, «Дата-инженер»); real temp DSH HTTP: create 201, duplicate 409, bad skill 400, reviewer flag 400, update custom 200, design 201 (analyze:teamlead, verify:reviewer; cancelled). Live role_design completion in temp not verified (same qwen/DSH-subagent limit as skill_review).
- **Decomposition/ratchet:** TeamPanel→role-draft/Member*; types→runtime-types; service→llm-analyst; store→store-fs; mock-client→mock-advance/mock-options; playbooks→extra-playbooks; lint baseline 710→701; arch 28→27; 66/66 tests; 0 new lint/arch; build/verify PASS.
- **Open:** live role_design completion on Desktop; custom-role deletion (currently disable/rename/edit only); competencies are prompt/metadata guidance, not a separate acceptance gate; Jev does not auto-route role_design.

---

## Lead addendum 9 (2026-12-19 23:50 MSK): per-run teamlead model, human-gated tool PRs, public repo + release pipelines

- **Lead model:** `overrides.leadModel` in CreateRunRequest/routing; resolver applies it only to teamlead (author/reviewer/final gate), fallback preserved, stored roles untouched; New Run picker with DSH catalog + local-provider badge; HTTP 201/400 verified; 4 TDD tests.
- **Tool PR + human gate:** playbook `tool_pr` (teamlead draft → reviewer safety/tests → teamlead final gate) strict JSON proposal for a single read-only DSH tool; validator blocks unsafe/forbidden patterns, wrong paths, duplicate/colliding names; host opens GitHub/GitVerse PR (branch + files + PR), never merges; PR body has mandatory human checklist; event + artifact link; idempotent; skipped/retry via POST /tools/pr; community-tools loader activates merged modules after rebuild. Real PR #1 opened on public GitHub repo (OPEN, mergedAt=null, 3 files), retry already; 11 TDD tests.
- **Publish/release:** public repo github.com/jegius/dsh-orchestrator; GitHub Actions CI + Release **success**, release **v0.1.0** published with tgz/SHA256SUMS/install-release.sh (download + checksum verified); package-release + install-release + docs/INSTALL; GitHub/GitVerse ci/release workflows; artifact tgz + SHA256SUMS on tag. GitVerse publication blocked: `~/.config/cv-gitverse/env` contains placeholder user/token, API 401; no GitVerse repo created. GitHub is the actual public mirror; GitVerse-ready workflows/adapters are in place.
- **Checks:** 81/81 tests; lint 701 baseline/0 new; arch 27 baseline/0 new; verify PASS; bundle grew (LeadModelPicker) — PERFORMANCE budget updated; new files ≤300/0 lint.
- **Open:** GitVerse token/owner to publish mirror; live `tool_pr`/role_design/skill_review completion in temp; local OpenAI-compatible runner (currently local = DSH catalog provider); merge PR #1 only by human after CI review; no UI merge button by design.

---

## Lead addendum 10 (2026-12-20 00:20 MSK): integration into ordinary DSH sessions (like this one)

- **Tools already in standard sessions:** `orchestrator_run/status/cancel` are host tools visible in the current standard DSH session (`orchestrator_status` verified); orchestrator_run extended with `cwd`, `leadProvider`/`leadModel`, explicit playbooks incl. skill_review/role_design/tool_pr, updated description.
- **Prompt policy:** global `orchestrator:session-policy` section (order 2850) via optional `ctx.get('systemPrompt')` + `ctx.effect`; tells any session to delegate substantial work to orchestrator_run, how to pass local lead model/cwd, human gate, status/cancel, no nested runs from subagents; 4 TDD tests.
- **Preset:** `preset-orchestrator` (id `orchestrator` / «Orchestrator Teamlead») in bundle patch: persona + agent-instructions/time/tool-fs/fs-search/bash/pwsh/jobs/ask-user/todo/compaction; verified in temp web UI: menu lists Standard/PTC/Minimal/Creator/Orchestrator Teamlead and selecting it works; boot clean; screenshot docs/assets/dsh-session-preset.png.
- **Not verified:** live orchestrator_run from an ordinary session in temp (models unavailable); preset visibility in the running Desktop profile requires DSH restart/reload after bundle patch change; nested run prevention is prompt-only.
- **Checks:** 85/85 tests; lint 701 baseline/0 new; arch 27 baseline/0 new; new files ≤300; bundle/size within budget.

---

## Lead addendum 11 (2026-12-20 00:35 MSK): artifact button disabled + generation loader in chat

- **Bug:** chat rendered an active “Final artifact” button while the run had no artifact (fallback to `run`), click was a no-op because App only opens the viewer with an artifact.
- **Fix:** `artifactAvailability` (ready/generating/unavailable), `ChatActions`/`ChatGenerating`, local RU/EN strings + CSS; disabled button with spinner and «Итоговый артефакт генерируется…», status line with loader «Идёт генерация итогового артефакта…» (revision variant), tooltip; terminal no-artifact → disabled «Итоговый артефакт недоступен»; ArtifactViewer subtitle fixed.
- **Verified:** 2 TDD tests for availability; Playwright preview E2E (running: generating+disabled+spinner, disabled click no viewer; completed: enabled → viewer opens; no console errors); screenshot docs/assets/dsh-chat-generating.png; build/verify PASS; ChatPanel kept at baseline 381; new files ≤300/0 lint.
- **Not verified:** Desktop GUI after HMR (auth token); same components as preview.

---

## Lead addendum 12 (2026-12-20 00:40 MSK): per-task token/reasoning counters + loop/hang protection

- **Token counter:** `ModelUsage`/`TokenSample` (`model-usage.ts`), child session observer (`child-observer.ts`), task/review/run usage (`Task.usage`, `Review.usage`, `Run.usage`), TaskDetail panel (input/output/reasoning/total/requests/steps/tool calls/models/limits/run total; live spinner; loop warning; local strings/styles; TaskDetail kept 543).
- **Loop protection:** pure loop guard (80 steps / 160 tool calls / 8 identical / 5 consecutive / 120 same tool) + observer; loop abort disposes activation, no fallback retry, task blocked with `Loop guard: …`; deadline abort now disposes activation (`raceWithAbort` + bounded 3s dispose); partial usage kept on block; existing revision/iteration guards remain.
- **Verified:** 101/101 tests (14 new: model-usage 3, loop-guard 4, child-observer 3, subagent-child 4), lint 694 baseline/0 new, arch 26/0 new, preview E2E live token panel (1 191→1 850 input, reasoning 48→170, cache 2 891→4 240, total 4 168→6 480, steps 3→5, tools 1→2, live spinner, run total 9 377); real-session replay of 1174 usage events matched sums exactly (DeepSeek cache ~100k/step → cache cell) + screenshots; real DSH session event shapes validated. Real DeepSeek flash usage has no `reasoningTokens` → UI shows «— / провайдер не сообщил». Live orchestrator run E2E and real-loop UI warning not exercised; temp providers do not complete live calls.

---

## Lead addendum 13 (2026-12-20 00:48 MSK): first live bugfix run exposes missing tools; parent/preset fix

- **Live bugfix run-b949b107** (playbook bugfix, cwd repo, leadModel deepseek-account) reached independent review but was rejected at `reproduce`: delegated tester had no file/shell tools (only load_workspace_dependencies/working_directory). Review blocker/major valid; task usage captured correctly (17 571 in / 11 074 out, 9 requests, 10 steps, 10 tool calls; reviewer fallback deepseek 2 requests).
- **Root cause:** `createRun({parent})` never called `dshAdapter.registerParent`; `getParent` fell back to a preset-free anchor; children inherited `preset None` (confirmed in child sessions `811c4032…`/`fa88d4a7…`, parent anchor `48e24e0f…`).
- **Fix:** register the live caller parent before drive; compose the deployment default preset onto the anchor (`agentPresets.resolve` + `meta.agentPreset` + setup `mount`) for UI/HTTP/chat live runs. TDD `test/live-parent.test.ts` (2); 103/103 tests; lint/arch/verify PASS.
- **Next:** HMR + re-run live bugfix; verify experts now have tools, then use orchestrator to implement the nested-run guard (P0 backlog).

---

## Lead addendum 14 (2026-12-20 00:58 MSK): live bugfix works with tools; reviewer timeout fixed; nested-run guard completed from orchestrator RED test

- **run-3a00488b:** delegated tester (preset ptc via root parent) used run_code/read (21–37 calls per session), wrote `test/nested-orchestrator-run-repro.test.ts` (RED, 4 cases) and `tests/REPRO-nested-orchestrator-run.md`; usage 124 722 in / 51 718 out / 3 637 365 total, 74 requests, 78 steps, 79 tool calls; artifact in 3.5 min. Tool-inheritance fix confirmed live.
- **Blocker:** reviewer timed out twice at 180 s (Gateway ~110 s fail + deepseek fallback needs more); run needs_human with 0 review rounds. Fixed default `reviewerTimeoutMs` 180 000 → 360 000.
- **Guard:** implemented technical delegation-depth guard in `tools.ts`; orchestrator's RED test now GREEN 4/4; total 107/107 tests; lint/arch/verify PASS. Loop-step observation: 78/80 steps used → next tuning raise maxSteps to 120.
- **Next:** third live bugfix run with 360 s reviewer budget; verify review → root-cause → fix → regression → final gate, then integrate fixes.

---

## Lead addendum 15 (2026-12-20 02:05 MSK): live model refresh, chat sessions, loop-limit tuning

- **Model refresh for old runs:** roles resolve per attempt/round; Team Lead model change clears per-run leadModel pins on non-terminal runs; task/review/final timeouts read current settings (run-3a retry exposed old 180 s snapshot); budgets stay per-run. TDD `model-refresh` (3).
- **Chat sessions:** durable `chat.json` v2 + migration, `ChatStore`/`chat-service`, routes `/chat/sessions` + `/chat/sessions/select`, state `chatSessions`/`activeChatSessionId`, `ChatSessionBar` (selector + New chat), mock preview; new session = empty context, old transcripts restored. TDD `chat-sessions` (4) + preview E2E; screenshot `docs/assets/dsh-chat-sessions.png`.
- **Loop guard:** raised 80/160/120 → 120/240/120 from real 78-step live run; UI limits + screenshots recaptured; Settings config still P0 backlog. **SSRF hardening WIP rejected** (over-size/untested/lint), stays P1.
- **Tests:** 114/114; lint 0 new; arch PASS; verify PASS. Pending: third full live bugfix after reviewer/timeout fixes; loop guard Settings; SSRF; reasoning trace; custom role delete.

---

## Lead addendum 16 (2026-12-20 03:10 MSK): full-content final artifact + run cancel/delete

- **Root cause of two-line closure artifact:** `aggregateArtifact` used `task.artifact.summary` (heading) instead of full `content`; `run-8401f407` task had 5 557-char article, final artifact 62 chars. Fixed with `src/core/run-artifact.ts` (`buildRunArtifact`): single task keeps full content, multi-task concatenates full contents; summary remains concise. TDD `run-artifact` (3). 83-min wall time was HMR interruption + manual retry, not pipeline (attempt 2: 33 s author + ~2 min reviewer fallback).
- **Cancel/delete runs:** `delete_run` action, `StateStore.deleteRun` (purges run dir), `run-delete.ts` (chat turns, revision links, active run, release), `RunLifecycleBar` + `useRunLifecycle` top-bar UI (cancel + delete with inline confirm; active delete disabled). TDD `run-delete` (2); preview E2E cancel → delete → run gone; screenshot `docs/assets/dsh-run-delete.png`.
- **Tests:** 119/119; lint 0 new; arch PASS. Pending: loop guard Settings, SSRF, reasoning trace, custom role delete, third full live bugfix.

---

## Lead addendum 17 (2026-12-20 03:45 MSK): Jev decide tooLong fixed (288 -> 179/256 tokens)

- **Root cause:** JEV-9B bucket = 256 tokens per rendered question; playbook option labels repeated playbook descriptions (24+44 chars x 11 options) + state + prompt = 288 tokens after skill_review/role_design/tool_pr were added. Live reproduction: `ok:false, decision failed: tooLong(tokens: 288, bucket: 256)`.
- **Fix:** `src/host/jev-decide.ts` - playbook labels `id - title(<=20)` without descriptions, compact state (request <=140), compact retry on tooLong (ids-only options, state <=80, prompts <=90). Live JEV-9B: max 179/256, closures -> quick_answer (0.984, light); 1250-char -> fullstack (0.96); JevClient.decide ok. `test/jev-decide.test.ts` (5).
- **Tests:** 125/125; lint 0 new; arch PASS. Historical runs keep old fallbackReason; new runs route through Jev.

---

## Lead addendum 18 (2026-12-20 04:05 MSK): skills block spacing + DSH-style chat session picker

- **Skills:** root `.orch-skills` spacing overrides (gap 12) in `ui-overrides-styles.ts`; gaps 0/14/0/0 -> 12/12/12/12; screenshot `docs/assets/dsh-skills-spacing.png`.
- **Chat:** native macOS select (28 px) replaced by custom popover `ChatSessionPicker` (trigger 32 px, listbox menu with counts/check/keyboard/Escape/outside-click); New chat 32 px; no native select in chat header; RU pluralization; preview E2E 0 errors, switching/new chat still work; screenshot `docs/assets/dsh-chat-session-picker.png`.
- **Checks:** 125/125 tests, lint 687/0 new, arch PASS, verify PASS.

---

## Lead addendum 19 (2026-12-20 20:35 MSK): parallel scheduler + artifact directory tree viewer + research article pipeline

- **Parallelism:** concurrency 4 (defaults + bundle); continuous scheduler in `service.driveLoop` (40 ms re-evaluation, in-flight map, no whole-batch wait); `src/core/deps.ts` artifact-ready deps for testing/integration/regression; fullstack QA depends on impl artifacts and runs parallel with integration+reviews; coding QA/regression start on submitted impl/fix artifacts. Evidence: `test/parallelism.test.ts` (3), `test/live-concurrency.test.ts` (2 — fake DSH runtime, 2 and 4 concurrent child activations), demo fullstack `run-7b5cedbc` (impl-backend/frontend start 10.280; integration+QA start 10.603/10.604 before impl review_started 10.604/10.605). Limitation: no live multi-task parallel run yet; teamlead DAG is still template-based (LLM planner M1).
- **Artifact directory + viewer:** `artifact-bundle.ts` materializes README/tasks/sources/files/deliverables under `artifacts/<runId>/`; `readArtifact` returns root/rootName/mainFile/tree; `openArtifact` opens the directory; research README = synthesis article. UI decomposed (`ArtifactViewer` 514→283 + `ArtifactTree`, `ArtifactEditor`, model/hooks/comments/strings/styles): tree, tabs, breadcrumb, DnD file/folder→editor, external `text/uri-list`, per-file comments, revision history, Open folder/Open file. `test/artifact-bundle.test.ts` (2), `test/run-artifact.test.ts` (5), Playwright 47/47 checks; screenshots `dsh-artifact-tree-*.png`.
- **Research:** new builtin `researcher-reviewer` (DeepSeek primary/Qwen fallback; review-core/research/source-verification/final); research playbook strict + final gate researcher-reviewer; deep article prompts, tool-call budgets (research ≤~15 calls; synthesis ≤~5, 20k–45k chars), routing markers; `route.roleIds` research = researcher/system-analyst/researcher-reviewer; `test/research-quality.test.ts` (7). Live attempt #1 `run-63937d5c` timed out at 10 min in the research task (58 steps, 56 tool calls, DeepSeek fallback, no artifact); prompts tuned, rerun pending/see addendum 20.
- **Checks:** 140/140 tests, lint 662 baseline/0 new, arch PASS (25 legacy), bundle 778.4 KB (no hard budget in verify), `pnpm verify` PASS (10 artifact checks), preview E2E 47/47.

---

## Lead addendum 20 (2026-12-20 22:15 MSK): research article live attempts, full article deliverable and closed-book mode

- Research playbook simplified to one closed-book researcher task (`synthesis`) + `researcher-reviewer` review + final gate; researcher-reviewer works fast without tools and genuinely enforces definitions/glossary/examples/sources/truncation.
- Full article about JavaScript closures was written by the researcher subagent (71 959 bytes, 552 lines, 26 code fences, full glossary + 15 sources; examples executed in Node) and saved to workspace; preserved as `docs/articles/javascript-closures.md` + `docs/articles/javascript-closures-evidence.md`.
- Why no completed live run: Qwen and Jev endpoints were unreachable; DeepSeek fallback (researcher) used 17–55 tool calls and wrote long article; the final artifact text was truncated mid-sentence/mid-code (25 988 / 39 843 chars) and the reviewer correctly returned `revise`; attempts then exceeded the 10-min tool-call window (task timeout 900 s). Fixes identified: capture expert-written files into the artifact bundle, per-task tool budget/background run >10 min, re-run when Qwen/Jev are back.
- Tests: 140 pass (research-quality 6); lint 662 baseline / 0 new; arch 25 legacy; `pnpm verify` PASS; bundle 778.4 KB.

---

## Lead addendum 21 (2026-12-20 22:50 MSK): architectural review + render/business split + decomposition

- Review: `docs/architecture/REFACTOR-REVIEW.md` (F1 render+business mixed, F2 service god-object, F3 god assets, F4 domain derivations in components, F5 ui/tests; positives: clean layers, pure core, ArtifactViewer reference).
- Client: App/Chat/Team/Skills/Settings/Board/TaskDetail/ui decomposed into hooks (27 modules), pure selectors/drafts and presentational components; all client files <=300 (largest 296); 0 client legacy >300. Derived state via anchors, no setState-sync effects; refs owned by views.
- Host: service.ts 2076 -> 1193 + 12 modules (artifact/revision/run-actions/role-skill/settings/catalog/verification/scout); public API unchanged.
- Assets: styles/strings/model/mock-data/ui split into domain modules with byte/identity-verified behavior (CSS byte-equal; 0 export/value diffs; mock simulation diffs 0).
- Verification: 143/143 tests (+4 chat selector tests), lint 431 baseline/0 new (was 662; 80 buckets burned), file baseline 25 -> 13 files (22 438 -> 7 720 lines), arch PASS, `pnpm verify` PASS; preview E2E: smoke 16/16 + ui-panels 79/79 + skills 35/35 + extra 20/20 + artifact 47/47 + board 20/20, 0 errors; DOM snapshots Team/Settings/Skills 37/37 + 18/18 and Board/TaskDetail 24/24 + 9/9 identical; bundle 818.4 KB; remaining debt: jev-client/scout/store/mock-client, core files, tests split.

---

## Lead addendum 22 (2026-12-20 23:05 MSK): human resolution for the final gate (accept override / retry final gate) + task/run cancel clarity

- Problem: final gate escalates to `needs_human`, but there was no human path to accept the result (only cancel/delete); `manual_accept` is task-level and cannot satisfy the independent-pass gate. Task-level cancel does not exist; run cancel cancels all unfinished tasks; `reject_task` API had no UI.
- Added `accept_final` (needs_human + all tasks done + reason >=3: builds artifact, run completed, events `run.manual_accept` + `run.completed`, gate audit preserved, works for no-final-gate manual-only runs too) and `retry_final_gate` (needs_human + all tasks done + final gate required: clears old gate record/decision, reruns final reviewer, tasks stay done); `cancel`/`delete_run` unchanged. UI: auto-open final-gate card with reason form, "Принять результат вручную", "Повторить финальный гейт", "Отменить запуск", resolve-tasks hint and manual-override note; hooks/model/strings split cleanly (useFinalGateActions, board-model, run-lifecycle strings).
- Docs: README "Финальный гейт: как принять или отменить", DESIGN API/semantics, verification §3.30.
- Tests: 154/154 (7 action tests + 4 SSR view tests); lint 431/0 new; arch PASS; preview smoke 16/16 + artifact 47/47; not live-clicked in real DSH (SSR + backend unit covered).

---

---

## Lead addendum 23 (2026-12-21 00:10 MSK): chat ↔ board linkage + deleting chats/runs from history

- User: "сделай связку текущего чата с доской… так же в истории чатов лежат два запуска которые не удаляются — исправь".
- Added chatBoardLink/runIsInChat, chat→board bar, board chat context bar with "Доска чата"/"К чату", auto-follow on board tab/session switch/new message, explicit run selection still wins until next board entry.
- Added chat session deletion with cascade of linked terminal runs (POST /chat/sessions/delete, deleteChatSessionOp, ChatStore.deleteSession, 409 for active runs, last session protected), inline per-row delete + confirm in the session picker, mock parity, tests (chat-board 3, chat-delete 6 incl. reconcile, host route assertions, preview E2E 19/19).
- Root cause of stuck history: whole chat sessions could not be deleted; deleting a run required selecting it; and sessions with turns pointing to missing runs stayed forever. Added boot-time reconcileRunLinks (prunes dangling turns, drops orphaned sessions, keeps one empty chat, repairs active session) called from service init.
- Cleanup: 4 old chat runs removed; old in-memory plugin overwrote chat.json with orphaned sessions after an offline delete, so reconcile on the next HMR removed the live/old sessions with dangling turns; final state: only active empty chat (chat-e76316f6), delivered run-b9d19760 kept, backups under /tmp/orch-chat-cleanup-*. HMR reloaded client and host; 163 tests, lint 431/0 new, arch PASS, verify PASS.

---

## Lead addendum 24 (2026-12-21 00:45 MSK): artifacts browser on the board

- User: "сделай еще возможность просматривать артефакты на борде".
- Added board "Артефакты (N)" button in run banner, BoardArtifactsModal (final + task artifacts list, full content/files/links/evidence, final → full directory viewer, task → open inspector task), "Открыть в просмотрщике" in task inspector artifact section, and artifact chip on cards with artifacts.
- Pure model board-artifacts-model (entries/count), hook useBoardArtifacts (anchor by runId/key), modal with dialog focus + capture Escape so inspector stays, wiring through RunBanner/BoardView/TaskDetail/BoardTab/AppPanels, RU/EN strings, CSS.
- Tests: test/board-artifacts.test.ts (5, incl. SSR), preview E2E /tmp/board-artifacts-e2e.cjs 15/15; regressions green; 168 tests, lint 431/0 new, arch PASS, verify PASS. Screenshot docs/assets/dsh-board-artifacts.png.

---

## Lead addendum 25 (2026-12-21 00:35 MSK): agent reasoning trace from a board task

- User: "ещё добавь возможность открыть рассуждения агентов из задачи на борде".
- Capture: child-observer extracts reasoning/messages from assistant/message (content blocks or stream chunks), incomplete stream fragments from assistant/attempt, tool calls (name/args/callId) and tool results (text/error/isError) with model/step; run-usage stores per-task agentTrace with stage/role/attempt/round; service passes onTrace via usage sinks; caps 240 entries / 6k entry / 3k args / 90k total; Task.agentTrace in same-line types.ts field; run.json persistence at boundaries.
- UI: TaskTraceSection in inspector, AgentTraceModal (groups author/reviewer, timeline of reasoning/message/tool call/tool result, details for args/results, badges incomplete/error, truncated/noReasoning notes, focus trap, capture Escape), card chip "рассуждения", RU/EN copy/styles, preview seed trace.
- Tests: agent-trace (6) + agent-trace-view SSR (5) + preview E2E 13/13; 179 tests total; lint 431/0 new; arch PASS; verify PASS.
- Live verification: run-dd2d4ddf completed; 29 trace entries (5 reasoning, 2 messages, 11 tool calls, 11 results; author 14 / review 15; DeepSeek flagship reviewer reasoning + Qwen author tool work); trace persisted in run.json. Screenshot docs/assets/dsh-agent-trace.png.

---

## Lead addendum 26 (2026-12-21 02:10 MSK): one entity run ↔ chat, runtime comments to lead, full-team run view, board switching fix

- User: header run list vs chats mismatch; switching runs breaks board (does not show actual tasks); runs seem tied to specific team members — make run aggregate the whole current team; chat linked to a run; switching runs must switch all run info (chat, artifacts, board); allow runtime comments to the lead.
- Root causes: multi-run chat sessions vs run picker; board auto-follow overriding picked run; team rendered from routing.roleIds snapshot; composer blocked during run; run deletion left its thread.
- Implemented: 1 run = 1 bound chat thread (+ draft for new chat); select by runId/sessionId; header ↔ chat ↔ board ↔ artifacts synchronized; removed board auto-follow override; draft empty states; run/thread deletion sync; boot sync + legacy multi-run split; runtime comments (kind=comment, run.comment event, prompt injection into subsequent expert/reviewer/final calls, comments in lead bubble/composer hints); full current team in chat bubble and board banner (teamRoleIds/teamRoleNames); preview mock parity.
- Tests: 184; preview E2E unity 26/26 + delete-thread 11/11; regressions green; verify PASS; HMR boot on real state created 18 bound threads + draft, active run/thread aligned (run-55f9d29b). Screenshot docs/assets/dsh-run-chat-unity.png.
- Reading-tracker app task (started before this bug report) is paused: backend/tests were generated by orchestrator expert (run-b554c3a2 cancelled at 10-min limit), frontend remains placeholders; to be resumed after this fix.

---

## Lead addendum 27 (2026-12-21 03:35 MSK): where are all tasks — run activation/chat sync, cancelled-task archive, run picker progress

- User: board shows only one task and no closed tasks. Root causes: (1) reading-tracker was built as 4 separate single-task quick_answer runs (3 done, 1 cancelled); the earlier fullstack/backend runs were lost in the 01:01 state reset, so no multi-task run exists in the board history; (2) new tool-created runs did not get/select chat threads, and boot preferred the stale chat thread over the persisted active run — active chat stuck at cancelled frontend run while active-run was the latest fix; (3) cancelled tasks are archived outside the six board columns, so a cancelled run showed a blank board; (4) run picker labels lacked progress/status, hiding which runs had closed tasks.
- Fixes: selectRunThread in createRun and artifact revision; boot reads store active-run before sync and repairs stale chat; run picker labels `done/total + ✓/⊘/✕/…/!`; BoardArchive (cancelled cards inspectable under the board, all-cancelled note); 4 new board-archive tests + 2 new boot tests → 190 tests; preview E2E unity 28/28, delete 11/11, regressions green; verify PASS. HMR after rebuild: 22 runs, 22 bound threads + draft, active chat/run = run-a775735d, tools back.
- Honest limits: lost fullstack/backend runs are not restorable; board is per-run; cancelled tasks remain archived (not in columns); HMR markers need a rebuilt plugin (`pnpm verify`) to reload.

---

## Lead addendum 28 (2026-12-21 12:25 MSK): subagent hang — sliding trace, live progress/heartbeat, stall watchdog

- User: subagents sometimes hang; last run's architect hung, log silent while tokens burn. Diagnosis on run-a8c0e4ab: architecture attempt 1 (66 steps, 2.85M tokens) + retry attempt 2 (48 steps, 2.05M tokens) both hit the 900s timeout while Qwen solved LeetCode 2060 in scratch files and waited on `node v2.js` background jobs (3 processes at 100% CPU; `job_output` wait 15m). Run total 168 requests / 8.17M tokens; run → needs_human.
- Log-silence causes: appendAgentTrace dropped ALL events after `truncated` (attempt 1 exhausted 90k chars; attempt 2 kept only 7 entries); events only at boundaries (15 min of nothing); no stall detector (waited full 900s, retry repeated); usage persisted only at boundary.
- Fixes: sliding trace window keeps newest entries/unique ids (retry visible); task-progress helper emits `task.progress` (~5s, step/tool/steps/tokens, task.updatedAt, persist); silence heartbeat every 30s; stall watchdog default 180s (`DSH_ORCHESTRATOR_STALL_MS`) emits `task.stalled` and aborts child (`stalled: no activity for Ns (last: step N, tool X; N steps, N tokens)`), child jobs killed, task blocked / run needs_human; eventTone progress=info, stalled=danger; trace copy says latest entries shown. Tests 194 (task-progress 4, agent-trace 6 updated); verify PASS; lint 0 new; preview E2E regressions green. HMR applied; user retried architecture in 11:40:35 (attempt 3): live events show task.progress step/tool/steps/tokens, silence heartbeats (33–34s during bash waits), trace sliding window (98 entries, a3=43, old attempts evicted), run.json/task.updatedAt updating; attempt 3 was still active at step 20 / 135 steps / 5.68M tokens (no stall-abort observed; stall covered by unit tests).
- Honest limits: author tasks only (reviewer/final still absolute timeouts, no heartbeat); no per-task token budget; loop guard not changed (120 steps/240 tools per activation, resets on retry); stall live E2E not run (unit timers only); env override not in UI; Qwen architecture without fallback — recommend deepseek-flash and/or narrower task for retry.

---

## Lead addendum 29 (2026-12-21 13:36 MSK): strict archetypes and role chain — boundaries, handoff, write guard, teamlead follow-ups

- User: correct the archetypes and enforce strict competence rules: frontend writes frontend, backend writes backend, system analyst analyses, QA tests, architect designs, teamlead decomposes/distributes/adds tasks/reviews; each hands off down the chain.
- Implemented: competencies contract (owns/forbidden/handoff/domains/readOnly + stage→role map); strict built-in prompts with archetypeVersion 2 + migration; expert prompt injects competence boundary, stage contract, effective write scope and upstream handoff artifacts; reviewer/final prompts check role boundaries and chain; playbooks rebuilt as role-separated chains (coding: plan→analysis→architecture→impl→QA→lead-review; fullstack: plan→analysis→architecture→backend+frontend→QA→lead-review; bugfix: plan→QA reproduce→dev root-cause read-only→dev fix→QA regression→lead-review; design: plan→analysis→architecture→lead-review); hard write guard aborts out-of-scope write/edit tool calls and blocks tasks on out-of-scope workspace diffs (read-only rootcause/reviewer, dev no tests when QA exists, layer isolation); teamlead follow-up tasks via fenced followUpTasks JSON with all-or-nothing validation/DAG/budgets and task.added/task.add_rejected events.
- Tests: 222 (+28: role-chain 12, role-guard 8, task-additions 8); verify PASS; lint 0 new (baseline 429); arch PASS, playbooks baseline entry removed; preview E2E green (unity 28/28, smoke 17/17, agent-trace 13/13, board-artifacts 15/15, artifact 47/47, delete 11/11).
- HMR: deferred until user's active run-a8c0e4ab finished (attempt 5 hit the normal 900 s timeout at 13:32:33 MSK → needs_human, run preserved); HMR marker appended 13:33:30 MSK after a clean pnpm verify; plugin reloaded by 13:35:12, active run/chat and 25 sessions intact. Post-HMR demo fullstack run-da743291: 7/7 tasks in the new role-separated chain (plan→analysis→architecture→impl-backend→impl-frontend→tests→lead-review), 11 review rounds, lead-review done, final gate pass. Live LLM chain not executed; retry of architecture in run-a8c0e4ab will exercise the strict architect prompt/handoff/write guard (if the model tries to write solution code outside docs, the guard aborts and blocks it immediately instead of a 900 s timeout).

---

## Lead addendum 30 (2026-12-21 14:02 MSK): execution guard for design-only stages (analysis/architecture/planning/lead-review)

- User observation: architect logs look like it is solving the task again instead of preparing architecture for the developer (live run-a8533bb2, LeetCode 2060).
- Checked: at 13:57–14:02 MSK run-a8533bb2 had analysis in_review (reviewer since 13:57:42) and architecture backlog with 0 attempts; the `node -e` brute-force/oracle logs (33 steps, 1.76M tokens) were the system-analyst, writing docs/analysis/leetcode-2060-analysis.md only. Files `leetcode-2060/design-probe-attempt5*.js`, cand.js, sol.js are leftovers of old run-a8c0e4ab (attempts 1–5, pre-archetype architect).
- Valid gaps: analyst executed oracle scripts (outside analysis stage); write-guard did not cover execution. Added src/core/execution-guard.ts + host/role-guard integration: design-only stages (planning/analysis/architecture/lead_review) get read-only bash allowlist, run_code/interpreters/tests/oracles/redirection/tee/sed -i/mutating git blocked, /tmp scratch blocked; early abort with role boundary violation. Architecture contract rewritten: design for the developer (structure/contracts/invariants/pseudocode-level decisions/edges/complexity/failure modes/risks/test obligations), no prototypes/oracles/experiments; unresolved empirical details are risks/handoffs; analysis reasons from the statement and records open questions; reviewer sees updated forbidden lists.
- Tests: 228 (+6 test/execution-guard.test.ts); verify PASS; lint 0 new; arch PASS; preview E2E unity/smoke/agent-trace green. HMR not yet applied: active run-a8533bb2 (analysis in_review, architecture not started); options (a) cancel + HMR + restart, or (b) wait for run completion then HMR. Live run under execution guard not executed yet.

---

## Lead addendum 31 (2026-12-21 14:06 MSK): whole-application QA and review (not only task-local criteria/diff)

- User clarification: review and QA must cover the WHOLE application and the quality of the coder's solution in the app context, not only the task-specific artifact/code.
- Implemented: tester owns whole-app QA (new behavior + existing regression suite/build/typecheck + adjacent/integration flows + app-level defects); reviewer reviews artifact AND whole app context (surrounding modules/callers/contracts/conventions, integration, regression/blast radius, solution quality, existing behavior; task-local pass that breaks/degrades app = blocking); teamlead lead-review/final gate evaluates whole application delivery; analyst/architect/devs work in existing-app context (affected flows, integration points, compatibility, blast radius, regression risks); stage rules, role prompts, playbook seeds/acceptance criteria, reviewer prompt (# Whole-application review), final prompt (# Whole-application delivery gate), competence prompt lines updated.
- Tests: 235 (+7 test/whole-app-review.test.ts); verify PASS; lint 0 new; arch PASS; preview E2E unity/smoke/agent-trace/board green.
- Live run-a8533bb2: analysis passed 14:02:57; architecture attempt 1 returned a one-line status artifact (no design doc) and reviewer returned revise at 14:03:28 (blocking: no architecture deliverable); attempt 2 read analysis/plan, ran `ls`, then went silent from 14:03:39 (stall watchdog 180s expected to abort ~14:06:45); no node/run_code/prototypes in attempt 2; no design/final files created; old leetcode-2060/DESIGN.md, DP.md, design-probe-attempt5*.js are pre-change leftovers. HMR pending until run settles; execution guard + whole-app mandate not yet active in the running plugin.

---

## Lead addendum 32 (2026-12-21 14:11 MSK): HMR landed; live run interrupted by reload; architecture stalled; demo verifies new code

- HMR marker appended 14:07:04 MSK; host unload interrupted run-a8533bb2 (run.recovered 14:07:06: unresolved work blocked for human review). User clicked Retry at 14:07:15: architecture attempt 3/4; attempt 4 read analysis, plan and the STALE leetcode-2060/DESIGN.md from run-a8c0e4ab, then went silent from 14:07:34 and was stall-aborted at 14:10:35 (stalled: no activity for 180s; last step 5, tool read; 21 steps, 459.9k tokens) → run-a8533bb2 needs_human again. No node/run_code/code writes/design docs in attempt 4; old design not modified.
- New plugin loaded by 14:08:35. Verification of new build: demo fullstack run-f324729f (14:08:46) — 7/7 tasks, 11 review rounds, lead-review done, final gate pass; tests acceptance includes existing-app checks/adjacent flows/app-level defects; lead-review description is whole-application delivery → whole-app code is active; execution guard loaded for new attempts/runs. Active run/chat moved to run-f324729f; run-a8533bb2 remains needs_human in picker.
- Not verified live: execution-guard abort on node/run_code (no new attempt after reload). Recommendation: archive/remove stale leetcode-2060/* (DESIGN.md, DP.md, design-probe-attempt5*.js, cand.js, …) before retry so the architect does not read the old solution; consider raising DSH_ORCHESTRATOR_STALL_MS (180s watchdog may cut Qwen's long reasoning phase) or switching the architect model. Architecture failures in this run: attempt 1 empty/status-only artifact (reviewer revise), attempt 2 stall, attempt 3 interrupted by HMR, attempt 4 stall — these are reliability/stall issues, not the architect solving the task in code.

---

## Lead addendum 33 (2026-12-21): small pull requests + human gate toggle

- User: implement small PRs — each coder subagent prepares reviewable code into main (reviewed, tested, prepared for merge); after all tests/reviews the artifact goes to human review; limits: max 5 files per PR, max 300 lines per file; prefer many small PRs; separately allow disabling the human gate like DSH full access.
- Implemented: core/delivery.ts (limits, PR types/helpers, prompt blocks, PR markdown, humanGatePending); host/pr-git.ts (git baseline, changed files vs base in task scopes, isolated-worktree PR branches from base, PR docs diff, sequential --no-ff merge with path reset), host/pr-delivery.ts (init baseline, auto-split ≤5 files, >300 changed lines blocks task, reviewed/tested/ready transitions, retry replacement, events), host/pr-merge.ts (human gate hold, approve_merge merge + note, auto-merge when humanGate=false, merge_failed retry), service/run-actions/artifact-bundle integration, Run.delivery/CreateRunRequest.humanGate/orchestrator_run humanGate, NewRun checkbox + warning, BoardFinalGate human gate panel (PR list/limits/note/approve-merge), prompts/roles/seeds/session guidance.
- Tests: 257 (+22; small-prs-git 10, small-prs-prompts 4, UI final-gate tests, etc.); verify PASS; lint 0 new; arch PASS; preview E2E: run-chat-unity, refactor-smoke, agent-trace, board-artifacts, artifact, delete-thread all pass. HMR marker 14:26:55 MSK, new plugin loaded by 14:28:35; demo fullstack run-1f4c6054 with humanGate:false: 7/7 tasks, 11 review rounds, final gate pass, run.delivery={humanGate:false,prs:[]} (new protocol/service loaded); active run switched to the demo verification run, user run-a8533bb2 (needs_human) preserved. Live LLM PR run not executed; PR flow verified by integration tests on real temp git repos; preview mocks have no PR fixture.

---

## Lead addendum 34 (2026-12-21 14:35 MSK): guard deadlock fix — scoped mkdir/touch + read-only awk

- User: orchestrator stuck with `role boundary violation: solution-architect at stage architecture — bash was not read-only (command "mkdir" is not in the read-only allowlist): mkdir -p docs/design docs/architecture docs/adr && ls docs`.
- Root cause: run-a8533bb2 attempt 5 was blocked at 14:11:28 on read-only `awk`; retry attempt 6 at 14:12:05 was blocked on benign `mkdir -p docs/...`; each guard hit aborts the child and blocks the task → needs_human; retries hit the next benign command.
- Fix: execution guard accepts allowed write scopes; `mkdir`/`touch` allowed only inside allowed scopes/ancestors (with -p/-m parsing, abs/.. rejected); read-only `awk` allowed with system/getline/ENVIRON/-f/print-redirection blocked; allowlist extended with [, nl, column, tac, rev, comm, cmp, md5, shasum, sha256sum; role-guard passes effective scopes; prompt explains bash inspection + scoped mkdir/touch + write/edit for content. Tests 259 (+2), verify PASS, lint 0 new, arch PASS. HMR marker 14:32:36 MSK, plugin loaded by 14:34:07; run-a8533bb2 remains needs_human (old mkdir block), active run is demo run-1f4c6054; local retry API returns 401 (owner-only) so user clicks Retry in UI on run-a8533bb2; live retry after fix not yet observed (guard fix covered by unit/integration tests + HMR load).

---

## Lead addendum 35 (2026-12-21 19:57 MSK): guard allows scoped doc writes — heredoc/redirection/tee/sed -i/cp/mv/rm

- User: guard blocked `cat > docs/design/leetcode-2060-design-v1-superseded.md <<'EOF' ...` (`shell redirection/tee writes files`); run-a8533bb2 architecture blocked attempts 7 at 16:50:11 (attempt 5 awk, 6 mkdir, 7 heredoc).
- Fix: heredoc bodies stripped from inspection; quote-aware redirection target scanner; redirection/heredoc/tee/sed -i/cp/mv/rm allowed ONLY when targets are inside the allowed write scopes (docs/architecture|design|adr etc.); outside targets (src/, /tmp), code execution/interpreters/tests/command substitution outside heredoc/mutating git/dangerous awk remain blocked; prompt updated. Tests 261 (+2: execution-guard heredoc/scoped writes with cp/mv/rm positive+negative; role-guard architect heredoc inside/outside); verify PASS; lint 0 new; arch PASS. HMR marker 19:55:44, boot 19:55:46; run-a8533bb2 remains needs_human (old heredoc block), active run run-a8533bb2, owner-only retry API 401 → user clicks Retry; live retry not yet observed.

---

## Lead addendum 36 (2026-12-21 20:05 MSK): tester/developer app-run capability + runtime artifacts + safe find -exec

- User question: tester, like developer, must be able to run the app and test it — accounted?
- Audit: execution guard was already limited to design-only stages; QA/dev stages were never blocked from running servers/tests/Playwright/run_code. Gaps fixed: (a) tester role prompt, stage rules, coding/bugfix seeds and PR tester block now require actually starting/running the app (server/CLI/HTTP/headless browser/Playwright) and exercising real user/API/E2E flows, with runtime artifacts in test-results/tmp/data and servers stopped; (b) reviewer/final gate now require app-run evidence (unit/static tests alone are not app-run evidence); (c) workspace-diff/PR exclusions extended to runtime dirs (logs, uploads, storage, test-artifacts) and files (.log/.pid/.tmp/.db/.sqlite*/-journal/-wal/-shm) so running the app does not trip the tester/developer role guard; production edits by tester remain blocked. Also fixed attempt-8 deadlock: `find ... -exec ls -la {} \;` — find -exec now allows safe read-only commands (ls/cat/grep/wc/stat/awk/sed -n/...), blocks node/python/sh/rm/cp/tee/-delete/-ok; extracted src/core/execution-find.ts.
- Tests 265 (+4 test/tester-app-run.test.ts; find-exec cases in execution-guard); verify PASS; lint 0 new; arch PASS. HMR pending while attempt 9 of run-a8533bb2 is active (it resumed at 20:03:52 and is editing design/architecture docs; 65 steps at 20:04:34); mkdir/heredoc fixes are already active, app-run/find-exec changes built+committed b05fe33 and await HMR after the run settles; see §3.43 final status.

---

## Lead addendum 37 (2026-12-21 20:10 MSK): teamlead relies on inspected code + tester report + original requirements; 2>&1 guard fix

- User: teamlead must rely on the code he inspects, the tester report and compliance with the original requirements.
- Implemented: new src/core/review-evidence.ts (leadReviewEvidenceBlock for teamlead lead_review; finalEvidenceBlock for final gate) injected into prompts; lead-review prompt now explicitly requires three sources (original request → code → QA evidence map; inspect actual code/diffs and PR branches, not summaries; read tester report/evidence files and cross-check code-vs-report); final gate requires named checks original-requirements (every original request requirement traced to code+QA evidence; missing/contradicted blocks pass), code-inspection (concrete file:line/diff from reading actual code) and qa-report (tester report read, consistent with code+requirements; code-vs-report mismatch or missing app-run evidence blocks pass). Teamlead role prompt, competencies owns/forbidden, and coding/fullstack/bugfix/design lead-review seeds updated. Bonus: attempt 10 (20:05:47) blocked on `ls ... 2>&1` (`1` parsed as command); stripFdDuplications fix + tests. Tests 270 (+5 test/lead-evidence.test.ts); verify PASS; lint 0 new; arch PASS; HMR applied after run settled (needs_human) — outcome in §3.44 final status. Engine note: named checks are prompt/evidence-contract-enforced; evaluateFinalGate still checks code evidence + task criteria coverage, not these exact names (future hardening).

---

## Lead addendum 38 (2026-12-21 20:12 MSK): `node --version` version probe allowed; attempt 11 was benign env check

- Attempt 11 (20:08:33–20:08:45) blocked on `... node --version`; guard treated any `node` as code execution. Fix: VERSION_PROBE_BASES + isVersionProbe allow only -v/--version/-V (node/npm/pnpm/yarn/npx/python/python3/tsx/deno/bun/bash/sh/zsh) and `command -v`; `node -e`/`node file.js`/`npm test`/`python -c`/`node --version && node -e 1` remain blocked; prompt notes the distinction. Tests added inside execution-guard; 270/270, verify PASS, lint 0 new, arch PASS. HMR 20:08:26→boot 20:08:45 loaded app-run/runtime exclusions/safe find-exec/2>&1/lead evidence; version-probe HMR marker 20:11:27, active-run updated 20:11:29 (plugin loaded; orchestrator_status responds). run-a8533bb2 = needs_human, architecture blocked attempts 11, plan/analysis done, active run run-a8533bb2; user clicks Retry for attempt 12; if architect actually executes code, guard still blocks (design-only policy).

---

## Lead addendum 39 (2026-12-21 20:40 MSK): revision budget bug — attempts vs review revisions; manual retry resets task budget

- User error: architecture blocked with r2 blockers (T1/T2/T3/B1/B2/Lemma 1 math) + `revision budget exhausted (task 12/2, run 1/12)`.
- Diagnosis: reviewer r2 is substantive (design 271 lines + ADR; transition table/Example 1, offset/surplus invariant, letter-tail base cases, false min() bound; 4 failed checks; criteria not met). Budget was wrongly derived from attempts-1 (13 attempts: guard failures, stalls, manual retries) while only 1 review-driven revision existed (run.counters.revisions=1); manual Retry couldn't fix because attempts stayed high.
- Fix: Task.revisionsUsed tracks only review-driven revisions (increment on revise; fallback to prior non-pass reviews for legacy); guard/execution/manual attempts don't count; manual Retry (core retryTask, host retryTaskAction, replanAction) resets revisionsUsed=0, preserves revisionFeedback/reviewRound; run-level counters.revisions cap unchanged. Tests 273 (+3 test/revision-budget.test.ts); verify PASS; lint 0 new; arch PASS. HMR marker 20:37:40, active-run updated 20:37:42 (plugin loaded; orchestrator_status responds); run-a8533bb2 needs_human/architecture blocked #13; user Retry → attempt 14 with r2 feedback and fresh budget. Design math still must be fixed by architect; fallback options: another manual Retry, switch architecture model, simplify plan, raise review.maxRevisionsPerTask.

---

## Lead addendum 40 (2026-12-21 20:52 MSK): stall auto-fallback — Qwen stall retries on role fallback model; manual Retry after stall starts on fallback

- Attempt 14 stalled: read design/analysis/ADR at 20:40:12, then Qwen produced no events for 181s (no tool hang); watchdog aborted 20:43:13; blocked #14. Not guard.
- Fix: new src/host/stall-recovery.ts — planStallRecovery/applyStallRecovery/effectiveRoleForTask/recoverStalledTask/markStallFallback; service catch requeues stalled task on fallback model (architect deepseek-account/deepseek-flash) with task.stall_retry event, preserving revisionFeedback/reviewRound/attempts/revisionsUsed; no loop if fallback stalls; manual Retry after stalled block sets forceFallbackModel (core retryTask, host retryTaskAction, replanAction) so it starts on fallback; eventTone warn; Task.forceFallbackModel persisted. Tests 277 (+4 test/stall-recovery.test.ts); verify PASS; lint 0 new; arch PASS (service 1192/1193, types 635/636, run 462, run-actions 297). HMR marker 20:49:20, active-run updated 20:49:22 (plugin loaded; orchestrator_status responds); run-a8533bb2 needs_human, architecture blocked #14 (forceFallbackModel=None until Retry); user Retry → attempt 15 on DeepSeek with r2 feedback; future Qwen stalls auto-fallback; fallback stall → block. Live attempt 15 not yet observed; design math still requires fixes.

---

## Lead addendum 41 (2026-12-21 21:04 MSK): boot auto-resume for stalled tasks — restart now retries on fallback without a click

- User restarted; same stall error shown. State check: run unchanged since 20:43:13, architecture blocked #14, forceFallbackModel=None, no task.retry/task.started events after 20:43:13 — restart does not resume needs_human runs; HMR boot 20:49:22 did not auto-resume. UI showed the same blocked #14.
- Fix: resumeStalledOnBoot(run, now) in stall-recovery: if run is needs_human and every blocked/failed task is blocked by `Execution failed: stalled:`, requeue them ready with forceFallbackModel=true, revisionsUsed=0, keep revisionFeedback/reviewRound/attempts, run→running; non-stall blockers untouched. bootResumeRun emits task.stall_retry, persists and drives the run; recoverRuns calls both. Service 1190/1193; tests 278 (+1 boot-recovery case); verify PASS; lint 0 new; arch PASS. HMR marker 20:59:42; boot auto-resumed architecture at 20:59:44 (task.stall_retry, attempt 15, forceFallbackModel=True, model deepseek-account/deepseek-flash) with r2 feedback; by 21:01:59 it was in_progress (step 5, 121 steps, 4.28M tokens; 33-64s pauses, DeepSeek responding) — no manual Retry needed. Other needs_human reasons (review blockers, budget, interrupted, guard) still require manual Retry.

---

## Lead addendum 42 (2026-12-21 21:30 MSK): UI/UX design skill pack — 5 curated skills, guidelines, role/review/final wiring, 26k budget

- Request: connect the best frontend UI/UX design skills so the orchestrator can produce cutting-edge designs while following rules/guidelines.
- Added curated built-ins (20 total): ui-ux-design (~8.3k), ux-flows (~6.5k), design-system (~6.5k), accessibility (~7.0k), web-design-review (~7.8k); original synthesized guidance credited to Anthropic frontend-design, Vercel Web Interface Guidelines, SOTA frontend design, WCAG 2.2, WAI-ARIA APG, NN/g; project rules/host prompt win; existing 15 skills untouched.
- Wiring: frontend-dev loads frontend + ui-ux-design + design-system + accessibility + testing; architect adds ui-ux-design + design-system; analyst adds ux-flows; tester adds web-design-review + accessibility; reviewer/frontend/tests/arch/lead-review/final policies include web-design-review (backend review stays code-focused); task-first review skills and policy-first final skills in service; MAX_SKILL_CHARS 6000→26000, MAX_SKILLS_PER_TASK stays 4; seeds/competencies/whole-app blocks require distinctive UI (not generic), states, responsive, light/dark, WCAG 2.2 AA and screenshot/keyboard/measurement evidence; project rules (300-line/TDD/lint/arch/tokens/client→core) preserved in frontend skill first.
- Tests 285 (+7 test/design-skills; host builtin count 20); test/lint/arch pass; verify in §3.49. HMR marker 21:23:13, boot 21:23:16 (design pack + read-only loop guard fix loaded); run-a8533bb2 needs_human/architecture blocked #18; live design-skill run pending. Limitations: instruction-only skills, model-dependent visual quality, visual evidence still requires running the app; 26k prompt budget grows prompts.

---

## Lead addendum 43 (2026-12-21 21:35 MSK): read-only for/while/substitution guard fix; design pack built/verified, HMR pending attempt 16

- Attempt 15 (boot auto-resumed DeepSeek, fb=True) reached step 30 / 146 steps / 9.37M tokens editing design/ADR, then blocked at 21:10:45 on a read-only link-check loop using `for`, `while read`, `$(dirname "$f")` (old guard blindly blocked command substitution + flow keywords).
- Fix: new src/core/execution-shell.ts (heredoc/fd/single-quote/flow-aware segments/substitution extraction); bashViolation recursively validates each `$(...)`/backtick (read-only inner allowed: dirname/date/ls; node/python/sh/rm blocked; process substitution blocked); flow allows for-in, while/until read, if-inspection, assignments; `<` input redirect allowed; stripEnvPrefixes ordering fixed; guard 260 lines. Tests: real attempt-15 loop allowed + blocked code variants; 285 tests; verify PASS; lint 0 new; arch PASS. Also fixed pre-existing 1 ms flake in task-progress updatedAt test (range assertion).
- Design pack (§3.49) + loop fix built/verified and committed; HMR deferred because user Retry started attempt 16 at 21:13:06 (DeepSeek, fb=True, architecture in_progress, 10.16M tokens at 21:14:11). If attempt 16 hits the old loop guard, HMR + another Retry gives attempt 17 with both fixes; if it settles otherwise, HMR at settle. Live design-pack run not yet verified.

---

## Lead addendum 44 (2026-12-21 21:27 MSK): design pack + loop fix HMR applied; architecture reviewer passed v4.2, gate prior-blocker acknowledgement pending

- Design pack (§3.49) and read-only loop guard fix (§3.50) built/verified/committed (9c8dcf0, 7c4e2d7); HMR marker 21:23:13, boot 21:23:16.
- Run-a8533bb2 during implementation: attempt 16 (DeepSeek, fb=True) produced design v4.1 (465 lines + ADR) at 21:15:18; review r3 pass but gate required prior r1 blocker acknowledgement → revise rev 1 → attempt 17 produced design v4.2; review r4 pass (round-2 blockers resolved, design correct/implementable as design) but gate again required prior r1 blocker reference → revise rev 2 → attempt 18 started 21:22:17 and was blocked 2s later (21:22:23) by the OLD pre-HMR guard on a for loop. HMR then loaded loop fix + design pack; run needs_human, architecture blocked #18 (fb=True, rev=2). User Retry → attempt 19 on DeepSeek with loop fix, design pack and r4 feedback (must reference prior r1 blockers); revisionsUsed reset by manual retry; run budget 2/12. Live design-pack UI run still pending.

---

## Lead addendum 45 (2026-12-21 21:50 MSK): clean-code + TDD (frontend/backend) + Playwright automation pack — 5 skills, 25 builtins, 42k budget

- Request: add best clean-code/TDD skills for frontend & backend devs and Playwright test-automation skills for QA.
- Added curated builtins (25 total): clean-code (~5.8k), tdd (~5.9k), frontend-testing (~4.8k), backend-testing (~5.1k), playwright-e2e (~8.2k); original synthesized guidance credited to Clean Code/clean-code-javascript, Refactoring, A Philosophy of Software Design, Google Eng Practices, TDD/Test Desiderata, Fowler Test Pyramid/Test Doubles, Google Test Sizes, Testing Library/Trophy, MSW, Testcontainers, Pact, fast-check, Playwright docs; project rules/host prompt win.
- Wiring: frontend-dev = frontend+clean-code+tdd+ui-ux-design+design-system+accessibility+frontend-testing+testing; backend-dev = backend+clean-code+tdd+backend-testing+testing; tester = testing+playwright-e2e+web-design-review+accessibility+frontend-testing+tdd+review-tests; reviewer prompt + CODE_REVIEW/FRONTEND_REVIEW/TEST_REVIEW/lead-review/final policies include clean-code+tdd (+web-design-review for UI); seeds/competencies/whole-app require RED→GREEN, deterministic behaviour tests, clean-code budgets/boundaries, Playwright quality (locators/web-first assertions/isolation/trace) and forbid test smells; MAX_SKILL_CHARS 26k→42k; project rules remain first/priority.
- Tests 296 (+11 test/dev-quality-skills; design/host counts 25); test/lint/arch pass; verify in §3.51. HMR marker 21:30:37, active-run updated 21:32:09; user Retry → architecture attempt 19 started 21:31:56 on DeepSeek (fb=True, rev=0), running at 21:32:16 (step 6, 209 steps, 13.13M tokens). Live clean/TDD/Playwright UI/QA run pending; limitations: instruction-only, Playwright availability, bigger prompts, frontend-testing/testing budget trade-off.

---

## Lead addendum 46 (2026-12-21 21:50 MSK): stale `for` error was attempt 18; real bug = prior-blocker whack-a-mole in review gate

- User saw `command "for" is not in the read-only allowlist` at ~21:34. Checked run: this text is attempt 18 at 21:22:23 (old plugin before HMR 21:23:13); at 21:34 architecture was attempt 19 in_review (started 21:31:56, artifact 21:32:18) with loop-fix plugin; lib 21:30 includes FLOW_SEGMENT/extractSubstitutions; attempt 19/20 ran bash/grep/find without guard errors. UI was showing stale attempt-18 error → refresh card.
- Deeper bug found: review gate's prior-blocker rule required every new pass review to re-reference ALL historical blocker findings. r4 pass (v4.2) rejected for r1 blocker, r5 pass (v4.3) rejected for r2 blockers already acknowledged in r4, r6 likewise → attempt 19→20→21, rev 2, near budget exhaustion although reviewer kept passing and design was fixed.
- Fix: new src/core/prior-blockers.ts — unresolvedPriorBlockers(priorReviews, current): a blocker is closed once any later review acknowledges it (id or ≥60% title tokens); later pass reviews need not repeat closed history; open blockers still required. evaluateCommon uses it; review.ts 551 lines. Tests 298 (+2 test/prior-blockers.test.ts); test/lint/arch pass; verify in §3.52. r7 (design v4.5, 466 lines) passed review but old gate blocked at 21:42:37 on r2 blockers → run needs_human, architecture blocked #21 (rev 2). HMR with gate fix: marker 21:42:49, boot 21:43:57. Verified on actual reviews: unresolvedPriorBlockers(task.reviews, clean next pass) = [] → Retry → attempt 22 (DeepSeek, fb=True) + pass review should pass the gate without repeating closed history; then architecture done → impl-backend. Other limitations: acknowledgement wording/id must match for genuinely open blockers; stale UI cards require refresh; design/dev packs + loop fix already loaded.

---

## Lead addendum 47 (2026-12-21 22:15 MSK): clean-readability (single-letter ban, indentation) + DRY/KISS/SOLID/YAGNI pack — 2 skills, 27 builtins, 56k budget

- Request: more clean-code skills for frontend/backend: ban single-letter variables, indentation, general readable-code rules using DRY/KISS/SOLID/YAGNI.
- Added curated builtins (27 total): clean-readability (~6.6k) — explicit no-single-letter variables/params/fields (loop/catch/event included; narrow exceptions for external names/documented math convention), no cryptic abbreviations, naming conventions, repo indentation/formatting (2 spaces, no tabs/mixed, imports, braces/quotes/semicolons, line length, no reformat noise), top-down structure, test-code readability; dry-kiss-solid-yagni (~7.8k) — KISS/YAGNI first, DRY for knowledge (rule of three, not coincidental), pragmatic SOLID (SRP/OCP/LSP/ISP/DIP at real seams, no interface explosion), trade-off table, refactoring triggers, review checklist. Synthesized from clean-code/coding-standards skill practices, ESLint id-length, EditorConfig/Prettier/Airbnb/Google style, Fowler Yagni/Duplication, KISS/DRY/SOLID, Pragmatic Programmer, Clean Architecture.
- Wiring: frontend-dev adds clean-readability+dry-kiss-solid-yagni before tdd; backend-dev same; prompts add single-letter/formatting/principles rules; CODE_REVIEW/FRONTEND_REVIEW/TEST_REVIEW/lead-review/final policies include both; seeds (coding/bugfix/design), architecture/tests/lead criteria, whole-app review/final and competencies updated; MAX_SKILL_CHARS 42k→56k; project rules remain first/priority; existing 25 skills untouched; ESLint config unchanged (rule enforced via skills/review; can be enabled in lint separately).
- Tests 305 (+7 test/readability-principles-skills; design/dev-quality/host counts 27); test/lint/arch pass; verify in §3.53. HMR deferred while impl-backend (run-a8533bb2, architecture done, attempt 1 in progress) is active; apply after run settles. Live run with new skills pending; limitations: instruction-only, 56k prompt budget, frontend-testing/testing budget trade-off, tester role lacks readability/dry skills.

---

## Lead addendum 48 (2026-12-21 22:40 MSK): rich agent-trace rendering — IDEA code, markdown viewer, macOS terminal; plus /tmp scratch role-guard fix

- User asked reasoning trace to render code with formatting + JetBrains IDEA-style syntax highlighting, markdown docs with a markdown viewer, and terminal commands as a readable macOS terminal UI.
- Implemented client-only (no new deps, no dangerouslySetInnerHTML, SSR-safe): trace-highlight.ts (IDEA Darcula + Light palettes via CSS vars; TS/JS/JSON/bash/Python/HTML/CSS tokenizer, pretty JSON, language detect, keyed tokens); trace-markdown.ts + TraceMarkdown.tsx (headings, paragraphs, lists, inline code, bold/italic, safe links with javascript:/data: rejected, autolinks, blockquotes, tables, hr, fenced code highlighted with badge+copy, raw HTML escaped); TraceTerminal.tsx (macOS window: traffic lights, title bar, `$` prompt, highlighted command, output, error state, copy); TraceEntryBody.tsx (reasoning/message markdown when detected; bash call → terminal; bash result → terminal output; read .md → doc viewer without line numbers; read code → IDEA code; run_code/others → collapsible details with pretty JSON/code; safe fallbacks); TraceCopyButton; trace-content helpers; trace-rich-styles; preview fixture +4 entries (11 total) and extended Playwright E2E; screenshots docs/assets/agent-trace-code-md-terminal{,-light,-dark}.png.
- Tests: test/trace-rich-view.test.ts (7), updated agent-trace-view assertions; 313 total; verify PASS; lint 0 new; arch PASS; preview build + E2E ALL PASS.
- Also fixed run-a8533bb2 impl-backend block (attempt 2 at 22:02:31): role-guard rejected /tmp/oracle2060.js write because macOS /tmp is outside os.tmpdir(); isScratchPath now allows tmpdir()/tmp/private-tmp for non-design stages (design-only still blocked); test +1; role-guard 11/11. Both changes committed (2d7d630); HMR marker 22:10:41, boot 22:10:43; lib/client.js contains orch-terminal; loaded trace UI + /tmp guard + readability pack + gate fix. Caveat: user had already clicked Retry (attempt 3) before HMR; it was in progress at step 20 (~6.9M tokens) and HMR interrupted it → run needs_human; attempt-3 artifacts (server/leetcode-2060/solution.js) persist; one more Retry → attempt 4 on the new build with /tmp allowed and rich trace. Limitations: heuristic tokenizer/markdown subset, clipboard needs secure context, run_code stays collapsible details, doc viewer max-height 420px, bundle grows without new deps.

---

## Lead addendum 49 (2026-12-21 22:45 MSK): experts can create backlog follow-up tasks; Jev routes create/skip + owner

- User asked whether archetype agents (tester, developer, architect) can file backlog tasks (QA finds a defect → developer fix; developer after QA asks for testing if missing and for architect if unsure), with Jev deciding who gets which task. Previously only teamlead could add `followUpTasks` at plan/lead-review; experts could not, and Jev only routed the initial plan.
- Added expert `followUpRequests` contract (injected by pipelineSeed into coding/fullstack/bugfix/design expert tasks + acceptance criterion): kinds fix/implementation/rootcause/testing/regression/reproduce/architecture/analysis; max 4 per artifact; title+description; optional reason/targetRoleId/scope/dependsOn/acceptanceCriteria. Host parses after task passes review and routes via Jev decidePayload with create/skip + owner role:stage questions (heuristic first, bounded); heuristic fallback (QA→dev fix, dev→QA testing/regression based on done QA, dev→architect architecture, scope/deps hints); dedupe open QA task + similar-title/batch; limits 4/task & 12/run; auto keys fu-<kind>-<role>-<slug>; provenance in description/events; new tasks appended through existing validator, lead-review gets dependencies, scheduler/final gate wait; events task.added (followup:true, routedBy), task.followup_skipped, task.followup_route_fallback, task.add_rejected; teamlead flow unchanged.
- Files: core/followup-requests.ts, followup-owners.ts, followup-jev.ts; host/task-followups.ts; jev-client.ts decidePayload; pipeline-common/coding/fixes; competencies; service wiring. Tests +20 (followup-routing 9, followup-host 11) → 333; verify PASS; lint 0 new; arch PASS (service 1188, jev-client 693).
- Run-a8533bb2 was running (impl-backend attempt 6, tests ready) at 22:21 → HMR deferred (never interrupt active run); apply after settle. Limitations: prompt-level contract; heuristic when Jev disabled (no noisy fallback event); follow-ups run after the source task; reviewer has no direct follow-up requests; origin only in description/events; live-run verification pending HMR; Jev live /decide not exercised (fake transport test).

---

## Lead addendum 50 (2026-12-21 23:00 MSK): all archetypes push task changes to a branch when the project uses git

- User required every archetype to push its task changes to the branch after finishing when the project uses git. Previously small-PR flow created only local branches/commits (no push), docs (analyst/architect/teamlead) were never committed/pushed, direct-flow changes stayed uncommitted, and reviewers/final gates did not verify push evidence.
- Added host-owned git delivery: core/git-obligation.ts (GIT_DELIVERY_CRITERION on every pipeline task); host/git-push.ts (scoped commit only inside task writeScopes, pushBranchToOrigin, no-remote skip, serialized withRunLock); host/git-delivery.ts (after review pass: PR-managed code/test tasks skipped because small-PR flow now pushes PR branches; docs/analysis/architecture/plan/lead-review and direct-flow tasks are committed on current branch and pushed; events git.committed/pushed/push_skipped/push_failed; evidence appended; push failure blocks with actionable Retry); PR flow (push PR branch on creation, pushedAt/pushError/remote, PR docs/summary show push status, review/lead/final blocks require push; push failure blocks PR task); merge (auto + human approve) pushes base branch, records basePushedAt/basePushError, base push failure → git.push_failed + needs_human; no remote → git.push_skipped and unchanged completion).
- Obligations: competencePromptBlock (all authors incl teamlead) Git delivery obligation (host commits/pushes; do not run git commit/push/merge; verify git.pushed/no-remote/failed; never claim pushed falsely); reviewerBoundaryBlock + wholeAppReviewBlock Git delivery verification; wholeAppFinalBlock require git delivery evidence; acceptance criterion on every task; PR blocks updated.
- Tests +10 test/git-delivery.test.ts (direct docs push, scoped commit, no-remote, push failure block, PR-managed no-op, PR branch push, auto-merge base push, PR push failure, git helpers, obligation coverage) → 343; verify PASS; lint 0 new; arch PASS (service 1191 ≤1193, prompts 300, delivery 299). Run-a8533bb2 was running at 22:32 (impl-backend done, tests attempt 2) → HMR deferred; live run after HMR. Limitations: host-owned push (no manual agent git), origin only, PR branch pushed pre-review, docs pushed to base pre-code-gate, base push failure → needs_human, stale remote refs on retry not deleted, no app-repo GitHub PR (branch push only), no-remote = local commit + explicit skip, live LLM run pending.

---

## Lead addendum 51 (2026-12-21 23:10 MSK): recurring `/tmp/oracle2060.js` report = stale 19:02 UTC event; resolved-history markers + scratch hint

- User reported backend-dev `/tmp/oracle2060.js` boundary violation again, noting periodic errors though the developer passed the quality gate. Investigation: the error is the historic event at 19:02:31 UTC (22:02:31 MSK, impl-backend attempt 2) from before HMR 22:10:41 that loaded the /tmp scratch fix (§3.55). Current impl-backend is done (attempt 6), error/blockedReason empty; post-HMR trace (19:23–19:26 UTC) uses /tmp files via bash without violations; lib/host/role-guard.js contains private/tmp; no boundary/tmp errors for impl-backend after 19:12 UTC. Cause of 'periodic' appearance: run.events history keeps old task.blocked/task.stalled forever and Activity rendered them as danger even after the task later passed; plus stale UI snapshot / old build.
- Changes to reduce real errors and false alarms: (1) task-detail-model.ts eventRows(events, lang, taskPassed) marks task.blocked/task.stalled/task.add_rejected/task.followup_route_fallback as resolved+neutral when task.status === 'done'; TaskEventsSection shows neutral 'resolved' badge + summary note 'Ранее в задаче были ошибки/блокировки: N — устранены последующей успешной попыткой' (EN/RU); unresolved tasks keep danger/warn; review/done events unaffected. (2) competencePromptBlock scratch hint: /tmp + OS temp allowed for implementation/fix/testing/regression/reproduce via write/edit/bash; never elsewhere outside workspace; design-only stages read-only/scoped-docs, no /tmp scratch/code execution. /tmp guard fix already loaded 22:10:41; prompt hint reduces future confusion.
- Tests +4 test/task-events-resolved.test.ts (eventRows unresolved/resolved, TaskEventsSection SSR note/badge/danger, prompt scratch hints) → 347; verify PASS; lint 0 new; arch PASS. HMR deferred while run-a8533bb2 active (tests in_review at 22:35, artifact 22:33:11; lead-review/final pending); the reported error is stale and the loaded build already has the /tmp fix. Limitations: resolved marker is task-level done only, run-level needs_human history unchanged, stale UI snapshots need refresh, no auto-retry on boundary violations (guards stay strict), new UI/scratch-hint/follow-up/git-obligation load after HMR, live run pending.

---

## Lead addendum 52 (2026-12-21 23:45 MSK): final gate didn't pass because lead promised follow-ups only in prose; recovery + guard attribution + traceability + boot final recovery

- User: pipeline seemed finished but final gate didn't run / no solution artifact. Root cause: lead-review artifact declared two follow-ups in prose without the fenced followUpTasks JSON block; host created none; final gate ran (22:46:12) and correctly revised: 'two lead-declared follow-ups were never executed / follow-up-completion failed'; run needs_human; no run.artifact (only built on final pass).
- Recovery: appended the two real follow-up tasks from lead-review (analysis-ac6-n2-memory-criterion, qa-close-d1-d2-after-analysis-fix) with honest scopes/criteria; boot-resume drove them; both completed and passed review (analysis r3, QA r1); run reached final gate again. Along the way fixed: (1) follow-up contract gate — prose-only follow-ups/invalid/empty blocks force revise; semantic validation via leadFollowUpGateOptions; contract + criteria + verbatim criteria prompt; (2) role-guard false attribution — concurrent/external edits attributed to the wrong agent (QA blamed for analyst's docs/analysis edit; analyst blamed for design v4.8 edit): otherActiveScopes exemption + deps change so QA follow-ups wait for analysis/design done, not in_review; (3) final traceability matcher — faithful paraphrases of plan/architecture criteria failed 0.7 exact-token match although reviewer PASSed: stopword-filtered bidirectional coverage, verbatim prompt; (4) boot recovery module — re-evaluate stored final PASS (completed + artifact without LLM), resume interrupted final gate when all tasks done and no verdict stored.
- Tests 358; verify PASS; lint 0 new; arch PASS; commits e5bcbfd, b84773b, d5ba61a, ba5caa8, d5e36b0 pushed. At 23:36 run-a8533bb2 needs_human: user's final Retry at 23:33:21 was interrupted by HMR at 23:33:50; final record cleared; all 8 tasks done; loaded build has paraphrase matcher + verbatim prompt; HMR watcher stopped reacting after 23:33:48 so boot resume hook didn't fire; user must click Retry on final gate (or restart DSH Desktop → resumeFinalOnBoot reruns final gate) to get the artifact. Limitations: artifact only on final pass; HMR reload instability; external non-concurrent edits still attributable; live verification after restart/Retry.

## Final outcome addendum 52b (2026-12-21 23:56 MSK)

run-a8533bb2 COMPLETED: final gate PASS on deepseek-account/deepseek-flash fallback (GATEWAY teamlead timed out twice at 360s; teamlead temporarily switched via owner API and restored to GATEWAY); run.artifact built (PASS; 253-line solution.js verified, 80/80 suite rerun, oracle 14/14, 488,601 pairs, own oracle 0 mismatches, complexity best known); 8/8 tasks done; 31 criteria traced; required checks passed, project-pnpm/ui-a11y/git-delivery skipped (non-git workspace/non-UI). Recovery used owner API retry_final_gate after HMR interrupted the user Retry and HMR watcher stopped reloading. All commits pushed (latest docs commit).

## Lead addendum 53 (2026-12-22 00:05 MSK): human-gate & final-gate language = system default (Russian on this machine)

- User asked to require the final gate summary in Russian and translate everything human-gate related to the default system language. Added `src/core/human-gate-text.ts` (language detection: ORCHESTRATOR_LANGUAGE/DSH_* -> LC_ALL/LC_MESSAGES/LANG/LANGUAGE -> macOS AppleLanguages -> Intl -> English; RU/EN human-gate copy) + `src/host/system-language.ts` (host boot detection, sets ORCHESTRATOR_LANGUAGE; service constructor calls it).
- Prompt requirement injected via `humanGateLanguageBlock()` into competencePromptBlock (all authors/teamlead: final user-facing answer, lead handoff), wholeAppReviewBlock and wholeAppFinalBlock (final reviewer): final-gate summary, verdict explanation, user-facing final answer, PR/human-gate docs and human-gate notes must be in the system default language; code/paths/commands/raw evidence verbatim.
- Host human-gate texts localized: PR docs/summary block extracted to `src/core/pr-docs.ts` (delivery re-exports; delivery 225 lines) with RU/EN headings, limits, push/base-push status, checklist; pr-merge statuses/events (`run.human_gate`, approved/bypassed/merge_failed, pr.merged, run.completed, base push), pr-delivery delivery.enabled/skipped, and final-gate statuses/events in service (`Финальный гейт…`, `Финальное ревью…`, `Запуск завершён…`, `(N/M задач выполнено)`); client human-gate UI already uses system language via detectLang/navigator.
- Tests: +6 `test/human-gate-language.test.ts` (detection, RU/EN prompts, RU PR docs, end-to-end RU hold/approve, EN fallback) -> 364 tests; verify PASS (build/typecheck/lint/arch/test/10 artifact checks); lint 0 new; arch PASS; commits f72657a, c4a94f7 pushed. Docs verification §3.60.
- Limitations: completed run-a8533bb2's final summary/artifact was produced before this requirement (English) and is not retroactively rewritten; new runs get RU. Language is detected at host boot; override with ORCHESTRATOR_LANGUAGE=ru|en. Current GUI session needs plugin/DSH reload to load the build (HMR watcher stopped reloading after repeated reloads).

## Lead addendum 54 (2026-12-22 00:25 MSK): compact final-gate plaque, accessible summary, details modal, whole-board scroll

- User: final gate is too verbose and does not scroll; needs accessible summarization, board scrolling as a whole, description in a modal, compact plaque with a very short problem description (<=500 chars).
- Implemented: prompt bullet in wholeAppFinalBlock (plain language, 2–4 sentences, <=500 chars, outcome -> main problem -> next step; details in findings/criteria/checks); `final-gate-brief.ts` (sanitized, word-boundary clipped to <=500 code points; problem-first brief for revise/human gate/merge/timeout/interrupted/no-reviewer/manual/approved/pass); compact `BoardFinalGate` plaque (verdict + brief + «Подробнее», no details/actions inline); `FinalGateModal.tsx` accessible scrollable dialog (role=dialog, aria-modal, focus trap, Esc/backdrop/close, plain brief at top, full verdict/findings/checks/criteria, human gate PR panel and accept/retry/approve/cancel forms); `Board.tsx` single `.orch-board-scroll` page wrapping banner + final plaque + columns/archive, inspector/backdrop moved outside the scroller, detail margin on `.orch-board-view[data-detail=true]`; styles split into `styles/final-gate.ts`.
- Tests: +5 `final-gate-compact`, 12 updated `final-gate-view`, human-gate-language e2e simplified to one PR; 369 tests; verify PASS; lint 0 new; arch PASS. Preview: verbose run fixture `run-verbose-final-5e2a`; `preview/screenshot.mjs` 6b checks 22/22 (brief 310<=500, modal body 1646>596 scroll, Esc closes, whole-board scroll, inspector visible after scroll, mobile modal 776/844); assets final-gate-*.png + refreshed canvas-preview*.png.
- Limitations: old summaries stay verbose in modal/artifact (plaque clips <=500); LLM may exceed 500 in summary (plaque clips); internal gate decision reasons remain technical English under the plain brief; English expectations pin ORCHESTRATOR_LANGUAGE=en.

## Lead addendum 55 (2026-12-22 00:45 MSK): artifact viewer — Markdown viewer, code output for simple tasks, project hierarchy+code for large tasks

- User: in the artifact view add a Markdown viewer for .md files; for tasks like LeetCode 2060 (just write a function) show code output; for large tasks (extend an existing project or build a new one) show project hierarchy with code.
- Host: new `artifact-sources.ts` collects explicit artifact/PR files, paths mentioned in artifacts/reviews (solution.js, HANDOFF.md, tests; docs/** skipped), with a recent-mtime scoped fallback under code task write scopes; `artifact-bundle.ts` copies to files/ (60 files/300KB cap). Real run-a8533bb2 bundle now has 19 files incl. files/server/leetcode-2060/solution.js (11,153 bytes); research bundle unchanged.
- Client: `artifact-kinds.ts` classifies code (one deliverable, no manifest/PR/bugfix/fullstack; tests and scripts/tools/ci are not deliverables) / project / docs; per-task subset by writeScopes+explicit files; `defaultFileFor`. `ArtifactFileView` renders .md through Markdown viewer (TraceMarkdown; headings/lists/tables/links/highlighted fences), code through TraceCodeBlock (IDEA highlight + copy), plain fallback line reader. ArtifactViewer auto-opens solution code for code mode, main project source for project mode, README for docs; mode pill/header; rendered files use a general-comment hint. BoardArtifactsModal uses new `BoardArtifactPreview` (bundle read via client, code output or custom `ArtifactProjectTree` + code, Markdown docs below) and `TaskArtifactSection` renders summary/content as Markdown; `BoardTab`/`AppPanels` pass client.
- Preview: mock bundle files/ samples; new simple run `run-simple-code-2060`; new `scripts/artifact-view-check.mjs` 9/9 checks + 5 screenshots (artifact-*.png); preview/screenshot.mjs split back to 22/22; 376 tests, verify PASS, lint 0 new, arch PASS.
- Limitations: no bundle before final artifact (modal falls back to Markdown docs); collection caps/extensions; project tree excludes docs (shown in artifact content/README); line comments only for plain text; preview samples are fixtures.

## Lead addendum 56 (2026-12-22 01:00 MSK): reviewers can create dependency tasks (followUpTasks) — for all reviewers

- User: let any reviewer create a new task when the system design/analysis missed something or rework is needed, so the reviewer does not overload the reviewed task; the new task is a dependency of the reviewed task; applies to every reviewer.
- Contract: REVIEW_OUTPUT_SCHEMA (moved to review-schema.ts) gains optional followUpTasks (max 3: kind/title/description/reason/targetRoleId/scope/acceptanceCriteria/dependsOn); buildReviewFromPayload validates and attaches them; pass with pending follow-ups normalizes to revise.
- Planner/applier: new core/reviewer-followups.ts (owner heuristic + targetRoleId, upstream deps + explicit deps with cycle guard, open-duplicate linked dependency, done-duplicate skip, 8/run cap, all-or-nothing errors) and host/reviewer-followups.ts (create via appendFollowUpTasks with allowEmptyDependencies, link reviewed task or reopen final run, events). recordReview defers via review-defer.ts: reviewed task → backlog, no revision budget spent, feedback names dependencies; resumes after dependency done via promoteReadyTasks and re-runs with handoff; onTaskPassed/applyTaskFollowUps/deliverTaskChanges now act only on done tasks. Final gate: followUps + revise → tasks created, run reopened, final record cleared, driveLoop continues, final gate reruns; done duplicates do not loop.
- Prompts/skills/UI: wholeAppReviewBlock + wholeAppFinalBlock instructions; review-core/review-final SKILL sections; ReviewBody lists reviewer follow-up dependencies; strings/CSS.
- Tests: +11 test/reviewer-followups.test.ts → 387 tests; verify PASS; lint 0 new; arch PASS. Existing lead/expert follow-up flows unchanged (appendFollowUpTasks supports optional empty deps only when explicitly allowed; legacy task-additions tests pass).
- Limitations: structured payload only; heuristic/targetRoleId owner (no Jev); deps only existing task keys; caps 3/review, 8/run; reject+followUps still blocks for human; final-gate done duplicates skipped without auto-retry.

## Lead addendum 57 (2026-12-22 01:10 MSK): single "Связанная доска" header in teamlead chat (1:1 chat↔board)

- Bug: the linked-board bar rendered twice in the teamlead chat: once in ChatTab (tab wrapper) and once inside ChatPanel after ChatSessionBar.
- Fix: kept the single ChatBoardLinkBar in ChatTab; removed import/render/unused onOpenBoard prop from ChatPanel (and stopped passing it from ChatTab). One active chat → one linked run → one bar.
- Test: new test/chat-linked-board-single.test.ts (2) — ChatTab SSR renders exactly one .orch-chat-board-bar and one «Связанная доска» label; ChatPanel alone renders none. 389 tests; verify PASS; lint 0 new; arch PASS.

## Lead addendum 58 (2026-12-22 01:16 MSK): a chat message after run completion restarts the pipeline (revision/fresh run)

- User: added a message to the teamlead chat after the task finished; the pipeline did not restart (the comment was only saved).
- Fix: chat-service now treats a terminal bound run differently: completed/needs_human with an artifact → requestArtifactRevision (message as revision comment clipped to 2000 + full note ≤4000; teamlead plans revision run; revision task → review → final gate; source artifactRevisions; revision run gets its own chat thread with the user message as request turn; source chat preserved). Terminal runs without an artifact → fresh run in the source mode, new chat thread, origin chat via onRunStarted. Active runs keep runtime comments; fallback to comment if follow-up is unavailable. New host/chat-wiring.ts (followUpRun/buildChatDeps) keeps service.ts under its line baseline; deriveChatLeadView now derives the revision view for runs with revisionOf (revision plan #n, running/done revision copy, generating/new artifact, source view unchanged); ChatComposer shows revision mode ("Доработка тимлиду" / "Запустить доработку") for finished runs and comment mode for active ones.
- Exposed bug fixed: atomicWrite temp paths collided when run persist and active-run selection wrote in the same millisecond (ENOENT rename; revision task blocked). Temp name now has a monotonic sequence suffix; test/atomic-write.test.ts covers 80 concurrent writes. Live revision run retried successfully.
- Preview mock simulates terminal follow-up (instant revision run with new artifact); scripts/chat-followup-check.mjs 11/11; screenshots chat-followup-revision-ru.png, chat-followup-board-revision-ru.png.
- Tests: +14 (chat-followup 5, chat-followup-ui 4, chat-sessions +3, client-chat-selectors +1, atomic-write 1) → 403; verify PASS; lint 0 new; arch PASS. Live: user's LeetCode-2060 complexity/memory comment on run-a8533bb2 → revision run-ad927a3b (frontend-dev) started in chat-ad927a3b; source chat-a8533bb2 preserved; rev-36a50c4c; source revision record updated to needs_human. The live revision agent itself stalled on long tool calls (qwen 181s → DeepSeek fallback 180s; manual retry stalled 928s) and was blocked after 53–60 steps/2.3–2.5M tokens — the chat→pipeline restart worked, but that heavy LeetCode revision did not complete in this environment. run-a8533bb2 remains completed with its original artifact; retry or a shorter follow-up message can be used.
- Limitations: revision planning is synchronous in send (LLM latency; heuristic fallback); revision only for completed/needs_human with artifact; no-artifact terminals start fresh without prior artifact context; revision is a new run/thread; preview revision is instant; atomicWrite is process-local (no cross-process lock).

## Lead addendum 59 (2026-12-22 02:12 MSK): algorithmic time/memory efficiency skills + design-pattern selection; 31 built-in skills

- User: add frontend and backend skills about algorithmic time complexity and memory complexity so agents track these parameters and use optimal algorithm-construction rules; also find skills for selecting optimal design patterns for solving problems.
- Added 4 curated built-in skills (31 total): algorithmic-complexity (shared constraints-first Big-O time/space, data structures, memory accounting, evidence; original), frontend-algorithms (render/reconciliation, DOM/layout, virtualization, events/network, leaks, Profiler; original), backend-algorithms (request path, indexes/EXPLAIN, N+1, caching, streaming/backpressure, bounded queues/concurrency, memory; original), design-patterns (problem/forces -> alternatives ladder -> discriminating questions -> pattern map GoF/enterprise/frontend -> when NOT to use -> composition/tension -> review; synthesized with credits to external agent-skills found: bryanus1/agent-skills design-patterns, robsonkades/agent-skills gof-pattern-selection, patternsdev/skills react-composition).
- Wiring: frontend-dev/backend-dev/architect/analyst/tester/reviewer/teamlead role bindings, role prompts, review policies (code/frontend/arch/test/lead/final/review_only), review-code/review-architecture/review-tests sections, whole-app review/final blocks, ROLE_COMPETENCIES, and coding/bugfix seeds+acceptance require stated time/space complexity, bounded memory/query/render costs, evidence, and pattern choices from real forces.
- Budget: MAX_SKILL_CHARS 56k -> 96k to fit new + existing key skills in author/review/final prompts (measured: author ~110-112k chars, review ~106-123k, final ~113k; 12-15 skills rendered; new skills present in all targets). Archetype version 2 -> 3: migrateRoleOverride refreshes prompt/description and unions new built-in skillIds/reviewSkillIds with old overrides; live HMR 02:10:13 shows skills 36 (31 builtin + 5 user), all 7 roles v3 with new skills; runs untouched (run-a8533bb2 completed, run-ad927a3b needs_human).
- Tests: +6 algorithm-pattern-skills.test.ts; updated skill-pack counts (31), 96k budget assertions, backend-dev exact list, role-chain migration and host store count. 409 tests; verify PASS; lint 0 new; arch PASS.
- Limitations: heavier prompts (+~10-13k tokens), Qwen slower / DeepSeek fallback kept; selector cap 4 unchanged while author/review/final prompts load role+task/review unions; external skills used as references only (quarantine policy); no new live end-to-end run with the skills yet; preview role data is static; role migration is in-memory until next role save.

## Lead addendum 60 (2026-12-22 02:20 MSK): syntax highlighting across the final artifact (expanded languages, configs, code-first default)

- User: add syntax highlighting to the final artifact.
- Root causes: artifact code files were highlighted only for JS/TS/JSON/shell/Python/HTML/CSS via content heuristics (no path hint; CSS with semicolons fell back to text); Go/Java/C/C++/C#/Rust/Ruby/PHP/SQL/YAML/TOML/XML/Dockerfile/Makefile were plain; manifests/configs were plain or missing from the project preview; readArtifact without a file defaulted to README.md (while preview opened the code file), so the modal showed non-highlighted docs first; ArtifactEditor's plain-text Reader fallback was effectively unreachable (JSX element checked instead of renderedView).
- Changes: trace-highlight.ts expanded to 26 languages (Go, Java, C, C++, C#, Rust, Ruby, PHP, SQL, YAML, TOML, XML, Kotlin, Swift, Scala, Dockerfile, Makefile + existing), generated maps for patterns/keywords/ident, new SQL/YAML/TOML patterns + heuristics; client/artifact-language.ts (path/filename language, config/manifest detection) + core isHighlightedArtifactFile; ArtifactFileView passes explicit language and renders configs as highlighted code; ArtifactEditor uses renderedView/isHighlightedArtifactFile and fixes the plain Reader; BoardArtifactPreview includes configs; artifact-kinds moved to core with defaultArtifactFile; readArtifactOp defaults to main code file for code/project and README for docs; client artifact-kinds is now a re-export shim.
- Verification: test/artifact-syntax-highlight.test.ts (7) + 416 tests total; verify PASS (lint 0 new, arch PASS, 10 artifact checks); preview artifact-view-check 9/9 (screenshots refreshed); HMR 02:17:08; live run-a8533bb2 artifacts/read default is now files/server/leetcode-2060/solution.js (highlighted code) instead of README.md.
- Limitations: lightweight regex highlighter (no semantic analysis; union clike keywords), rare formats remain plain, unknown markdown fence languages use heuristics, chat result excerpt stays plain, preview fixtures are JS-only, no live GUI screenshot captured (API default + SSR/unit + preview E2E verified).

## Lead addendum 61 (2026-12-22 03:50 MSK): false role-boundary errors from comma-separated follow-up write scopes; safe design-stage arithmetic

- User: orchestrator errors — solution-architect architecture bash blocked: touch target "docs/adr/.probe" outside allowed scopes (docs/design/, docs/adr/) while running a probe command.
- Root cause: reviewer follow-up tasks stored comma-joined scopes as one string (['test/, test-results/'], ['docs/design/, docs/adr/']) because reviewer scope hints and scope resolution did not split lists; role guard then rejected valid paths inside them (docs/adr/.probe, test/leetcode-2060/auxiliary-memory-probe.js), blocking tester/architect follow-ups and sending run-ad927a3b to needs_human. Fixed with splitScopeInput in write-guard, applied to resolveScopes (legacy safety), followup-owners.allowedScopesFor, task-additions.scopesFor, reviewer/expert scope validation; repairRunArtifact normalizes legacy task scopes on load (also needs_human) and store persists repairs.
- Secondary: architect follow-up called python3 for a bitset calculation and was blocked by design-only execution policy. Added safe shell arithmetic expansion ($((...)): digits/operators/parens only; nested command substitution/backticks still blocked), error hint echo $((...)), and prompt/competency/seed guidance; python3/node/tsx remain blocked at design stages.
- Live: HMR 03:40:53 + 03:46:41 repaired run-ad927a3b scopes, retried blocked follow-ups; no scope violations after fix; tester wrote its probe under test/ successfully (interrupted once by HMR, retried); architect owner retry running; fu-archit-top-d still blocked from reviewer reject (agent wrote no artifact; separate agent issue) with new follow-up fu-archit-...-owner.
- Tests: +7 (scope-normalization 6, execution-guard arithmetic 1) → 423; verify PASS; lint 0 new; arch PASS. New test/scope-normalization.test.ts covers exact failing commands and run repair.
- Limitations: scope lists split on comma/semicolon/whitespace (no spaces in scopes); pure numeric arithmetic only; design code execution still blocked; reject + follow-up keeps source task blocked; heavy live tasks can be interrupted by HMR restart.

## Lead addendum 62 (2026-12-22 19:28 MSK): microfrontends (Module Federation), Feature-Sliced Design and Backend-Driven UI skills

- User: add microfrontends/Module Federation skills for solution-architect + frontend-dev; Feature-Sliced Design and BD UI skills for backend-dev + solution-architect.
- Added 3 curated built-in skills (34 total; live 39 with 5 user skills): microfrontends-module-federation (host/remote ownership, ModuleFederationPlugin exposes/remotes/shared singleton deps, routing/auth/design-system, ErrorBoundary/fallback/offline, CSP/allowlist, versioning/canary/rollback, contract/Playwright real-remote tests, SSR/observability, alternatives/anti-patterns); feature-sliced-design (layers/slices/segments, public APIs, downward imports, same-layer isolation, CI enforcement with steiger/eslint/dependency-cruiser, migration, backend/BFF vertical module mapping, microfrontend boundaries); backend-driven-ui (BDUI/SDUI schema, component/action/URL allowlists, capability negotiation, server authz/idempotency/rate limits, bounded BFF aggregation, safe fallback, client-owned WCAG 2.2 AA, versioning/contract/security/E2E tests, anti-patterns).
- Wiring: solution-architect loads all 3; frontend-dev loads microfrontends+FSD; backend-dev loads FSD+BDUI. Role prompts, ROLE_COMPETENCIES owns, coding seeds (architecture/frontend/backend/tests/lead), bugfix seeds (architecture/fix/regression/lead), review-code/review-architecture/review-tests and whole-app review/final blocks carry explicit when-applicable checks. MAX_SKILL_CHARS 96k -> 108k; archetypeVersion 3 -> 4 (migration unions new skills). Live HMR 19:24:25: skills 39, roles v4 with new skills; run-ad927a3b needs_human (unchanged/recovered review), run-a8533bb2 completed.
- Tests: +6 microfrontend-fsd-bdui-skills.test.ts; updated counts (34), 108k budget, backend-dev exact list, role-chain v4 migration, host store count. 429 tests; verify PASS; lint 0 new; arch PASS.
- Limitations: heavier prompts (frontend role +~16.6k chars; some route/task skills may truncate beyond 108k while role + new skills are prioritized); FSD principles mapped to backend (no layer-name cargo cult); BDUI role defaults are backend+architect (frontend listed in audience/review but not default role skills); reviewer/tester audit via review skill sections/whole-app blocks, not separate default skills; no new live end-to-end run with these skills yet; sources are project-adapted documentation/practice, no external agent-skill copied.

## Lead addendum 63 (2026-12-22 21:00 MSK): git work ignored when workspace has no git and the request does not ask to create a repository

- User: errors in projects without git; make git work ignored when there is no git and the requirement was not to create a git repo (e.g., analytics task with a final md artifact).
- Implemented core/git-policy.ts: explicit RU/EN create/init-repository detection (requestRequiresGitRepo; excludes analytics tasks and ambiguous phrases like "repository layer"/"git flow bug"), resolveGitContext -> repo/create/none, applyGitPolicyToTasks (drops GIT_DELIVERY_CRITERION only for none), ignored-expert/review lines and create note. host/git-context.ts resolves before run creation: existing repo -> repo; no repo + explicit create -> git init -b main and mode create; no repo + no create -> none (no .git created). service.createRun (live) wires context into run.delivery.git and strips git criterion; demo unchanged.
- Delivery/prompts: RunDelivery.git; none -> prAuthorBlock [], initRunDelivery skips baseline/events, deliverTaskChanges no-op, no PR flow; prompts (competencePromptBlock, reviewerBoundaryBlock, wholeAppReviewBlock, wholeAppFinalBlock) tell author/reviewer/final gate "Git delivery: not applicable ... do not require/report git evidence"; repo/create keep obligations; create notes that the host initializes and commits; legacy runs without delivery.git keep old behavior.
- Live: HMR 20:53:54; created live quick_answer analytics run run-c401e1b2 in non-git default-workspace: delivery.git {mode:none, required:false}; answer acceptance has no Git criterion; no git/delivery events; reached artifact ready/review without git errors. Explicit-create tested in temp dir: .git initialized, task commit created, no remote -> git.push_skipped.
- Tests: new test/git-optional.test.ts (8) -> 437; verify PASS; lint 0 new; arch PASS. Verification §3.70; README/STATUS/DESIGN updated.
- Limitations: intent detection is heuristic on explicit create/init phrases; bare "create a repository" needs git/version-control mention; create initializes in cwd, no remote/user config; old run records keep legacy repo obligation text; demo unchanged; manual git in developer stages not forbidden but never required for none.

## Lead addendum 64 (2026-12-22 21:20 MSK): remote PR review link button and approval detection for the human gate

- User: add a button to go to the pull request for review when its approval is required, and detect approval.
- Implemented remote small-PR review: at human-gate hold the host opens/reuses real GitHub/GitVerse PRs for pushed PR branches (origin or ORCHESTRATOR_PR_REPO override; token from GITHUB_TOKEN/GH_TOKEN/GITVERSE_TOKEN or gh auth token fallback; ORCHESTRATOR_API_BASE override), stores reviewUrl/remoteNumber/remoteProvider/reviewState/approvedBy/approvalCheckedAt/remoteError on PullRequest, includes the link in PR docs + artifact summary, emits pr.remote_created/pr.remote_error; GitHub compare/new-PR fallback + remoteError when token/API is unavailable; local/non-GitHub remotes keep the manual flow. PR body warns not to merge manually.
- Approval detection: detect_pr_approval action + UI Check approval button + usePrApprovalWatcher (6s poll while pending human gate has remote PRs) read PR state, reviews and issue comments; approved = latest decisive review per reviewer APPROVED with no CHANGES_REQUESTED, or an owner/collaborator /approve comment (needed because GitHub forbids approving one's own PR); updates reviewState/approvedBy and emits pr.approval; if all PRs are approved and gate pending -> auto approve_merge with synthesized note, local merge, base push, best-effort remote close, run completed; merge_failed only refreshes state; external remote merge/close is not auto-merged. UI: HumanGatePanel (extracted from FinalGateModal) shows PR #N pill, Open PR for review link (or fallback compare link), approval state/hint, Check approval button and auto-detect/self-approve hint; compact final-gate plaque has an Open PR link; manual note + Approve & merge remains. RunAction += detect_pr_approval; pr-merge hold/complete hooks wired.
- Real GitHub E2E (temp private repo, deleted): origin + gh auth fallback resolved config; open PR #1 and idempotent reuse; pending before approval; owner /approve comment -> approved [jegius]; close -> closed; repo deleted. Auto-merge/close in-run and watcher verified via mock HTTP integration + SSR. No live human-gate LLM run with real PRs was executed.
- Tests: +13 (pr-remote 8 incl. fallback retry, remote-pr-core 2, human-gate-remote-ui 3): 450 total; verify PASS; lint 0 new; arch PASS; preview build PASS. Verification §3.71; README/STATUS/DESIGN updated.
- Limitations: self-approval requires /approve (OWNER/MEMBER/COLLABORATOR/ADMIN/MAINTAINER) or another reviewer; do not merge PR on GitHub manually (external merge/close not synced; orchestrator merges locally after approval); CI/required checks are not evaluated; remote PRs only for humanGate ON + pushed PRs on GitHub/GitVerse (or override); tokens not logged/stored; gh token cached per process; API/network errors fall back to compare link + manual approval (detection retries the remote open when API recovers); no auto-retry on merge_failed; remote close best-effort; old runs unaffected; preview mock has no human-gate PR fixture (SSR/HMR only).

## Lead addendum 65 (2026-12-22 21:40 MSK): shell comments/awk arrows in design guard; trace-window attribution so concurrent external workspace edits do not block agents

- User errors: (1) solution-architect architecture bash blocked on command "#" from an inline comment (cd ... # derived vs measured comparisons) before awk, plus awk printf format 330396->40992 treated as redirection; (2) tester regression blocked as modifying docs/adr (+3 more) although its trace only wrote test-results and read docs — the root/lead session concurrently edited docs/adr, docs/design, server/solution.js and HANDOFF in the shared default-workspace during the tester attempt.
- Fix 1: quote-aware stripShellComments in execution-shell (inline/full-line comments ignored; # in quotes/URLs kept; line breaks preserved), applied in bashViolation before substitutions/redirection/segments; awkViolation strips awk string literals in single-quoted programs and ignores -> / >= in redirection regex; dangerous print>/pipe/system/getline/-f and double-quoted dangerous programs remain blocked. Architect command now passes.
- Fix 2: role-guard diffMode 'trace' (enabled by service for live tasks; default full retained for legacy/tests) + core/bash-write-intent.ts + core/bash-command-intent.ts: classify each tool call (read-only/test -> none; explicit writes -> specific targets; scripts/interpreters/run_code write APIs/unknown -> broad; test scripts under test/test-results/tmp -> specific script path). Guard snapshots only write-capable tool windows (skipping allowed-target writes), diffs on tool_result, attributes only matching targets (specific) or all changed out-of-scope files (broad); external edits between calls or during read-only/test windows are ignored; immediate write/edit guard and design execution guard unchanged; workspace snapshots/diff moved to host/workspace-diff.ts.
- Tests: +11 -> 461 (shell-comments 2, bash-write-intent 4, role-guard-trace 5); existing full-mode role-guard/execution tests pass; verify PASS; lint 0 new; arch PASS.
- Live: HMR 21:33:46; retried run-ad927a3b t7 architect and t8 tester; both in_progress with no role-boundary violations at report time (outcome still running). Verification §3.72; README/STATUS/DESIGN updated.
- Limitations: trace attribution ignores background/late writes and untraced direct writes; broad scripts can still attribute concurrent external files in their window (mitigated by read-only/test classification); test scripts under test-owned dirs are specific to their path; full diff mode remains for tests/legacy and can blame external edits; concurrent docs edits are no longer attributed to agents.

## Lead addendum 66 (2026-12-22 22:22 MSK): live final-gate plaque, progress and model reasoning

- User: at the final gate the plaque is grey and it is unclear whether work is running; there is no task/reasoning. Make it visible/clickable and show the final-gate model reasoning on click.
- UX/UI: finalGatePhase running/preparing/idle from final_review_started vs reviewed/retry/needs_human/completed and all-tasks-done; pipeline final stage active with spinner and count «Финальный гейт: идёт проверка/запускается»; BoardFinalGate is visible and clickable while running (accent active state, spinner, whole trigger button «Ход гейта»/«Подробнее», dynamic brief with step/tool/records); FinalGateModal switches to a live panel: spinner, reviewer role, model/step/tool/elapsed/records, cancel, auto-updating inline trace with rich reasoning/bash/tool entries and auto-scroll, full AgentTraceModal browser button; after verdict/escalation/timeout the verdict/actions stay and the reasoning section remains available from run.finalReviewTrace.
- Host: FinalReviewInput.onTrace -> runner-dsh -> runChild; run-usage final(roleId) appends to run.finalReviewTrace; host/final-gate-runtime.ts resets per session, accumulates trace/usage, emits throttled run.final_review_progress (3s) and persists; service wired without growing beyond its 1193-line baseline; retryFinalGateAction clears trace; Run.finalReviewTrace and run.final_review_progress event type added.
- Tests: +9 -> 470 (final-gate-live 3 runtime, final-gate-live-ui 6 SSR: running/preparing/finished+pipeline/long-trace cap). verify PASS; lint 0 new; arch PASS; 10 artifact checks.
- Live: run-ad927a3b was in final gate with repeated 360s timeouts; after HMR 22:16:44 and retry_final_gate 22:17:06: running phase, model gateway/gateway-model-1, step 10, tool bash, 42 trace entries (6 reasoning), elapsed ~81s, progress events 64.8k->843.7k tokens, brief and pipeline active verified on the real run; gate still running at report time.
- Limitations: live-only trace; provider may omit textual reasoning; 3s progress throttle; trace caps 240 entries/90k chars; inline shows the latest 16 entries with a note (full trace in the browser); auto-scroll only while running; nested trace modal (Esc may close both); elapsed needs nowMs; preparing heuristic; final reviewer timeouts are model/provider issue (now observable); run.final_review_progress not shown in task Activity; old/demo runs have no trace.

## Lead addendum 67 (2026-12-22 22:32 MSK): why the final gate looked hung — diagnosis and bounded-review/silence/timeout fixes

- User: final check seemed hung; investigate. Diagnosis: not a dead process. run-ad927a3b final reviewer (gateway/gateway-model-1) did deep re-verification: attempt 1 (22:17:06–22:23:06) wrote /tmp/fg/brute.js oracle, found require('/tmp/...') returns {} in the sandbox, copied it to workspace tmp/fg-final/brute.js and started randomized differential checks; after 22:18:35 no events for ~4.5 min (long command/generation) until the 360s reviewer timeout. Attempt 2 (22:23:06–) wrote /tmp/indep_check.py, /tmp/indep2.py, /tmp/diff_js.py and ran 40/40 random differential checks; silent since 22:24:05; HMR interrupted it at 22:27:48. So ~35 min of repeated 6-min attempts on oracle/fuzz re-verification while the UI only showed the last progress — looked hung.
- Fixes: (1) finalGateBoundaryLines/final prompt scope & time budget: read-only delivery review, not re-implementation; no oracle/probe/fuzz/scratch files (workspace tmp/ or /tmp), no random/brute-force differential suites, targeted checks/existing suite only; unresolved claims as unverified/finding; verdict within a few minutes. (2) final-review attempt loop breaks on timeout (no automatic second 6-min attempt; invalid verdict still retries once). (3) silence indicator: >=20s without trace events -> plaque data-silent (amber border) + brief «Модель финального гейта молчит N с (последний шаг X · инструмент Y)…», modal note «Нет новых событий N с… таймаут ревьюера»; computed from trace lastAt + nowMs. (4) scratch cleanup (workspace tmp/fg-final, /tmp/fg, /tmp/indep*.py, /tmp/diff_js.py).
- Additional finding in bounded attempt 3 (22:28:08–): model still ran a heavy 40-digit performance probe that exceeded the 60s tool limit and moved to a background job, then stayed silent ~1 min; prompt now also forbids performance/benchmark/stress probes or commands >10-15s and tells the reviewer not to wait for long/background tool calls (use existing QA measurements/evidence).
- Attempt 4 (22:34:22–22:51:16) with stricter prompt stayed targeted (hash, solution/HANDOFF/loader reads, grep, examples; no new oracles) but hit the 360s timeout (event at 22:51:16 after a host/sleep pause; last trace 22:35:30); with timeout-break it went straight to needs_human and preserved the trace. Retry 23:06:06 ran on deepseek-account/deepseek-flash (step 12, 30 entries, 1.31M tokens at 23:08:22; progress every 10–20s; still running at report time, timeout 23:12:06).
- Live after HMR 22:27:46 + retry 22:28:08: bounded attempt follows targeted path (existing suite 80/80, examples/symmetry/boundaries, reads TEST-REPORT/performance harness/oracle-selfcheck; no new oracles/fuzz/tmp writes); progress every 20–40s (1->39 entries, 64.8k->672k tokens); step 8 at 22:30:44; timeout 22:34:08; still running at report time.
- Tests: +2 -> 472 (silence UI, final-gate prompt scope); verify PASS; lint 0 new; arch PASS. Verification §3.73; README/STATUS/DESIGN updated.
- Limitations: final reviewer may still exceed 360s on hard tasks (timeout without auto-retry; trace preserved; manual retry/model switch needed); prompt is not a hard sandbox and role guard is not applied to the final reviewer; silence indicator does not kill a long command before the overall timeout.

## Lead addendum 68 (2026-12-22 23:45 MSK): read-only git/gh false role-boundary blocks fixed (run-6bb3f7a1)

- User: orchestrator run failed with role boundary violation: teamlead at stage planning — bash was not allowed (git write/mutating command): pwd && ... git status --short ... git branch -vv ... git remote -v; check and fix analogous issues.
- Root cause: gitViolation(args) in execution-guard checked GIT_BLOCKED/GIT_ALLOWED against ALL args, not the parsed git subcommand; branch, remote, config, tag, stash, worktree, etc. were in GIT_BLOCKED, so read-only list forms (git branch -vv, git remote -v, git tag -l, git config --get, git stash list, git worktree list, git reflog) were blocked, and any argument equal to those words (e.g. git log branch, git log --grep commit) false-positived. Attribution parser also did not skip value-taking git global options (--git-dir, --work-tree, ...).
- Fix: new src/core/git-readonly.ts (global option parsing; block -c/--config-env/--exec-path and --output/--ext-diff/--textconv/--filters; explicit read-only subcommands; conditional read forms for branch/tag/remote/config/stash/worktree/reflog/symbolic-ref/notes/submodule/sparse-checkout; write forms remain blocked); execution-guard delegates to gitReadOnlyViolation.
- Analogous fixes: new src/core/gh-readonly.ts (read-only gh issue/pr/repo/search/release/run/workflow/project/config/auth status/etc. allowed; gh api GET-only, blocks -X non-GET, -f/-F/--input, graphql; gh issue create/edit/comment/close/reopen allowed ONLY at planning/lead_review for backlog work, blocked at analysis/architecture and for other roles; other gh writes blocked); command -v/-V with multiple args allowed; env allowed only as environment printer (no command); printenv/id added; trace attribution now handles git global value options, read-only git stash/worktree, read-only gh, env/command (env node / command node / gh issue create / git stash push / worktree add remain broad).
- Tests: +7 -> 479 (git-readonly-guard 3, gh-readonly-guard 4; bash-write-intent extended). verify PASS; lint 0 new; arch PASS; 10 artifact checks.
- Live: exact failing command passes bashViolation and executionViolation('planning'); git branch -d/remote add/commit still blocked. HMR applied; run-6bb3f7a1 is needs_human and must be retried via UI (owner API cookie expired -> 401, no programmatic retry this session).
- Limitations: conservative allowlist (unknown git/gh subcommands/options blocked); -c/--exec-path/--config-env intentionally blocked (config could execute external commands); gh api GET only without fields; --output/--ext-diff/--textconv/--filters blocked; curl/pnpm test still blocked at design stages; policy, not a sandbox.

## Lead addendum 69 (2026-12-22 23:55 MSK): planning context (task graph + previous failure) instead of python; python stays blocked at design stages

- User: error still fails — teamlead planning ran python3 heredoc to read run.json; blocked as non-allowlisted code execution.
- Not a false positive: code execution (even read-only python/node snippets) is intentionally blocked at design stages. Root cause of the attempt: planning prompt lacked the existing task graph; retry cleared the previous error (attempt 2 did not know attempt 1 failed on git); guard message did not suggest jq/read.
- Fix: new src/core/task-context.ts (teamlead prompts get existing task graph: key/stage/role/status/attempts/deps/(this task); any task with retryContext gets "# Previous attempt failure"); Task.retryContext persisted by retry_task and replan before clearing error/blockedReason; buildExpertPrompt injects context (prompts.ts stays 300 lines, lint baseline unchanged); design prompt explicitly says read-only python/node snippets are blocked and JSON should be read with jq/cat/grep/sed/read, task graph is in the prompt; guard message adds "for JSON use jq/cat/grep or the read tool".
- Tests: +3 -> 482 (task-context.test.ts: teamlead graph + retry failure + guidance; non-teamlead retry only; lead_review graph; python/node blocked + jq allowed). verify PASS; lint 0 new; arch PASS; 10 artifact checks.
- Live: run-6bb3f7a1 still needs_human (plan blocked); owner API cookie expired (401) -> retry must be clicked in UI; attempt 3 will include the graph, previous python3 failure and jq/read hint.
- Separate finding: child-agent gh auth status reports invalid token / HTTP 401 while host gh is authenticated (keyring likely inaccessible in child sandbox); gh issue create may still fail in the run until GH_TOKEN is propagated or gh is configured outside keyring. Read-only gh remains allowed; gh issue create/edit/comment/close/reopen allowed only at planning/lead_review.
- Limitations: read-only python/node stay blocked; task graph is a start-of-attempt snapshot; retryContext keeps only the latest failure; child gh token issue remains open.

## Lead addendum 70 (2026-12-23 01:10 MSK): ask_lead — agent asks the teamlead, teamlead asks the user in chat, answer resumes the task

- User: when an agent hits a blocker like missing credentials, it should ask the teamlead for the data, and the teamlead should ask the pipeline launcher in chat for what is needed to finish.
- Implemented end-to-end: ask_lead tool (question/kind/details) callable only by author task children; active-child registry maps DSH child session → run/task + stop; lead-input.askLeadOp pauses the task, records InputRequest, emits run.input_requested, persists, selects the run chat, sets the active run and stops the child with InputRequestStop (no fallback retry); finalizeRun waits (no needs_human) while input is pending; chat comment on a run with pending input resolves all pending requests (task ready + inputAnswer, run running, run.input_answered, drive), even when recovery left the run needs_human; retry/replan clear inputRequestId.
- Prompt: expert prompt tells agents to call ask_lead for missing credentials/access/information/decision (no guessing; credentials via env preferred, user-provided value/instruction used only for the action, never written into artifacts; STOP after ask_lead); next attempt gets "# Answer from the user (relayed by the teamlead)".
- Chat UI: lead question card (kind/role/task/details/pending|answered/hints), timeline interleaving questions and comments, waiting title, answer-mode composer (placeholder/send/hint/banner), board chat link waiting state + "Answer in chat", selectors waitingInput/pendingQuestion/requests, RU/EN strings, chat-input CSS.
- Tests: +15 -> 497 (input-requests 6, input-request-chat 3, input-request-ui 3, ask-lead-tool-subagent 3). verify PASS; lint 0 new; arch PASS; 10 artifact checks; preview build PASS.
- Live: HMR applied; run-6bb3f7a1 still needs_human/plan blocked → retry in UI; next planning attempt can ask_lead when GitHub credentials are missing; answer in chat resumes it. Note: child-agent gh keyring access is still unavailable (host gh works); user can provide value/instruction via chat as the ask_lead answer, or GH_TOKEN child propagation is a separate follow-up.
- Limitations: ask_lead bound to author children only; one chat answer resolves all pending requests; task restarts (attempt++, partial progress not kept); independent ready tasks may continue while waiting (finalize waits); questions/answers persist in run.json/chat.json (avoid pasting secrets when env setup is possible); max 12 requests/run; orphaned pending requests from retry/replan are hidden; recovery→needs_human still answerable; child gh auth separate.

## Lead addendum 71 (2026-12-23 00:16 MSK): chat answer/comment bubble layout fixed

- User screenshot: user comment bubble "да нужно" had clipped meta on the left ("мментарий") and clipped receipt note on the right.
- Cause: .orch-chat-comment used align-items:flex-start and its user row had no width:100% (bubble shrink-to-fit, left aligned); .orch-chat-user-meta had no wrap (flex-end overflow pushes items left); .orch-chat-comment-note was inline-flex with no max-width/wrap in a flex-start column (overflow right).
- Fix: comment column stretch + user row width 100%; .orch-chat-bubble-user { min-width: 0 }; meta wraps (flex-wrap: wrap, gap 4x8, spans nowrap, rule moved to chat-input CSS to keep chat.ts at 300); note right-aligned under bubble (align-self: flex-end, align-items: flex-start, max-width min(660px, 86%), text-align right, flex-wrap wrap, span min-width 0 + overflow-wrap anywhere, icon flex none).
- Tests: +3 -> 500 (chat-comment-bubble.test.ts: full-width/right-align/wrap/min-width; note max-width/wrap/icon; ask_lead cards do not override comment row). verify PASS; lint 0 new; arch PASS; 10 artifact checks. Visual headless Chrome check at 800px and 400px.
- HMR not applied to avoid interrupting active run-6bb3f7a1 (plan in_review); client-only change, refresh GUI. Narrow-width global chat overflow (long lead chips) remains a separate responsive concern.

## Lead addendum 72 (2026-12-23 00:32 MSK): role models and fallbacks come only from the DSH registry; hardcoded vendor model constants removed

- Built-in roles no longer hardcode vendors: removed hardcoded vendor model constants and all default model/fallback pins from src/core/roles.ts; role model is an empty auto sentinel (AUTO_DSH_MODEL, modelAuto=true), no fallback.
- New src/core/auto-models.ts applyAutoRoleModels(roles, catalog): auto roles get primary from registered DSH models (round-robin) and fallback from the catalog (different provider first, another model otherwise, none for a single-model catalog); explicit primaries without an explicit fallback get a registered fallback (fallbackAuto=true); explicit primary/fallback are never overwritten. Applied in service listModels (cache and fresh), with init/driveLoop ensuring catalog resolution; in-memory, refreshed on catalog refresh.
- archetypeVersion 4->5: migrateRoleOverride resets old persisted built-in primary/fallback to auto (keeps title/prompt/skills/enabled); current-version role edits and custom roles keep explicit models. Team UI has auto placeholder/hint; saving pins models; leadModel override marks modelAuto=false.
- llm-analyst candidates now follow catalog order (no hardcoded providers); LeadModelPicker/tools/session-prompt/strings/preview mocks genericized (local-a/local-b/cloud-a, model-fast/...); README/INSTALL/DESIGN/verification/M0-REVIEW current sections describe auto selection; internal gateway/model names redacted to gateway/gateway-model-N in historical records; внутренние имена провайдера/модели grep over tracked non-asset files = 0; known внутренний шлюз screenshots removed; preview board/team screenshots regenerated with generic mocks.
- preview/screenshot.mjs: final-gate selector fixed (.orch-final-open after the plaque added a second data-open-final-gate button); run 22/22 checks; regenerated all canvas-preview*.png and final-gate-*.png with generic mocks.
- Tests: test/auto-models.test.ts (4), role-chain v5 migration, genericized host/model-refresh/stall/research/role-design fixtures; 503 tests at that commit (504 after addendum 73); verify PASS; lint 0 new; arch PASS (service 1193, host.test 454); preview:build PASS. HMR after checks; run-6bb3f7a1 needs_human (plan blocked on node at planning, old guard) unaffected.
- Limits: git history old commits and unlisted legacy screenshots may still show old provider names; live auto-selection on a fresh profile not exercised (unit + preview); empty DSH catalog leaves auto roles without a model until manual selection.

## Lead addendum 73 (2026-12-23 00:38 MSK): comment/user bubble metadata rendered as label pills

- User asked for labels (pills) for meta items like "Комментарий" / "Живой" in comment bubbles.
- ChatThread.tsx: UserMessage meta now uses pills: comment → violet pill with message icon + «Комментарий»; request → neutral pill «Вы»; mode → ModeLabel pill (success live / neutral demo) with a small live/demo dot; time stays plain (.orch-chat-user-time).
- chat-input.ts CSS: translucent pills on the accent bubble (rgba white bg/border, on-accent ink), 10px icon, 5px #86efac live dot with halo, gray demo dot, readable time; existing wrap/right-align rules preserved; chat.ts remains 300 lines.
- Tests: test/chat-comment-bubble.test.ts +1 SSR test (4 total) covering comment/request/demo pills, live dot, time and CSS rules; 504 tests; verify PASS; lint 0 new; arch PASS; 10 artifact checks. Visual SSR + headless Chrome 800px dark checked.
- Limits: meta labels only; preview chat screenshots not regenerated; SSR visual check used for this change.

## Lead addendum 74 (2026-12-23 00:44 MSK): design guard — redirection-safe cp, /tmp backup copy, read-only inline node inspection

- run-6bb3f7a1 plan (attempts 7-8) failed on: (a) node -e not in the read-only allowlist while teamlead inspected source files; (b) cp target "2>/dev/null" outside scopes on cp docs/plans/PLAN-publish-readiness.md /tmp/plan.backup 2>/dev/null.
- Fix 1: execution-shell stripRedirections + shellTokens remove unquoted redirection operators/targets before tokenization; cp/mv/rm/sed/tee/git/gh operands no longer include 2>/dev/null or > file.
- Fix 2: scoped cp may copy docs from allowed write scopes (or /tmp scratch) into /tmp,/private/tmp as a temporary backup; cp from outside scopes to /tmp and writes outside scopes stay blocked; mv/rm/redirection/tee/sed -i to /tmp stay blocked.
- Fix 3: readOnlyNodeEval allows only inline node -e/--eval/-p/--print with no file writes, project requires/imports, child processes, network or eval (safe require: fs/fs/promises/path/os); node scripts/files, npm/pnpm/python/deno/tsx and code-writing node stay blocked; guard hint and prompt updated; exact failing command forms verified ALLOWED.
- Tests: execution-guard 9 tests updated (node read-only/code-writing, cp scratch/redirect, substitutions/loops/if/find), task-context/task-events-resolved prompt checks, shell-comments python fallback; 504 tests; verify PASS; lint 0 new; arch PASS (execution-shell 209, execution-guard 262, bash-command-intent 281); 10 artifact checks. HMR after commit; run-6bb3f7a1 needs_human — manual Retry of plan required (owner cookie expired; no auto-retry).
- Limits: read-only node is heuristic (no AST); design stages still block project scripts/tests; /tmp cp limited to scoped docs backup.

## Lead addendum 75 (2026-12-23 00:55 MSK): ask_lead selector, gh token injection for children, root-file permissions, dsh/ps probes

- User asked for a choice selector like regular DSH chat, whether the model can handle GitHub itself / receive a token, and whether agents can be granted root-file permissions like DSH chat approvals.
- Selector: InputRequest options/multiSelect + ask_lead params + lead-input normalization/validation; ChatInputRequest renders radiogroup/checkbox options (aria-checked, descriptions), submit button, custom-answer hint; answered card shows the answer; controller.answer(text) sends via chat without clobbering draft; strings/CSS; legacy «Ответьте A или B» extraction gives old pending questions (incl. run-6bb3f7a1 A/B+root question) a selector with «Вариант A/B» descriptions. +4 tests.
- GH: host gh is valid; children saw keyring-less 401. New host/gh-auth-env.ts reads gh auth token silently and injects GH_TOKEN in adapter.runChild; external GH_TOKEN/GITHUB_TOKEN wins; refresh after re-login; no logging; +2 tests. npm auth still separate.
- Root files: write-guard ROOT_DOC_SCOPES/ROOT_CODE_SCOPES host allowlist when explicitly in task writeScopes (root docs any stage; root code/config implementation/fix); prompt guidance; +2 tests; option A implemented so the run can write README/LICENSE/package.json/.github/.gitignore/scripts/spikes itself; not DSH-native per-action approval.
- Guard polish: dsh --version version probe; ps read-only (attempts 10/11 failures); test updated, guard test remained 300 lines.
- Checks: 510 tests; verify PASS; lint 0 new; arch PASS; 10 artifact checks; visual SSR dark 860px for selector. HMR after commit; run-6bb3f7a1 needs_human (attempt 11 blocked on ps; user already answered A), manual Retry required.

## Lead addendum 76 (2026-12-23 01:05 MSK): design-stage /tmp data files for JSON validation

- run-6bb3f7a1 attempt 15 failed: teamlead extracted followUpTasks JSON via sed ... > /tmp/fu.json && node -e 'JSON.parse(fs.readFileSync("/tmp/fu.json"))'; guard blocked redirection to /tmp.
- Fix: core/scratch-data.ts isScratchDataFile (.json/.txt/.md/.csv/.tsv/.log/.yaml/.yml/.xml/.out); execution-guard permits /tmp and /private/tmp data files via redirection/tee/sed -i/rm/cp, blocks executable/unknown scratch (.js/.py/.sh/no ext); sed target diagnostics include /tmp; role-guard write/edit permits /tmp data at design stages, blocks executable; prompt updated.
- Tests: new scratch-data.test.ts (3, incl. exact attempt-15 workflow), execution-guard scratch blocked cases switched to .js, role-guard design-only block switched to .js; 513 tests; verify PASS; lint 0 new; arch PASS; 10 artifact checks. HMR after commit; run-6bb3f7a1 needs_human (attempt 15), manual Retry required.

## Lead addendum 77 (2026-12-23 01:18 MSK): guard redirect with capable-subagent handoff, Jev decision and deadlock protection

- User: on guard violation the task must not stop; tell the agent it cannot do it, list capable subagents, redirect to another agent; delegate action choice to Jev; add deadlock protection against loops.
- Core guard-redirect.ts: target extraction, capability by stage/domains, documentation stage for root docs/docs, handoff owner, signature, Jev payload/route (handoff:<role>:<stage> / retry, confidence >= 0.5, heuristic fallback), agent prompt context; host guard-redirect.ts: hook in blockTask; retries task with status ready + retryContext, creates/reuses one handoff task per target ([guard-handoff] marker, dependsOn source, writeScopes [target], stage review policy), emits task.guard_redirect + task.added, Jev advisor optional; new documentation stage in competencies/UI/prompt; manual retry resets guard counters.
- Deadlock/loop protection: same signature twice → stop; max 3 redirects per task, 6 per run; existing handoff reused; self-handoff excluded; current handoff-owner task never creates a duplicate handoff; loop block sets explicit reason and event data guardLoop=true; Jev cannot bypass limits.
- Node: harmless --experimental-strip-types/--no-warnings allowed with read-only inline node -e (attempt 19 failure fixed); other flags/scripts still blocked/redirected.
- Tests: guard-redirect.test.ts (9), execution-guard node flag line; 522 tests; verify PASS; lint 0 new; arch PASS (service 1191, guard-redirect core 231, host 185, run-actions 299, execution-guard 300 test); 10 artifact checks. HMR after commit; run-6bb3f7a1 needs_human (attempt 19 blocked on node flag), manual retry required; future guard hits will redirect instead of stopping.

## Lead addendum 78 (2026-12-23 01:45 MSK): guard loop false positives fixed (substitution masking, shell vars, /tmp mkdir, command signatures)

- Loop block after 3 redirects was caused by false positives, not real violations: (1) commandSegments split $(ls ... || true) at || and saw "true)"; maskSubstitutions now hides substitutions from outer segment/redirection parsing (inners still recursively validated); (2) sed -i on $F could not resolve simple VAR=value assignments; shellVars/resolveVarArg resolve $VAR in command args and redirect targets; (3) mkdir -p /tmp/<dir> was blocked though /tmp data files were allowed; mkdir under /tmp/private-tmp now allowed, touch only data files.
- Command action/signature now use commandText after the last "): " (not whole message): same command → same loop signature, different commands distinct; [guard-redirect] explains command execution vs file write and tells the agent not to run scripts/tests at design stage.
- Tests: scratch-data exact workflows (RUN=$(...||true), F=...; sed -i $F, mkdir /tmp/... && cat data), execution-guard mkdir /tmp allowed vs /etc blocked, guard-redirect commandText/signature test; 523 tests; verify PASS; lint 0 new; arch PASS; 10 artifact checks. HMR after commit; run-6bb3f7a1 needs_human (attempt 23 loop block), manual Retry resets counters and starts attempt 24 with fixed parser.
- Loop protection unchanged and intentional: same signature twice, 3/task, 6/run; real violations still redirect until the fuse trips; Jev/handoff/dedupe/self-handoff behavior preserved.

## Lead addendum 79 (2026-12-23 02:20 MSK): guard budget per review cycle + cp-to-scratch source + process substitution

- Loop block at attempt 28 again: redirects 1-2 from attempts 24-25 persisted through artifact/review (attempt 26), then attempt 27 cp was the third; attempt 28 process substitution hit the exhausted budget.
- Fixes: submitArtifact resets guardRedirects=0, guardSignatures=[] and clears stale [guard-redirect] retryContext (fresh budget per review cycle; manual retry already resets; loop limits within an attempt cycle unchanged: same signature, 3/task, 6/run); cp to /tmp/private-tmp scratch may read from any source (read-only data copy, e.g. ~/.dsh/orchestrator/run.json) while cp destination outside scopes stays blocked; process substitutions: read-only in-scope recursively validated and allowed (e.g. diff of jq output against docs/plans), write substitution blocked, fragments masked from outer parsing; command-block hint tells the agent not to use python/node/deno/tsx at design stages and to use read/jq/grep/sed/write/edit within scopes.
- Tests: +1 artifact-reset test in guard-redirect; scratch-data cp external to /tmp and diff with process substitution; execution-guard process substitution allowed/blocked cases and cp src to /etc; 524 tests; verify PASS; lint 0 new; arch PASS (run.ts 462, execution-guard 280, execution-vars extracted); 10 artifact checks. HMR after commit; run-6bb3f7a1 needs_human (attempt 28), manual Retry resets counters.

## Lead addendum 80 (2026-12-23 10:15 MSK): incomplete artifact guard + verbatim reviewer criteria trace

- Attempt 35 returned a 126-char progress monologue as artifact (overwriting the 29,900-char plan), reviewer checked canonical plan and passed but recorded failed inline-completeness check; reviewer criteria were Russian paraphrases of English task criteria, so gate reported all 6 acceptance criteria untraced; revisionsUsed=2/2 → escalate/block.
- Fix: core/host artifact-guard: reject empty/short (<300 design stages, <60 others) or drastically shrunken (<25% of previous >=1000) artifacts BEFORE submit; keep previous artifact, retry task with [artifact-rejected] feedback (no review/revision burn), event task.artifact_incomplete (warn), max 2 retries then explicit block (loop protection); artifactRejects reset on submitArtifact/manual retry/replan; prompt header for incomplete artifact. Reviewer prompt now requires copying every task acceptance criterion VERBATIM with met/n/a + evidence; paraphrased/translated/omitted criteria fail the gate.
- Tests: new artifact-guard.test.ts (4); 528 tests; verify PASS; lint 0 new; arch PASS (service 1193, prompts 300, run.ts 462); 10 artifact checks. HMR after commit; run-6bb3f7a1 needs_human (attempt 35); Manual Retry resets revisionsUsed/guard/artifactRejects and starts attempt 36 with guards + verbatim reviewer prompt.

## Lead addendum 81 (2026-12-23 11:05 MSK): pre-review host delivery for docs/design tasks (fixes Git-delivery review deadlock)

- Failure: analysis (t2) attempt 7 blocked with "criterion unverified: Git delivery" + "acceptance criterion not traced" + revisionsUsed 2/2. Host delivered docs only after task.status done (post-pass), so reviewer saw untracked docs/analysis and correctly marked Git delivery unverified; gate refused pass; task never reached done → delivery never ran (deadlock). Plan had passed/committed earlier.
- Fix: deliversBeforeReview for non-PR planning/analysis/architecture/documentation/lead_review tasks with write scopes; deliverTaskChanges accepts in_review; new host/pre-review.ts deliverDocsBeforeReview commits+pushes scoped docs before review, appends git delivery evidence to the artifact, emits git.committed/git.pushed, persists; push failure blocks before review with actionable reason. PR code/test tasks unchanged. Reviewer/final prompts: docs/design are host-delivered before review — verify git.pushed/commit and mark Git criterion met; n/a only when no files changed.
- Tests: new pre-review-delivery.test.ts (3); 531 tests; lint 0 new; arch PASS (service 1193, pre-review 37, git-delivery 78); verify PASS; 10 artifact checks. HMR after commit; run-6bb3f7a1 was running analysis attempt 10 (HMR interrupts); manual Retry analysis resets revisionsUsed and next attempt gets pre-review commit+push before review.

## Lead addendum 82 (2026-12-23 11:20 MSK): artifact guard accepts concise artifact backed by substantive canonical scoped file

- Failure: analysis attempt 11-13 blocked by artifact guard shrink rule (2606/153/6500 chars vs previous 43611), but canonical docs/analysis/ANALYSIS-publish-readiness.md was full (61,837 bytes / 291 lines) and the agent returned a summary + link; reviewer already reviews the canonical file. False positive blocked a valid deliverable.
- Fix: referencedScopedFiles extracts write-scope paths from artifact text; host artifact guard stats existing referenced scoped files under run cwd; for shrink-only problems on non-planning stages, a substantive referenced file (>=1000 chars) backs the concise artifact and it is accepted (reviewer checks file; pre-review delivery pushes it). Empty/short (<300 design) still rejected even with a link; planning stays strict (inline plan + followUp JSON; attempt-35 monologue and summary-only plan rejected). Reject feedback mentions the concise-summary + canonical-file option.
- Tests: artifact-guard.test.ts 7 (+3: referencedScopedFiles; analysis concise accepted / short rejected; planning summary-only rejected); 534 tests; verify PASS; lint 0 new; arch PASS (service 1193, artifact-guard host 81, core 67); 10 artifact checks. HMR after commit; run-6bb3f7a1 needs_human (analysis attempt 13, artifactRejects 2); Retry analysis resets reject counters, attempt 14 pre-review commits/pushes docs/analysis and reviewer verifies git.pushed.

## Lead addendum 83 (2026-12-23 13:05 MSK): unattended self-healing — auto-retry blocks, force-push PR branches, small-PR exemptions, progress-note guard

- User: tasks block too often; orchestrator cannot be left unattended. Observed in run-6bb3f7a1: PR push non-fast-forward for impl-frontend/tests (local delete only; remote branch stale), small PR limit on cleanup lockfile 534 / deleted verify.mjs 326 (4 blocks), reviewer timeouts 360s x2 and model failures, handoff tester 86-87-char progress stubs slipping past min-60 guard, gate/revision budget escalations; almost every block needed manual Retry.
- Fixes: (1) auto-retry at finalize: up to 3/task, 12/run, targeted hints, resets revision/guard/artifact counters, event task.auto_retry, skips guard-loop/reviewer-reject/config/no-changes, manual Retry resets autoRetries; (2) force-push for run-owned PR branches only; base pushes unchanged; (3) lockfiles and deleted files exempt from per-file 300 cap, 5-file cap/binary check/source cap kept; (4) artifact guard rejects progress-note starts and raises non-design min to 120; (5) auto-retry covers reviewer timeout/model failure and gate escalations; human PR merge gate remains human by setting.
- Tests: auto-retry.test.ts (4), pr-resilience.test.ts (2), artifact-guard progress-note/min cases; 540 tests; lint 0 new; arch PASS; full verify run with a temporary local fix for the active run's TEMP-VISUAL-CHECK preview WIP (restored, not committed). HMR after commit; run-6bb3f7a1 was still active (impl-frontend/src-cleanup) and will need one Retry after reload; subsequent recoverable blocks auto-retry.

## Lead addendum 84 (2026-12-23 13:28 MSK): git resilience for ignored paths/staged deletions/merge reset + immediate auto-retry (+ guard-loop retry)

- Error: cleanup task deleted tracked spikes/* and set .gitignore spikes/; PR worktree git add -A -- paths failed "paths are ignored ... spikes". Proactive audit found related hazards: direct/base git add on ignored tracked deletion or already-staged git rm deletion; merge resetPathToBase concurrent git commands causing "local changes would be overwritten"; auto-retry only at finalize; guard-loop blocks not auto-retried.
- Fixes: PR worktree staging uses -f on explicit materialized task paths; commitScopedChanges stages -f for toAdd excluding staged deletions (D  ) and commits -- changed; resetPathsToBase batch (cat-file checks, one checkout, one rm --cached, unlink) replacing per-path Promise.all; blockTask triggers immediate autoRetryBlockedTask (normal + guard-loop branch); guard redirect loop protection now auto-retried with "do NOT attempt again, stay in scope / follow-up" hint, bounded 3/task 12/run; reviewer reject/config/no-changes still skip.
- Tests: pr-resilience 4 (force push; ignored cleanup PR+merge; source cap; direct staged deletion), auto-retry updated; 542 committed tests (556 local incl active run WIP tests); lint 0 new; arch PASS; verify with temp preview WIP patch/restore; 10 artifact checks. HMR after commit; active run interrupted once more -> user Retry; subsequent ignored-path/merge/guard-loop blocks self-heal.

## Lead addendum 85 (2026-12-24 03:45 MSK): lead triage for stuck agents, loop guard 300, auto-merge PRs, boot auto-resume

- User: (a) fix "Loop guard: model exceeded 120 steps"; (b) branches/PRs never merged into master; (c) agent stuck should ask the lead, lead decomposes / assigns clarification to analyst/architect/other and development continues instead of failing.
- Loop guard: maxSteps 120→300, maxToolCalls 240→600, maxSameTool 120→300; signature/consecutive loop detectors unchanged.
- Lead triage: triageEligible (Loop guard/guard-loop immediate; reviewer reject/no-changes/auto-exhausted after auto retries; config & triage tasks excluded; max 2 rounds); applyLeadTriage creates teamlead/lead_review decomposition task (normal review + follow-up contract), pauses source behind it, resets budgets; finalizeLeadTriage after applyTaskFollowUps strips source/triage/descendant deps from follow-ups; retry mode runs follow-ups first then source with guidance; supersede mode converts source into tester verification of follow-ups, removes stale source PRs/branches, dependents continue; recoverBlockedTask = triage-first then auto-retry; blockTask/finalizeRun use it; boot auto-resume resumes needs_human runs with recoverable blocked tasks (HMR/restart), skips human gate/ask_lead/final gate.
- Auto-merge: humanGate default OFF (service startRun === true only when explicitly requested, ensureDelivery default false, NewRunModal default false); final gate auto-merges PRs to base and completes; opt-in toggle retained. Current run's humanGate switched to false.
- Tests: lead-triage.test.ts (7), loop-guard/child-observer 300/600, final-gate-view default off; 549 tests (local 548 pass + 1 pre-existing run-WIP store-skills host.test failure, not committed); our lint 0 new; arch PASS; full verify on clean worktree after commit. HMR; run-6bb3f7a1 auto-resumes via boot, triages src-cleanup, continues, final gate auto-merges.
- **Live check (03:36–03:59 MSK):** HMR reloaded the new build; run-6bb3f7a1 (needs_human, src-cleanup blocked by Loop guard 120, 30 stale PRs, humanGate false set for auto-merge) auto-resumed on boot (run.auto_resumed), created teamlead task triage-src-cleanup-mit-license and paused the source behind it. The triage agent inspected the scope, wrote docs/review/TRIAGE-src-cleanup-mit-license.md (50 KB decomposition with follow-ups) and submitted its artifact; independent review started. Earlier guard redirects on complex git/node inspection commands were handled by the existing redirect/auto-retry path without blocking. Tests task is ready; after triage review passes, applyTaskFollowUps + finalizeLeadTriage will either supersede src-cleanup into tester verification or retry it with guidance, then pipeline continues to lead-review/final gate and auto-merge. Build in the mixed working tree still reports run-WIP TS errors (run-tasks.ts/preview), while the clean worktree at 6e31a48 passes pnpm verify (549/549).

## Lead addendum 86 (2026-12-24 09:55 MSK): lead-chat PR/code deliverables with review links and revision comments

- Request: after tasks complete in a run with PRs or code in the artifact, the lead in chat should give a PR link and allow rework comments like artifact review.
- Implementation: core/deliverables.ts runDeliverables (PRs of done tasks only, stale hidden; code from done task artifacts/final artifact excluding PR-covered tasks; taskArtifactFilePath shared with bundle); ChatDeliverables component + RU/EN copy + CSS in lead bubble; external reviewUrl link when remote PR open; in-app "Комментировать PR" opens ArtifactViewer at pull-requests/PR-XX-task.diff (line-numbered diff; .md doc also in bundle) with the standard comment composer/revision; "Открыть код и комментарии" opens tasks/NN-key.md or artifact code; initialFile support + artifactFile navigation through App/nav/panels/chat/ArtifactViewer; task artifact path helper; prDiffPath; PR review context (host/pr-review-context.ts) resolves comments on .diff/.md into PR id/branch/files/diff and merged/open post-merge instructions, included in revision task description, planner prompt and role tokens.
- Tests: deliverables (3), pr-review-revision (3), chat-deliverables (4) → 559 tests; local 558 pass + 1 pre-existing run-WIP store-skills failure (not committed); our lint 0 new; arch PASS; clean-worktree verify after commit. HMR after commit; active run in_review triage will be auto-resumed/recovered by boot recovery.
- **Live triage robustness (09:48–10:05 MSK):** triage-src-cleanup-mit-license was rejected by the reviewer for invalid followUpTasks (dependency cycle impl-frontend ↔ tests, duplicate t15/t20) and stayed blocked; auto-resume skipped it because autoRetryVerdict treated reviewer-reject as non-retryable and only triage tasks were excluded from triage. Fix: reviewer-rejected triage tasks are auto-retried with a followUpTasks-fix hint; triage prompt lists safe dependsOn keys (done/independent) and forbidden keys (source + downstream); host sanitizes triage followUpTasks before the lead-gate validation (drops unsafe dependsOn, emits task.triage_sanitized), so cycles with source cannot reject the triage; regression tests added (safe/unsafe policy + sanitizer + triage auto-retry).

## Lead addendum 87 (2026-12-24 10:15 MSK): reviewer-follow-up cycle repair + triage dedupe

- Root cause of the repeated triage rejection: pre-existing cycle impl-frontend ↔ tests/t19 from reviewer follow-up deferral (impl-frontend deferred onto backend t19 + tests t5; t19 depended on tests; tests depended on impl-frontend). Triage follow-ups were valid; planFollowUpTasks validates the whole run graph, so every triage was rejected; tests was ready with an unfinished dep.
- Fix: core/task-graph-repair.ts repairTaskGraph (boot + pre-review): removes bad cycle edges (reviewer added task/source → original downstream), keeps reviewer dependency edges + original plan edges, then fallback; demotes ready tasks with unfinished deps. deferTaskForFollowUps and reviewer-followups filter downstream deps; triage prompt lists existing open tasks/scopes and sanitizeTriageFollowUps drops follow-ups duplicating open tasks (scope-covered same role/stage or existing key) before the lead gate.
- Verified on live run: graph_repaired removed impl-frontend->tests and fu-implem-backend-backend-lookup-i->tests, demoted tests; t19 running, t4/t5 deps acyclic. Tests: task-graph-repair (2) + triage dedupe; 563 tests; clean verify PASS 563/563, lint 0 new, arch PASS, 10 artifact checks.
- Dedupe refinement: scope dedupe only for non-code stages; implementation chains kept (sync-arch-debt-baselines dropped, 6 refactor follow-ups kept with chain deps); tested.

## Lead addendum 88 (2026-12-24 11:15 MSK): recommended-option badge in teamlead chat choices

- Request: add a "recommended option" marker to the selector choices in the teamlead chat.
- Model: InputRequestOption.recommended; normalizeInputOptions accepts explicit recommended: true or textual markers ((рекомендуется)/(recommended)/...) and strips them; recommendedOptionIndex resolves explicit → marker → first option for single-select fallback (none for multi-select); only one badge.
- UI: ChatInputRequest ChoiceButton renders «Рекомендуем»/«Recommended» pill + data-recommended; CSS in styles/chat-input.ts; RU/EN strings; ask_lead schema and expert prompt instruct lead to mark the recommended option (first + recommended: true, or marker).
- Tests: input-requests +1, input-request-ui +1 SSR; 565 tests; clean verify PASS 565/565, lint 0 new, arch PASS, 10 artifact checks.
- Live: HMR loaded clean-lib client bundle with RU/EN strings; run recovered as needs_human because 3 ask_lead requests are pending (auto-resume intentionally skipped while input is pending); pending single-select question shows the badge on the first option via fallback, future asks use recommended: true/markers.

## Lead addendum 89 (2026-12-24 11:55 MSK): lookup htmlToText review fixes (t37/PR-66)

- Reviewer reject on fu-lookup-core-html: raw-text close swallowed on '<', hidden O(n²) entities, RangeError on malformed numeric refs, recursion on deep template, extra dropped elements + unclosed head, budget exhausted.
- Fixed src/core/lookup-html.ts (300 lines): raw-text close scanning with delimiters, iterative template scanner, bounded entity scan (32 name / 8 dec / 6 hex), malformed numeric literal + U+FFFD for zero/surrogate/out-of-range, DROPPED_ELEMENTS = script/style/template only, tag-open requires ASCII letter; added test/lookup-html.test.ts (6 tests).
- Clean verify PASS 571/571, lint 0 new, arch PASS, 10 artifact checks (6c0e3eb); run/task budgets reset and t37 retried with fixed working tree; old PR-66 replaced by retry PR.

## Lead addendum 90 (2026-12-24 12:40 MSK): HMR-safe verify — plugin UI no longer resets on agent builds

- Reported: plugin periodically closes and chat opens while user is in the plugin.
- Root cause: DSH client HMR reloads the plugin when built lib/ changes. pnpm verify included pnpm build; task DoD/acceptance (t30) made agents run verify/build in the live linked repo (lib mtimes 12:32:19, right before report); our manual cordis.patch HMR markers during deployments did the same. Not a crash; run/chat state persist.
- Fix: scripts/verify-build.mjs builds host+client into temp (symlink node_modules), runs verify.mjs with ORCHESTRATOR_LIB_DIR, cleans; package.json verify = verify-build + typecheck/lint/arch/test (no live lib write); pnpm build remains deploy-only; AGENTS.md/DEVELOPMENT_RULES/prompts forbid rebuilding live lib during runs; no more manual HMR markers.
- Verified: pnpm verify on clean worktree snapshot PASS 571/571 + 10 artifact checks and leaves no lib/ in worktree; scripts check/lint clean; clean verify from commit PASS 571/571.

## Lead addendum 91 (2026-12-24 14:15 MSK): stall recovery alternation + stuck-triage fallback

- Reported: Execution failed: stalled: no activity for 184s (last: step 17, tool edit; 108 steps, 6.04M tokens) — pipeline stalled.
- Root causes: stall recovery only retried once on fallback; later fallback stalls went to auto-retries on the same model (3/3, all stalled); wrapped "Execution failed: stalled:" not recognized by isStallError; blocked triage task excluded from triage and after auto-retry exhaustion became permanently blocked while its source stayed paused behind it.
- Fix: MAX_STALL_RETRIES=4 alternates primary↔fallback (stallRetries counter; wrapped errors recognized; manual retry resets; auto-retry stall hint); blocked-recovery isStuckTriageTask + fallbackFromTriage cancels triage, resumes source directly with fresh budgets, triageRounds=MAX_TRIAGE_ROUNDS, [triage-fallback] context, events task.triage_failed/task.auto_retry; canRecoverBlockedTask includes stuck triage; triage with auto budget still retries as triage.
- Tests: stall-recovery (7), lead-triage (+2), auto-retry hint; clean verify PASS 575/575, lint 0 new, arch PASS, 10 artifact checks; live deploy HMR recovers t41→t30 and continues.
- Live confirm (14:04 MSK/11:04 UTC): HMR boot recovery cancelled t41 (task.triage_failed) and resumed source t30 directly (attempt 16, triageRounds=2); run continues.

## Lead addendum 92 (2026-12-25 03:00 MSK): no task rests in blocked — auto-recovery, triage recreation, activity deadlines, git guard

- Studied all 23 task.blocked events + 7 manual retries in run-6bb3f7a1: small-PR limits (t30), 900s timeouts (t30/t38), guard redirect loops, reviewer rejects/budget, failed/stalled triage (t41/t43/t44/t45/t46/t47), run auto budget 12/12 + triageRounds max, and agent git mutations (checkout refactor-g2, reset --hard, stash/pop) wiping shared WIP/our edits.
- Fixes: auto-recovery rounds (fresh budgets, model toggle, run revision reset, targeted hints; 8/task, 32/run; event task.auto_recovery) for non-user/non-config blocks; triage recreation up to 4/source with alternating model then source fallback; activity-aware task/review deadlines (900s→60min, 360s→15min; stall 180s kept); shared-git guard blocks mutating git for agents (read-only git only; prompt/AGENTS/DEVELOPMENT_RULES); pending ask_lead and config blocks remain the only resting blocks; manual retry resets recovery counters.
- Tests: deadline (3), auto-recovery (6), git-guard (2), stall (7), lead-triage (+2); clean verify PASS 587/587, lint 0 new, arch PASS, 10 artifact checks (3194fa2). Live: branch main restored, HMR deployed; t30 → triage-4, t38 auto-recovery/triage, t47 cancelled.
- Live confirm (02:58 MSK/23:58 UTC): branch main; reflog clean after git-guard deploy (no agent checkout/reset/stash); t38 auto-recovery round 1/8 → attempt 14 on fallback; t30 → triage-4 attempt 4; no active blocked tasks; run moving without manual retry.

## Lead addendum 93 (2026-12-25 10:15 MSK): stuck loading screen — 15.5MB polling state projected to 2.6MB

- Symptom: orchestrator shows only «Загрузка состояния оркестратора»; DSH renderer CPU ~40%; run alive. Cause: state endpoint returned 24 runs / 84 tasks / 15.55MB (agentTrace 5.9MB, reviews 2.9MB incl raw 1.4MB, events, artifacts, PR diffs) polled every 1s; renderer overloaded and the first load never completed; client ignored AbortError → endless spinner without error.
- Fix: stateRunView projection (strip traces, raw/usage, old/historical checks+criteria, historical/cancelled artifacts content, PR diffs, historical events; clip findings/evidence; active events last 200; cancelled tasks keep only latest compact review) → state 2.60MB (current run 1.61MB), serialize 32→7ms, renderer CPU 40.6%→1.6%; client no longer ignores AbortError and shows a retryable error after a 15s first-load watchdog; safe git fetch allowed in shared-git guard (t25 was blocked on git fetch --prune/--dry-run) + guard-policy hint + caps 12/48.
- Tests: state-view (4), auto-recovery (7), git-guard fetch; clean verify PASS 592/592, lint 0 new, arch PASS, 10 artifact checks. Live: HMR deployed; triage-14; t25 queued auto-recovery; state 2.6MB; renderer 1.6%.
- Follow-up (10:13 MSK): one recovery pass now recovers every blocked task (bounded 6), so t25 (round 9/12, attempt 24) and t30 (triage-15) started together; blocked=0 in the live run. Tests 593.

## Lead addendum 94 (2026-12-25 10:48 MSK): feature preservation — WIP snapshots + PR branch backups

- Audit: all 42 cancelled tasks are triage iterations; 35/42 keep artifact content in run.json; sources alive; feature work is in 13 ready PRs + PR-75 open (branches local + 20 remote), ready PRs auto-merge only after the final gate (run not there yet). t30 refactor WIP existed only in the shared working tree → manual snapshot 61c0aca (891 files, ref refs/orchestrator/wip/run-6bb3f7a1/20261225-104015-manual), 20 branch backups, 5.5MB verified bundle in runs/run-6bb3f7a1/checkpoints/.
- Auto protection: src/host/wip-snapshot.ts (snapshotWorkingTree temp-index commit-tree incl. untracked; backupBranch refs; best-effort) wired into recoverBlockedTask, finalizeLeadTriage before supersede, removeStaleSourcePrs before deleting stale PR branches, executeRunAction retry/replan/cancel. Live 10:41: snapshot 5f181288 before recovery; t30 fallback source (43), t25 recovery 11/12 (28), blocked 0.
- Tests: wip-snapshot (4); clean verify PASS 597/597, lint 0 new, arch PASS. Left: reconcile PR-15 (push non-fast-forward vs remote tests-p1..p6), verify ready-PR merges at final, host auto-commit triage artifacts.
