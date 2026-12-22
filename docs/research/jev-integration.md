# Jev Integration Research: Local Bounded Routing for DSH Orchestrator

> **Update 2026-12-19 (post-research):** the actual Jev deployed on the Qwen Station host is **JEV-9B Core ML** at `http://100.69.142.107:8011` — `GET /health` (`{ok:true, model:"JEV-9B-CoreML", bucket:256, compute:"gpu"}`) and `POST /decide` (alias `/v1/decide`) with `{state, questions:[{kind:"choice"|"noul"|"score", text, options?}]}` → `{ok, model, decisions[]}`. This is **not** the TypeSafe `/v1/systemone` shape documented below. The plugin now supports it via `mode: decide` and auto-detection from `/health`; see README «Jev» and DESIGN §8. The research below remains the reference for TypeSafe/Kev/JevStyle/AutoJev alternatives.


| Field | Value |
|---|---|
| Status | Research complete; recommendations ready for implementation |
| Date | 2026-12-19 (Europe/Moscow) |
| Author | jev-researcher (shared task `task-2`) |
| Companion | `docs/DESIGN.md` §8 (Jev), §18 (open questions); this file is the detailed research + adapter spec |
| Scope | How "Jev" selects playbook, roles, skills and review depth from a bounded catalog; local deployment options; deterministic fallback; config, audit and security |
| Out of scope | Editing `docs/DESIGN.md` or `packages/`; installing or starting long-running services (none were started) |

Evidence labels: **[live]** = probed/verified from this machine on 2026-12-19 (Appendix A); **[official]** = TypeSafe docs, official SDK wire models (generated from `api.typesafe.ai/openapi.json`) or provider docs; **[snapshot]** = third-party mirror/summary with a date (may lag live docs); **[unverified]** = plausible, not confirmed here.

---

## 0. TL;DR

1. **What Jev is.** Jev is TypeSafe's System One decision model: a fast, non-generative classifier called via `POST /v1/systemone`. You send a `state` and a map of typed `questions` (`noul` = yes/no probability, `choice` = option + probabilities, `score` = ordered level + probabilities) and get one typed answer per question. It is built for **choosing among a bounded catalog**; it is not an LLM, does not write plans/code, and has no memory. [official]
2. **Nothing Jev-related is running on this Mac right now.** `127.0.0.1` ports 9527, 8765, 8000, 8080, 8008, 8009 are closed; only Ollama (11434) and Qwen/mlx-serve (8080, 8000) listen. No AutoJev / Kev / JevStyle app, binary, config dir or LaunchAgent was found; DSH credentials hold only `GATEWAY_API_KEY` and `QWEN_STATION_KEY`. [live]
3. **qwen-station is reachable over Tailscale, but not as Jev.** `100.69.142.107:8080` serves Qwen 3.8 Flash-Next (OpenAI-compatible); `:8000` is `mlx-serve` with auth; 9527/8765/8009/8008 are closed there too. `my-local-ai.local` still does not resolve; DSH's `qwen-tailscale` URL works. [live]
4. **AutoJev at 9527 is not a System One endpoint.** AutoJev is an OpenAI/Anthropic-compatible model-routing gateway (`/v1/chat/completions`, `/v1/responses`, `/v1/messages`; model IDs `autojev/<route>`). Its "Decision model" calls OpenRouter Jev internally, but AutoJev exposes no `/v1/systemone` and no public decision API. **Correction to DESIGN §8: do not probe 9527 as Jev.** It can only be an optional LLM transport (audit source `llm-router`, never `jev`). [snapshot + live]
5. **Two real local Jev-compatible servers exist and both fit Apple Silicon:**
   - **Kev** (independent, Apache-2.0, TypeSafe-compatible): `uv run --extra serve python -m kev.serve --run jaredpalmer/kev-0.8b --port 8009`. Kev-0.8B runs on any Apple Silicon Mac; Kev-4B wants a 32 GB Mac (this Mac has 24 GB). Open by default; optional `KEV_API_KEY`. Closest drop-in to TypeSafe System One. [official/snapshot]
   - **JevStyle** (independent, Apache-2.0, not TypeSafe): `jev-style serve --release 0.8b --backend mlx` on `127.0.0.1:8765`; POST `/v1/systemone`, same request/response shape, optional bearer key, loopback-only host checks. 0.8B weights ~1.5 GB download; ~0.15–0.2 s per short request on an M1 Max. [live fetch + snapshot]
6. **Hosted TypeSafe is not reachable from this network as tested:** `POST https://api.typesafe.ai/v1/systemone` returned **HTTP 451** (Cloudflare, `cf-ray ...-HEL`); `docs.typesafe.ai` timed out; `openrouter.ai` returned 403 "Access denied by security policy"; `api.jevstyle.com` timed out. Use local Kev/JevStyle or an approved egress/key. [live]
7. **Recommended architecture:** System One adapter (`mode: auto | systemone | heuristic | openai`) + **deterministic heuristic fallback** + hard guardrails. `auto` probes only Jev-compatible candidates (explicit `JEV_URL`/`baseUrl` first, then JevStyle 8765 and Kev 8009) and should validate the System One `/v1/models` shape; 9527 is excluded. Any error/timeout/low confidence/abstain falls back to the deterministic router once, with an explicit `fallbackReason`. The existing host adapter `src/host/jev-client.ts` already follows this shape (systemone/openai/auto/heuristic; auto candidates 8765 and 8009; normalizes answers). [recommendation + lead]
8. **Thresholds (verified in core, 2026-12-19):** playbook choice must have `confidence ≥ max(0.60, confidenceThreshold)` = **0.65** by default; nouls are "confident" only at `confidence ≥ 0.70` (i.e. p ≥ 0.70 or p ≤ 0.30); in-band answers 0.30–0.70 are treated as not confident (additive role/skill nouls are not added; `needs_code`/`needs_research` become false); risk is normalized mean/2 and **≥ 0.70 → strict**; heuristic fallback currently emits `confidence: 0.75` (recommend removing/relabeling it — deterministic is not calibrated). This matches official guidance bands (choice top < 0.60 → uncertain; noul 0.30–0.70 band). **Recommended refinement:** gate on **top probabilities** from `probabilities` rather than wire `confidence` (peakedness), because the host currently forwards wire `confidence` for choice when present; expose `topProbability`, add aggregate `min(playbookTop, reviewDepthTop, riskTop)` vs `confidenceThreshold`, and add a clarification gate. [official + verified code + recommendation]
9. **Hard rules beat Jev (partly implemented):** `routeFromJev` already adds the reviewer and mandatory playbook roles, upgrades `quick_answer` → `coding`/`research` on confident `needs_code`/`needs_research`, forces `strict` for code/`review_only` and high risk, and never removes mandatory roles. Still recommended: block `research`/`design`/`review_only` when `needs_code` is confident (only `quick_answer` is upgraded today), enforce `maxSkillsPerTask`, record `guardrailsApplied`/`guardrailOverride`, add external-facts handling. [verified code + recommendation]
10. **Unresolved (needs the user):** which "local Jev" was meant (AutoJev, Kev, JevStyle, a Jev on another host, or hosted TypeSafe?), the exact URL/port/API key, permission to install/download a local model (~1.5–3 GB) and run it, whether qwen-station may host Kev-4B/9B, whether an approved proxy/key exists for the 451/403 block, and whether the strict team minimums (e.g., 7 roles for fullstack) are acceptable.

### Коротко по-русски

- Jev — decision-модель TypeSafe (POST `/v1/systemone`): state + типизированные вопросы `noul` / `choice` / `score` → вероятности и выбор. Она не пишет план и код, а выбирает из ограниченного каталога.
- На этой машине Jev сейчас не запущен: порты 9527/8765/8000/8080/8008/8009 закрыты, AutoJev/Kev/JevStyle не установлены, ключей Jev в DSH нет. qwen-station доступен по Tailscale (8080 — Qwen, 8000 — mlx-serve), но Jev там нет; `my-local-ai.local` не резолвится.
- AutoJev на 9527 — OpenAI-совместимый роутер моделей, а не `/v1/systemone`. В DESIGN §8 его нельзя считать Jev-эндпоинтом; только опциональный `llm-router`.
- Локальные Jev-совместимые варианты: **Kev** (порт 8009; Kev-0.8B тянет любой Apple Silicon; Kev-4B хочет 32 ГБ, у нас 24 ГБ) и **JevStyle** (порт 8765; 0.8B MLX, ~1.5 ГБ). Оба Apache-2.0 и независимы от TypeSafe.
- Хостед TypeSafe с этой сети недоступен: `api.typesafe.ai` отдаёт 451, OpenRouter — 403, `api.jevstyle.com` не отвечает. Практический путь — локальный Kev/JevStyle.
- Рекомендуемый контракт: адаптер `auto/systemone/heuristic/openai` + детерминированный heuristic-fallback + guardrails; порог 0.65 по top-probability; `noul` 0.30/0.70; один fallback-хоп; аудит с `fallbackReason` и `source`.
- Открытые вопросы: что именно пользователь называет «локальным Jev», точные URL/порт/ключ, можно ли поставить Kev/JevStyle (~1.5–3 ГБ), можно ли поднять Kev на qwen-station, есть ли одобренный прокси/ключ для хостед-варианта, устраивают ли жёсткие минимумы команд (fullstack = 7 ролей).

---

## 1. What Jev is, and what it is not

### 1.1 System One in one paragraph

Jev is TypeSafe's flagship **System One** model: "fast, structured decisions for software" that "do not generate text". A request is one stateless turn: a `state` (string, JSON object or array) plus a map of typed questions. Jev evaluates all questions against the state in parallel and in isolation, and returns typed answers with probabilities. [official: docs.typesafe.ai, SDK wire models, DigitalOcean guide]

- **`noul`** — yes/no proposition; answer is the probability of "yes" (0–1). No `confidence` field; the probability itself is the uncertainty.
- **`choice`** — pick one option from a criteria map; answer has `choice`, per-option `probabilities`, and `confidence` (peakedness).
- **`score`** — rate against an ordered rubric; answer has expected `score` (can be fractional), `legend`, per-level `probabilities` and `confidence`.
- **`box`** — experimental image localization (Jev 1.14+/1.16, opt-in Danger Zone); **excluded** from routing.

System One is explicitly **not** OpenAI-compatible: it takes `state`/`questions`, not `messages`; no streaming, no images/audio/video by default. [official: DigitalOcean guide]

### 1.2 What the orchestrator may ask Jev to do

| In scope (bounded selection) | Out of scope (never ask Jev) |
|---|---|
| Pick a playbook id from a fixed list (plus `abstain`) | Write a plan, tasks, acceptance criteria, or code |
| Pick review depth (`light` / `standard` / `strict`) | Invent new roles, skills, files or commands |
| Rate risk on a fixed 3-level scale | Read the whole repository / decide architecture details |
| Include/exclude optional roles from a fixed list | Override mandatory gates (review, tests, independence) |
| Include/exclude candidate skills from a shortlist | Choose model bindings or write tool commands |
| Answer a clarification gate yes/no | Execute tools, browse, or send messages |

The lead/planner LLM composes the concrete task DAG and acceptance criteria **inside** the chosen playbook; the engine validates it (DESIGN §6.5). Jev only narrows the route. This is DESIGN correction C1 and matches Jev's actual capability.

---

## 2. Verified System One API contract

### 2.1 Endpoint, auth, models, headers

| Item | Value | Source |
|---|---|---|
| Production base URL | `https://api.typesafe.ai` | [official: SDK constants] |
| Decision endpoint | `POST /v1/systemone` | [official] |
| Models/health endpoint | `GET /v1/models` → `{models:[{name,description,release_date}]}` | [official: SDK wire models] |
| Auth | `Authorization: Bearer $TYPESAFE_API_KEY` (ASCII, no spaces; missing/whitespace key fails locally) | [official: SDK config] |
| Content type | `application/json; charset=utf-8` (gzip/zstd bodies supported; 415 for unknown encoding) | [snapshot, OpenAPI 0.2.0] |
| Request ID | `x-typesafe-request-id` response header; SDK exposes `request_id` on responses/errors; log it | [official: SDK constants/errors] |
| Default model | `jev-latest` (SDK default; pin a versioned ID when tuning thresholds) | [official: SDK constants; docs] |
| Current releases | `jev-1.16.0` (2026-12-16, first LTSafe / 24-month lifespan), `jev-1.14.0` (2026-10-14), `jev-1.13.0` (2026-09-15). Aliases `jev-latest` / `jev-preview` exist; alias target can move — verify with `GET /v1/models`. | [official: changelog/models; snapshot] |
| Default timeout (SDK) | 10 s per HTTP operation; retries: `max_retries=2`, 30 s retry budget, backoff 0.5→5 s; retries 408/429/5xx/connection/timeout; 401/422 not retried | [official: SDK retry/config] |
| Opt-in headers | `TypeSafe-Danger-Zone-Long-Context: true` (64k/32k → 262k), `TypeSafe-Danger-Zone-Images: true`. **Not used by the router.** | [official: models/changelog] |
| Latency | "Most queries complete in about 100 ms" | [snapshot, jev-1.13] |

**Model pinning:** use `model: auto` to resolve the first name from `GET /v1/models` for local servers, and an explicit pinned version (e.g. `jev-1.16.0` if available, else `jev-1.14.0`) for hosted. Never rely on `jev-latest` after tuning thresholds; log the returned `model` (the versioned ID that actually answered).

### 2.2 Request body

| Field | Type | Required | Notes |
|---|---|---|---|
| `model` | string | yes | Alias or versioned ID. Local: `kev-latest` for Kev; JevStyle accepts and ignores `model` (one loaded model). |
| `state` | string / object / array | yes | Content to evaluate. No `messages`, no streaming. |
| `questions` | map id → question | yes | Keys are yours; the model never sees them; answers come back under the same keys. No question-count limit on hosted Jev; JevStyle caps at 64. |
| `assets` | map name → image asset | no | Images only; not used by routing. |

Question fields: `type` (`noul` / `choice` / `score`), optional `instructions` (string / object / array), and `criteria`:

| Type | `criteria` | Boundaries | Answer fields |
|---|---|---|---|
| `noul` | optional `{true?, false?}` descriptions | — | `noul` (0–1), no `confidence` |
| `choice` | required map `option → description / null` | 1–255 per OpenAPI; docs recommend ≥ 2 and stable short keys; add `abstain` where relevant | `choice`, `probabilities` (≈ sum 1), `confidence` |
| `score` | required ordered array of level descriptions | 1–10 accepted by OpenAPI; docs recommend 2–10; index = level | `score` (mean, fractional), `legend`, `probabilities`, `confidence` |

No `box` questions are used. Keep `score` at 3 levels and `choice` at ≤ 8 options for cross-server compatibility. [official: SDK wire models, OpenAPI summary; snapshot]

**Real docs example** (DigitalOcean's TypeSafe Jev guide; same endpoint/contract as `api.typesafe.ai`; model ID there is `typesafe-jev-1.13.0`). This is also the **exact System One request/response JSON** requested by the task: [official]

~~~json
{
  "model": "typesafe-jev-1.13.0",
  "state": "The customer said the delivery was late but the product quality was excellent.",
  "questions": {
    "sentiment": {
      "type": "choice",
      "instructions": "What is the overall sentiment of this feedback?",
      "criteria": {
        "positive": "Customer is happy overall",
        "negative": "Customer is unhappy overall",
        "mixed": "Customer has both good and bad things to say"
      }
    },
    "needs_followup": {
      "type": "noul",
      "instructions": "Does this feedback require a follow-up from the support team?"
    }
  }
}
~~~

### 2.3 Response body and real examples

~~~json
{
  "model": "typesafe-jev-1.13.0",
  "answers": {
    "sentiment": {
      "type": "choice",
      "choice": "mixed",
      "probabilities": { "mixed": 1, "negative": 0, "positive": 0 },
      "confidence": 1
    },
    "needs_followup": { "type": "noul", "noul": 0.68 }
  },
  "usage": { "input_tokens": 368, "output_tokens": 59 }
}
~~~

[official: DigitalOcean "How to Send Requests to a Model Using the System One API", verified 2026-09-28]

A real Kev-4B response on an Apple M5 (System One-compatible; note the extra `latency_ms` and the fractional score): [official: Kev README]

~~~json
{
  "model": "kev-latest",
  "answers": {
    "department": { "type": "choice", "choice": "returns", "confidence": 0.21,
                    "probabilities": { "returns": 0.47, "shipping": 0.28, "billing": 0.25 } },
    "escalate":    { "type": "noul", "noul": 0.93 },
    "frustration": { "type": "score", "score": 1.44, "confidence": 0.34,
                     "legend": { "0": "Calm", "1": "Frustrated", "2": "Very angry" },
                     "probabilities": { "0": 0.00, "1": 0.56, "2": 0.44 } }
  },
  "usage": { "input_tokens": 101, "output_tokens": 161 },
  "latency_ms": 495
}
~~~

**Confidence vs probability (critical for thresholds).** Every `noul` / probability / `confidence` is rounded to two decimals on hosted Jev. [snapshot] `confidence` measures how peaked the distribution is, **not** the probability that the chosen option is right: for `choice` with `n` options it is `(n * p_max - 1) / (n - 1)`; for `score` it is an ordinal peakedness formula; `noul` has no `confidence` (use `|2p - 1|` if a single scale is needed). The same `confidence` means different top probabilities at different option counts (2 options: top 0.75 → 0.5; 10 options: top 0.55 → 0.5). [official: docs.typesafe.ai/confidence; snapshot: providers/jev.md]

Therefore the adapter gates on **top probabilities** from `probabilities`: `choice` → `probabilities[choice]`; `score` → `max(probabilities.values())`; `noul` → its value. `confidence` is still recorded in the audit. [recommendation]

### 2.4 Errors, retries and timeouts

| Status | Meaning (hosted TypeSafe) | Adapter handling |
|---|---|---|
| 400 | Request rule broken (e.g. `max_tokens_exceeded`, image not enabled/rejected) | Do not retry; fallback `http-error`/`invalid-response` |
| 401 | Missing/bad API key | Do not retry; fallback `auth`; surface "Jev key missing/invalid" in UI |
| 403 | Permission/account issue (or edge policy) | Do not retry; fallback `auth` |
| 413 | Body > 32 MiB or image limit | Fix state size; fallback `http-error` |
| 415 | Unsupported `Content-Encoding` | Do not retry; fallback |
| 422 | Validation failure; `{"detail":[{"loc":[...],"msg":...,"type":...}]}` | Do not retry; fallback `invalid-response`/`http-error`; log truncated detail |
| 429 | Rate limit; honour `retry-after` / `retry-after-ms` | For routing: fallback immediately; optional single retry outside hot path |
| 529 | Overloaded | Fallback `rate-limited` / retry with backoff outside hot path |
| 5xx | Server error; SDK retries | Fallback `http-error` |
| 451 | **Observed from this network** on `api.typesafe.ai` (Cloudflare edge; not an API error code). Body not delivered within 12 s. | Fallback; actionable message: use local server or approved egress |
| timeout | SDK default 10 s per operation; our routing budget 2 s | AbortController; fallback `timeout` |

[official: SDK errors/retry, DigitalOcean; snapshot: OpenAPI 0.2.0 summary updated 2026-12-07; live: 451 probe]

**Local-server differences (handle tolerantly):**

- **Kev:** FastAPI-style `{"detail":"..."}` errors: 401 (when `KEV_API_KEY` set), 413 (body > `KEV_MAX_BODY_BYTES`, default 4 MiB), 422 (validation or state > 65,536 tokens), 503 (stopping). Every response including errors carries `x-typesafe-request-id`. No `/health` route; use `GET /v1/models`. [official: Kev serve.py/README]
- **JevStyle local:** errors are `{"error":{"code":...,"message":...,"question"?:...}}`: 400 (`max_tokens_exceeded`, images unsupported), 401, 413 (32 MiB), 415, 422, 429, 503, 504. `/healthz` is open; `/v1/models` and `/v1/systemone` are subject to optional bearer auth. Host/Origin checks reject non-loopback hosts by default. [official: JevStyle server.py/schema.py/errors docs]
- **JevStyle hosted** (under repair as of 2026-12-18) adds 403 email-verification, 413 input caps (16k/8k), 429 capacity, 503/504, 60 s deadline, body ≤ 32,000 bytes, ≤ 64 questions. Hosted-only; our questionnaire stays ≤ 20. [snapshot: jevstyle.com/api/limits, /errors; live unreachable]

Parse error text from any of: `error.message`, `error` (string), `message`, `detail` (string or array). [recommendation; matches SDK `extract_message`]

### 2.5 Limits and compatibility matrix

| Property | TypeSafe hosted | Kev (local) | JevStyle (local) | AutoJev (9527) |
|---|---|---|---|---|
| Decision endpoint | `POST /v1/systemone` | `POST /v1/systemone` | `POST /v1/systemone` | **none** |
| OpenAI chat endpoint | no | no | no | `/v1/chat/completions`, `/v1/responses`, `/v1/messages` |
| Auth | Bearer required | open by default; `KEV_API_KEY` (Bearer) | open by default; `--api-key-env NAME` (Bearer) | local gateway; upstream keys stored in app |
| Model field | alias or versioned | `kev-latest` etc. | accepted and ignored | route IDs `autojev/<route>` |
| Context | 64k/request, 32k/question (262k with header) | state ≤ 65,536 tokens + 8,192 per question (422 above) | small state summary; 2B/hosted caps 8k–16k; keep ≤ 8k | model-dependent |
| Questions | no count limit | any number | hosted ≤ 64; local same code path (keep ≤ 20) | n/a |
| Choice options | 1–255 (docs recommend ≥2) | 1–255 | 1–255 | n/a |
| Score levels | 1–10 accepted; docs recommend 2–10 | 1–255 (keep 2–10) | 2–10 | n/a |
| Body | ≤ 32 MiB | ≤ 4 MiB (default) | ≤ 32 MiB | model-dependent |
| Health | `GET /v1/models` (auth) | `GET /v1/models` | `GET /healthz`; `GET /v1/models` | gateway UI; pause → 404 `gateway_paused` |
| Extra response fields | none known | `latency_ms`, usage extras, `truncated` | `latency_ms`, `timing`, `backend`, usage extras | n/a |
| Error shape | `detail` list/object | `detail` string | `error:{code,message}` | OpenAI-style |
| Source | [official] | [official/snapshot] | [official/README] | [snapshot/live] |

All four are **not interchangeable** at the transport level. The adapter must target the System One shape for `systemone` mode and never assume AutoJev speaks it.

---

## 3. AutoJev and OpenAI-compatible alternatives

### 3.1 AutoJev: model router, not a Jev decision server

AutoJev (thinkany-ai/autojev, MIT) is a Tauri 2 / React 19 / Rust desktop app that runs a local gateway for AI coding agents. Facts from the repo README and the Jev routing validation doc: [snapshot: GitHub; docs site autojev.ai was unreachable from here]

- Release builds listen on `127.0.0.1:9527`; development builds on `127.0.0.1:9526`.
- Exposed APIs: `POST /v1/responses`, `POST /v1/chat/completions`, `POST /v1/messages`; route model IDs use `autojev/<route ID>`. **No `/v1/systemone`; no documented decision endpoint.**
- "Decision model": AutoJev can "use OpenRouter Jev to select a candidate model, with local routing as a fallback when Jev is unavailable." That Jev call happens **inside** AutoJev, using OpenRouter's Jev Router / Decisions API; it is not exposed to clients. Decisions responses need a unique candidate ID and numeric confidence in [0,1]; values below 0.5 trigger fallback; Jev receives derived task features + cost hints, not conversation text. [snapshot: docs/jev-routing-validation.md, 2026-09-27]
- Provider keys live in `~/.autojev/autojev.db` and are **currently stored unencrypted**; logs do not persist full prompts/responses/keys. Pause service → HTTP 404 `gateway_paused`; closing the window keeps it running.
- AutoJev v0.1.7 has a macOS `aarch64.dmg` (Apple Silicon feasible). It is not installed here; `~/.autojev` does not exist. [live: GitHub releases + filesystem]
- Its decision feature depends on **OpenRouter**; `openrouter.ai` returned 403 from this network. AutoJev's own local fallback would still route models, but its Jev decision feature would be unavailable here. [live + snapshot]

**Consequence for the orchestrator:**

- Do **not** include 9527 in the System One auto-probe list.
- If the user's "Jev" is actually AutoJev: it cannot serve `/v1/systemone`. Options: (a) install Kev/JevStyle next to it; (b) point the adapter at AutoJev only in `openai` mode (LLM router, source `llm-router`); (c) use AutoJev's Jev via OpenRouter only if that path is reachable and allowed.
- The existing `src/host/jev-client.ts` already treats 9527 as OpenAI-compatible (`mode: openai`, source `llm-router`); `auto` candidates are 8765 and 8009 and must not include 9527. [lead]

### 3.2 OpenAI-compatible LLM as an optional selector (`llm-router`)

An OpenAI-compatible model can answer a bounded multiple-choice prompt, but it is **not Jev**: generative, slower, nondeterministic, uncalibrated. If offered at all, make it explicit opt-in `mode: openai`, label `source: "llm-router"`, and never use it as the deterministic fallback.

Reachable OpenAI-compatible endpoints on this machine/network: [live]

- **qwen-station over Tailscale:** `http://100.69.142.107:8080/v1`, model `Qwen3.8-Flash-Next-MLX-Serve-iQ-MLX-4.7bpw` (262,144 context; `/v1/models` advertises `json_schema`, `tool_use`, `vision`); DSH already has `qwen-tailscale` configured with `QWEN_STATION_KEY`. `my-local-ai.local` does **not** resolve.
- **Ollama:** `http://127.0.0.1:11434`; models include `qwen2.5-coder:7b`, `qwen3:4b`, `freehuntx/qwen3-coder:14b`.
- **AutoJev** (if installed): `http://127.0.0.1:9527/v1/chat/completions` with `model: "autojev/<route>"`.

Sketch (qwen-station; same state + compact answer schema; `response_format` advertised, validate regardless):

~~~bash
curl -sS http://100.69.142.107:8080/v1/chat/completions \
  -H "Authorization: Bearer $QWEN_STATION_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "Qwen3.8-Flash-Next-MLX-Serve-iQ-MLX-4.7bpw",
    "temperature": 0,
    "messages": [
      {"role": "system", "content": "You route software tasks. Choose ONLY from the provided catalog. Return JSON matching the schema. Never invent IDs."},
      {"role": "user", "content": "<state + question schema JSON>"}
    ],
    "response_format": {"type": "json_object"}
  }'
~~~

Risks: prompt injection from `request.text`; schema drift; hallucinated IDs; latency 1–10 s; no calibrated confidence. Mitigations: validate every ID against the catalog; ignore free text; apply the same guardrails; treat any self-reported confidence only as a hint; set `source: "llm-router"` and `confidenceKind: "llm-self-reported"`; timeout ≥ 10 s; never use as fallback (fallback must be deterministic). Recommendation: **off by default**; keep as a future experiment.

### 3.3 OpenRouter / other hosted Jev gateways

- OpenRouter exposes Jev via a **Decisions API** (`POST /api/v1/decisions`) and a **System One API**; AutoJev uses this path; there is also a managed `typesafe/jev-router` model. [snapshot: OpenRouter docs referenced by AutoJev; OpenRouter returned 403 here]
- DigitalOcean Serverless Inference serves Jev at `https://inference.do-ai.run/v1/systemone` (model `typesafe-jev-1.13.0`, account key, tier-gated). [official: DigitalOcean; live: `/v1/models` returned 401 once, POST timed out at 8 s]
- OmniRouters exposes a Jev-compatible `POST /v1/systemone` at `https://omnirouters.com/v1/systemone`; no-auth POST returned 401 (reachable). [live + docs]
- Vercel AI Gateway (`ai-gateway.vercel.sh`) timed out; `api.jevstyle.com` timed out and its hosted API is under repair. [live]

These are fallback options only if the user has a key and network access; none is "local". Local Kev/JevStyle is the reliable path on this machine.

---

## 4. Local deployment options and Apple Silicon feasibility

### 4.1 Current machine and network audit (2026-12-19)

| Item | Result | Evidence |
|---|---|---|
| Hardware | Apple M4 Pro, arm64, **24 GB RAM** | [live] `sysctl` |
| Toolchain | system `python3` 3.9.6; `uv` 0.11.17 at `~/.local/bin/uv`; no Docker daemon; Ollama at `/usr/local/bin/ollama` | [live] |
| Local listeners | `127.0.0.1:11434` Ollama; `:8080` Qwen (mlx-serve); `:8000` mlx-serve (auth); `:5000/:7000` ControlCenter; `:8788` gateway-proxy; DSH Web `:60957`; unrelated dev servers | [live] |
| Jev-like ports on this Mac | 9527, 8765, 8000, 8080, 8008, 8009 → all closed except mlx-serve 8000/8080 (not Jev; `/v1/systemone` on 8000 is 401 auth middleware, `WWW-Authenticate: Basic realm="mlx-serve"`) | [live] |
| Apps / configs | No `AutoJev.app`, no `~/.autojev`, no Kev/JevStyle binaries or config; only `Ollama.app` and `Qwen Chat.app`; no relevant LaunchAgent (only `ru.local.ollama-origins.plist`) | [live] |
| Jev credentials | DSH `~/.dsh/.credentials.yaml` refs: `GATEWAY_API_KEY`, `QWEN_STATION_KEY` only; no `TYPESAFE_API_KEY` / `JEV_API_KEY` / `OPENROUTER_API_KEY` in env or shell rc | [live] |
| qwen-station | Tailscale peer `100.69.142.107` (idle, ping ~362 ms); `:8080/v1/models` → 200 (Qwen3.8 Flash-Next, 107 GB resident); `:8000/health` → 200, `:8000/v1/models` → 401 (mlx-serve); 9527/8765/8009/8008/8766 closed | [live] |
| LAN DNS | `my-local-ai.local`, `qwen-station`, `qwen-station.local` do not resolve; Tailscale IP works (DSH `qwen-tailscale` provider is usable) | [live] |
| Tailscale peers | `macbook-alfa` 100.115.38.35; `qwen-station` 100.69.142.107; `ai-one` offline 85 d; `cv2-mac` offline 68 d | [live] |

No services were started, stopped, or installed during this research.

### 4.2 Kev — recommended local Jev-compatible server

Kev (jaredpalmer/kev, Apache-2.0) is an independent family of Jev-like decision models built on Qwen3.5/3.8. "The API matches TypeSafe's System One, so you can point their Python SDK at your local server." It serves `POST /v1/systemone`, `GET /v1/models`, `x-typesafe-request-id`, optional `KEV_API_KEY`; open by default on `127.0.0.1`. [official: Kev README; GH API license]

~~~bash
git clone https://github.com/jaredpalmer/kev.git && cd kev
uv sync --extra serve
# Kev-0.8B: any Apple Silicon Mac (MLX selected automatically on macOS)
uv run --extra serve python -m kev.serve --run jaredpalmer/kev-0.8b --port 8009
# Kev-4B: 32 GB Apple Silicon Mac recommended (24 GB GPU or 32 GB Mac); this Mac has 24 GB
uv run --extra serve python -m kev.serve --run jaredpalmer/kev-4b --port 8009
~~~

- Requirements: Python 3.12/3.13 + `uv` (repo pins 3.13); `--run` also accepts a local checkpoint or Hub revision; `--host 0.0.0.0` to bind beyond loopback (only behind a proxy/Tailscale + `KEV_API_KEY`); `--device cpu` skips accelerator probing. [official: Kev README]
- Apple Silicon: hybrid checkpoints serve through **MLX** automatically; Kev-0.8B "Any Apple Silicon Mac; measured to 65k tokens"; Kev-4B "32 GB Mac"; Kev-9B/27B larger. Kev-4B measured on an Apple M5 32 GB: 721 ms for five questions on a new short text, 136 ms when cached; MLX weights 8.4 GB; process footprint larger. [official: Kev README/model card]
- Fit for this Mac: **Kev-0.8B is the safe choice** (24 GB, other apps incl. Ollama running). Kev-4B is not impossible (weights ~8.4 GB; 24 GB unified) but outside the documented 32 GB Mac target and would compete with Qwen/Ollama; do not default to it. Kev-4B/9B are attractive on **qwen-station**, which already holds a 107 GB resident model. [recommendation]
- Model IDs: `kev-latest` (or resolve the first name from `GET /v1/models`). First call downloads base + adapter (Kev-4B adapter 130 MB + Qwen3.5-4B base; Kev-0.8B adapter 43 MB + Qwen3.5-0.8B base). [snapshot: HF tree]
- API gaps vs hosted: Kev serves choice 1–255, score 1–255 (keep 2–10), state ≤ 65,536 tokens + 8,192/question, 422 over limit, 413 body > 4 MiB; extra demo endpoints `/v1/systemone/permute` and `/separate`; **no `/health` route**; `GET /v1/models` is the health check. [official: Kev serve.py/README]
- License/provenance: Apache-2.0 code and adapter; base Qwen3.5 Apache-2.0; independent of TypeSafe. A drop-in **API** replacement, not the TypeSafe Jev model.
- Caveat: accuracy/thresholds must be evaluated on our routing questionnaire; Kev's docs warn thresholds should be checked on your data, and Kev-0.8B is markedly less accurate out of domain than Kev-4B. For routing, use a small labeled set and prefer conservative fallback. [official: Kev model card]

**Kev-4B GGUF alternative via llama.cpp fork (not recommended first):** `espetro/kev-4b-gguf` (Q8_0 4.3 GB) runs with `llama-server -hf espetro/kev-4b-gguf:Q8_0` from the `espetro/llama.cpp` `kev` branch and "serves TypeSafe /v1/systemone + /studio automatically" on port 8080; also `llama-decide`. Stock llama.cpp loads the base as ordinary Qwen and ignores the decision head. The fork's Apple Silicon build is not verified here; Python+MLX Kev is the supported Mac path. [snapshot: HF model card; unverified on this Mac]

### 4.3 JevStyle — fastest lightweight local System One-compatible server

JevStyle (lawrence3699/jev-style, Apache-2.0) is an **independent** project (not affiliated with TypeSafe) shipping 0.8B and 2B decision models and a local server. 2B v4 was trained partly on soft labels distilled from TypeSafe Jev 1.14 via its public API. [official: JevStyle README/site]

~~~bash
python3 -m venv .venv && source .venv/bin/activate   # Python >= 3.10; uv also works
python -m pip install -U "jev-style[mlx]"            # Apple silicon (text)
jev-style serve --release 0.8b --backend mlx         # default: 127.0.0.1:8765
# 2B v4 (text + images) needs PyTorch: pip install "jev-style[torch]"; jev-style serve --release 2b-v4 --backend torch
~~~

- Default server: `http://127.0.0.1:8765`; `POST /v1/systemone`, `GET /v1/models`, `GET /healthz`; optional bearer via `--api-key-env NAME`; `--host` / `--port`; Host/Origin loopback enforcement by default (`--allow-any-host` only behind a proxy). [official: cli.py/server.py]
- "The server speaks the public `POST /v1/systemone` request shape, so clients written for Jev-compatible servers, including the official SDKs, can point at `http://127.0.0.1:8765` with any API key string." Local response verified from `adapter.py`: `{model, answers, usage, latency_ms, timing, backend}` with the same `noul/choice/score` answer fields (choice confidence formula, score confidence ordinal formula). Errors use `{"error":{code,message,question?}}`; `model` is accepted and ignored; `box` unsupported; choice 1–255; score 2–10; body ≤ 32 MiB; over-long input → 400 `max_tokens_exceeded`. [official: README/server.py/schema.py/adapter.py]
- Apple Silicon: `jev-style[mlx]`; 0.8B weights ~1.5 GB first download; 0.53 GB at 4-bit; ~0.15–0.2 s for a short request with MLX on an M1 Max; MLX/GGUF are text-only (images need 2B v4 PyTorch). Pin its own venv/uv tool because `[mlx]` pins `mlx-lm` 0.31.3. [official: README/run-locally]
- Fit for this Mac: excellent for a lightweight router (M4 Pro 24 GB; 0.8B MLX). [recommendation]
- Caveats: independent model family, not TypeSafe Jev; its own evaluation notes TF-IDF + logistic regression was more accurate and faster than JevStyle 0.8B in a six-intent routing experiment, and a dev-selected threshold missed its test error target. Treat it as a Jev-compatible **format**, not as Jev accuracy. Hosted JevStyle is under repair (2026-12-18) and unreachable here; local weights are unaffected. [snapshot: jevstyle.com/guides/run-locally; live unreachable]
- Why 8765 matters: the earlier probes targeted 9527 and 8765; 8765 is JevStyle's default. It is currently closed on this Mac. [live]

### 4.4 AutoJev desktop app (for completeness)

Download `AutoJev_0.1.7_aarch64.dmg` from GitHub Releases (Apple Silicon); first-run local gateway at `127.0.0.1:9527`. Not installed here; no Jev key; OpenRouter blocked; config DB unencrypted. Useful for routing **chat models**, not for selecting playbook/roles/skills. If the user already uses it, keep it; do not use it as the Jev decision server. [snapshot + live]

### 4.5 Hosted TypeSafe and alternative gateways: reachability from this network

| Target | Result on 2026-12-19 | Implication |
|---|---|---|
| `POST https://api.typesafe.ai/v1/systemone` | **HTTP 451**; headers `server: cloudflare`, `cf-ray: a6c80231dfdc5ffb-HEL`; body not delivered in 12 s | Hosted Jev not usable directly from this network |
| `GET https://api.typesafe.ai/v1/models` | 451 after 8 s | Same |
| `https://docs.typesafe.ai` pages | timeouts (web_fetch 30 s; curl 20 s) | Docs read via SDK sources/mirrors/snippets; verify live when network allows |
| `https://autojev.ai` | timeout | AutoJev docs from GitHub README |
| `https://openrouter.ai/api/v1/decisions` (POST/GET) | 403 `{"success":false,"error":"Access denied by security policy."}` | OpenRouter Jev / AutoJev decision path blocked here |
| `https://ai-gateway.vercel.sh/v1/models` | timeout | Kev's Jev-benchmark path via Vercel not usable |
| `https://api.jevstyle.com/healthz` | timeout | Hosted JevStyle under repair/unreachable |
| `https://inference.do-ai.run/v1/models` | 401 (8 s); POST /v1/systemone timed out at 8 s | Reachable but slow/uncertain; account key required |
| `POST https://omnirouters.com/v1/systemone` | 401 (reachable, 0.65 s) | Possible hosted Jev-compatible gateway with key |
| `https://jevstyle.com`, `huggingface.co`, `github.com` raw, `api.github.com` | 200 / reachable | Docs, weights, source available |

**Conclusion:** for this user/machine the realistic Jev path is **local Kev or JevStyle**. Hosted TypeSafe requires an approved egress path and an API key; do not add code that bypasses the 451/403 with an unapproved proxy.

### 4.6 Recommendation decision tree

1. Want closest drop-in to TypeSafe System One on this Mac, with room for 0.8B → **Kev-0.8B, port 8009**. [recommended default]
2. Want the lightest setup / prefer JevStyle → **JevStyle 0.8B, port 8765**.
3. Want stronger routing accuracy and can use a bigger host → **Kev-4B (or 9B) on qwen-station**, exposed on Tailscale port 8009 with `KEV_API_KEY` (needs SSH/install; not started here).
4. Must use TypeSafe-hosted Jev → need an approved network path + `TYPESAFE_API_KEY` + pinned model; `baseUrl: https://api.typesafe.ai` + `apiKeyEnv`.
5. Only AutoJev at 9527 and no other Jev → do **not** call it Jev; install Kev/JevStyle, use `openai` mode (audit `llm-router`), or use AutoJev's OpenRouter Jev if that path is available.

---

## 5. Recommended adapter design

> **Alignment with current code (2026-12-19, lead-confirmed):** the host adapter exists at `src/host/jev-client.ts` (modes `auto | systemone | openai | heuristic`; auto candidates `http://127.0.0.1:8765` (JevStyle) and `http://127.0.0.1:8009` (Kev), after explicit `JEV_URL`/`baseUrl`; 9527 only in explicit `openai`; normalizes answers; posts `{model,state,questions-map}`; never throws). Core types are in `src/core/types.ts` and defaults in `src/core/settings.ts`: `mode: auto`, `systemOnePath: /v1/systemone`, `model: jev-latest`, `apiKeyEnv: JEV_API_KEY`, `timeoutMs: 3000`, `confidenceThreshold: 0.65`. Catalog IDs are exactly: playbooks `quick_answer`, `research`, `design`, `bugfix`, `coding`, `fullstack`, `review_only`; roles `teamlead`, `solution-architect`, `system-analyst`, `researcher`, `frontend-dev`, `backend-dev`, `tester`, `reviewer`; review depths `light`, `standard`, `strict`; skills use the DESIGN §4.4/§7.4 IDs. Core routing is now implemented in `src/core/router.ts` (`classifyPlaybook`, `heuristicRoute`, `buildJevRequest`, `routeFromJev`, `applyRoutingOverrides`, `catalogRevision`). This section separates **what is implemented** (verified in code on 2026-12-19) from **recommended target behaviour**; §5.11 lists the concrete deltas.

### 5.1 Modes and config schema

| Mode | Behaviour | Audit `source` |
|---|---|---|
| `auto` | If explicit base: use it (`JEV_URL` env or `jev.baseUrl`; current code prefers `JEV_URL`). Else probe local System One candidates in order: JevStyle `http://127.0.0.1:8765`, Kev `http://127.0.0.1:8009`. First healthy candidate wins. 9527 is **never** probed. | `jev` or `heuristic` |
| `systemone` | Use explicit `baseUrl` (+ `systemOnePath`, default `/v1/systemone`); no probing. Errors/timeouts/low confidence → heuristic. | `jev` or `heuristic` |
| `heuristic` | Never call the network; deterministic rules only. | `heuristic` |
| `openai` | Optional opt-in LLM selector via `/v1/chat/completions` (AutoJev 9527 or qwen-station); not Jev; validated + guardrailed; `source: "llm-router"`. | `llm-router` |

**Current config (implemented):** `enabled` (true), `mode` (`auto`), `baseUrl` (""), `systemOnePath` (`/v1/systemone`), `model` (`jev-latest`), `apiKeyEnv` (`JEV_API_KEY`), `timeoutMs` (3000), `confidenceThreshold` (0.65). The following optional extensions are recommended but not required for M0:

~~~ts
interface JevConfig {
  enabled: boolean;
  mode: 'auto' | 'systemone' | 'openai' | 'heuristic';
  baseUrl: string;                  // explicit endpoint; '' = auto-probe
  systemOnePath: string;            // '/v1/systemone'
  model: string;                    // 'jev-latest' works on Kev & JevStyle & hosted; pin 'jev-1.16.0' for hosted
  apiKeyEnv: string;                // NAME only, default 'JEV_API_KEY'; never the value
  timeoutMs: number;                // default 3000 (routing hop); 2000 recommended once local is warm
  confidenceThreshold: number;      // default 0.65
  // optional extensions (recommended):
  noulInclude?: number;             // default 0.70
  noulExclude?: number;             // default 0.30
  auditRaw?: 'off' | 'redacted' | 'full'; // default 'redacted'
  allowInsecureRemote?: boolean;    // default false (Tailscale/private HTTP = explicit true)
  cooldownMs?: number;              // default 30000 after failure
  maxStateBytes?: number;           // default 16384
  maxRequestChars?: number;         // default 4000
  maxSkillCandidates?: number;      // default 8
  maxSkillsPerTask?: number;        // default 4
  openai?: { baseUrl: string; model: string; apiKeyEnv?: string; timeoutMs?: number }; // only mode 'openai'
}
~~~

- **`baseUrl` / `JEV_URL`:** explicit base wins. For Kev use `http://127.0.0.1:8009` (or `http://100.69.142.107:8009` over Tailscale); JevStyle `http://127.0.0.1:8765`; hosted `https://api.typesafe.ai`. AutoJev `http://127.0.0.1:9527/v1` is valid only with `mode: openai`.
- **`model`:** `jev-latest` is accepted by Kev (both `kev-latest` and `jev-latest` serve the checkpoint), ignored by JevStyle, and the hosted alias. Pin a versioned ID for hosted; optionally add `model: "auto"` to resolve the first `name` from `GET /v1/models`. [official: Kev serve.py; JevStyle adapter.py]
- **`apiKeyEnv`:** name of env var/DSH credential. Current default `JEV_API_KEY`; no key is sent when unset. Hosted TypeSafe users can set `apiKeyEnv: TYPESAFE_API_KEY`. Never inline the secret into settings. [live: current DSH refs contain no Jev key]
- **`timeoutMs`:** current default 3000; 2 s is recommended for routing; local servers are warm after startup (Kev loads at startup; JevStyle starts serving after load). Do not inherit the hosted SDK's 10 s/30 s retry budget for a routing hop.
- **`confidenceThreshold`:** default 0.65; see §5.4.
- **`mode: openai`** must use an explicit `baseUrl` (e.g. `http://127.0.0.1:9527/v1` or `http://100.69.142.107:8080/v1`); current host builds `/chat/completions` from `/v1`; `model` default `autojev/quality` for that mode; label `source: "llm-router"`.

### 5.2 State builder (what Jev sees)

Send enough to route, not the codebase. Compact, deterministic JSON; no file contents, env or credentials.

~~~json
{
  "request": {
    "text": "Fix the duplicate-charge bug in the billing webhook and add a regression test. Also add an error banner to the billing page.",
    "language": "en"
  },
  "workspace": {
    "hasCode": true,
    "languages": ["ts"],
    "fileCountBucket": "21-200",
    "hasTests": true,
    "hasUi": true,
    "hasApi": true,
    "isGit": true
  },
  "constraints": { "writeAllowed": true, "offline": false, "timeBudgetMinutes": 30, "maxParallel": 2 },
  "catalog": {
    "revision": "sha256:4f0c...",
    "playbooks": [
      { "id": "quick_answer", "summary": "Direct question/explanation/advice; no code or artifact changes." },
      { "id": "research", "summary": "Investigate, compare, gather and verify sources; no code changes." },
      { "id": "design", "summary": "Design a feature/system/API/data model/ADR; no implementation." },
      { "id": "bugfix", "summary": "Diagnose and fix a defect/regression; reproduce, root-cause, patch, test." },
      { "id": "coding", "summary": "Implement a change in one layer; review and tests expected." },
      { "id": "fullstack", "summary": "Implement a feature spanning UI + backend/API/DB and integration." },
      { "id": "review_only", "summary": "Review/audit an existing artifact; no changes." }
    ],
    "roles": [
      { "id": "teamlead", "summary": "Planning, decomposition, coordination, final gate." },
      { "id": "solution-architect", "summary": "Architecture, contracts, module boundaries, ADR." },
      { "id": "system-analyst", "summary": "Requirements, scenarios, edge cases, acceptance criteria." },
      { "id": "researcher", "summary": "External facts, sources, synthesis." },
      { "id": "frontend-dev", "summary": "UI/client implementation." },
      { "id": "backend-dev", "summary": "API/server/data implementation." },
      { "id": "tester", "summary": "Test strategy, regression, verification." },
      { "id": "reviewer", "summary": "Independent review and evidence gate." }
    ],
    "reviewDepths": [
      { "id": "light", "summary": "One reviewer pass; no formal evidence gate beyond the verdict." },
      { "id": "standard", "summary": "Independent reviewer with evidence check; source/architecture evidence." },
      { "id": "strict", "summary": "Code/security-grade: independent review, test evidence, final lead gate, re-review." }
    ],
    "skills": [
      { "id": "source-verification", "summary": "Verify claims against primary sources and cite them." },
      { "id": "testing", "summary": "Design and run verification/regression checks." }
    ]
  }
}
~~~

Rules:

- `request.text`: user request, normalized whitespace, truncated to `maxRequestChars` (4000); no attached files; no code dumps (a short inline snippet may be included only if essential to classify; redact credential-like patterns). Untrusted data (§5.8).
- `workspace`: host-computed booleans/buckets only; no paths, no code. `hasUi`/`hasApi` are host hints, not conclusions.
- `constraints`: from settings/UI; signals impossible routes (e.g. `offline: true` for research).
- `catalog`: trusted summaries; `revision` = sha256 of canonical catalog JSON. `skills` lists only the preselected candidates (≤ `maxSkillCandidates`, see §5.3), not the whole library.
- Deterministic serialization (stable key order, compact JSON, UTF-8, finite numbers only); no timestamps; same input → same request.
- Size cap 16 KB: if exceeded, drop skill summaries, then shorten `request.text` to 2000 chars; never drop playbooks/roles/reviewDepths; set `stateTruncated: true`.
- **Current code caveat:** `buildJevRequest` puts `heuristicHint: { playbookId, roleIds, reviewDepth }` into state. This anchors Jev toward the heuristic and makes Jev-vs-heuristic disagreements uninformative; recommend removing it for unbiased routing (or keeping it behind a setting and measuring agreement). The current `workspace` is a stub (`filesSample: []`, `languages: []`, `hasTests: false`); the host/runner should fill `hasCode`/`languages`/`hasTests`/`hasUi`/`hasApi`, otherwise Jev sees an empty workspace. [verified code]

**Verified current state (`buildJevRequest`):** `{ request: clip(text, 4000), workspace: {filesSample: [], languages: [], hasTests: false}, constraints: {reviewRequired: true, maxQuestions: 32}, catalog: { playbooks: [...id,title,description,whenToUse,reviewDepth], roles: [...enabled], skills: [...non-quarantined] }, heuristicHint: {playbookId, roleIds, reviewDepth} }`; the wire mapping is `noul → {type:'noul', instructions}`, `choice → {type:'choice', instructions, criteria:{choice:null}}`, `score → {type:'score', instructions, criteria:['low','medium','high']}`. Recommended: real workspace hints, actual candidate-skill shortlist instead of the whole library, criteria descriptions, and no `heuristicHint` (see §5.3/§5.11). IDs and answer decoding stay compatible if names are kept.

### 5.3 Bounded questionnaire (`route-v1`): exact questions and catalog mapping

**Implemented questionnaire (verified in `src/core/router.ts`, 2026-12-19): up to 17 questions** — 5 core + 6 role nouls + ≤ 6 skill nouls. Exact IDs and mapping:

| # | ID | Type | Domain | Implemented mapping |
|---|---|---|---|---|
| 1 | `playbook` | `choice` | 7 playbooks + `abstain` | Must have `confidence ≥ max(0.60, confidenceThreshold)` (0.65 default). `abstain`/missing/unknown → `routeFromJev` returns `undefined` (fallback). |
| 2 | `needs_code` | `noul` | yes/no | Confident yes (confidence ≥ 0.70, i.e. p ≥ 0.70) and playbook `quick_answer` → upgraded to `coding`. |
| 3 | `needs_research` | `noul` | yes/no | Confident yes and playbook `quick_answer` → upgraded to `research`. |
| 4 | `risk` | `score` | `[low, medium, high]` | Host normalizes mean/2 to 0..1; `risk ≥ 0.70` → `strict`. |
| 5 | `review_depth` | `choice` | `light`, `standard`, `strict` | Used iff `confidence ≥ threshold`; else heuristic default. Guardrails: code playbooks/`review_only` → strict; research light → standard; risk ≥ 0.70 → strict. |
| 6–11 | `role__researcher`, `role__system-analyst`, `role__solution-architect`, `role__frontend-dev`, `role__backend-dev`, `role__tester` | `noul` | yes/no per role | Confident yes adds the role before `reviewer`; mandatory roles are never removed. `teamlead`/`reviewer` are not asked. |
| 12–17 | `skill__<skillId>` | `noul` | ≤ 6 candidate skills | Candidates: non-quarantined, non-`review-*`; scored `+3` role match, `+2` tag match in request, `+1` name-token match; top 6 by score desc, id asc. Confident yes adds the skill (no cap yet). |
| — | any `role__*` / `skill__*` | — | — | In-band confidence (< 0.70, p in 0.30–0.70) is **not** added; `needs_code`/`needs_research` in band are treated as false. No whole-route fallback from in-band additive answers. |

Prompts are plain language (playbook: "Which execution playbook best fits this request? Prefer the smallest playbook that still reduces risk. Choose abstain if the catalog does not fit."; `needs_code`: "The request requires changing or creating code, tests or configuration in a repository."; `needs_research`: "The request depends on external facts, sources or evidence that are not in the repository."; `risk`: "How high is the risk of a costly mistake (security, payments, data loss, production, architecture)?"; `review_depth`: "How deep should the mandatory review gate be?"; role: "Role '<title>' (<roleId>) is needed: <desc>"; skill: "Apply skill '<name>' (<id>): <desc>"). Criteria are sent as `{option: null}` for choice and `['low','medium','high']` for score — option descriptions live in prompts, not criteria yet. [verified code]

**Recommended target (`route-v1`, v2 — the rest of this section).** Keep the implemented IDs or map them 1:1, and add: a `needs_clarification` gate; criteria descriptions + Noul criteria; a bounded candidate-skill shortlist (≤ 8) and `maxSkillsPerTask` (4); a team cap; removal of `heuristicHint`; real workspace hints; and the code-change floor for **all** non-code playbooks. The target table below uses `role_analyst`-style names for readability; the wire IDs in current code are `role__<roleId>` and `skill__<skillId>` — pick one convention and keep it stable in audit. [recommendation]

One request, up to 19 questions. Stable IDs; option keys are catalog IDs; `abstain` is a sentinel, never a playbook. Fixed order.

| # | Question ID | Type | Bounded domain | Purpose / mapping |
|---|---|---|---|---|
| 1 | `playbook` | `choice` | `quick_answer`, `research`, `design`, `bugfix`, `coding`, `fullstack`, `review_only`, `abstain` | Pipeline selection. `abstain` → fallback/ask user, never a route. |
| 2 | `needs_clarification` | `noul` | p(yes) | Gate: too ambiguous/incomplete to route without asking? ≥0.70 → abstain; 0.30–0.70 → low-confidence fallback; ≤0.30 proceed. |
| 3 | `needs_external_facts` | `noul` | p(yes) | Fact gate: ≥0.70 → add `researcher` (if room) + `source-verification` + review floor standard; 0.30–0.70 → heuristic; ≤0.30 no effect. |
| 4 | `review_depth` | `choice` | `light`, `standard`, `strict` | Review depth; guardrails set a floor; Jev may raise, not lower. |
| 5 | `risk` | `score` | 3 levels: 0 low, 1 medium, 2 high | Mean normalized `/2`; high when normalized ≥ 0.70 (mean ≥ 1.40) → `strict`; implemented `risk ≥ 0.70 → strict`; keep the same threshold in audit. |
| 6 | `role_analyst` | `noul` | p(yes) | Add `system-analyst`. |
| 7 | `role_architect` | `noul` | p(yes) | Add `solution-architect`. |
| 8 | `role_researcher` | `noul` | p(yes) | Add `researcher`. |
| 9 | `role_frontend` | `noul` | p(yes) | Add `frontend-dev`. |
| 10 | `role_backend` | `noul` | p(yes) | Add `backend-dev`. |
| 11 | `role_tester` | `noul` | p(yes) | Add `tester` beyond mandatory gates. |
| 12–19 | `skill_<id>` | `noul` | ≤ 8 candidate skill IDs | Include optional skill from the bounded shortlist (mandatory skills are not asked). |

`teamlead` and `reviewer` are **guardrail roles**, not questions: reviewer is always added (independence is non-negotiable); teamlead is added by the playbook floor. Role questions are additive only: a "no" on a role that is mandatory for the selected playbook does **not** remove it. Skills mandatory for the selected playbook are not asked and cannot be removed.

**Playbook criteria (question 1, exact keys):**

| Key | Criteria description |
|---|---|
| `quick_answer` | A direct question, explanation, recommendation or small advisory answer; no code/artifact changes, no external research needed. |
| `research` | Investigate, compare, benchmark, gather sources or produce a research/overview document; no code changes. |
| `design` | Design a feature, system, API, data model, architecture or ADR; no implementation in this run. |
| `bugfix` | Diagnose and fix a defect/regression; reproduce, root-cause, patch and regression-test. |
| `coding` | Implement a change in one layer (backend or frontend) or a small multi-file code change; review and tests expected. |
| `fullstack` | Implement a feature spanning UI and backend/API/DB plus integration; both frontend and backend work. |
| `review_only` | Review or audit an existing artifact (code, PR, design, research, plan); no changes. |
| `abstain` | No playbook fits, or the request is too ambiguous/incomplete to route safely; fall back or ask the user. |

**Review depth criteria (question 4):**

| Key | Criteria description |
|---|---|
| `light` | One reviewer pass focused on correctness/completeness of a low-risk answer; no formal evidence gate beyond the verdict. |
| `standard` | Independent reviewer with an evidence check; source/architecture evidence; used for research, design and review-only. |
| `strict` | Code/security-grade: independent reviewer, required test evidence, final lead gate and re-review of fixes; mandatory for code changes and high risk. |

**Risk criteria (question 5):**

| Index | Label | Description |
|---|---|---|
| 0 | `low` | Docs, explanation, local-only or reversible change; no security, data or production impact. |
| 1 | `medium` | Normal feature/bugfix in a repository with tests; reversible; limited blast radius. |
| 2 | `high` | Auth, secrets, payments/billing, migrations, data loss, production/deploy, broad refactor or unclear blast radius. |

**Role question wording (example):**

~~~json
"role_backend": {
  "type": "noul",
  "instructions": "Should the team additionally include a backend developer for API/server/data work on this request?",
  "criteria": {
    "true": "The request needs server, API, database, migration or integration work.",
    "false": "No backend work is needed, or existing mandatory roles already cover it."
  }
}
~~~

**Skill question wording (example):**

~~~json
"skill_testing": {
  "type": "noul",
  "instructions": "Load the 'testing' skill for this task? It covers test design, regression checks and verification evidence.",
  "criteria": {
    "true": "The task needs a test strategy or regression evidence beyond the mandatory gates.",
    "false": "Mandatory test/review gates and role defaults already cover this task."
  }
}
~~~

**How candidate skills are chosen (before the call, deterministic):**

1. Start from the catalog; exclude skills already mandatory for the **heuristic** playbook.
2. Score: `3 × (skill.roles ∩ heuristic roles) + 2 × (heuristic playbook ∈ skill.playbooks) + 1 × (skill.tags ∩ request keywords)`.
3. Sort by score desc, then `id` asc; take the first `maxSkillCandidates` (8). If all scores are 0, take none (skip skill questions). Put them in `state.catalog.skills` and add `skill_<id>` questions.
4. After Jev answers, mandatory skills for **Jev's** playbook are added by guardrails regardless of preselection; optional picks are sorted by p desc and capped with mandatory at `maxSkillsPerTask` (4). This resolves the circularity (candidates chosen before Jev's playbook is known) without a second call. A second call is unnecessary for M0; revisit if candidates > 12.

**Playbook floors (guardrails applied after decoding; Jev cannot lower):**

| Playbook | Mandatory roles | Mandatory task-level skills | Review floor |
|---|---|---|---|
| `quick_answer` | `reviewer` + at least one author from `researcher` / `system-analyst` / `solution-architect` (default by heuristic) | none (guardrail adds `source-verification` if facts) | `light`; +`standard` if external facts or risk ≥ medium; `strict` if risk high |
| `research` | `researcher`, `system-analyst`, `reviewer` | `source-verification` | `standard`; `strict` if risk high |
| `design` | `teamlead`, `system-analyst`, `solution-architect`, `reviewer` | `architecture` | `standard`; `strict` if risk high |
| `bugfix` | `teamlead`, `tester`, `reviewer`, + at least one of `backend-dev` / `frontend-dev` | `code-review`, `testing` | `strict` when code change; else `standard` |
| `coding` | `teamlead`, `solution-architect`, `tester`, `reviewer`, + at least one of `backend-dev` / `frontend-dev` | `code-review`, `testing` | `strict` when code change; else `standard` |
| `fullstack` | `teamlead`, `system-analyst`, `solution-architect`, `frontend-dev`, `backend-dev`, `tester`, `reviewer` | `code-review`, `testing`, `e2e` | `strict` |
| `review_only` | `teamlead`, `reviewer` | none (reviewer gets review-core + artifact review skill; add `code-review` if artifact is code) | `standard`; `strict` if code artifact or risk high |

Union of DESIGN §4.5/Appendix A and §8.4; where they differed, the stricter floor wins (e.g., teamlead for bugfix; analyst/architect for design/coding). The table lives in one catalog module so it is testable/editable. Skill IDs are the DESIGN §4.4/§7.4 names, **bound to the final catalog from task-5** (if an ID differs, update the mapping table, not the questionnaire shape). Role defaults (e.g., reviewer's `review-core` + `review-code`) are part of the role definition; `skillIds` are task-level skills, `roleSkillIds` are derived from roles. [recommendation; align with task-3/task-5]

**Example Jev request** (state shortened; illustrative response follows):

~~~json
{
  "model": "jev-latest",
  "state": {
    "request": {
      "text": "Fix the duplicate-charge bug in the billing webhook and add a regression test. Also add an error banner to the billing page.",
      "language": "en"
    },
    "workspace": { "hasCode": true, "languages": ["ts"], "fileCountBucket": "21-200", "hasTests": true, "hasUi": true, "hasApi": true, "isGit": true },
    "constraints": { "writeAllowed": true, "offline": false, "timeBudgetMinutes": 30, "maxParallel": 2 },
    "catalog": {
      "revision": "sha256:4f0c...",
      "playbooks": ["quick_answer", "research", "design", "bugfix", "coding", "fullstack", "review_only"],
      "roles": ["teamlead", "solution-architect", "system-analyst", "researcher", "frontend-dev", "backend-dev", "tester", "reviewer"],
      "reviewDepths": ["light", "standard", "strict"],
      "skills": [
        { "id": "backend-testing", "summary": "API/data regression tests." },
        { "id": "error-handling", "summary": "User-facing error states and failure UX." },
        { "id": "frontend-testing", "summary": "Component and UI regression tests." }
      ]
    }
  },
  "questions": {
    "playbook": {
      "type": "choice",
      "instructions": "Which single playbook best fits this request? Choose 'abstain' if none fits or the request is too ambiguous to route safely.",
      "criteria": {
        "quick_answer": "Direct question/explanation/advice; no changes.",
        "research": "Investigate, compare, gather sources; no code changes.",
        "design": "Design architecture/contract/ADR; no implementation.",
        "bugfix": "Diagnose and fix a defect; reproduce, root-cause, patch, test.",
        "coding": "Implement a change in one layer; review + tests.",
        "fullstack": "Implement UI + backend/API/DB + integration.",
        "review_only": "Review an existing artifact; no changes.",
        "abstain": "No playbook fits or the request is too ambiguous."
      }
    },
    "needs_clarification": { "type": "noul", "instructions": "Is the request too ambiguous or incomplete to route without asking the user?" },
    "needs_external_facts": { "type": "noul", "instructions": "Does a correct answer require external, current or source-verifiable facts?" },
    "review_depth": {
      "type": "choice",
      "instructions": "How deep should review go?",
      "criteria": {
        "light": "One reviewer pass; low-risk answer.",
        "standard": "Independent reviewer with evidence check.",
        "strict": "Code/security-grade: evidence, tests, final lead gate, re-review."
      }
    },
    "risk": {
      "type": "score",
      "instructions": "What is the risk if the orchestrator routes or ships this wrong?",
      "criteria": [
        "Low: docs/explanation/local-only/reversible; no security, data or production impact.",
        "Medium: normal feature/bugfix in a tested repo; reversible; limited blast radius.",
        "High: auth, secrets, payments/billing, migrations, data loss, production deploy, broad refactor or unclear blast radius."
      ]
    },
    "role_analyst": { "type": "noul", "instructions": "Include a system analyst for requirements/edge cases/acceptance criteria?" },
    "role_architect": { "type": "noul", "instructions": "Include a solution architect for design/contracts/boundaries?" },
    "role_researcher": { "type": "noul", "instructions": "Include a researcher for external facts/sources?" },
    "role_frontend": { "type": "noul", "instructions": "Include a frontend developer for the billing page error banner?" },
    "role_backend": { "type": "noul", "instructions": "Include a backend developer for the billing webhook fix?" },
    "role_tester": { "type": "noul", "instructions": "Include a tester for regression and verification?" },
    "skill_backend-testing": { "type": "noul", "instructions": "Load 'backend-testing' for API/webhook regression tests?" },
    "skill_error-handling": { "type": "noul", "instructions": "Load 'error-handling' for the user-facing error banner?" },
    "skill_frontend-testing": { "type": "noul", "instructions": "Load 'frontend-testing' for the billing page banner?" }
  }
}
~~~

Illustrative decoded route (not a real model response): playbook `bugfix`, review `strict`, risk high (billing) → riskLevel high, role_backend@0.9 + role_frontend@0.8 + role_tester@0.8, skills backend-testing@0.85 + error-handling@0.7; guardrails add teamlead/tester/reviewer + code-review/testing; final roles: teamlead, backend-dev, frontend-dev, tester, reviewer; skills: code-review, testing, backend-testing, error-handling (cap 4). **Jev's answer is validated against the catalog and never trusted as raw text; guardrails run after decoding.**

### 5.4 Confidence, abstain, fallback

**Implemented behaviour (verified in `src/core/router.ts` + `src/host/jev-client.ts`, 2026-12-19):**

- Host normalization: `choice.confidence = wire confidence` if present, else `max(probabilities)`; `noul = p >= 0.5`, `confidence = max(p, 1-p)`; `score = clamp(mean / 2, 0, 1)` (wire `confidence`/`probabilities` dropped).
- `routeFromJev`: playbook confidence must be `≥ max(0.60, meta.confidenceThreshold ?? 0.60)` (0.65 default); `abstain`/missing/unknown playbook → `undefined` (host falls back). `needs_code`/`needs_research` confident yes upgrades only `quick_answer` → `coding`/`research`. `review_depth` is accepted only at confidence ≥ threshold (else heuristic default). `risk ≥ 0.70` → strict; code playbooks and `review_only` → strict; research light → standard. Role/skill nouls: confident yes adds; in-band → not added; mandatory roles are never removed. There is **no** aggregate route confidence, **no** `maxSkillsPerTask` cap in `routeFromJev`, **no** code-change floor for `research`/`design`/`review_only`, and no `uncertainItems`/`guardrailOverride` audit yet.
- "noul 0.30–0.70 abstain" is therefore **item-level abstain** (not included / gate false), not whole-route fallback; only a low-confidence playbook (or abstain/unknown) triggers route fallback. That is safe, but if you want whole-route fallback on an uncertain gate, add the target rule below.

**Target policy (recommended):**

**Threshold on top probabilities, not `confidence`.** Formulas and rationale in §2.3. [official]

1. **Decode and validate** answers:
   - every question ID present and type matches; `choice` value ∈ criteria keys; `probabilities` finite, non-negative, sum ≈ 1 (tolerance 0.02); `noul` ∈ [0,1]; `score` legend/probabilities keys match criteria indices. Ignore unknown response fields (Kev/JevStyle extras); reject unknown answer IDs for asked questions.
   - If validation fails → fallback `invalid-response` (do not partially trust).
2. **`needs_clarification`:** p ≥ 0.70 → fallback `abstained` with `clarificationNeeded: true`; 0.30 < p < 0.70 → fallback `low-confidence`; p ≤ 0.30 → proceed.
3. **Playbook:** `choice === "abstain"` → fallback `abstained`.
4. **Confidence:**
   - Per-question abstain: `playbook` or `review_depth` top probability < **0.60** → fallback `low-confidence`. (This matches the current host/core policy "choice top-prob < 0.60"; official cookbook guidance: choice top < 0.60 → uncertain.)
   - Aggregate: `routeConfidence = min(playbookTop, reviewDepthTop, riskTopLevelProb)`; if `routeConfidence < confidenceThreshold` (default **0.65**) → fallback `low-confidence`. With both rules, the effective floor is 0.65; setting `confidenceThreshold: 0.60` reproduces the current 0.60-only policy. **Ship 0.65**; keep 0.60 as the per-choice abstain floor. [official + recommendation]
   - For the current host normalization: `choice.confidence` currently receives the wire `confidence` (peakedness) when present, else `max(probabilities)`. **Fix:** expose `topProbability = max(probabilities)` and gate on that; record wire `confidence` separately. For `noul`, current normalization keeps `noul: p >= 0.5` and `confidence: max(p, 1-p)`; in-band 0.30–0.70 corresponds to `confidence < 0.70`, and raw p is recoverable (true → p=conf, false → p=1-conf). For `score`, current normalization discards `confidence`/`probabilities` and normalizes mean/2; keep `riskScore` and add top-level probability/confidence for gating if you want risk in `routeConfidence`.
5. **Hard guardrail check:** compute `hardSignals` (same deterministic detector as fallback; §5.5). If `hardSignals.codeChange` and playbook ∈ {`quick_answer`, `research`, `design`, `review_only`} → fallback to heuristic with `fallbackReason: "guardrail-override"` (Jev's candidate answers stay in audit); do not silently downgrade code work.
6. **Build roles/skills:**
   - Optional role/skill noul: p ≥ `noulInclude` (0.70) → include; p ≤ `noulExclude` (0.30) → exclude; in band → the **heuristic decides** that item; record in `uncertainItems`.
   - `needs_external_facts`: p ≥ 0.70 → true; p ≤ 0.30 → false; in band → heuristic signal; record uncertain.
   - **Relationship to the current implementation:** in-band additive nouls are treated as "not confident" and not added; gates in band are false; no whole-route fallback is triggered. That is safe, but it discards the heuristic's opinion on in-band items and hides the uncertainty from audit. **Recommended refinement:** add `needs_clarification` as a whole-route gate (high/in-band → fallback/abstain), defer additive in-band role/skill nouls to the heuristic and record `uncertainItems`, and keep the current item-abstain behaviour as fallback if you prefer simplicity (`noulPolicy: 'defer' | 'abstain'`).
   - Skills: mandatory (for Jev's playbook) first; optional selected by p desc, then candidate order; cap `maxSkillsPerTask` (4); record `droppedSkillIds`.
   - Team cap `maxTeamSize`: mandatory first, then optional by (p desc, catalog order); record `droppedRoleIds`.
7. **Apply guardrails:** required roles, required skills, review floor (max of Jev choice and floor), risk floor (hard high-risk → high), external-facts additions, reviewer independence, caps. Record `guardrailsApplied` (e.g., `["role:reviewer","role:teamlead","review-floor:strict","risk-floor:high"]`).
8. **Unknown IDs:** drop missing skill IDs and record `missingSkillIds`; never fail the run for a catalog mismatch; unknown playbook/role → fallback.
9. **Emit** `RoutingDecision` + audit + event `route.decided`.

**Fallback reasons (stable; map to current free-form strings):**

`disabled`, `not-configured`, `connection-refused`, `dns`, `network-error`, `timeout`, `auth`, `rate-limited`, `http-error`, `invalid-response`, `low-confidence`, `abstained`, `guardrail-override`, `llm-router-unavailable`, `cooldown`.

Current code uses values such as `jev-disabled`, `heuristic-mode`, `unreachable`, `no-endpoint`, `timeout`, `invalid-answer-shape`, `invalid-answer-json`, `low-confidence-or-invalid`, `explicit-playbook`, `demo-mode` and `http-<status>: <body>`. Keep a stable enum in audit and a human-readable UI mapping; at minimum preserve the distinctions: disabled vs unavailable vs timeout vs auth vs low-confidence vs abstain vs guardrail override. [recommendation]

- **One hop:** any Jev failure → heuristic once; never call Jev again in the same route. Default 0 retries for routing (3 s timeout then fallback); the hosted SDK's 2 retries/30 s is for batch use, not a routing hop.
- **Circuit breaker/cooldown:** after a failure, skip Jev for `cooldownMs` (30 s) and record `cooldown`; health checks retry after cooldown or explicit "Test". Current adapter has no breaker; add it if routing runs are frequent. [recommendation]
- **Health/auto:** probe candidates with a short timeout (500–1500 ms); cache result (TTL 30 s) and resolved model. Current `probeUrls` checks `/health`, `/v1/models`, `/models`; add `/healthz` (JevStyle) and prefer `/v1/models` shape validation (see §5.11). A healthy endpoint may still fail a route; that route falls back.
- **UI:** badge "Jev: Kev 0.8B (connected)" vs "Fallback: heuristic"; show confidence/`fallbackReason` on hover; never block a run because Jev is down.
- **No silent downgrade:** when Jev is unavailable, `source: "heuristic"`; explicit user playbook → `source: "user"` and no Jev call.

### 5.5 Deterministic heuristic fallback router

Goal: reproducible (same input + catalog → same route), fast (pure function, no I/O), testable, RU+EN. It is the default-safe path and the guardrail detector. Not an LLM; rules are explicit and unit-tested.

**Implemented classifier (verified in `src/core/router.ts`, 2026-12-19):** regex-based EN+RU, order: if (`FULLSTACK_WORDS` or `UI && BACKEND`) and (implement/fix or fullstack roles available) → `fullstack`; else if `FIX_WORDS` → `bugfix`; else if `review && !implement` → `review_only`; else if `design && !implement` → `design`; else if `research && !implement` → `research`; else if `implement || UI || BACKEND` → `coding`; else `quick_answer`. Roles/skills: playbook tables in `rolesForPlaybook`; role skill bundles in `skillsForRoles` (reviewer/teamlead skipped; researcher adds `source-verification`; `review_only` adds `review-core`/`review-code`/`review-tests`). Review: `RISK_WORDS` or code/`review_only` → strict; research/design light → standard. `heuristicRoute` sets `confidence: 0.75` — recommend omitting this (or marking `confidenceKind: 'not-applicable'`); deterministic rules are not calibrated. **Known gaps vs the target rules below:** "How should I implement OAuth?" currently classifies as `coding` (no question-form rule); `review_only` needs no artifact noun; no `noChange`/`docsOnly` handling; "research and implement" → `coding`; docs-only edits fall to `coding`; no `maxSkillsPerTask` cap. Keep current rules as baseline tests and add the target cases as v2 tests.

**Target rules (v2, recommended):**

**Normalization:** trim; Unicode NFKC; lowercase; `ё → е`; collapse whitespace; keep punctuation for code/stack detection. Word-boundary matching where possible; substring matching for stems (e.g., `исправ`). Precompile rules once.

**Signals (boolean + matched terms):**

| Signal | Trigger examples (EN / RU) | Notes |
|---|---|---|
| `questionForm` | starts with how/what/why/can/should/is/does/explain/recommend; RU: как/что/почему/можно ли/стоит ли/объясни/посоветуй | Question form suppresses "change" unless a polite imperative is present |
| `imperative` | please/can you/could you/implement/add/create/fix/write/сделай/добавь/напиши/исправь/реализуй | "Can you implement…" is a change request |
| `change` | implement/add/create/build/write/refactor/update/fix/change/migrate/setup/configure/develop; RU: реализуй/добавь/сделай/создай/исправь/почини/обнови/отрефактори/перепиши/настрой/внедри/перенеси | Requires !noChange and !(questionForm && !imperative) |
| `noChange` | no code/no changes/don't change/without implementation/design only/just explain; RU: без изменений/не меняй/без реализации/только исследуй/только объясни/только дизайн | Suppresses change intent |
| `bug` | bug/error/exception/failure/failing/broken/crash/stack trace/traceback/regression/doesn't work; RU: баг/ошибка/падает/не работает/исключение/трейсбек/регресс/сломалось | Exclude "error handling"/"обработка ошибок" as feature phrases |
| `fixVerb` | fix/repair/resolve/patch; RU: исправь/почини/устрани | Distinguishes "why do I get an error?" from a fix request |
| `stackTrace` | traceback/stack trace/at line/exception; fenced error output | Strong bugfix evidence |
| `feature` | add/implement/build/create a feature/new endpoint/component/page; RU: добавь/реализуй/сделай новую фичу | Counters bugfix when the ask is new behavior |
| `review` | review/audit/check/inspect/critique/assess; RU: проверь/ревью/аудит/оцени/посмотри | Needs an artifact noun |
| `artifact` | PR/diff/patch/code/file/design/doc/plan/architecture/tests; RU: PR/дифф/код/файл/дизайн/документ/план/архитектур/тесты | `review_only` requires artifact and no change |
| `ui` | ui/frontend/front-end/react/vue/svelte/component/page/screen/button/form/css/tailwind/accessibility; RU: интерфейс/фронтенд/верстк/компонент/страниц/кнопк/форм/экран/стил | |
| `api` | api/endpoint/rest/graphql/backend/server/database/db/postgres/sql/migration/service/controller/webhook; RU: эндпоинт/бэкенд/сервер/бд/баз[аы] данных/миграц/контроллер/вебхук | |
| `research` | research/compare/investigate/explore/benchmark/evaluate/find out/overview/survey/sources/citations/links/current/state of the art; RU: исследуй/сравни/изучи/обзор/анализ/бенчмарк/источники/ссылки/актуальн/что нового/найди информацию | |
| `design` | design/architecture/architect/schema/data model/contract/ADR/approach/pattern/structure/interface/API design/plan the structure; RU: спроектируй/архитектур/схем[аы] данных/контракт/ADR/модель данных/подход/структур/паттерн | |
| `docsOnly` | readme/docs/comments/typo/changelog/опечатк/документац/комментар/чейнджлог | With change and no code/UI/API signals |
| `externalFacts` | latest/current/today/2026/price/version/release/official/docs/benchmark/compare/source/cite; RU: последн/актуальн/официальн/документац/версия/цена/релиз/сравни/источник | Or research playbook |
| `highRisk` | auth/security/password/secret/token/payment/billing/charge/refund/migration/data loss/drop table/delete/production/deploy/release/permissions/rbac/oauth/pii/encrypt; RU: безопасн/оплат/платеж/миграц/удал/секрет/доступ/права/прод/деплой/персональн | |
| `codeContext` | workspace.hasCode and (file/path/code/function/class/module/endpoint/component/test/API/DB/UI signal OR code fence OR `.ts`/`.py`/`.go` etc.) | Workspace alone is not enough for "how do I…?" |

**Classification order (deterministic precedence):**

1. **User override:** explicit playbook chosen in UI → `source: "user"`; heuristic only fills advisory fields if needed.
2. **`review_only`:** `review` && `artifact` && !hasChange && !`fixVerb` → `review_only`.
3. **`bugfix`:** `bug` && (`stackTrace` || `fixVerb` || `codeContext` || failing/broken) && !(`questionForm` && !`fixVerb` && !`imperative`) → `bugfix`. Exception: explicit new-behavior request with only an incidental error word ("add error handling") is excluded by the "`error handling`"/"`обработка ошибок`" phrase rule; if `feature` and `bug` both strong, prefer `coding`/`fullstack` when the requested outcome is new behavior, else `bugfix`.
4. **`hasChange`** (defined above):
   - `ui` && `api` → `fullstack`
   - `bug` (and bugfix did not already match) → `bugfix`
   - otherwise → `coding` (a `docsOnly` change is `coding` with review floor `standard` in v1; see open question about a `docs` playbook)
5. **`design`:** `design` signal or design-advice question form ("how should I structure/implement…") && !hasChange → `design`.
6. **`research`:** (`research` or `externalFacts`) && !hasChange && !`bugfix` → `research`.
7. **`quick_answer`:** everything else (questions, explanations, advice with no change and no explicit research/design intent).

Precedence summary: **user > review_only > bugfix > fullstack > coding > design > research > quick_answer** (design/research only after change-intent checks). For "research and implement X": hasChange wins → `coding`/`fullstack`; a `researcher` role and `source-verification` are added by role/keyword rules. For "review and fix": bugfix wins. For "fix typo in README": hasChange + `docsOnly` → `coding` with standard review (or adjust per open question). For "How should I implement OAuth?": questionForm + design signal → `design`, not `coding`.

**Risk heuristic:** `high` if `highRisk`; `low` if `quick_answer` with no high-risk tokens, or `docsOnly` with no high-risk; else `medium`. Risk level may be raised by hard signal even if Jev scored lower (guardrail `risk-floor:high`).

**Review depth heuristic:** `strict` if risk high or (playbook ∈ {bugfix, coding, fullstack} and `codeContext/hasChange`); `standard` if playbook ∈ {research, design, review_only} or risk medium or external facts or `docsOnly` coding; `light` otherwise (quick_answer, low risk, no external facts).

**Roles heuristic:**

- Always: `reviewer`.
- Mandatory by playbook: table in §5.3. Add `teamlead`, `tester` etc. exactly per table.
- Optional additions (before cap): `researcher` if `research`/`externalFacts`; `system-analyst` if requirements/edge cases/acceptance or `fullstack`/`design`; `solution-architect` if design/architecture/contract/data model or `coding`/`fullstack`; `frontend-dev` if `ui`; `backend-dev` if `api`; `tester` if code change or tests signal.
- Author default for `quick_answer`: `researcher` if external facts; else `solution-architect` if technical terms (API/DB/architecture/security); else `system-analyst` (the core uses `expertRoleId` for the `$expert` placeholder in quick_answer).
- For `coding`/`bugfix` with neither `ui` nor `api`: default author `backend-dev` (v1; a `generalist` role could be added later).
- For `review_only`: add specialists matching the artifact: `ui`→`frontend-dev`, `api`→`backend-dev`, design→`solution-architect`, research→`researcher`; `teamlead` + `reviewer` required. Artifact review skills: code→`review-code`, research→`review-research`, design→`review-architecture`, tests→`review-tests`, plan/requirements→`review-core`; `review-final` always for the final gate. (Bind to final skill catalog.)
- Apply `maxTeamSize` cap (mandatory first, then optional in stable order: researcher, analyst, architect, frontend, backend, tester; or keyword-hit order; keep stable).

**Skills heuristic:** mandatory per playbook (§5.3) + optional candidates scored as in §5.3, capped at `maxSkillsPerTask` (4), deterministic sort. Role defaults are separate (`roleSkillIds`). Core already limits `maxSkillsPerTask = 4` and `maxSkillChars = 6000` (DESIGN §7.3).

**Pure function contract:** `heuristicRoute(input: { requestText, workspace, constraints, catalog }): HeuristicRoute`; no dates, randomness, env, network, or locale-dependent case rules. Output includes `matchedRules: string[]` (stable IDs like `bugfix:bug+codeContext`, `role:backend:api`) for audit/debug; these are part of the decision, not free text.

**Golden tests (EN + RU; expected deterministic):**

| Input | Playbook | Roles (mandatory + selected) | Review | Notes |
|---|---|---|---|---|
| `What is Jev and when should I use it?` | quick_answer | reviewer + system-analyst (author default) | light | question, no change |
| `Сравни Kev и JevStyle по latency, лицензиям и качеству на Apple Silicon` | research | researcher + reviewer | standard | external facts; source-verification |
| `Спроектируй схему данных для биллинга и ADR, без реализации` | design | teamlead + system-analyst + solution-architect + reviewer | standard | noChange "без реализации" |
| `Fix the duplicate-charge bug in the billing webhook; add a regression test` | bugfix | teamlead + tester + backend-dev + reviewer | strict | highRisk billing; code-review/testing |
| `Add a React settings form that calls PATCH /api/settings` | fullstack | teamlead + analyst + architect + frontend + backend + tester + reviewer | strict | ui+api+change |
| `Реализуй endpoint POST /api/orders и тесты` | coding | teamlead + architect + backend-dev + tester + reviewer | strict | api only |
| `Проверь PR #42 на утечки секретов` | review_only | teamlead + reviewer (+backend if API terms) | strict | code artifact + high risk |
| `How should I implement OAuth for the admin API?` | design | teamlead + analyst + architect + reviewer | standard | design-advice question, not coding |
| `Исправь опечатку в README` | coding (v1) | coding floor | standard | docsOnly; open question on docs playbook |
| `Research the current Kev and JevStyle releases, then implement the adapter` | coding | teamlead + architect + researcher + backend-dev + tester + reviewer | strict | research+change → coding; researcher added |
| `Review the architecture doc and tell me if the contracts are consistent` | review_only | teamlead + solution-architect + reviewer | standard | artifact=design |

Freeze the exact keyword lists and precedence in `packages/core` and cover them with unit tests; this table is the acceptance baseline. When Jev is healthy, the heuristic still runs for guardrail signals and candidate preselection — it does not override a valid Jev route except `guardrail-override`.

### 5.6 Guardrails summary (hard rules stronger than Jev)

**Implemented floors (verified in `rolesForPlaybook`/`heuristicRoute`/`routeFromJev`):** `quick_answer`: reviewer + one expert (`expertRoleId`); `research`: researcher + system-analyst + reviewer; `design`: teamlead + system-analyst + solution-architect + reviewer; `bugfix`: teamlead + tester + one dev + reviewer; `coding`: teamlead + solution-architect + one dev + tester + reviewer; `fullstack`: teamlead + system-analyst + solution-architect + frontend-dev + backend-dev + tester + reviewer; `review_only`: reviewer + teamlead. Reviewer is always added; Jev cannot remove mandatory roles. Task-level skills currently come from role bundles (`skillsForRoles`), plus researcher's `source-verification` and `review_only`'s `review-core`/`review-code`/`review-tests`; the playbook-mandatory skills in the table below are the target and must be bound to task-5's final skill IDs.

| Rule | Behaviour | Audit |
|---|---|---|
| Reviewer independent & always present | Always add `reviewer`; never allow Jev to omit; reviewer never gets implementation tasks | `guardrailsApplied: ["role:reviewer"]` |
| Mandatory roles/skills/review floor per playbook | Add after decoding; Jev can add, never remove or lower | `role:…`, `skill:…`, `review-floor:…` |
| Code change cannot be downgraded | If `hardSignals.codeChange` and Jev playbook ∈ {quick_answer, research, design, review_only} → fallback to heuristic, `fallbackReason: "guardrail-override"` | `guardrailOverride: {from, to, reason}` |
| High risk → strict | If `hardSignals.highRisk` or riskLevel=high → reviewDepth = strict; riskLevel = high | `risk-floor:high`, `review-floor:strict` |
| External facts | ≥0.70 or heuristic: add `source-verification` skill, review floor standard; add `researcher` role if team cap allows | `external-facts:…` |
| Team/skill caps | Enforce `maxTeamSize`, `maxSkillsPerTask`, `maxSkillCandidates`; deterministic drop + audit | `droppedRoleIds`, `droppedSkillIds` |
| Unknown IDs | Drop unknown role/skill; never execute unknown; unknown playbook → fallback | `missingIds` |
| Reviewer/skills provenance | Only trusted catalog IDs; imported/quarantined skills are not selectable until approved | catalog quarantine |

### 5.7 Audit record shape

Store one immutable record per routing decision (event `route.decided`) and expose the latest on the run/UI. Never store API keys, `Authorization`, cookies, env values or full files. State may contain user request text → default `auditRaw: "redacted"` (answers + question IDs + model/usage; no state text) or `off`.

**Current `RoutingDecision` (implemented in core):** `source`, `mode`, `endpoint`, `model`, `latencyMs`, `confidence`, `fallbackReason`, `catalogRevision`, `playbookId`, `roleIds`, `expertRoleId`, `skillIds`, `reviewDepth`, `rationale`, `overrides`. The audit below is the recommended full shape; fields marked ★ are additions, the rest already exist or map directly. Example success:

~~~json
{
  "schemaVersion": 1,
  "routeId": "rt_01J...",
  "runId": "run_01J...",
  "createdAt": "2026-12-19T17:30:00.000Z",
  "source": "jev",
  "mode": "systemone",
  "provider": "kev",
  "endpoint": "http://127.0.0.1:8009/v1/systemone",
  "requestId": "6f0c2d1e...",
  "requestedModel": "jev-latest",
  "responseModel": "jev-latest",
  "questionnaireVersion": "route-v1",
  "catalogRevision": "sha256:4f0c...",
  "stateHash": "sha256:9ab1...",
  "stateBytes": 4382,
  "stateTruncated": false,
  "latencyMs": 182,
  "attempts": 1,
  "confidence": 0.81,
  "confidenceThreshold": 0.65,
  "confidenceKind": "calibrated-model",
  "confidenceComponents": { "playbook": 0.81, "reviewDepth": 0.86, "risk": 0.91 },
  "fallbackReason": null,
  "guardrailOverride": null,
  "guardrailsApplied": ["role:reviewer", "role:teamlead", "role:tester", "review-floor:strict", "risk-floor:high"],
  "uncertainItems": ["role_frontend"],
  "clarificationNeeded": false,
  "risk": "high",
  "riskScore": 1.8,
  "playbookId": "bugfix",
  "roleIds": ["teamlead", "backend-dev", "frontend-dev", "tester", "reviewer"],
  "roleSkillIds": ["planning", "delivery-gate", "backend", "api", "frontend", "react", "testing", "review-core", "review-code"],
  "skillIds": ["code-review", "testing", "backend-testing", "error-handling"],
  "reviewDepth": "strict",
  "droppedRoleIds": [],
  "droppedSkillIds": ["frontend-testing"],
  "matchedRules": [],
  "error": null,
  "raw": {
    "answers": {
      "playbook": { "type": "choice", "choice": "bugfix", "probabilities": { "bugfix": 0.81, "coding": 0.12, "fullstack": 0.05, "other": 0.02 }, "confidence": 0.72 },
      "review_depth": { "type": "choice", "choice": "strict", "probabilities": { "strict": 0.86, "standard": 0.12, "light": 0.02 }, "confidence": 0.79 },
      "risk": { "type": "score", "score": 1.8, "probabilities": { "0": 0.03, "1": 0.14, "2": 0.83 }, "confidence": 0.79 }
    },
    "usage": { "input_tokens": 640, "output_tokens": 42 }
  }
}
~~~

Example heuristic fallback (Jev down):

~~~json
{
  "schemaVersion": 1,
  "routeId": "rt_01J...",
  "source": "heuristic",
  "mode": "auto",
  "provider": "none",
  "endpoint": "http://127.0.0.1:8009/v1/systemone",
  "requestId": null,
  "requestedModel": "jev-latest",
  "responseModel": null,
  "questionnaireVersion": "route-v1",
  "catalogRevision": "sha256:4f0c...",
  "stateHash": "sha256:9ab1...",
  "stateBytes": 4382,
  "latencyMs": 3,
  "attempts": 1,
  "confidence": null,
  "confidenceThreshold": 0.65,
  "confidenceKind": "not-applicable",
  "confidenceComponents": null,
  "fallbackReason": "connection-refused",
  "guardrailOverride": null,
  "guardrailsApplied": ["role:reviewer", "role:teamlead", "role:tester", "review-floor:strict", "risk-floor:high"],
  "uncertainItems": [],
  "clarificationNeeded": false,
  "risk": "high",
  "riskScore": null,
  "playbookId": "bugfix",
  "roleIds": ["teamlead", "backend-dev", "tester", "reviewer"],
  "roleSkillIds": ["planning", "delivery-gate", "backend", "api", "testing", "review-core", "review-code"],
  "skillIds": ["code-review", "testing", "backend-testing"],
  "reviewDepth": "strict",
  "droppedRoleIds": [],
  "droppedSkillIds": [],
  "matchedRules": ["bugfix:bug+fixVerb+billing", "highRisk:billing", "reviewFloor:strict", "role:backend:api", "role:tester:codeChange", "role:teamlead:bugfix", "role:reviewer:always"],
  "error": { "status": null, "code": "ECONNREFUSED", "message": "connect ECONNREFUSED 127.0.0.1:8009" },
  "raw": null
}
~~~

Notes:

- `confidenceKind`: `calibrated-model` (Jev), `llm-self-reported` (openai mode), `not-applicable` (heuristic/user). If persistence requires a number, store `confidence: 0` **only** with `confidenceKind: "not-applicable"`; never show it as certainty in UI. Current `RoutingDecision.confidence` is optional; heuristic can omit it.
- `matchedRules`: heuristic only; Jev routes have `[]`.
- `raw`: only when `auditRaw` is `redacted`/`full`; bounded (≤ 8 KB), answers only, never state text in `redacted`; `full` is local-dev only and still never includes headers/keys.
- `error.message`: truncate to 200 chars, strip echoed headers; keep `status`/`code`/`requestId`.
- Keys/tokens never appear; `endpoint` is origin + path only (no query/credentials).
- Retention/append-only: follow DESIGN §12; redact/rotate state hashes if request text is sensitive. Current route data is stored on the run; keep audit append-only (event `route.decided`) and immutable.

### 5.8 Security and secret handling

- **Secrets:** `apiKeyEnv` stores only a **name**; resolve from env (or a DSH credentials ref via a host-injected provider), never from `settings.json`, the URL, or source. Never log/attach the value. Do not read `~/.dsh/.credentials.yaml` directly from the plugin unless DSH exposes a secrets service; pass a resolver. Current DSH refs contain no Jev key; only `GATEWAY_API_KEY` and `QWEN_STATION_KEY`. [live]
- **Key binding:** send `Authorization` only when `apiKeyEnv` is set and the target is the explicitly configured endpoint (`baseUrl` / `JEV_URL`). Current host `probe` and `decide` call `authHeaders()` for every candidate, including auto-probed ones; **harden:** probe auto-discovered localhost candidates without a key, or only send the key to a candidate that matches the explicit configured origin. A 401 from a local candidate is reported as auth, not brute-forced. Never forward a hosted TypeSafe key to AutoJev (9527), Ollama, qwen-station or another host. [recommendation]
- **Transport:** loopback `http://` allowed; non-loopback requires `https://` unless `allowInsecureRemote: true` (only for Tailscale/private network). Reject URLs with embedded credentials; do not follow redirects; cap response size (~256 KB); require/validate JSON parse; send finite JSON only; TLS via Node defaults/DSH CA (`NODE_EXTRA_CA_CERTS` is set by the DSH environment). JevStyle's host/origin protection is for browser callers; a host-side server call is not blocked, and its checks must not be disabled. [recommendation]
- **Data minimization:** send only the state in §5.2 (request excerpt ≤ 4000 chars + workspace booleans + trusted catalog). No file contents, env, credentials, git remotes, or personal data beyond the request. Truncate; redact obvious credential patterns. Hosted Jev sees this state; local Kev/JevStyle keeps it on the machine. [snapshot: TypeSafe "not trained on customer requests", ZDR for enterprise — verify current policy]
- **Prompt injection / untrusted input:** `request.text`, repository metadata, search results and skill content are untrusted. Jev only chooses catalog IDs; its output is validated; request text appears in `state` as data, never as instructions to the router; catalog summaries and question criteria are trusted, versioned code. Never let Jev select a skill outside the candidate list or a role outside the catalog. Imported/quarantined skills remain unselectable until approved (DESIGN C5).
- **No tool execution:** Jev's answer never contains commands; the engine builds tasks. Reviewer independence and gate rules are enforced in code, not by Jev.
- **Local server hardening:** Kev is **open by default** — bind `127.0.0.1`; for qwen-station/remote bind the Tailscale IP or put it behind a proxy, set `KEV_API_KEY`, and use Tailscale ACLs; never expose `0.0.0.0` to an untrusted LAN. JevStyle defaults to loopback and same-host checks; keep `--allow-any-host` off. AutoJev stores provider keys unencrypted in `~/.autojev/autojev.db` — not a secret store. [official/snapshot]
- **Availability:** never hard-depend on Jev; heuristic works offline; one fallback hop; cooldown; UI shows source/fallback. A Jev outage must not block creating or running a task.
- **Network blocks:** the 451/403 results are environment facts; do not add code that bypasses regional/security controls (e.g., hidden proxies). If hosted access is required, use an approved organization egress path; otherwise prefer local Kev/JevStyle.
- **Provenance honesty:** audit `source`/`mode`/`provider`/`responseModel` so a route is never mislabeled "Jev" when it came from heuristic or an LLM. Kev/JevStyle are Jev-compatible but not TypeSafe Jev; record `provider` (`typesafe` / `kev` / `jev-style` / `custom`) and model.

### 5.9 TypeScript type sketch (aligned with the existing adapter)

~~~ts
// ---- System One wire types (official SDK _schemas/models.py) ----
export type Entry = string | Record<string, unknown> | unknown[];
export type PlaybookId = 'quick_answer' | 'research' | 'design' | 'bugfix' | 'coding' | 'fullstack' | 'review_only';
export type RoleId = 'teamlead' | 'solution-architect' | 'system-analyst' | 'researcher' | 'frontend-dev' | 'backend-dev' | 'tester' | 'reviewer';
export type ReviewDepth = 'light' | 'standard' | 'strict';
export type RiskLevel = 'low' | 'medium' | 'high';
export type JevMode = 'auto' | 'systemone' | 'openai' | 'heuristic';
export type RoutingSource = 'jev' | 'heuristic' | 'user' | 'llm-router';
export type FallbackReason =
  | 'disabled' | 'not-configured' | 'connection-refused' | 'dns' | 'network-error' | 'timeout'
  | 'auth' | 'rate-limited' | 'http-error' | 'invalid-response' | 'low-confidence' | 'abstained'
  | 'guardrail-override' | 'llm-router-unavailable' | 'cooldown';

export interface NoulQuestion { type: 'noul'; instructions?: Entry | null; criteria?: { true?: Entry | null; false?: Entry | null } }
export interface ChoiceQuestion { type: 'choice'; instructions?: Entry | null; criteria: Record<string, Entry | null> }
export interface ScoreQuestion { type: 'score'; instructions?: Entry | null; criteria: Entry[] }
export type Question = NoulQuestion | ChoiceQuestion | ScoreQuestion;

export interface SystemOneRequest { model: string; state: unknown; questions: Record<string, Question> }
export interface NoulAnswer { type: 'noul'; noul: number }
export interface ChoiceAnswer { type: 'choice'; choice: string; confidence: number; probabilities: Record<string, number> }
export interface ScoreAnswer { type: 'score'; score: number; confidence: number; legend: Record<string, Entry>; probabilities: Record<string, number> }
export type Answer = NoulAnswer | ChoiceAnswer | ScoreAnswer;

export interface SystemOneResponse {
  model: string;
  answers: Record<string, Answer>;
  usage?: { input_tokens?: number; output_tokens?: number; [k: string]: unknown };
  latency_ms?: number;   // Kev / JevStyle extra
  requestId?: string;    // from x-typesafe-request-id
  raw?: unknown;         // bounded, audit only
}

// ---- Core dialect (current src/core/types.ts) ----
export interface JevQuestion { id: string; type: 'choice' | 'noul' | 'score'; prompt: string; choices?: string[] }
export interface JevAnswer {
  choice?: string;
  confidence?: number;   // current: wire confidence for choice, max(p,1-p) for noul
  noul?: boolean;
  score?: number;
  // recommended extensions:
  topProbability?: number;      // max(probabilities) for choice; max(level probs) for score
  probabilities?: Record<string, number>;
  noulProbability?: number;     // raw p(true)
}
export type JevAnswers = Record<string, JevAnswer>;

export interface JevAttempt {
  ok: boolean;
  status: { configured: boolean; reachable: boolean; mode: JevMode; endpoint?: string; model?: string; detail?: string; latencyMs?: number };
  answers?: JevAnswers;
  endpoint?: string;
  mode?: JevMode;
  model?: string;
  latencyMs?: number;
  error?: string;
  llmRouter?: boolean;
}

export interface RoutingDecision {
  source: RoutingSource; mode?: string; endpoint?: string; model?: string; latencyMs?: number;
  confidence?: number; fallbackReason?: string; catalogRevision?: string;
  playbookId: PlaybookId; roleIds: RoleId[]; expertRoleId?: RoleId; skillIds: string[];
  reviewDepth: ReviewDepth; rationale?: string; overrides?: RoutingOverrides;
  // recommended audit extensions (or store in the route.decided event):
  confidenceKind?: 'calibrated-model' | 'llm-self-reported' | 'not-applicable';
  confidenceComponents?: { playbook: number; reviewDepth: number; risk: number } | null;
  guardrailsApplied?: string[]; guardrailOverride?: { from: PlaybookId; to: PlaybookId; reason: string } | null;
  uncertainItems?: string[]; droppedRoleIds?: RoleId[]; droppedSkillIds?: string[]; matchedRules?: string[];
  clarificationNeeded?: boolean; risk?: RiskLevel; riskScore?: number | null;
  requestId?: string | null; provider?: 'typesafe' | 'kev' | 'jev-style' | 'custom' | 'none';
  stateHash?: string; stateBytes?: number; raw?: unknown | null;
}

// ---- Pure helpers (no I/O; unit-tested) ----
export function classifyHeuristic(text: string, ctx: { workspace: RouteInput['workspace']; constraints: RouteInput['constraints'] }): HeuristicRoute;
export function buildQuestionnaire(catalog: RouterCatalog, heuristic: HeuristicRoute, cfg: Pick<JevConfig, 'maxSkillCandidates' | 'maxQuestions'>): { questions: Record<string, Question>; meta: { version: 'route-v1'; candidateSkillIds: string[]; mandatorySkillIds: string[] } };
export function decodeSystemOne(raw: unknown, meta: { candidateSkillIds: string[] }, catalog: RouterCatalog): { ok: true; selection: JevSelection } | { ok: false; reason: FallbackReason; detail: string };
export function applyGuardrails(selection: JevSelection, heuristic: HeuristicRoute, catalog: RouterCatalog, cfg: Pick<JevConfig, 'maxTeamSize' | 'maxSkillsPerTask'>): GuardrailResult;
export function validateSystemOneResponse(raw: unknown): SystemOneResponse;

// ---- Seams (host) ----
export interface JevClient {
  check(): Promise<JevStatus>;
  decide(request: string, catalog: RouterCatalog): Promise<JevAttempt>;
}
export interface Router {
  route(input: RouteInput, opts?: { signal?: AbortSignal; userOverride?: RouteInput['userOverride'] }): Promise<RoutingDecision>;
}
~~~

Adapter flow (the only place network I/O happens; mirrors the existing `JevClient`):

~~~ts
async function route(input: RouteInput, opts: RouteOpts): Promise<RoutingDecision> {
  const heuristic = classifyHeuristic(input.requestText, input);
  if (input.userOverride) return userRoute(input.userOverride);
  if (!cfg.enabled || cfg.mode === 'heuristic') return finishHeuristic(heuristic, 'disabled');
  if (breaker.open) return finishHeuristic(heuristic, 'cooldown');
  const attempt = await client.decide(input.requestText, input.catalog); // never throws
  if (!attempt.ok || !attempt.answers) return finishHeuristic(heuristic, mapReason(attempt.error));
  const decoded = decodeSystemOne(attempt.answers, meta, input.catalog);
  if (!decoded.ok) return finishHeuristic(heuristic, decoded.reason);
  if (decoded.selection.clarification === 'abstain') return finishHeuristic(heuristic, 'abstained', { clarificationNeeded: true });
  if (decoded.selection.clarification === 'uncertain') return finishHeuristic(heuristic, 'low-confidence');
  if (decoded.selection.confidence < cfg.confidenceThreshold) return finishHeuristic(heuristic, 'low-confidence');
  if (heuristic.signals.codeChange && !isCodePlaybook(decoded.selection.playbookId)) {
    return finishHeuristic(heuristic, 'guardrail-override', {
      guardrailOverride: { from: decoded.selection.playbookId, to: heuristic.playbookId, reason: 'code-change-floor' },
    });
  }
  return finishJev(applyGuardrails(decoded.selection, heuristic, input.catalog, cfg), attempt, heuristic);
}
~~~

`finishHeuristic` runs the heuristic + guardrails and emits `source: "heuristic"`; `finishJev` emits `source: "jev"` (or `llm-router` when `attempt.llmRouter`). Every path emits an audit record and the `route.decided` event. The core's existing `routeFromJev` is the decoder/guardrail side; this sketch is the target split.

### 5.10 Rollout, health and testing

- **Defaults:** `enabled: true, mode: "auto", fallback: heuristic`. If no endpoint is healthy, every route is heuristic with badge "Jev: not found — fallback"; nothing blocks. When Kev/JevStyle starts, `auto` picks it up on the next health probe/cooldown expiry. Current defaults: `mode: auto`, `model: jev-latest`, `apiKeyEnv: JEV_API_KEY`, `timeoutMs: 3000`, `confidenceThreshold: 0.65`.
- **Health check:** `GET {baseUrl}/healthz` (JevStyle) and/or `GET {baseUrl}/v1/models` (all); prefer System One `models` array shape (top-level `models` with `name`/`release_date`; rejects OpenAI `{object:"list",data:[]}` and AutoJev); resolve model if `auto`; do not send a real `/v1/systemone` call just for health (tokens). Current probe accepts any 2xx–4xx (except 404/405); tightening it prevents misidentifying a non-Jev service on 8765/8009. [recommendation]
- **UI:** Settings: mode, base URL, key env name, model, timeout, threshold, "Test connection" (health + model), "Preview route" (heuristic only, no network); board badge: connected provider/model or fallback reason; route details drawer: source, confidence, playbook/roles/skills/review, guardrails, raw answers if enabled. [DESIGN §9/§10]
- **Tests (pure/unit):** heuristic golden table (§5.5), RU/EN keyword cases, negation & question-form cases, signal priority, risk/review floors, role/skill caps, catalog mapping, guardrail override, decode valid/invalid/unknown IDs/float drift, confidence math, top-prob gating, noul bands, fallback reason mapping, audit redaction (no key/state), auto-probe shape rejection (OpenAI list vs System One models), config default validation.
- **Tests (integration, opt-in):** mock HTTP server fixtures (valid, 401, 422, 429, 500, timeout, malformed, extra fields, Kev/JevStyle error shapes); live smoke only when `JEV_URL` points to a running local server (never auto-start); Kev/JevStyle contract matrix.
- **Calibration / tuning:** collect ~30–50 representative requests (RU/EN, 7 playbooks), label expected playbook/review/risk/roles; run Jev and heuristic; report agreement, fallback rate, abstain rate, latency, wrong-route cost; tune `confidenceThreshold` (start 0.65), `noulInclude/Exclude` (0.70/0.30), keyword rules. Re-tune after model/alias changes; pin model version. Kev-0.8B vs JevStyle 0.8B vs Kev-4B (on qwen-station) is empirical; the heuristic works regardless.
- **Gates:** no run is blocked by Jev; heuristic has 100% reproducibility (DESIGN metric); audit `source` accuracy is testable; secrets never appear in logs/audit.

### 5.11 Deltas to the existing host adapter/core (small, concrete)

1. **Probe shape (hardening):** current `probe` treats any 2xx–4xx (except 404/405) as reachable, including `/health`, `/v1/models` and `/models`. Tighten to a System One signal: `GET /healthz` (JevStyle) OR `GET /v1/models` with a top-level `models` array of objects having `name` (and typically `release_date`); reject OpenAI `{object:"list",data:[]}` and AutoJev. Add `/healthz` to `probeUrls`. Auto candidates = 8765, 8009 after explicit `JEV_URL`/`baseUrl`, never 9527 — already correct.
2. **Key forwarding:** current `authHeaders()` is sent in `probe` and `decide` for every candidate; send `Authorization` only to the explicitly configured origin (or an explicit `systemone`/`openai` base), not to auto-discovered candidates.
3. **Model:** default `jev-latest` works on Kev (accepts `jev-latest` and `kev-latest`), JevStyle (ignored), and hosted. Pin `jev-1.16.0`/`jev-1.14.0` for hosted; log the returned model; optionally support `model: auto` from `/v1/models`.
4. **Normalize:** keep raw probabilities; add `topProbability`/`probabilities` for choice, `noulProbability` for noul, and `riskScore`/top probability for score. Current: choice {`confidence` = wire confidence when present (peakedness), else max(probabilities)}; noul {boolean + max(p,1-p)} (recoverable); score {mean/2, confidence/probabilities dropped}.
5. **Thresholds:** implemented: playbook confidence ≥ max(0.60, threshold) (0.65 default); review_depth accepted iff confidence ≥ threshold; noul confident iff confidence ≥ 0.70; in-band → item not added (not whole-route fallback); risk ≥ 0.70 → strict. Target: gate on top probability; aggregate `min(playbookTop, reviewDepthTop, riskTop)` vs threshold; add clarification gate; defer additive in-band to heuristic (or keep item abstain) and record `uncertainItems`.
6. **Questions:** implemented: `playbook` (+abstain), `needs_code`, `needs_research`, `risk`, `review_depth`, 6 × `role__<roleId>`, ≤ 6 × `skill__<skillId>` (17 max). Target: add `needs_clarification` (or rename gates), add criteria descriptions, raise candidate skills to 8, and remove `heuristicHint` from state.
7. **Playbook guardrails:** implemented: `needs_code` confident yes upgrades only `quick_answer` → `coding`; `needs_research` → `research`; code playbooks/`review_only` → strict; risk → strict; reviewer/mandatory roles from `rolesForPlaybook` always present. Target: apply the code-change floor to `research`/`design`/`review_only` when `needs_code` is confident (upgrade or guardrail override), enforce `maxSkillsPerTask` (4), add external-facts handling, and record `guardrailsApplied`/`guardrailOverride`.
8. **Audit:** current `RoutingDecision` has source/mode/endpoint/model/latencyMs/confidence/fallbackReason/catalogRevision/playbookId/roleIds/expertRoleId/skillIds/reviewDepth/rationale/overrides (catalog revision is a deterministic short hash, not sha256). Add `confidenceKind`, `guardrailsApplied`, `guardrailOverride`, `uncertainItems`, `matchedRules`, `dropped*`, `provider`, `requestId`, `risk`; remove/relabel heuristic `confidence: 0.75`; normalize free-form fallback strings (`low-confidence-or-invalid`, `unreachable`, `no-endpoint`, `heuristic-mode`, `jev-disabled`, `explicit-playbook`, `demo-mode`, `http-<status>`, `network: …`) to the enum in §5.4 (keep UI text mapped).
9. **Health/cooldown:** optional breaker; explicit `timeoutMs` 2000–3000; no SDK-style retries on the routing hop.
10. **State:** current `buildJevRequest` includes request (4000 chars), stub `workspace`, constraints, full catalog (including all non-quarantined skills), and `heuristicHint`; recommended: real workspace hints, candidate-skill shortlist with descriptions, no `heuristicHint`, ~16 KB cap, no file contents/credentials; keep `catalogRevision` stable and logged.

---

## 6. Concrete curl recipes

### 6.1 Kev (local, System One-compatible; preferred)

~~~bash
# terminal 1
git clone https://github.com/jaredpalmer/kev.git && cd kev && uv sync --extra serve
uv run --extra serve python -m kev.serve --run jaredpalmer/kev-0.8b --port 8009
# optional hardening: KEV_API_KEY=... (Bearer on /v1/*); default binds 127.0.0.1 only

# terminal 2
curl -sS http://127.0.0.1:8009/v1/models | head -c 500; echo
curl -sS http://127.0.0.1:8009/v1/systemone \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "jev-latest",
    "state": "The customer says they were charged twice and asks for an immediate refund.",
    "questions": {
      "tone": { "type": "choice", "instructions": "What is the customer tone?", "criteria": { "calm": "Neutral or polite", "frustrated": "Annoyed but coherent", "angry": "Hostile or escalating", "abstain": "Cannot tell" } },
      "urgent": { "type": "noul", "instructions": "Does this need a reply today?" },
      "risk": { "type": "score", "instructions": "What is the risk of mishandling this ticket?", "criteria": ["Low: cosmetic issue", "Medium: wrong answer, recoverable", "High: money, data or security impact"] }
    }
  }' | python3 -m json.tool
~~~

If `KEV_API_KEY` is set, add `-H "Authorization: Bearer $KEV_API_KEY"` (Kev requires it on `/v1/*`). Both `kev-latest` and `jev-latest` are accepted model names. [official: Kev serve.py]

### 6.2 JevStyle (local, default port 8765)

~~~bash
# terminal 1 (Python >= 3.10; dedicated venv/uv tool recommended)
uv venv && source .venv/bin/activate
uv pip install -U "jev-style[mlx]"
jev-style serve --release 0.8b --backend mlx
# optional auth: jev-style serve --release 0.8b --backend mlx --api-key-env JEV_API_KEY

# terminal 2
curl -sS http://127.0.0.1:8765/healthz; echo
curl -sS http://127.0.0.1:8765/v1/systemone \
  -H 'Content-Type: application/json' \
  -d '{
    "state": "The customer says they were charged twice and asks for an immediate refund.",
    "questions": {
      "urgent": { "type": "noul", "instructions": "Does this need a reply today?" },
      "tone": { "type": "choice", "instructions": "What is the customer tone?", "criteria": { "calm": "Neutral or polite", "frustrated": "Annoyed", "angry": "Hostile", "abstain": "Cannot tell" } }
    }
  }' | python3 -m json.tool
~~~

Model field is accepted and ignored; `/v1/models` and `/v1/systemone` are open unless `--api-key-env` is given; the server answers only loopback Host/Origin by default. [official: JevStyle]

### 6.3 Hosted TypeSafe (works only with key + reachable network; 451 observed here)

~~~bash
curl -sS https://api.typesafe.ai/v1/systemone \
  -H "Authorization: Bearer $TYPESAFE_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "jev-1.16.0",
    "state": "I was charged twice for one order. Please refund one charge.",
    "questions": {
      "refund": { "type": "noul", "instructions": "Is the customer asking for money back?" },
      "team": { "type": "choice", "instructions": "Which team should handle this?", "criteria": { "billing": "Charges, refunds", "tech": "Bugs", "sales": "Purchases", "abstain": "Cannot tell" } },
      "urgency": { "type": "score", "instructions": "How urgent is this?", "criteria": ["Can wait a week", "This week", "Today"] }
    }
  }' | python3 -m json.tool
~~~

### 6.4 AutoJev (OpenAI-compatible model gateway — not Jev; only for `openai` mode)

~~~bash
curl -sS http://127.0.0.1:9527/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "autojev/quality",
    "messages": [
      { "role": "system", "content": "You route software tasks. Return JSON only; IDs must come from the catalog." },
      { "role": "user", "content": "{\"request\":\"...\",\"catalog\":{\"playbooks\":[\"bugfix\",\"coding\"]}}" }
    ],
    "temperature": 0
  }'
~~~

AutoJev's upstream keys stay in AutoJev; its Jev decision model is internal. Do not expect `/v1/systemone` on 9527. [snapshot]

### 6.5 qwen-station (OpenAI-compatible LLM, for optional `openai` mode)

~~~bash
curl -sS http://100.69.142.107:8080/v1/chat/completions \
  -H "Authorization: Bearer $QWEN_STATION_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"model":"Qwen3.8-Flash-Next-MLX-Serve-iQ-MLX-4.7bpw","temperature":0,"messages":[{"role":"user","content":"Return JSON only: {\"playbook\":\"bugfix\"}"}]}'
~~~

---

## 7. Open questions for the user

| # | Question | What we observed | Recommended default / impact | Blocking? |
|---|---|---|---|---|
| 1 | **What is "Jev deployed locally"?** AutoJev desktop gateway, Kev/JevStyle server, a Jev on another host, or hosted TypeSafe with a key? What are the exact URL/port and does it need an API key? | No Jev-like process on this Mac or qwen-station; no AutoJev/Kev/JevStyle install; AutoJev is not a System One endpoint; no Jev key in DSH. | If local: Kev-0.8B on 8009 (closest) or JevStyle 0.8B on 8765. If AutoJev: cannot serve `/v1/systemone`; use `openai` mode or install Kev/JevStyle. If hosted: set `baseUrl` + `apiKeyEnv` + pinned model. | Blocks "Jev connected" status, not M0 (heuristic works) |
| 2 | **May we install and run a local model server** (~1.5 GB JevStyle / Kev-0.8B base + adapter; Python via uv) on this Mac? Who starts it, and should it auto-start (LaunchAgent) or be manual? | We started nothing; python3 is 3.9 but uv 0.11.17 is available; 24 GB RAM, M4 Pro. | Recommended: yes, manual/LaunchAgent Kev-0.8B on 127.0.0.1:8009; plugin only probes, never installs/spawns. | Needed for Jev mode |
| 3 | **Could qwen-station host Kev-4B/9B** for better accuracy and shared access? | qwen-station (100.69.142.107) reachable; 107 GB resident Qwen; 9527/8765/8009/8008 closed; only mlx-serve 8000/8080. | Recommended yes if SSH/uv available: Kev-4B/9B on 8009 via Tailscale, `KEV_API_KEY`, Tailscale ACL; MacBook uses `baseUrl: http://100.69.142.107:8009` (+ `allowInsecureRemote: true` for private HTTP). | Optional enhancement |
| 4 | **Do you have an API key / approved egress** for hosted TypeSafe (`TYPESAFE_API_KEY`) or OpenRouter (`OPENROUTER_API_KEY`)? | DSH refs only `GATEWAY_API_KEY` and `QWEN_STATION_KEY`; `api.typesafe.ai` → 451; `openrouter.ai` → 403; docs unreachable. | If hosted is required: approved proxy/egress + add `JEV_API_KEY`/`TYPESAFE_API_KEY` as a DSH credential ref; pin `jev-1.16.0`. Otherwise local only. | Blocks hosted mode |
| 5 | **Is an independent Jev-compatible model acceptable** (Kev / JevStyle — Apache-2.0, not TypeSafe-branded)? | Both implement `/v1/systemone`; JevStyle is independent and partly distilled from Jev 1.14; Kev is independent. | Recommended yes for local/offline; audit `provider` + `responseModel` so it is not misrepresented as hosted Jev. | Product/compliance decision |
| 6 | **Which default model/threshold**, and can we collect 30–50 labeled routing requests to tune? | No labeled set yet; defaults 0.65 / 0.70 / 0.30 and choice top < 0.60 are starting points from official guidance. | Start Kev-0.8B + 0.65; tune on ~30–50 requests; compare JevStyle 0.8B and (if available) Kev-4B on qwen-station. | Tuning, not blocking |
| 7 | **Are the strict team minimums acceptable** (e.g., fullstack = 7 roles: lead, analyst, architect, FE, BE, tester, reviewer; coding = 5)? | DESIGN §4.5/Appendix A vs §8.4 differ slightly; we took the stricter union. | Recommended keep hard minimums (C1: rules beat Jev), but this costs agents/time. Confirm or allow thinning optional roles only. | Affects cost/UX |
| 8 | **Should there be a `docs` playbook** for README/typo-only edits? | No docs playbook in the catalog; v1 treats a docs-only change as `coding` with `standard` review. | Add `docs` (single agent + light review) or route docs-only to `quick_answer`; M0 can keep v1. | Minor UX |
| 9 | **Audit retention/privacy:** default `auditRaw: redacted` (answers only, no request text), retention? Should raw state ever be stored? | DESIGN §8.5 has optional `raw`; request text may be sensitive. | Recommended: redacted by default; full only local-dev; append-only; retention per DESIGN §12. | Policy |
| 10 | **Do you want `openai`/LLM-router mode** (qwen-station/AutoJev) at all? | qwen-station is reachable and supports json_schema; it is nondeterministic and uncalibrated. | Recommended off by default; opt-in only, labelled `llm-router`, never the deterministic fallback. | Optional |
| 11 | **What are the final skill IDs** from task-5, and should review skills live in `skillIds` or role defaults? | DESIGN names skills; task-5 is authoring the catalog; our mapping uses DESIGN names. | Bind the mapping table to the final catalog; mandatory review skills in reviewer role defaults; no hardcoded IDs in core. | Affects exact audit content, not shape |
| 12 | **Who may write/execute** (writeAllowed/offline/time budget)? These feed state constraints; approval prompts are disabled in this session. | DESIGN §12/§18; plugin must not depend on interactive approvals. | Host passes constraints; Jev just routes; write scope handled by orchestrator policy. | Not blocking |
| 13 | **Launch/restart policy for the local server:** should the plugin expose a "Start Jev" helper or only health-check an externally managed service? | Requirement: plugin must not hard-depend on Jev; we did not start services. | Recommended: plugin never installs/spawns; document manual command/LaunchAgent; "Test connection" only. | Scope decision |
| 14 | **If AutoJev is already part of your workflow**, should the plugin keep it only for chat/model routing and ignore it for playbook selection? | AutoJev has no decision endpoint; its Jev path is OpenRouter (blocked here). | Recommended: yes — separate concerns; add Kev/JevStyle for route selection. | Clarifies architecture |
| 15 | **Language of routing requests / UI:** RU, EN, or both? | DESIGN is RU; request text may be RU/EN; Jev is English-best (multilingual improved in 1.14); heuristic covers both. | Keep RU+EN keywords; UI in browser language; note Jev accuracy may be lower on RU. | Tuning |

---

## 8. Sources

TypeSafe Jev / System One (official and mirrors):

- https://docs.typesafe.ai/api — System One API reference (could not be fetched directly from this network on 2026-12-19; cited via SDK/mirrors).
- https://docs.typesafe.ai/models — models, aliases, context limits, long-context Danger Zone.
- https://docs.typesafe.ai/confidence — confidence formulas and threshold guidance.
- https://docs.typesafe.ai/changelog — Jev 1.16.0 (2026-12-16), 1.14.0 (2026-10-14), long-context notes.
- https://docs.typesafe.ai/primitives/score (also /primitives/choice, /noul, /box).
- https://typesafe.ai/blog/jev-1-16 — Jev 1.16 announcement.
- https://github.com/typesafe-ai/typesafe-sdk-python — official Python SDK; wire models generated from https://api.typesafe.ai/openapi.json (`src/typesafe_sdk/_schemas/models.py`), constants, config, errors, retry, endpoints.
- https://docs.digitalocean.com/products/inference/how-to/use-system-one-api/ — official provider docs with request/response examples (verified 2026-09-28).
- https://github.com/typesafe-docs/typesafeai — unofficial docs mirror (confidence page snapshot).
- https://github.com/aaddrick/building-with-decision-models — third-party snapshot of docs (providers/jev.md, patterns.md; 2026-09-25/26).
- https://github.com/pithings/advocaat/blob/05a98c6a4de00925fde2dd8db51cd77669a051e3/.agents/typesafe.md — third-party summary updated 2026-12-07 against OpenAPI 0.2.0.
- https://typesafe-jev.com/en/guides/api/ — independent guide (search snippets; direct fetch timed out here).
- https://jevwiki.ai/ — independent wiki (search snippets; direct fetch timed out here).
- https://jev-ai.org/docs/errors/ — independent errors reference (search snippet).

Kev:

- https://github.com/jaredpalmer/kev — README (API, run locally, limits, Apple Silicon, benchmarks), `kev/serve.py`.
- https://huggingface.co/jaredpalmer/kev-0.8b, https://huggingface.co/jaredpalmer/kev-4b — model cards.
- https://huggingface.co/espetro/kev-4b-gguf — Kev GGUF + Kev-enabled llama.cpp fork (espetro/llama.cpp `kev` branch).
- https://huggingface.co/datasets/jaredpalmer/kev-suites — evaluation suites.

JevStyle:

- https://jevstyle.com/guides/run-locally/ — local install (Apple silicon MLX, CPU/CUDA).
- https://jevstyle.com/api/ and https://jevstyle.com/api/endpoints.html, /limits.html, /errors.html — hosted API shape/limits/errors; hosted under repair (2026-12-18).
- https://github.com/lawrence3699/jev-style — README, `server.py`, `schema.py`, `adapter.py`, `cli.py`.
- https://pypi.org/project/jev-style/ — package (PyPI page has a client challenge; README covers).

AutoJev:

- https://github.com/thinkany-ai/autojev — README (gateway 9527, endpoints, routes, data/privacy, lifecycle).
- https://github.com/thinkany-ai/autojev/blob/main/docs/jev-routing-validation.md — OpenRouter Jev / Decisions API usage, confidence < 0.5 fallback.
- https://github.com/thinkany-ai/autojev/releases — v0.1.7 assets incl. `AutoJev_0.1.7_aarch64.dmg`.
- https://autojev.ai — docs site (timed out from this network).

OpenRouter / other gateways:

- https://openrouter.ai/docs/guides/community/jev — Jev on OpenRouter (403 from this network).
- https://openrouter.ai/docs/api/api-reference/alphadecisions/submit-a-decisions-request — Decisions API (403 here).
- https://openrouter.ai/typesafe/jev-router — managed Jev router (referenced by AutoJev; 403 here).
- https://omnirouters.com/v1/systemone — Jev-compatible gateway (reachable, 401 no auth).
- https://inference.do-ai.run/v1/systemone — DigitalOcean Jev endpoint (slow/uncertain here).

Environment and repo:

- DSH profile: `~/.dsh/profiles/desktop/cordis.patch.yml` (providers gateway, qwen-station, qwen-tailscale).
- DSH credentials refs: `~/.dsh/.credentials.yaml` (names only inspected).
- Existing adapter: `src/host/jev-client.ts`; core types/settings: `src/core/types.ts`, `src/core/settings.ts`; DESIGN §8/§18/§4.4/§4.5/Appendix A.
- Live probe output: Appendix A.

---

## Appendix A. Live probe log (2026-12-19, Europe/Moscow)

Commands were read-only; no service was started/stopped/installed. Sensitive values were not printed.

| Probe | Result |
|---|---|
| `lsof -nP -iTCP -sTCP:LISTEN` | Mac: ControlCenter 5000/7000; Ollama 11434; DeepSeek 60957; Python 8788 (gateway-proxy); node 6006 (storybook); idea 30001/63342; kilo 4096; cef_serve 30000; etc. No 9527/8765/8008/8009. |
| `curl http://127.0.0.1:{9527,8765,8000,8080,8009,8008}/` | 9527/8765/8000/8080 → connection refused; 8009/8008 closed; 11434 → 200. |
| `ps aux \| grep -iE 'jev\|kev\|qwen\|ollama\|llama\|mlx'` | Only `/Applications/Ollama.app/.../ollama serve` and Ollama UI. |
| Apps / configs | `/Applications`: Ollama.app, Qwen Chat.app (no AutoJev/Kev/JevStyle); `~/.autojev` absent; no matching LaunchAgent; no Jev env vars in shell/DSH env. |
| `~/.dsh/.credentials.yaml` | refs: `GATEWAY_API_KEY`, `QWEN_STATION_KEY` only (values not printed). `~/.dsh/.env` contains no Jev/TypeSafe/OpenRouter keys. |
| `curl 100.69.142.107:{9527,8765,8009,8008,8000,8080,8766}` | 8000 → 401 (`mlx-serve`, `WWW-Authenticate: Basic realm="mlx-serve"`; `/health` 200); 8080 → 200 (Qwen3.8, OpenAI-compatible; `/v1/models` 200); 9527/8765/8009/8008/8766 → no response/refused. |
| `dscacheutil -q host -a name my-local-ai.local` / curl | No result; `http://my-local-ai.local:8080` fails; Tailscale IP 8080 works. |
| `tailscale status` / `tailscale ip -4` | macbook-alfa 100.115.38.35; qwen-station 100.69.142.107 (idle, reachable); ai-one and cv2-mac offline; ping 362 ms. |
| `sysctl -n machdep.cpu.brand_string hw.memsize` | Apple M4 Pro; 24 GB; arm64. |
| `python3 --version`; `uv --version`; `docker ps` | Python 3.9.6; uv 0.11.17; Docker daemon not running. |
| `curl -X POST https://api.typesafe.ai/v1/systemone ...` | HTTP/2 451; `date: Sat, 19 Dec 2026 17:08:18 GMT`; `server: cloudflare`; `cf-ray: a6c80231dfdc5ffb-HEL`; body timeout at 12 s. `GET /v1/models` → 451 after 8 s. |
| `curl https://docs.typesafe.ai/`, `/llms-full.txt`, `/api` | Timeouts (20–30 s); no content. |
| `curl https://openrouter.ai/api/v1/models` and `/api/v1/decisions` (GET/POST) | 403 `{"success":false,"error":"Access denied by security policy."}`. |
| `curl https://ai-gateway.vercel.sh/v1/models` | Timeout (8 s). |
| `curl https://api.jevstyle.com/healthz`, `/v1/models` | Timeouts (8 s). |
| `curl https://inference.do-ai.run/v1/models`; POST `/v1/systemone` | 401 after 8 s; POST timed out at 8 s. |
| `curl -X POST https://omnirouters.com/v1/systemone` (no auth) | 401 (reachable; invalid token). |
| `curl https://autojev.ai/` | Timeout (8 s); docs read from GitHub README. |
| GitHub API / raw / HF | Reachable (Kev, JevStyle, TypeSafe SDK, AutoJev docs, HF trees). |
| AutoJev latest release | v0.1.7; assets include `AutoJev_0.1.7_aarch64.dmg`, `AutoJev_aarch64.app.tar.gz`. |

## Appendix B. Divergences and pitfalls checklist

1. **AutoJev ≠ System One.** Biggest trap: 9527 is an OpenAI/Anthropic-compatible model gateway; no `/v1/systemone`. Audit `llm-router` if used; never `jev`.
2. **Port map:** 8765 = JevStyle default; 8008 = Kev default; 8009 = Kev example/our recommended; 9527 = AutoJev; 8000/8080 = mlx-serve/Qwen on qwen-station; 11434 = Ollama. Probe only 8765/8009 for System One candidates.
3. **Hosted 451** is an edge/network response, not a Jev error status; handle as fallback/transport, not "invalid request".
4. **`confidence` is not accuracy.** Gate on top probabilities; noul has no confidence; score confidence is peakedness; option count changes confidence. [official]
5. **Limits:** no question-count limit on hosted Jev; JevStyle caps 64; keep ≤ 19–20. Choice ≤ 255 (keep ≤ 8); score 2–10 (keep 3).
6. **Model aliases move.** `jev-latest`/`jev-preview` and `kev-latest` can change; log `responseModel`; re-tune after changes; pin hosted model ID.
7. **Extra response fields** (`latency_ms`, `timing`, `backend`, usage extras) must be ignored, not rejected. Score keys are strings in JSON ("0", "1", "2"); convert to int for legend/probabilities if needed.
8. **Error bodies differ:** `detail` (TypeSafe/Kev) vs `error:{code,message}` (JevStyle) vs OpenAI `error:{message,type}`. Parse all; map 401/403 → `auth`, 429 → `rate-limited`, 5xx/413/415 → `http-error`, 422 → `invalid-response`/`schema`.
9. **Local servers can be open.** Kev and JevStyle are open unless a key env is configured. Bind loopback; for remote use key + Tailscale/proxy.
10. **JevStyle ignores model**, loads one model; Kev accepts `kev-latest` and `jev-latest`; hosted expects alias/versioned. Pin for hosted; log response model.
11. **JevStyle validation is stricter than TypeSafe in some places** (score requires 2–10; `box` unsupported; choice ≥ 1; noul needs instructions or criteria). Our questionnaire (score 3 levels, choice ≤ 8, instructions always provided) satisfies all.
12. **TypeSafe OpenAPI accepts score 1–10 and choice 1–255; docs recommend ≥ 2** — our design stays in the recommended range.
13. **Do not send hosted keys to local endpoints**, and do not log `Authorization` or request text. AutoJev's DB is unencrypted; not a secret store.
14. **`abstain` must actually fall back**, not "pick the least bad playbook"; Jev's choice is forced to select something, so the `abstain` option (implemented) and a clarification gate (recommended `needs_clarification`; current `needs_code`/`needs_research` are upgrade gates, not abstain gates) are required. Pair a relative Choice with an absolute Noul.
15. **Heuristic must remain deterministic:** no Date/locale/randomness/network; stable sort; RU/EN normalization; record `matchedRules`.
16. **Guardrails must run after Jev**, not be trusted to Jev; Jev can add, never remove or downgrade.
17. **Docs drift:** pricing/rate limits/latest model IDs changed repeatedly in 2026 (Jev 1.14 → 1.16 in two months; pricing/rate limits from a 2026-09 snapshot). Verify `GET /v1/models`, docs and console before pinning; this doc records dates.
18. **Approval prompts are disabled** in this DSH session; the plugin must not require interactive approval to route. The Jev call is a read-only POST to a local/explicit endpoint; all writes are orchestrator policy.

## Appendix C. What this changes in DESIGN §8 / what is already implemented

**Already implemented and verified in code (2026-12-19)** — keep DESIGN consistent with this:

- §8.1: AutoJev 9527 is a chat-model router, not a System One endpoint; auto candidates in `src/host/jev-client.ts` are 8765 (JevStyle) and 8009 (Kev), after explicit `JEV_URL`/`baseUrl`; 9527 only in explicit `openai` mode (source `llm-router`); hosted TypeSafe is 451 from this network. This matches the correction.
- §8.2: modes `auto | systemone | openai | heuristic`; defaults `mode: auto`, `systemOnePath: /v1/systemone`, `model: jev-latest`, `apiKeyEnv: JEV_API_KEY`, `timeoutMs: 3000`, `confidenceThreshold: 0.65`; `JevClient` posts `{model, state, questions-map}`, normalizes answers, never throws and lets the host fall back. `JEV_URL` currently takes precedence over `baseUrl`.
- §8.3: `src/core/router.ts` implements `buildJevRequest` (17 max questions: `playbook` + `needs_code` + `needs_research` + `risk` + `review_depth` + 6 × `role__<roleId>` + ≤6 × `skill__<skillId>`; `abstain` in playbook choices) and `routeFromJev` (thresholds: playbook confidence ≥ max(0.60, threshold); noul confidence ≥ 0.70; risk normalized ≥ 0.70 → strict; code/`review_only` → strict; research light → standard; additive roles/skills; mandatory roles never removed; `quick_answer` upgraded on confident `needs_code`/`needs_research`).
- §8.4: `classifyPlaybook` precedence: fullstack → bugfix → review_only → design → research → coding → quick_answer; roles/skills/review/depth in `rolesForPlaybook`, `skillsForRoles`, `defaultReviewDepth`; `heuristicRoute` and `applyRoutingOverrides`.
- §8.5: `RoutingDecision` fields: source, mode, endpoint, model, latencyMs, confidence, fallbackReason, catalogRevision, playbookId, roleIds, expertRoleId, skillIds, reviewDepth, rationale, overrides; fallback reasons are free-form strings today.

**Recommended follow-ups for DESIGN §8 / code (not yet implemented):**

- §8.2: tighten the auto probe to a System One shape (`/healthz` or `models` array) and stop sending the API key to auto-discovered candidates; add `/healthz`; consider `model: auto` resolution and pinned hosted model; add `allowInsecureRemote`, `auditRaw`, `cooldownMs`, caps; make `baseUrl` vs `JEV_URL` precedence explicit.
- §8.3: add `needs_clarification` (or document why not); move option descriptions into `criteria`; bound candidate skills to 8 and enforce `maxSkillsPerTask = 4`; add team cap; remove `heuristicHint` from state; populate real workspace hints; add the code-change floor for `research`/`design`/`review_only`; add external-facts handling; record `guardrailsApplied`/`guardrailOverride`/`uncertainItems`.
- §8.4: add question-form/noChange/docsOnly/artifact rules; note "How do I implement OAuth?" → currently `coding`, target `design`; freeze the golden table in §5.5; add a docs playbook or docs-only handling; remove/relabel heuristic `confidence: 0.75`.
- §8.5: add `confidenceKind`, `confidenceComponents`, `provider`, `requestId`, `stateHash`/`stateBytes`, `guardrailsApplied`, `uncertainItems`, `matchedRules`, `dropped*`, `risk`, `error`, `auditRaw` policy; normalize fallback reason strings to the enum in §5.4; note catalogRevision is a short deterministic hash today (not sha256).
- §18: replace open question 1 with the concrete options and URL/port/key request; add questions 2–5 from §7 (permission to install, qwen-station hosting, key/proxy/egress, independent-model acceptance, strict team minimums).
