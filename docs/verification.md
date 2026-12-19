# Verification — M0

Дата: 2026-12-19. Окружение: macOS (Apple Silicon), Node 22.21.1, pnpm 10.33.2, DeepSeek Harness Desktop 0.2.2-rc.3, runtime извлечён из установленного приложения. В рабочий `desktop`-профиль плагин **установлен** (link + bundle, подхвачен HMR; бэкапы `package.json.bak-orchestrator-*` и `cordis.patch.yml.bak-orchestrator-*`).

Этот документ фиксирует **что реально проверено**, какими командами и с каким результатом. Всё, что не проверено, перечислено в конце.

---

## 1. Сборка, типы, тесты, артефакты

```bash
cd ~/IdeaProjects/dsh-orchestrator
pnpm install
pnpm build
pnpm typecheck
pnpm lint
pnpm arch
pnpm test
pnpm bench
node scripts/verify.mjs
```

Результат:

- `pnpm build` — PASS: `tsc -p tsconfig.build.json` (host+core → `lib/index.js`, `lib/host`, `lib/core`) + `esbuild` → `lib/client.js` (~697 KB, CJS closure-factory).
- `pnpm typecheck` — PASS: root/IDE (`tsconfig.json` — все `src`+`preview`+`test`, DOM+JSX+strictest, 0 ошибок), host (`tsconfig.build.json`, без DOM), client (`tsconfig.client.json`, без Node).
- `pnpm test` — **125/125 PASS**: `test/core.test.ts` (27) + `test/host.test.ts` (9) + `test/scout.test.ts` (2) + `test/rules.test.ts` (5) + `test/skill-review.test.ts` (5) + `test/skill-review-host.test.ts` (4) + `test/role-design.test.ts` (7) + `test/role-design-host.test.ts` (5) + `test/role-design-store.test.ts` (2) + `test/lead-model.test.ts` (4) + `test/tool-pr.test.ts` (7) + `test/tool-pr-host.test.ts` (4) + `test/session-integration.test.ts` (4) + `test/chat-artifact-state.test.ts` (2) + `test/model-usage.test.ts` (3) + `test/loop-guard.test.ts` (4) + `test/child-observer.test.ts` (3) + `test/subagent-child.test.ts` (4) + `test/live-parent.test.ts` (2) + `test/nested-orchestrator-run-repro.test.ts` (4) + `test/model-refresh.test.ts` (3) + `test/chat-sessions.test.ts` (4), `node:test` + `tsx`.
- `pnpm lint` — **PASS**: strict ESLint; 701 legacy findings in baseline, **0 new**; `lint:strict` показывает весь долг.
- `pnpm arch` — **PASS**: 96 code files; 27 legacy >300 в baseline; 0 новых oversize/роста/нарушений слоёв/подавлений; декомпозированы `src/client/api.ts`, `playbooks.ts`, `SkillsPanel.tsx`, `mock-client.ts`.
- `pnpm bench` — все hot-path в бюджете (heuristicRoute 0.0029 ms/op, expandPlaybook 0.0016, createRun 0.0061, selectSkillsForTask 0.0010, renderSkillBlock 0.0010).
- `node scripts/verify.mjs` — **10/10 PASS**: манифест, `dsh.bundle.patch`, `dsh.client`, `engines.dsh`, `exports`, 15 встроенных скилов, loader-envelope, exports `apply/inject`, только React externals, отсутствие node/host импортов в client, host default export + версия.

Что покрывают тесты:

- **core:** merge/валидация настроек; роли; heuristic-роутинг всех 7 playbook'ов (RU/EN); additive overrides + guardrails; DAG-валидность и состав playbook'ов; выбор/рендер скилов (карантин, лимиты); Jev-вопросник (bounded, без секретов); маппинг Jev-ответов (confidence/abstain/upgrade/llm-router; уверенное `false` в needs_code/needs_research не повышает playbook); парсинг/валидация вердикта; матрица гейта (clean pass; pass+blocker/major; failed/skipped/unverified checks; несопоставленные критерии; code-evidence; budgets per task/run; reject; prior blocker closure); финальный гейт (unfinished, missing code check, revise, reject); полный demo-lifecycle fullstack (7 задач, 4 ревизии, 11 task-ревью + финальный гейт, `completed`); research lifecycle; исчерпание бюджета → blocked; recovery → needs_human; board/progress; промпты (критерии, скилы, evidence, revision, JSON schema).
- **host:** `StateStore` (15 builtin skills, 8 ролей, обновления, user/imported skills+quarantine, run persistence, events.ndjson, reload, active run restore, corrupt run skip); `JevClient` (auto probe :8765/:8009, System One request/answer normalization, **JEV-9B `/decide` + auto-detect по `/health`**, explicit openai AutoJev, auto не трогает :9527, key не уходит на auto-хост, connection failure/garbage → attempt error); `modelCandidates` primary+fallback; Scout (GitHub search/tree/raw mock, risk rejection, LLM ranking, heuristic fallback); `DemoAdapter` + engine (все review/final проверки проходят); routes (точные пути, GET/POST only, JSON validation, dispatch, роль/скил/настройки).

---

## 2. Установка в scratch-профиль DSH и композиция

```bash
export DSH_HOME=/tmp/dsh-orch-home
APP='/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness'
DSH='/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js'
ELECTRON_RUN_AS_NODE=1 "$APP" "$DSH" web --help >/dev/null
ELECTRON_RUN_AS_NODE=1 "$APP" "$DSH" plugin --profile web add /Users/alfa/IdeaProjects/dsh-orchestrator
ELECTRON_RUN_AS_NODE=1 "$APP" "$DSH" --profile web --dump-config | grep -A8 dsh-orchestrator
```

Результат:

- `plugin add` → `dependencies: dsh-orchestrator link:/Users/alfa/IdeaProjects/dsh-orchestrator`; в `dsh.profile.bundles` добавлен `dsh-orchestrator`.
- `--dump-config` содержит слой и строку:

```yaml
# == dsh-orchestrator
- id: orchestrator
  name: dsh-orchestrator
  config:
    execution:
      defaultMode: demo
      memberProvider: spawn
      maxConcurrentTasks: 2
      demoDelayMs: 320
    review: ...
    jev: ...
```

Примечание: `plugin add` в пустой профиль без web-шаблона создаёт base-only профиль без Web-клиента; поэтому профиль `web` сначала инициализируется из шаблона (`web --help`).

---

## 3. Реальный boot, HTTP API и demo-run

Запуск:

```bash
ELECTRON_RUN_AS_NODE=1 "$APP" "$DSH" --profile web --no-open --port 38991
# dsh web: http://127.0.0.1:38991/?token=...
```

Проверки через curl:

- `GET /api/orchestrator/state` без cookie → **401**; с cookie (после `/?token` → 303 + `dsh-auth-*` HttpOnly) → **200**.
- state: `version: 0.1.0`, `roles: 8`, `skills: 15`, playbooks: `quick_answer, research, design, bugfix, coding, fullstack, review_only`; `jev: {configured:false, reachable:false, mode:'auto', detail:'...ECONNREFUSED 127.0.0.1:8009'}`; capabilities `{demo:true, liveExecution:true, remoteWorkers:false, skillImport:true, skillScout:false}`.
- `GET /api/orchestrator/health` → 200 `{ok:true, plugin:'dsh-orchestrator', ...}`.
- Boot graph (`window.__DSH_BOOT__`) содержит entry `{id:'dsh-orchestrator', url:'plugins/??dsh-orchestrator/client.js&rev=...', inject:[layout,renderer,sidebar]}`; bundle отдаётся 200 (467 923 байта) с cookie.

Demo-run (fullstack): `POST /api/orchestrator/demo` с запросом про CSV-экспорт → 201, `run-6f52f514`, 7 задач. Наблюдение по `/state` раз в секунду:

| t, с | Статус run | Статусы задач | События | Раунды ревью |
|---|---|---|---|---|
| 1 | running | done 1, in_review 1, backlog 5 | 11 | 1 |
| 2 | running | done 3, in_review 2, backlog 2 | 24 | 3 |
| 3 | running | done 5, in_progress 1, backlog 1 | 39 | 7 |
| 4 | running | done 6, in_progress 1 | 49 | 9 |
| 5 | running | done 6, in_review 1 | 56 | 10 |
| 6 | completed | done 7 | 61 | 12 |

Итог: 7/7 задач done, 11 task-ревью + 1 финальный гейт, 4 доработки (backend, frontend, integration, qa), `finalReviewRecord.verdict = pass`, `completed`. Второй demo-run (coding): 4 задачи, 6 раундов, 2 доработки, `completed` за ~3 с.

### 3.1. Ручное принятие, retry и эскалация (реальный HTTP)

После пересборки host и перезапуска scratch-хоста проверено:

1. `POST /settings` с `maxRevisionsPerTask: 0`; `POST /demo` (fullstack) → на первом же `revise` задача `impl-frontend` становится `blocked`, run → `needs_human` (t1/t2 done, t3 blocked, t4 backlog).
2. `POST /actions {action:'manual_accept', taskId:'t3', reason:'Owner accepts the known limitation…'}` → **200**; задача `impl-frontend` → `done`, в её истории ревью `[demo:revise, manual:pass]`, run снова `running`; следующие задачи продолжают выполняться; t4 `tests` при нулевом бюджете уходит в `blocked`, run → `needs_human`.
3. `POST /settings` обратно `maxRevisionsPerTask: 2, maxRevisionsPerRun: 12`; `POST /actions {action:'retry_task', taskId:'t4'}` → **200**; через ~3 с run `completed`, t4 `done`, финальный гейт `pass`.

Это проверяет, что ручное принятие — явный override (не auto-pass), не ломает пайплайн и фиксируется как `source: manual`; а `retry_task` возвращает заблокированную задачу в работу и доводит run до финального гейта.

Там же проверены: `POST /roles` (изменение `tester` → 200, модель/название применены), `POST /settings` (200), `POST /skills/import` (после исправления content-type: локальный `.md` с `application/octet-stream` принимается; бинарный/HTML — отклоняется), создание/сохранение скила.

### 3.2. Hardening-регрессия по итогам независимого аудита (реальный HTTP, пересобранный host)

После исправлений M1–M5 и перезапуска scratch-хоста:

- **Review gate evidence:** `passed`-check и `met`/`n/a`-критерий без evidence не проходят; `required`-команды засчитываются только по `required`-проверкам; неизвестный вердикт → `escalate`. Покрыто тестами (`core.test.ts`).
- **Reviewer guardrails:** `POST /roles {roleId:'reviewer', enabled:false}` → **400**; `{canReview:false}` → **400**; `{reviewSkillIds:[]}` → **400**. `POST /runs` с `overrides.expertRoleId:'reviewer'` → **400**. `reviewerRoleFor` исключает автора во всех fallback.
- **Quarantine:** `POST /skills/import` с `activate:true` → **201**, `skill.trust='quarantined'`, `quarantine=true`, скил **не** попадает в selectable-каталог; явное сохранение (`POST /skills` с id) → `trust='community'`.
- **Manual override + final gate:** при `maxRevisionsPerTask:0` fullstack demo → `impl-frontend` blocked, run `needs_human`; `manual_accept` → **200**, задача `done` (`[demo:revise, manual:pass]`), run продолжает, `tests` блокируется; после восстановления лимитов и `retry_task` → `tests` проходит, финальный ревьюер возвращает `verdict=pass`, но движок выносит `decision=escalate` и run → `needs_human` с причиной «tasks without an independent reviewer pass (manual acceptance is not a reviewer pass)». То есть manual-accept не считается независимым ревью и не завершает run.
- **Cancel:** `cancel` на `needs_human` → **200**, run `cancelled`; повторный `cancel` → 200 no-op; `cancelled` не показывается на доске (архивируется), `progress.cancelled` учитывается.
- **Финальный смоук после всех правок:** scratch-хост перезапущен с финальной сборкой; `run-3f111a87` (coding, 4 задачи) прошёл `plan → architecture → impl-frontend → tests`, 2 доработки, финальный гейт `pass`, `completed`; health/state 200. Финальные счётчики: 43/43 тестов, build/typecheck/verify PASS.
- **R1/R2/R3/R6:** финальный гейт теперь явно отклоняет неизвестный вердикт (тест); retry/replan не сбрасывают бюджет ревизий — семантика задокументирована, `finishedAt` очищается; docs-остатки (write-scope overlap, `./client` types, `engines.dsh`, ссылка на отчёт) исправлены; Jev confidence — вероятность выбранного варианта (тест).
- **Reviewer timeout/exception:** в task-review цикл добавлен один повтор (`continue`), затем block/needs_human; в финальном гейте — аналогично; safety (нет auto-pass) сохранён.
- **Jev:** choice confidence берётся из вероятности выбранного варианта (fallback top probability/`confidence`); `apiKeyEnv` ограничен Jev-выделенными именами (`JEV_*`, `JEVSTYLE_*`, `TYPESAFE_*`, `AUTOJEV_*`, `KEV_*`).
- **Artifacts:** `files` в артефактах — только реальные файлы из task-артефактов; demo кладёт write-scope как note «planned write scope (simulated)», не как files.

---

## 3.3. Live-режим в установленном Desktop (HMR, реальные субагенты)

Плагин установлен в рабочий `desktop`-профиль (`~/.dsh/profiles/desktop/package.json`: `link:/Users/alfa/IdeaProjects/dsh-orchestrator` + bundle; бэкап `package.json.bak-orchestrator-20261219-205613`). Запущенный DSH подхватил плагин через HMR: tools `orchestrator_run/status/cancel` появились без перезапуска, `orchestrator_run` demo прошёл. После пересборки с новыми дефолтами ролей HMR-рекомпозиция (изменение `cordis.patch.yml`) перезагрузила плагин — tools были временно недоступны ~3 с, затем вернулись.

Live-прогоны (реальные DSH-субагенты, `ctx.subagents.startActivation`, реальные модели):

| Run | Playbook | Роли/модели (по child-сессиям) | Результат |
|---|---|---|---|
| `run-e1d29d31` | review_only | reviewer → `alfagen/VIP-EVC-DeepSeek-V4.1-Flash` | **needs_human**: subagent `stopReason=error`, TRANSPORT (DNS `alfagen.moscow.alfaintra.net` не резолвится); 6 ретраев провайдера; задача blocked; отменён владельцем. Это подтвердило корректную обработку ошибки — без auto-pass. |
| `run-b11d7459` | review_only | reviewer `deepseek-account/deepseek-flash` → teamlead `deepseek-account/deepseek-flash` | **completed**: 1 задача, 1 раунд ревью, verdict pass, 4 критерия met, findings 1 (minor); `run.completed`. |
| `run-98b12b77` | quick_answer | system-analyst `qwen-tailscale/Qwen3.8-Flash-Next-MLX-Serve-iQ-MLX-4.7bpw` → reviewer `deepseek-account/deepseek-flash` | **completed**: 1 задача, 1 раунд кросс-модельного ревью, verdict pass, 3 критерия met, 5 checks passed; `run.completed`. |

Проверка провайдеров на момент этих прогонов: `qwen-tailscale` (`http://100.69.142.107:8080/v1/models`) → 200; `alfagen.moscow.alfaintra.net` — DNS fail (`trac` Idle, корпоративный VPN не подключён); `my-local-ai.local` (qwen-station LAN) — DNS timeout. После обнаружения JEV-9B и настройки моделей дефолты: smart-роли — `alfagen/DeepSeek V4.1 Flash` primary + `deepseek-account/deepseek-flash` fallback; рабочие — `qwen-tailscale` + fallback; см. §3.4.

Примечание: `orchestrator_run` в live использует вызывающего агента как parent; ревьюер получает `outputSchema`, но для review_only артефакт — это ответ reviewer'а, который затем проверяет teamlead (мета-ревью). Для quick_answer эксперт отвечает, reviewer проверяет; финального гейта нет по дизайну, но независимый pass есть.

## 3.4. JEV-9B Core ML, модели и fallback (live в Desktop)

**Jev.** Фактический сервис найден на машине Qwen Station: `http://100.69.142.107:8011` (Tailscale IP; `my-local-ai.local` из этой сети не резолвится).

- `GET /health` → `{ok:true, ready:true, model:"JEV-9B-CoreML", bucket:256, compute:"gpu"}`; `POST /decide` (алиас `/v1/decide`) → `{ok:true, model:"JEV-9B-CoreML", decisions:[...]}`; `/v1/systemone` и `/v1/models` → 404 (это не TypeSafe-протокол).
- Плагин: режим `auto` с `baseUrl: http://100.69.142.107:8011` определяет протокол по `/health` (`mode: decide`), либо `mode: decide` явно; state сжат (запрос ≤200 символов + hint; описания playbook-опций ≤44 символов), т.к. bucket 256 токенов на вопрос. Первая попытка с длинным state дала `tooLong(tokens: 296, bucket: 256)`; после сжатия — `ok:true`, 17 вопросов, ~1.9–2.8 с.
- Live-маршрут Jev: `run-6bbad6da` — `routing.source='jev'`, `mode='decide'`, `endpoint='http://100.69.142.107:8011/decide'`, `model='JEV-9B-CoreML'`, `confidence=0.9735`, `latencyMs=2818`, `playbookId='quick_answer'`, `reviewDepth='light'`; событие `route.decided: Route: quick_answer via jev`.
- Исправлен баг роутера: уверенное `false` в `needs_code`/`needs_research` раньше трактовалось как `true` (quick_answer превращался в coding); добавлен регрессионный тест. `abstain`/низкая уверенность → heuristic.

**Модели и fallback.**

| Роль | Primary | Fallback |
|---|---|---|
| teamlead, reviewer | `alfagen/VIP-EVC-DeepSeek-V4.1-Flash` (DeepSeek 4.1 Flash) | `deepseek-account/deepseek-flash` |
| solution-architect, system-analyst, researcher, frontend-dev, backend-dev, tester | `qwen-tailscale/Qwen3.8-Flash-Next-MLX-Serve-iQ-MLX-4.7bpw` | `deepseek-account/deepseek-flash` |

- `run-6bbad6da` (Jev → quick_answer, live): эксперт `system-analyst` — `qwen-tailscale` (artifact evidence: `Produced by system-analyst via DSH subagent qwen-tailscale/...`); ревьюер — primary `alfagen` недоступен → fallback `deepseek-account/deepseek-flash` (2 события `task.model_fallback`; `reviewerModel` в обоих раундах = `deepseek-account/deepseek-flash`). Раунд 1: reviewer нашёл **blocker** (ответ оборван, не две фразы) → `revise`; раунд 2: `pass`; run `completed`. Это демонстрирует реальный self-validation цикл и fallback.
- `run-c12fbc80` (review_only, live, `playbookId` задан явно): задача-ревьюер `reviewer` — primary `alfagen` → fallback `deepseek-account` (в artifact evidence: `subagent` + `model fallback`, событие `task.model_fallback`); teamlead-ревьюер — тоже fallback (`Reviewer model alfagen... unavailable; used fallback deepseek-account...`); `pass`, `completed`.
- Primary **Alfagen не проверен live**: `alfagen.moscow.alfaintra.net` не резолвится (`10.171.84.19` не отвечает; `trac info` → `Idle`), поэтому все smart-роли в этих прогонах использовали fallback. После подключения корпоративного VPN нужно повторить live-прогон и убедиться, что primary Alfagen отвечает (fallback при этом не используется).
- Тесты: `modelCandidates` (primary+fallback, дубликат пропускается), JEV-9B `/decide` mock + auto-detect, confident-false noul, Jev confidence; 43/43 PASS (на момент §3.4; актуально 66/66 — §1/§3.12).

## 3.5. UI-фиксы и новые возможности (реальный DSH Web GUI, temp-профиль = desktop-конфиг + credentials)

**Тёмная тема.** В реальном DSH dark обнаружены токены `--dsw-alias-button-primary-fill: #f9fafb` и `--dsw-alias-label-on-color: #fff`; наши `.orch-btn-primary` использовали их → белый текст на почти белой кнопке. Исправлено: primary-кнопки, switch-thumb и mode-card icon используют собственные `--orch-accent` / `--orch-on-accent` (в dark: `#818cf8` + `#0b1020`); DSH-токены кнопок больше не подставляются. Аудит `getComputedStyle` в реальном DSH dark по доске/инспектору/Команде/Скилам/Настройкам/модалке «Новый запуск»: **0 пар «белое на белом»**, primary-кнопки читаемы (скриншоты: `docs/assets/dsh-team-models.png`, `docs/assets/dsh-skills-scout.png`). Остаточные низкие контрасты в аудите — ложные срабатывания на полупрозрачных `accent-soft` фонах и aria-label цветных свотчей без текста.

**Селектор моделей DSH.** `GET /api/orchestrator/models` читает `ctx.llm.listProviders()` / `listModels()`; в temp-профиле (тот же desktop-конфиг + credentials) вернулось **4 провайдера / 5 моделей**: `deepseek-account` (`deepseek-flash`, `deepseek-v4-pro`), `alfagen` (`VIP-EVC-DeepSeek-V4.1-Flash`), `qwen-station` и `qwen-tailscale` (`Qwen3.8-Flash-Next-MLX-Serve-iQ-MLX-4.7bpw`). В «Команда» вместо ручных полей — селекторы «Провайдер» и «Модель» (для DSH-ролей), кнопка «Обновить модели», подсказка «Каталог DSH: 5 моделей у 4 провайдеров. Fallback…»; при недоступном каталоге остаются ручные поля. Проверено Playwright: у `teamlead` выбран `alfagen/VIP-EVC-DeepSeek-V4.1-Flash`, у `solution-architect` — `qwen-tailscale/Qwen3.8-Flash-Next-…`; `modelCandidates`-fallback сохранён. `solution-architect` переведён на Qwen, чтобы ревьюер (DeepSeek) не совпадал с архитектором; предупреждение о совпадении с teamlead остаётся advisory.

**Skill Scout.** Вкладка «Скилы» → карточка Skill Scout (тема + роль + «Найти лучшие скилы»), `POST /api/orchestrator/skills/scout`. Живые прогоны через temp DSH host:

| Запрос | Кандидаты | Анализ | Импорт в карантин | Отклонено риском |
|---|---|---|---|---|
| `postgresql migrations` | 8 | `llm` (`deepseek-account/deepseek-flash`, 8.3 s) | 2 (backfill после уже импортированных) | 0 |
| `react accessibility` (UI-клик) | 7 | `llm` (8.7 s) | 3 | 1 |

- UI-прогон: ввод «react accessibility», роль `frontend-dev`, клик «Найти лучшие скилы» → отчёт, карточки кандидатов (оценка/причина/репозиторий/звёзды/теги/статус), импортированные в «В карантине»; кнопка «Открыть» открыла `accessibility-audit-websites` в редакторе с баннером карантина; счётчик скилов вырос. Скриншот: `docs/assets/dsh-skills-scout.png`.
- Безопасность: `prompt-injection`, `credential-exfiltration`, `pipe-to-shell`, `destructive`, `hardcoded-secret`, `external-script` помечаются и не импортируются; всё импортированное — `quarantined`; `sourceUrl` сохраняется для дедупликации; backfill при повторном запросе. LLM-анализ при сбое/невалидном JSON деградирует в эвристику (`analysis=heuristic`), импорт продолжается; в UI отчёт не содержит сырой JSON. `GITHUB_TOKEN` опционален (анонимные лимиты GitHub); сеть — только GitHub API/raw.
- Тесты: `test/scout.test.ts` (mock GitHub + mock LLM: хороший скил выбран, prompt-injection/pipe-to-shell/exfil отклонены; эвристический fallback).

## 3.6. Итоговый артефакт, редактор и доработки (реальный DSH Web GUI, temp-профиль)

- **API `artifacts/read`:** для demo-run вернул `title: README.md`, `kind: artifact-text`, текст 350 символов (fallback, когда файлов нет); файлы из `artifact.files` (README.md/README.txt в `run.cwd`) читаются как `kind: readme` (код и защита от выхода за workspace; юнит-проверка пути — при наличии файла).
- **API `artifacts/open` (dryRun):** `vscode` → `Visual Studio Code`, `idea` → `IntelliJ IDEA`, оба приложения найдены в `/Applications`; текст материализован в `$DSH_HOME/orchestrator/artifacts/<runId>/README.md`; `opened:false` в dryRun. Смена `editor.default` через `POST /settings` (`idea`) применяется к `openArtifact` без явного `editor`; затем возвращено `vscode`.
- **UI (Playwright, реальный DSH dark):** кнопка «Итоговый артефакт» открыла модальное окно; README 11 строк с нумерацией; кнопки «Открыть в VS Code» / «Открыть в IDEA», подсказка «Редактор по умолчанию: Visual Studio Code»; выделение текста → кнопка «Комментировать выделенное» → комментарий с цитатой/строкой; «Добавить комментарий» → 1 pending; «Отправить на доработку (1)» → новый run `run-4951cb55` (`revisionOf` исходного, `frontend-dev`, скилы `frontend/testing/planning`, финальный гейт `pass`, `completed`); в исходном run появилась запись `rev-…` со статусом `completed`; события `artifact.revision_requested`/`artifact.revision_updated`; скриншот `docs/assets/dsh-artifact-viewer.png`.
- **Тимлид-планировщик:** для demo-источника выбран режим эвристики (`planSource: heuristic`), роль/скилы подобраны по комментариям и playbook; для live-источника вызывается LLM тимлида (`deepseek-account/deepseek-flash` с fallback на `qwen-tailscale`/другую модель; при недоступности — эвристика) — см. примечание ниже о live-проверке в temp-профиле.
- **Ограничения проверки:** реальный запуск VS Code/IDEA не выполнялся (только `dryRun`, чтобы не открывать приложения во время автотеста); запись изменений в реальные файлы репозитория не реализована (revision-run создаёт новый текстовый артефакт); live-планировщик тимлида в temp-профиле зависит от доступности `deepseek-account` (в temp он отдаёт network-ошибку; в рабочем Desktop аккаунт работает); fallback на qwen предусмотрен.

## 3.7. Чат с тимлидом (реальный DSH Web GUI, temp-профиль, demo)

- **Дефолтная вкладка:** после открытия Orchestrator активна вкладка «Чат»; заголовок «Чат с тимлидом», бейдж «По умолчанию: тимлид», подсказка «Лид по умолчанию: Тимлид», 4 примера-подсказки, композер, сегмент «Живой/Демо» (default live).
- **Отправка:** `Демо` → сообщение «Сделай небольшую фичу: добавь экспорт CSV в отчёт по заказам» → `POST /api/orchestrator/chat` 201; user-пузырь; ответ тимлида: маршрут `Coding`, команда `Тимлид · Solution architect · Backend developer · QA / tester · Independent reviewer`, «Строгое ревью · задач: 4»; прогресс `Тимлид ведёт задачу…`, `0/4`, статусы задач; `typing`-дубль отсутствует; `origin: chat`, `mode: demo`.
- **Завершение:** run `run-fb06ce20`: `origin: chat`, `coding`, `completed`, финальный гейт `pass`, задачи `plan/architecture/impl-backend/tests: done`; в чате — «Готово — финальный гейт пройден», итог, excerpt (clamp 3 строки), кнопки «Открыть процесс» и «Итоговый артефакт».
- **Переходы:** «Итоговый артефакт» → модалка (README, 11 строк, кнопки VS Code/IDEA); «Открыть процесс» → вкладка «Доска», выбран chat-run, 4 карточки, request-line; после `reload` — снова вкладка «Чат 1», 1 сообщение, ответ тимлида с результатом (история из `chat.json`/state).
- **API/state:** `state.chat` = 1 turn (`roleId: teamlead`, `runId`, `mode: demo`); `run.origin = 'chat'`; `chat.json` в state-dir; тесты: маршрут `/chat` (201, turn/run) в `test/host.test.ts`.
- **Live-чат:** отдельно не E2E-проверялся в temp (в temp `deepseek-account` отдаёт network-ошибки; live-прогоны не завершались); host использует тот же `createRun(mode: live)` + `createRun`/live-адаптер, что проверенный live quick_answer (§3.3–3.4); в Desktop аккаунт доступен.

## 3.8. UI/UX: дизайн-ревью, отступы, чат (preview + реальный DSH)

- **Метод:** Playwright-замеры `getBoundingClientRect`/`getComputedStyle` на 1600×1000 и 420×900; preview (RU/EN, dark/light) + реальный DSH; полный отчёт — `docs/UI-UX-REVIEW.md`.
- **До правок:** header/main 18 px, panel +2, chat-head +4 → рассинхрон левого края 2–6 px; «Параметры выполнения» — 5 колонок, селект «Редактор по умолчанию» обрезан «Visual Studio C…»; дубли «(опционально) опционально»; дублирующий typing в чате; план чата в 3 колонки с переносом команды; плотные карточки/модалки.
- **После правок (замеры):** `headerPad: 12px 20px 0px`, `mainPad: 10px 20px 18px`; табы x=20, контент (banner/chat-head/panel-intro) x=20; mobile 420: header/main 7 px, content x=7; `overflowX=false` на 1600×1000 и 420×900; composer x=20 шириной 1560; селект редактора показывает «Visual Studio Code» целиком (3 колонки; ≤1100 — 2, ≤640 — 1).
- **Прочие фиксы:** убраны дубли optional у «Рабочей папки» и «Лицензии»; карточки/колонки/баннер/модалки/настройки/роль-карточки/Scout получили единый ритм (20 px gutter, 4/8/12/16, gap 12); чат: план 2 колонки + команда на всю ширину, excerpt clamp 3 строки, без success-toast, busy Enter — no-op, без footer-дубля «Лид по умолчанию», `prefers-reduced-motion`, disabled opacity 0.6.
- **Скриншоты:** preview `docs/assets/dsh-ui-chat.png`, `dsh-ui-board.png`, `dsh-ui-team.png`, `dsh-ui-skills.png`, `dsh-ui-settings.png`, `dsh-ui-new-run.png`, `dsh-ui-mobile-chat.png`; реальный DSH `docs/assets/dsh-chat-empty.png`, `dsh-chat-done.png`, `dsh-chat-process.png`; артефакт — `docs/assets/dsh-artifact-viewer.png`.
- **Ограничения:** реальный Electron-shell/масштабирование ОС не аудировались; независимый `ui-reviewer` не завершил отдельный отчёт (см. `docs/UI-UX-REVIEW.md`); на 420 px табы скроллятся горизонтально; названия ролей в данных — англ.

## 3.9. Второй раунд UI/UX: P0/P1 из независимого аудита (preview + реальный DSH)

- **Focus trap/restore:** `useDialogFocus` (dialog.ts) — Artifact modal (focus close), New Run (focus textarea), Inspector (`role=dialog aria-modal`, focus close); Tab/Shift+Tab не выходят, 10–14 нажатий; restore на триггер («Итоговый артефакт», «Новый запуск», карточка задачи). Аудит preview: ART/NEWRUN/INSP open focus inside, trap=true, restore корректный.
- **Доска + инспектор:** `container-type/name` перенесён на `.orch-board-scroll`; при инспекторе на 1600: scrollW=1078, contentW=1074, lastColRight=1094 ≤ scrollRight=1096; все 6 колонок в видимой области (было 1372 vs 1082, Done/Blocked обрезаны).
- **Мобильные табы 420:** ≤480 скрыты иконки/счётчики, `flex:1 1 0`; cw=sw=404, все 5 табов left 11..409, height=40, overflowX=false (было Settings x=393..478 за краем).
- **Chat revision loop (реальный DSH, demo):** source `run-cf9bebec` → artifacts viewer → строка 2 + комментарий → «Отправить на доработку» → вкладка осталась «Чат»; в чате «Тимлид ведёт доработку…» (progress, plan «Доработка #1: Backend developer · backend, testing, planning, architecture»), затем «Готово — доработка прошла финальный гейт», «Итоговый артефакт (доработка 1)», «Открыть процесс»; revision `run-1e274b3b` completed (`backend-dev`, final `pass`), source revision `completed`; «Открыть процесс» → доска, run-1e274b3b, карточка `revision`; старый Completed не показывается. Скриншоты `dsh-chat-revision.png`, `dsh-chat-revision-running.png`, `dsh-chat-process.png`.
- **Геометрия чата:** `.orch-chat-head` и `.orch-chat-composer` — 980 px по центру; замер headerX=450, composerX=450, w=980; свежий E2E: «Чат 1», результат, «Открыть процесс»/«Итоговый артефакт». Existing-run card в пустом чате при наличии run (preview: 1).
- **Прочее:** busy Enter — no-op + очистка error при завершении; autoscroll только pinned/новый turn; thread `role=log aria-live`; EN-копирайт без «(s)», «Team Lead»/«тимлид», RU «Запуск не найден»; полные примеры-подсказки; light fallback `ink-3 #5b667a`; chat user-meta 10.5/0.9; request-line скрыт на Board/Chat; touch-targets 36/40–44 (частично); `prefers-reduced-motion`.
- **Осталось (P1/P2, M1):** touch-targets не везде 44; light-контраст в реальном DSH (fallback исправлен, DSH-токен может перекрыть); mobile topbar 3 ряда; collapsed-роли Team; полная шкала радиусов; «Jev fallback»/«Живой»; scroll-affordance доски на 420; live-чат отдельно не E2E; роль-титулы из данных на англ.

## 3.10. Инженерные правила, IDE/TS, lint/arch ratchet, TDD и bench

- **IDE-ошибки:** причина — корневой `tsconfig.json` был host-конфигом (исключал `src/client`, `preview`, `test`, без DOM/JSX): IntelliJ показывал десятки ошибок в client/preview. Исправлено: `tsconfig.base.json` (strictest) + корневой solution `tsconfig.json` (все `src`+`preview`+`test`, DOM+JSX) + `tsconfig.build.json` (host, без DOM) + `tsconfig.client.json` (client, без Node). `tsc -p tsconfig.json --noEmit` — **0 ошибок**; `pnpm typecheck` (root+build+client) — 0. Инлайн-подавлений нет; `@ts-*`/`eslint-disable` запрещены и проверяются.
- **Строгий TS:** 71 ошибка strictest-флагов (exactOptionalPropertyTypes, noPropertyAccessFromIndexSignature, noUnused*, noImplicitReturns и др.) исправлена в коде/типах; 0 осталось. `noUncheckedIndexedAccess`, `noNonNul` (ESLint), `as any` — под запретом; `exactOptionalPropertyTypes` отражён в типах (`| undefined` там, где поле очищается).
- **ESLint strict:** `eslint.config.mjs` — strictTypeChecked + stylisticTypeChecked + unicorn + react/hooks/a11y + complexity/perf/import boundaries + запрет подавлений. Auto-fix применён к legacy (31 файл, стилевые правки; 2 регрессии типов исправлены — аугментации `dsh-client-connection`/`sidebar.client`, `findLast`/lib ES2023). Единственный `eslint-disable` (`TeamPanel` exhaustive-deps) удалён: deps исправлены (`[client, t]`).
- **Ratchet (на момент раунда; после skill_review — 710/27, §3.11):** `pnpm lint` — 727 legacy-находок (243 бакета) в baseline, **0 новых**; `pnpm lint:strict` — весь долг; `pnpm arch` — 57 code files, 28 legacy >300 в baseline, 0 новых/роста/нарушений слоёв/подавлений/отсутствующих обязательных файлов; `scripts/check-architecture.mjs`, `scripts/lint.mjs` (baseline сравнение), `scripts/bench.mjs`; новые файлы и rules-тесты — 0 lint-находок. `lint:strict` и `arch` входят в `pnpm verify`.
- **TDD/тесты:** `test/rules.test.ts` (5): arch ratchet PASS + размеры; запрет подавлений/as any; чистота core; новые файлы вне lint-baseline; правила в скилах. Итого **43/43**; `test:watch`, `test:coverage`, `bench` добавлены. `test:coverage` — инструмент, порог-гейт после декомпозиции тестов (M1).
- **Правила/архитектура/скилы:** `AGENTS.md`, `docs/ARCHITECTURE.md` (слои, поток, рецепты, ADR, долг), `docs/DEVELOPMENT_RULES.md`, `docs/TDD.md`, `docs/PERFORMANCE.md`, `CONTRIBUTING.md`, `.editorconfig`; правила в `skills/frontend`, `skills/backend`, `skills/architecture`, `skills/review-code`, `skills/testing`, `skills/delivery`; `skills/README.md`. `pnpm bench` — все hot-path в бюджете (см. §1).
- **Ограничения:** legacy-долг (28 файлов >300, 727 lint) не обнулён — baseline; полная декомпозиция и burn-down — M1 (ARCHITECTURE §9). ESLint-правила `explicit-function-return-type`/unicorn-стилистика отключены точечно в конфиге (не инлайн) как шумные для legacy; strictTypeChecked/сложность/архитектура/подавления — включены. Coverage-порог не гейтится. Реальный IntelliJ после изменения tsconfig не перезапускался (проверено `tsc` и симуляция root-конфига; пользователю — Restart TypeScript Service).

## 3.11. Анализ скила тимлидом (skill_review): TDD, preview E2E и HTTP-маршруты

- **TDD red→green:** `test/skill-review.test.ts` сначала падал (`core/index.ts does not provide an export named parseSkillVerdict`), `test/skill-review-host.test.ts` — `Cannot find module src/host/skill-review.ts`; после реализации — 9/9: промпт/маркер/untrusted-обёртка/обрезка контента; парсер вердикта (plain/fenced/trailing commas, невалидные формы, лимиты); `skill_review` playbook (analyze=teamlead, verify=reviewer зависит от analyze, ревью/финальный гейт, роли); `skillReviewReportFromRun`; primary action; старт run (live/demo, overrides, built-ins/unknown); approve только для completed+final pass+structured approve/revise (reject/unparsed/running/wrong-skill/нет runId → ошибки); delete с run/без; store `removeSkill` (builtin → false), `setSkillTrust`.
- **Preview E2E (Playwright, реальный UI, mock):** «Скилы» → карантинный `csv-export-patterns` → блок «Анализ скила тимлидом» → «Анализ тимлидом» → вердикт «Рекомендую принять», финальный гейт «пройден», summary/answer/рекомендации/риски, run `run-skill-review-1`, задачи `analyze: done, verify: done` → «Согласиться и вывести из карантина» → badge `Сообщество`, карантинных 0, кнопка approve скрыта, остаётся «Удалить скилл»; на втором карантинном скиле — «Удалить скилл» → подтверждение → удаление, карантинных 0, ошибок страницы нет. Скриншот `docs/assets/dsh-skill-review.png`.
- **HTTP-маршруты в реальном DSH (temp, demo-режим, реальный сервис/store):** `POST /skills/review {skillId, mode: 'demo'}` → 201, `run-0320b765`, `playbook: skill_review`, `mode: demo`, задачи `analyze:teamlead`, `verify:reviewer`; run `completed`, финальный гейт `pass`. `POST /skills/review/decision {action:'approve'}` без структурированного вердикта (demo-артефакт — обычный текст) → **400** `bad_request` «Teamlead did not return a structured verdict…», скил остался `quarantined` (approve не прошёл). `action:'delete'` → **200**, скил удалён из state. Маршруты и owner-only обвязка работают.
- **Live-прогон (реальный DSH, temp):** `POST /skills/review {skillId, lang:'ru'}` → 201, `run-2cab2984`, `skill_review`, задачи `analyze:teamlead`, `verify:reviewer`; в temp `deepseek-account` отдаёт network-ошибки, поэтому роли `teamlead`/`reviewer` переключены на `qwen-tailscale`; `analyze:teamlead:in_progress` не завершился за >120 с (DSH-субагент/qwen в temp), run отменён. **Live-завершение skill_review в temp не подтверждено**; пайплайн/промпт/маршруты/решения проверены TDD, preview E2E и demo-прогоном; для live-подтверждения нужен рабочий Desktop/доступная модель (аналогично live quick_answer/review_only в §3.3–3.4).
- **Правила/долг:** новые файлы ≤300 строк и 0 lint-находок; декомпозированы `playbooks.ts` (каталог → `playbooks-catalog.ts`), `api.ts` (→ `api-errors.ts`, `api-parsers.ts`, `skill-review-parsers.ts`), `SkillsPanel.tsx` (→ `SkillLibraryList.tsx` + `SkillReviewPanel`/`SkillReviewReport`), `mock-client.ts` (→ `mock-wait.ts`, `mock-skill-review.ts`); `SkillReviewPanel` разбит на view/actions/report/hook; baselines уменьшены: 28→27 файлов >300, 727→710 lint-находок; `pnpm lint`/`arch` — 0 новых; тесты 52/52.

## 3.12. Добавление участника команды: ручная форма, role_design, TDD и HTTP

- **TDD (14):** `test/role-design.test.ts` (7): промпт (маркер, описание, только доступные скилы/модели, JSON-схема, язык), `parseRoleDraft` (plain/fenced, kind/model/reviewer/caps/ошибки), `roleDraftFromRun`, `role_design` playbook/DAG (analyze teamlead → verify reviewer → teamlead final gate), `review_only`-регрессия, role_design не авто-роутится Jev; `test/role-design-host.test.ts` (5): ручная валидация (title/desc/prompt/kind/skills/quarantine/reviewer canReview/дубль/модель), старт run (overrides, prompt, лимиты описания), идемпотентное применение completed+pass с `originRunId`, отказ для unparsed/unverified/running/не-role_design/карантинного скила/неизвестной модели/fallback/чужого playbook; `test/role-design-store.test.ts` (2): уникальные slug-id и защита built-in, update сохраняет custom/competencies/originRunId.
- **Preview E2E (Playwright):** «Команда» (8 ролей) → «Добавить участника» → «Вручную»: Data engineer, Backend+Testing, компетенции, промпт → «Добавить в команду» → toast «Участник добавлен в команду: Data engineer», ролей 9, карточка `data-engineer` с компетенциями (Dimensional modelling / Idempotent ETL), ошибок нет. Затем «Добавить участника» → «Через тимлида»: описание роли → «Поручить тимлиду» → «Тимлид добавил роль «Дата-инженер» в команду», модель qwen-tailscale/fallback deepseek-account, скилы Planning·Requirements·Architecture, компетенции, run `run-role-design-1`; «Готово» → ролей 10, карточка `Дата-инженер`; скриншоты `docs/assets/dsh-team-add-member.png`, `docs/assets/dsh-team-member-card.png`.
- **HTTP в реальном DSH (temp, реальный service/store):** `POST /roles/create` (systemPrompt+model+skills) → **201**, роль `data-engineer`, `custom: true`, competencies, model qwen; повтор → **409** conflict; неизвестный скил → **400** bad_request; reviewer с `canReview:false` → **400**; `POST /roles` update custom → **200** «Senior data engineer», `custom` и competencies сохранены; `POST /roles/design` → **201**, `run-dd5dcf8a`, `playbook: role_design`, `mode: live`, задачи `analyze:teamlead`, `verify:reviewer`, маркер `Role design for a new team member: Нужен дата…`; run отменён (200) после проверки.
- **Live-завершение role_design в temp не подтверждено:** analyze на qwen-tailscale в temp не завершился; как и skill_review, live-прогон требует рабочего Desktop/модели. Авто-применение проверено host-тестами и preview-моком (host-логика `applyRoleDesignRun` идентична).
- **Долг/правила:** новые файлы ≤300 и 0 lint; TeamPanel 682→635 (вынесены `role-draft.ts`, `Member*`), types 674→635 (`runtime-types.ts`), service 2190→2162 (вынесен `llm-analyst.ts`), store 410→401 (`store-fs.ts`), mock-client 681→672 (`mock-advance.ts`, `mock-options.ts`), playbooks 622→605 (`extra-playbooks.ts`), API расширен в пределах 300 (`api.ts` 293); baselines: lint 710→701, arch 28→27; 66/66 тестов.

## 3.13. Модель тимлида на запуск, tool PR с human gate и публикация

- **Lead model (TDD 4 + HTTP):** `test/lead-model.test.ts`: `leadModel` сохраняется в `run.routing.overrides` через heuristicRoute/applyRoutingOverrides; `resolveRoleForRun` меняет модель только teamlead (fallback сохраняется, другие роли нет); teamlead-ревьюер получает override, независимый reviewer — нет; self-review запрещён; финальный гейт teamlead получает override, при отключённом teamlead — fallback-ревьюер. HTTP temp-DSH: `POST /runs {playbookId:'quick_answer', mode:'demo', overrides:{leadModel:{provider:'qwen-tailscale',model:'Qwen3.8-Flash-Next-MLX-Serve-iQ-MLX-4.7bpw'}}}` → 201, override в `run.routing.overrides`, run completed, роль teamlead не изменена; пустой/нестроковый `leadModel` → 400 `bad_request`. Preview: пикер в New Run (каталог DSH; пометка «локальная»); выбор уходит в live.
- **Tool PR (TDD 11 + реальный PR):** `test/tool-pr.test.ts` (7): промпт (контракт, пути, existing tools, human gate, запреты), парсер/валидатор (валидный draft; bad path/forbidden/no defineTool/duplicate name/wrong tool name), playbook/DAG, `repoPrConfigFromEnv` (github/gitverse/token/base), GitHub/GitVerse адаптер (ветка→файлы→PR, Bearer/API base, ошибки 403, **ни одного merge-вызова**), загрузчик community tools (валидные/битые модули, README). `test/tool-pr-host.test.ts` (4): created + событие `tool_pr.created` + артефакт + saveRun + idempotent `already`; skipped без конфига + ретрай; invalid/unparsed/unsafe/noop; PR body с human-gate чеклистом. **Реальный E2E:** temp-DSH запущен с `ORCHESTRATOR_REPO=jegius/dsh-orchestrator`, `GITHUB_TOKEN`; seeded completed `tool_pr` run (analyze=teamlead, verify=reviewer, final pass) → `POST /api/orchestrator/tools/pr {runId:'run-tool-pr-1'}` → **200 created, PR #1** `https://github.com/jegius/dsh-orchestrator/pull/1`; `gh pr view`: state **OPEN**, mergedAt=null, файлы `src/host/community-tools/orchestrator-health.ts`, `test/community-tool-orchestrator-health.test.ts`, `docs/tools/orchestrator-health.md`; повтор → `already`. PR не мержился — human gate соблюдён. Кандидат инструмента предварительно проверен локально: `tsc`/strict lint/`node:test`/arch PASS (затем файлы убраны из рабочего дерева, чтобы PR оставался единственным путём добавления).
- **Публикация/релиз:** публичный репозиторий `https://github.com/jegius/dsh-orchestrator` (GitHub; push main + tag v0.1.0); GitHub Actions: **CI success**, **Release success**, релиз [v0.1.0](https://github.com/jegius/dsh-orchestrator/releases/tag/v0.1.0) опубликован с ассетами `dsh-orchestrator-0.1.0.tgz` (319,701 байт, SHA-256 `c91372a9…` проверен локально через `shasum -a 256 -c SHA256SUMS`), `SHA256SUMS`, `install-release.sh`; `scripts/package-release.mjs` собирает `dist/dsh-orchestrator-0.1.0.tgz` + `SHA256SUMS`, `scripts/install-release.sh` ставит из архива; CI `.github/workflows/{ci,release}.yml` и `.gitverse/workflows/{ci,release}.yml`; релизный ассет публикуется на тег `v*`. **GitVerse:** токен в `~/.config/cv-gitverse/env` — placeholder (`<personal…>`, `<username>`), API отвечает 401; публикация в GitVerse не выполнена; workflow/PR-адаптер и инструкции готовы (`docs/INSTALL.md`, README).
- **Live-ограничения:** live-прогон `tool_pr`/`role_design`/`skill_review` в temp не завершался (qwen/DSH-subagent), поэтому tool PR проверен на seeded completed run; реальный PR-адаптер, human gate и идемпотентность — на настоящем GitHub. Выбор локальной модели в live-прогоне не проверялся (demo/HTTP + unit).

## 3.14. Интеграция в обычную DSH-сессию (tools + prompt policy + preset)

- **Факт в текущей сессии:** в этой standard-сессии доступны динамические инструменты плагина; prompt-секция «DSH Orchestrator delegation» видна в системном промпте текущего шага. `orchestrator_status({runId:'run-c12fbc80'})` вернул `completed/review_only`; **реальный вызов из этой сессии:** `orchestrator_run({request:'…', playbookId:'quick_answer', mode:'demo'})` → `run-b5491ed0`, `completed`, 1 задача (`answer:system-analyst:done`), 1 review, `orchestrator_status` подтвердил; run появился в state/канвасе. Значит, обычная DSH-сессия может делегировать работу оркестратору по-настоящему (demo; live-механика та же, но live из сессии не проверялся).
- **Prompt-политика:** `src/host/session-prompt.ts` — глобальная секция `orchestrator:session-policy` (order 2850, `interpolate:false`) через `ctx.get('systemPrompt').section(...)` в `ctx.effect` (dispose при HMR); текст: делегировать содержательную работу через `orchestrator_run`, параметры `cwd`/`leadProvider`/`leadModel`, playbooks incl. `skill_review`/`role_design`/`tool_pr`, human gate, `orchestrator_status`/`orchestrator_cancel`, запрет вложенных run из субагентов, не заявлять merge. TDD: 4 теста (`test/session-integration.test.ts`): текст политики; регистрация/диспозер/отсутствие сервиса; `buildOrchestratorRunInput` (cwd/playbook/mode/leadModel/ошибки полупар); `registerOrchestratorTools` с fake ctx/service — `orchestrator_run` получает `leadProvider`/`leadModel`/`cwd` в схеме, `createRun` вызывается с `overrides.leadModel`, `cwd`, `parent=exec.agent`.
- **Preset «Orchestrator Teamlead»:** `cordis.patch.yml` → `preset-orchestrator` (`@deepseek-ai/dsh-agent-preset`, id `orchestrator`, order 4): persona тимлида + agent-instructions/time-context/tool-bash/tool-pwsh/tool-fs/tool-fs-search/tool-jobs/tool-ask-user/tool-todo/compaction. Проверено в temp-DSH: `--dump-config` показывает `preset-orchestrator`; boot без warning/error; web-UI (Playwright, `http://127.0.0.1:38994`): меню режимов новой сессии содержит **Standard / PTC / Minimal / Creator / Orchestrator Teamlead**; выбор «Orchestrator Teamlead» переключает seat и создаёт сессию (скриншот `docs/assets/dsh-session-preset.png`).
- **Ограничения:** live-вызов `orchestrator_run` из обычной сессии в temp не выполнялся (live-модели/DSH-subagent в temp недоступны); demo/HTTP/резолверы и факт доступности tools проверены. Вложенность run из субагентов запрещена prompt-политикой, но не жёстким guard; пресет не монтирует DSH-скилы/office/веб — состав расширяется в `cordis.patch.yml`. Пресет из bundle patch появляется после перезагрузки/перезапуска DSH (HMR кода плагина сам по себе не перечитывает bundle patch).

## 3.15. Кнопка «Итоговый артефакт»: disabled + лоадер до готовности

- **Причина бага:** в `ChatPanel` `artifactRun` падал обратно на `run` при `run.artifact === undefined` (`viewRun.artifact !== undefined ? viewRun : (revisionRun === undefined ? run : undefined)`), поэтому кнопка «Итоговый артефакт» рисовалась и была активна во время running, а `App` рендерил `ArtifactViewer` только при `selectedRun.artifact !== undefined` — клик молча ничего не делал.
- **Фикс:** `artifactRun = viewRun.artifact !== undefined ? viewRun : undefined`; чистая функция `artifactAvailability(hasArtifact, running)` → `ready|generating|unavailable` (`src/client/chat-artifact.ts`, TDD 2 теста: red — `Cannot find module`, green); новые `ChatActions`/`ChatGenerating` (`src/client/ChatArtifactStatus.tsx`) + локальные RU/EN-строки и CSS (`chat-artifact-strings.ts`, `chat-artifact-styles.ts`), чтобы не растить `strings.ts`/`styles.ts`; `ChatPanel` декомпозирован до baseline 381 строки.
- **Поведение:** во время running/planning без артефакта — кнопка disabled (`disabled`, `aria-disabled=true`), спиннер, подпись «Итоговый артефакт генерируется…», tooltip «Артефакт ещё не сгенерирован — кнопка станет доступна, когда run завершится»; в сообщении оркестратора — строка `role=status` со спиннером «Идёт генерация итогового артефакта…» (для revision — «…доработки…»). После completed с артефактом — кнопка активна «Итоговый артефакт», открывает viewer. Терминальный run без артефакта — disabled «Итоговый артефакт недоступен», лоадера нет. Клик по disabled не открывает пустой viewer.
- **Preview E2E (Playwright):** отправка сообщения в чат → через 700 мс: `status=running`, `.orch-chat-generating` (текст + `.orch-spin`, role=status), `.orch-chat-artifact-btn` disabled/aria-disabled/спиннер/подпись «Итоговый артефакт генерируется…», progress «Тимлид ведёт задачу…»; force-клик по disabled → viewer не открыт; после completed: generating исчез, кнопка enabled «Итоговый артефакт», клик → модалка «Итоговый артефакт» (`run-run-1 · Review only`); ошибок страницы/консоли нет. Скриншот `docs/assets/dsh-chat-generating.png`.
- **Бонус:** исправлен subtitle ArtifactViewer: было `run-run-1 · Run {runId} · Review only`, стало `Run run-run-1 · Review only` (передаётся `runId`).

## 3.16. Токены/рассуждения по задаче и защита от зацикливания

- **Учёт токенов:** `src/core/model-usage.ts` — `TokenSample` из DSH `TokenUsage` (`inputTokens`, `outputTokens`, `totalTokens?`, `cacheReadTokens?`, `cacheWriteTokens?`, `reasoningTokens?`) → `ModelUsage` (плюс `requests`, `steps`, `toolCalls`, `models`, `reasoningRequests`). `Task.usage`, `Review.usage`, `Run.usage` (аддитивно; старые run без полей читаются). `src/host/child-observer.ts` слушает `session/event` только своей дочерней сессии (`session.id === childId`): `assistant/message` (top-level `usage` или usage-chunk в stream), `assistant/attempt` (usage из stream — учёт ретраев), `step/start`, `tool/call`; модели берутся из `message.source.provider/model`, иначе binding. `src/host/run-usage.ts` мержит дельты в task/review/run; live-значения видны в polling сразу, при блокировке/ревью/финале run персистится. **TDD:** `test/model-usage.test.ts` (3) — нормализация/суммы/partial reasoning/models/merge; `test/child-observer.test.ts` (3) — токены+reasoning+cache+attempts, фильтр чужой сессии, loop callbacks, dispose.
- **UI:** `TaskUsagePanel` в `TaskDetail` (локальные строки/стили, `TaskDetail` ≤ baseline 543): «Токены и активность модели» — Вход/Выход/Рассуждения/Кэш/Всего (вход + кэш + выход)/Запросов/Шагов (X/120)/Инструментов (Y/240)/Модели, live-пилюля и спиннер «идёт работа», подсказка «Счётчики обновляются по мере ответов модели», строка лимитов (120 шагов · 240 вызовов · таймаут 900 с) и «Итого по run (включая финальный гейт)». Если `reasoningTokens` не пришёл — «— / провайдер не сообщил»; при `blockedReason` с `Loop guard:` — жёлтое предупреждение «Сработала защита от зацикливания: …». Preview E2E (mock usage): live-снимок — Вход 1 144, Выход 83, Рассуждения 45, Кэш 3 464, Всего 4 691 (вход + кэш + выход), Запросов 1, Шагов 3/120, Инструментов 1/240, модель `qwen-tailscale/Qwen3.8-Flash-Next-MLX-Serve-iQ-MLX-4.7bpw`, спиннер 1; после завершения — 1 930/340/175, кэш 4 680, всего 6 950, запросов 2, шагов 5, инструментов 2, модели `qwen-tailscale/…` + `autojev/quality`; 0 ошибок; скриншоты `docs/assets/dsh-task-tokens.png`, `docs/assets/dsh-task-tokens-done.png`.
- **Loop guard (защита от зацикливания):** `src/core/loop-guard.ts` — лимиты по умолчанию 120 шагов, 240 вызовов инструментов, 8 одинаковых вызовов (name+args, нормализация пробелов), 5 одинаковых подряд, 120 вызовов одного инструмента. `test/loop-guard.test.ts` (4): нормальный прогресс не триггерит; 81-й шаг; 161-й вызов; 6-й подряд; 9-й одинаковый; 81-й `bash`; пробелы; изоляция состояний. `test/child-observer.test.ts`: onLoop один раз, 41 шаг, dispose. `test/subagent-child.test.ts` (4): usage-дельты + результат/модель; fallback после ошибки primary (обе попытки учитываются); **loop guard**: 6 одинаковых `tool/call` → reject `Loop guard: repeated identical tool call bash...`, `dispose` вызван 1 раз, fallback не стартует; **abort дедлайна**: reject с причиной `timeout after 5ms during task x`, `dispose` вызван, fallback не стартует.
- **Отмена зависшего subagent:** ранее `withDeadline` отклонял promis, но `activation.result` продолжал ждаться, а `dispose()` вызывался только после его завершения — зависший ребёнок мог пережить таймаут. Теперь `src/host/subagent-child.ts`: `raceWithAbort(activation.result, signal, dispose)` + `Promise.race` с loop-rejection; `dispose()` вызывается в `finally` (идемпотентно, ожидание ограничено 3 с), ошибка цикла не ретраится на fallback. Таймауты: `taskTimeoutMs` 900 с, `reviewerTimeoutMs` 360 с (настраиваются); ревизии/ретраи и guard 1000 итераций driveLoop сохранены.
- **Сверка с реальными событиями DSH:** распакован свежий `~/.dsh/sessions/.../session.v4.jsonl.zstd`: `assistant/message` → `data.usage = {inputTokens: 17455, outputTokens: 1115, cacheReadTokens: 0, cacheWriteTokens: 0, totalTokens: 18570}`, `data.message.source = {kind: 'model', provider: 'deepseek-account', model: 'deepseek-flash', …}`, `step/start` → `{turn, step}`, `tool/call` → `{turn, step, callId, name, arguments}`; парсер observer соответствует этим формам. **Replay-проверка:** все события свежей сессии (1174 `assistant/message` с usage, 1162 `tool/call`) прогнаны через `observeChildSession`: `requests=1174`, `input=3 808 686`, `output=1 741 714` совпали с ручной суммой; `total=550 940 480` включает огромный `cacheRead` (у DeepSeek ~100k/шаг) — поэтому в панели есть ячейка «Кэш» и подпись «вход + кэш + выход»; на этом же replay loop guard сработал на длинной многоходовой сессии (1162 вызова > 160), что подтверждает детектор (для одной задачи порог 240 вызовов/120 шагов). **Важно:** DeepSeek flash в DSH не отдаёт `reasoningTokens` (ключ отсутствует в usage) — панель показывает «— / провайдер не сообщил»; reasoning-токены появятся, только если провайдер/адаптер их вернёт в `TokenUsage.reasoningTokens`.
- **Ограничения проверки:** live `orchestrator_run` в Desktop с реальными токенами не запускался в этом проходе (токен/провайдеры Desktop; temp-провайдеры ранее не завершали live-вызовы); проверены реальные формы событий из персистентной сессии, unit-тесты адаптера с fake activation и preview E2E. Loop guard-предупреждение в TaskDetail не проверялось E2E с реально зацикленным провайдером (юнит-тесты детектора/адаптера + условный рендер).

## 3.17. Live bugfix-прогон оркестратора: диагностика tooling-gap и фикс наследования инструментов

- **Первый live bugfix-прогон** (`run-b949b107`, 2026-12-20 00:39 MSK, playbook `bugfix`, cwd = репозиторий, leadModel = deepseek-account/deepseek-flash): 4 задачи; `reproduce` (tester, qwen-tailscale) завершил артефакт за 26 с, но **без единого вызова файловых/шелл-инструментов** — в артефакте указано: «there is no file-reading, search, or shell/exec tool available in this delegated session» (доступны только `load_workspace_dependencies` и `working_directory`). Ревьюер (deepseek-account fallback после Alfagen) вынес blocker/major и reject; run — `needs_human` (0/4 задач done). Usage при этом учтён: 17 571 input / 11 074 output / 120 776 total, 9 запросов, 10 шагов, 10 tool calls, модели qwen + deepseek; review usage 9 710/9 179/30 537 (2 запроса, 3 шага, 3 tool calls).
- **Причина (подтверждена по сессиям DSH):** `orchestrator_run` передавал `exec.agent` в `createRun({parent})`, но `OrchestratorService.createRun` **не регистрировал** его в `DshSubagentAdapter` (`registerParent` нигде не вызывался). Поэтому `getParent` создавал anchor через `ctx.agents.create` **без пресета** (session `48e24e0f…`: `preset None`, depth 0); дочерние сессии (`811c4032…`, `fa88d4a7…`: depth 1, `preset None`) наследовали пустую композицию без файловых/шелл-инструментов. В live quick_answer/review_only это не проявлялось (автору/ревьюеру инструменты не нужны), но делало live coding/bugfix невозможным.
- **Фикс:** 1) `service.createRun`: при `mode === 'live' && options.parent` вызывается `this.dshAdapter.registerParent(runId, options.parent)` до `drive()` — дочерние активации используют живой агент вызывающей сессии и наследуют его пресет (у root-сессии `standard`, т.е. PTC-`run_code` с полным доступом к файлам/шеллу); 2) `DshSubagentAdapter.getParent`: для запусков без живого вызывающего (UI/HTTP/chat) anchor создаётся через `createAnchor`: `agentPresets.resolve()` → `meta.agentPreset` + `setup(agentCtx => agentPresets.mount(agentCtx, id))`, поэтому дети получают пресет по умолчанию (стандартные инструменты); при отсутствии сервиса пресетов — прежнее поведение.
- **TDD:** `test/live-parent.test.ts` (2): anchor получает `meta.agentPreset='standard'`, `cwd`, `mount` в setup и используется как `parent` активации; зарегистрированный вызывающий агент используется напрямую как `parent` без создания anchor/монтирования пресета. `pnpm test` — 107/107 PASS; lint 0 новых; arch PASS; verify PASS.
- **Статус:** фикс собран и загружен через HMR; повторный live-прогон `bugfix` для проверки появления инструментов у экспертов и выполнения реальной задачи — следующий шаг (см. addendum 13).

## 3.18. Live bugfix после фикса инструментов + финализация guard и таймаута ревью

- **Второй live-прогон** (`run-3a00488b`, playbook `bugfix`, cwd = репозиторий, leadModel deepseek-account, 21:47–21:56 MSK): после фикса наследования инструментов эксперт- tester реально работал в репозитории — дочерние сессии `ce760413…`/`84607c22…` (preset `ptc`, parent = root `session-da78…`) сделали 21 и 37 вызовов `run_code`/`read`; созданы **реальные файлы**: RED-тест `test/nested-orchestrator-run-repro.test.ts` (4 кейса: depth 1/2/demo reject + root control) и отчёт `tests/REPRO-nested-orchestrator-run.md`. Usage задачи: 124 722 input / 51 718 output / 3 637 365 total, 74 запроса, 78 шагов, 79 tool calls (модели qwen + deepseek); артефакт готов за 3.5 мин. Это подтверждает: **live coding/bugfix-эксперты теперь имеют файловые/шелл-инструменты и реально меняют репозиторий**.
- **Новый блокер:** ревьюер не успел: `reviewer execution failed: timeout after 180000ms during review of reproduce` дважды. Причина: primary Alfagen недоступен (~110 с до fallback), а deepseek-ревью большого артефакта не укладывается в оставшиеся ~70 с. Run — `needs_human`, 0 ревью-раундов, 0/4 задач done.
- **Фиксы:** 1) `reviewerTimeoutMs` по умолчанию 180 000 → **360 000** (settings.ts, SettingsPanel, preview mock, docs) — бюджет покрывает failover primary→fallback; 2) **nested-run guard** по RED-тесту оркестратора: в `src/host/tools.ts` до `createRun`/`waitForRun` проверяется `exec.agent?.session?.header?.delegationDepth`; при `> 0` — reject `Nested orchestrator_run calls from subagents are not allowed (delegation depth N). Only the root session agent may start a run.` (live и demo); root/depth 0/undefined/sessionless/demo-без-agent разрешены. Prompt-политика дополнена; `test/nested-orchestrator-run-repro.test.ts` (RED от оркестратора) стал GREEN: 4/4; всего `pnpm test` — **125/125 PASS**; lint 0 новых; arch PASS; verify PASS.
- **Наблюдение по loop guard:** реальный tester потратил 78 шагов из лимита 80 (74 запроса) — запас маленький; рекомендация следующей итерации: поднять `maxSteps` до 120 и `maxToolCalls`/`maxSameTool` до 240/120, сохранив детекторы одинаковых/подряд вызовов (5/8). В этом проходе лимиты не менялись, чтобы не переснимать UI-скриншоты и не расширять scope.
- **Остаётся:** третий live-прогон bugfix после фикса ревью-таймаута (ожидается прохождение review → root-cause → fix → regression → финальный гейт); live fullstack/coding/design/research; nested guard в реальном субагенте (сейчас проверен unit + RED/GREEN тестом).

## 3.19. Замена моделей в команде применяется к старым запускам

- **Проблема:** старый запуск после смены моделей в «Команде» продолжал работать на прежних моделях: `processTask` фиксировал `role`/`reviewerRole` на старте задачи (доработки и review-ретраи шли со старым ревьюером), а per-run `leadModel`-override и снимок `run.limits` (reviewerTimeoutMs 180 с) переживали смену настроек; `run-3a00488b` после ретрая всё ещё упал на `timeout after 180000ms`, хотя дефолт уже был 360 с.
- **Фикс:** (1) автор и ревьюер резолвятся заново из `store.getRoles()` на каждую попытку и каждый review-раунд; (2) `clearLeadModelOverrides` — при обновлении модели роли `teamlead` снимает `routing.overrides.leadModel` у запусков в `planning`/`running`/`needs_human` (fallback и остальные overrides сохраняются; завершённые run не трогаются); (3) таймауты задачи/ревью/финального гейта читаются из текущих `settings.review` (бюджеты ревизий по-прежнему per-run); (4) `run.limits` остаётся снимком для бюджетов/аудита. In-flight запрос в модель не переключается — новая модель применяется со следующей попытки/раунда.
- **TDD:** `test/model-refresh.test.ts` (3): снятие lead-pin только для незавершённых run и только при смене Team Lead; сохранение других overrides/истории; резолв новых моделей ролей после замены. Проверено также на живом кейсе: `run-3a00488b` (retry после фикса инструментов) — `reproduce` прошёл ревью `deepseek-account/deepseek-flash` (pass), `root-cause` упал на старом 180-секундном лимите из снимка run; после фикса live-таймаутов повторный retry использует 360 с.

## 3.20. Сессии чата со сбросом контекста

- **Хранение:** `src/host/chat-store.ts` — `chat.json` v2 `{version:2, activeSessionId, sessions:[{id,title,createdAt,updatedAt,turns}]}`; миграция старого `ChatTurn[]` в сессию `chat-main`; лимит 200 сообщений/сессию; авто-название по первому сообщению; сессии сортируются по `updatedAt`.
- **Сервис/API:** `src/host/chat-service.ts` (`sendChatMessage` в активную/указанную сессию, `createChatSession`, `selectChatSession`), маршруты `POST /api/orchestrator/chat/sessions` (201) и `/chat/sessions/select`, `POST /chat` принимает `sessionId`; state получил `chatSessions` (сводки) и `activeChatSessionId`, `chat` остаётся транскриптом активной сессии. Валидация: пустое сообщение/неизвестная сессия → 400 до создания run.
- **UI:** `ChatSessionBar` в шапке чата (селектор сессий + «Новый чат»), локальные строки/стили; новая сессия очищает видимый контекст и поле ввода, старые сессии доступны в селекторе; в пустой вторичной сессии не показывается чип «существующий run»; `ChatPanel` остался в baseline 381.
- **Проверено:** `test/chat-sessions.test.ts` (4): миграция/персист/перезагрузка/неизвестная сессия; отправка в активную сессию и авто-название; новая сессия → пустой контекст; переключение → восстановление; невалидные запросы не создают run. Preview E2E (Playwright): сессия 1 → 1 обмен; «Новый чат» → 0 обменов, опции «Новый чат» + старая; сессия 2 → 1 обмен; выбор старой → восстановлен «Первый вопрос…»; 0 ошибок; скриншот `docs/assets/dsh-chat-sessions.png`. Не проверялось: реальный HTTP-маршрут в temp DSH отдельным прогоном (тонкая обвязка; store/service покрыты тестами), удаление/переименование сессий в UI.

## 3.21. Loop guard: лимиты подняты по реальному прогону

- Реальный tester в `run-3a00488b` потратил **78 шагов из 80** (74 запроса, 79 tool calls) — запас был минимальным. Лимиты подняты: `maxSteps 80→120`, `maxToolCalls 160→240`, `maxSameTool 80→120`; детекторы одинаковых/подряд вызовов (8/5) сохранены. Обновлены `test/loop-guard.test.ts` (81-й/161-й/121-й кейсы → 121/241/121), `test/child-observer.test.ts`, UI-подписи (3/120, 1/240) и скриншоты `dsh-task-tokens*.png` (пересняты: live 1 144/83/45/кэш 3 464/всего 4 691; done 1 930/340/175/кэш 4 680/всего 6 950). Конфигурация лимитов в Settings остаётся в бэклоге (P0).

## 3.22. Причина «двух строк заголовка» в итоговом артефакте и фикс качества

- **Симптом:** live-прогон `run-8401f407` (чат: «Объясни простыми словами, как работают замыкания в JavaScript», `quick_answer`, qwen + deepseek fallback) прошёл ревью (`pass`) и завершился `completed`; задача `answer` содержала полноценную статью **5 557 символов** (`artifact.content`), но итоговый `run.artifact.content` — только 62 символа: `# Answer the request
# Замыкания в JavaScript — простым языком`.
- **Причина:** `OrchestratorService.aggregateArtifact` собирал `content` как `'# ' + task.title + '
' + task.artifact.summary` — то есть брал **summary (первую строку/заголовок)** вместо полного `content`. Любой run без финального гейта (и любой мульти-задачный run) терял тело артефакта, хотя task-артефакты и ревью были полноценными. Длительность 21:08→22:31 объясняется не пайплайном: первый attempt был прерван HMR-перезагрузкой хоста, после ручного retry attempt 2 прошёл за 2.5 мин (автор 33 с, ревьюер с fallback ~2 мин).
- **Фикс:** новый чистый `src/core/run-artifact.ts` (`buildRunArtifact`): одиночная задача → `content = artifact.content` (полный текст; fallback на summary только если content отсутствует), `summary = artifact.summary` (кратко для чата); мульти-задачный run → полные `content` всех задач под `# title`, `summary = finalSummary + '(x/y tasks done)'`; files/links/evidence объединяются, `demo` сохраняется. `aggregateArtifact` удалён, сервис использует `buildRunArtifact`.
- **TDD:** `test/run-artifact.test.ts` (3): одно-задачный ответ сохраняет полную статью (не только заголовок), мульти-задачный — полные тела + агрегаты, graceful fallback без артефактов/контента и demo-флаг. **Обновлено:** теперь `run.artifact.content` для quick_answer/ревизий содержит полный ответ; чат-сниппет использует полный `content` (excerpt), `summary` остаётся заголовком.
- **Миграция старых артефактов:** `repairRunArtifact` вызывается при загрузке run-ов из `runs/` — завершённые run-ы с «заголовочным» финальным артефактом пересобираются из полного `task.artifact.content` и перезаписываются на диск; уже здоровые и незавершённые run-ы не трогаются. `run-8401f407` после HMR-перезагрузки получает полную статью (5 557 символов) без ручного вмешательства. TDD: +1 тест в `run-artifact` (4).
- **Качество оркестрации:** live-ревью в этом прогоне прошло с 2 minor/nit находками; артефакт-задача была полной. Для «высшего качества» дополнительно: финальный артефакт сохраняет полный текст, мульти-задачные — все разделы; ревьюер и финальный гейт по-прежнему обязательны; регрессия покрыта тестом.

## 3.23. Отмена и удаление запусков

- **Backend:** `RunAction` += `delete_run`; `StateStore.deleteRun(runId)` удаляет run из памяти, `runs/<id>/` с диска, переключает `activeRunId`; `run-delete.ts` (`deleteRunRecord`) дополнительно вызывает `releaseRunner`, удаляет turn'ы чата (`ChatStore.removeTurnsByRun`), чистит `artifactRevisions` у source-run'ов (ревизионные run'ы независимы и остаются), восстанавливает active-run; активный run удалить нельзя — `409 Cancel the run before deleting it.` Отмена — существующий `cancel` (abort драйвера, задачи → cancelled, `releaseRunner`).
- **UI:** `RunLifecycleBar` в верхней панели выбранного запуска: `CancelRunButton` (существующий) + «Удалить запуск» с inline-подтверждением; у активного запуска delete disabled с подсказкой «Сначала отмените активный запуск…»; после удаления выбор переходит на следующий run, артефакт/детали закрываются, тосты «Запуск отменён»/«Запуск удалён». `useRunLifecycle` вынесен из `App` (App 671 ≤ baseline 678); локальные строки/стили.
- **Preview E2E:** активный запуск → delete disabled=true; cancel → подтверждение → тост «Запуск отменён», delete enabled; delete → подтверждение → тост «Запуск удалён», селектор запусков 2→1, выбран следующий run; 0 ошибок; скриншот `docs/assets/dsh-run-delete.png`. **TDD:** `test/run-delete.test.ts` (2): purge файлов, очистка чата, revision-ссылок, active-run, независимость revision-run; `ChatStore.removeTurnsByRun`.

## 3.24. Jev `/decide`: причина `tooLong(tokens: 288, bucket: 256)` и фикс

- **Симптом:** в UI/событии маршрута появлялся `decide-error: decision failed: tooLong(tokens: 288, bucket: 256)`; Jev не давал решение, и run откатывался на эвристику (например, `run-8401f407`, `routing.fallbackReason` = этот текст).
- **Причина (воспроизведена live на JEV-9B `:8011`):** JEV-9B считает токены **на каждый вопрос** (state + вопрос + варианты) и имеет bucket 256. Вопрос выбора playbook содержал 11 вариантов с описаниями (`id — title(24) : description(44)` ≈ 743 символа вариантов) + state 194 + prompt 146 → **288 токенов** > 256. До добавления `skill_review`/`role_design`/`tool_pr` вариантов было меньше и вопрос помещался; новые playbook'и увеличили его до 288.
- **Фикс:** `src/host/jev-decide.ts` (вынесен из `jev-client.ts`, чтобы не растить legacy-файл): варианты playbook — `id — title` с title ≤20 символов и **без описаний**; state — `User request: clip(140)` + короткий hint; role/skill-вопросы сохраняют описания (их токены 84–117, с запасом); при `tooLong` `postDecideWithCompaction` один раз повторяет запрос в compact-режиме (только id вариантов, state ≤80, prompt ≤90). `normalizeDecideAnswers` принимает как полные label'ы (`quick_answer — Quick answer`), так и голые id.
- **Live-проверка (JEV-9B `http://100.69.142.107:8011/health` → `bucket:256`):** «Объясни простыми словами, как работают замыкания в JavaScript» → `ok:true`, токены по вопросам `[179, 84, 86, 107, 103, 96, 100, 102, 98, 99, 97, 109, 109, 117, 116, 110, 115]`, **max 179/256** (было 288/256); `routeFromJev` → `quick_answer`, роли `system-analyst, reviewer`, скилы `requirements, research`, review `light`, confidence `0.984`. Длинный запрос (1250 символов) → `ok:true`, `fullstack` (0.959, strict); через `JevClient.decide` оба запроса `ok:true` без ошибок. Compact-retry проверен unit-тестом (искусственный первый tooLong → второй ids-only запрос проходит).
- **TDD:** `test/jev-decide.test.ts` (5): компактность label'ов/state (без описаний, ≤40 символов), нормализация полных label'ов, `postDecideWithCompaction` retry и форма второго payload'а, `JevClient` с fake fetch (tooLong → compact → ok). `pnpm test` — 125/125; lint 0 новых; arch PASS.
- **Live-подтверждение Jev-фикса (end-to-end):** `run-ea0b6fcf` (запрос про замыкания без явного playbook, live): `routing.source = jev`, `fallbackReason = null`, `playbookId = quick_answer`, confidence `0.984` — предупреждение `decide-error` исчезло. Дополнительно обнаружено: bundle-конфиг `cordis.patch.yml` задавал `reviewerTimeoutMs: 180000`, перекрывая новый дефолт 360 с (поэтому retry `run-ea0b6fcf` снова упал на 180 с); bundle обновлён на `360000`. `run-adb17afa` (live quick_answer с явным playbook) завершился `completed` с полным артефактом 4 241 символ (все разделы статьи на месте).
- **Примечание:** старые run-ы сохраняют исторический `fallbackReason` в событиях/аудите; новые запуски при доступном JEV-9B получают решение и не показывают `decide-error` (Jev badge → connected).

## 3.25. UI: отступы в «Скилах» и DSH-подобный селектор сессий чата

- **Скилы:** у `.orch-skills` не было вертикальных отступов между блоками: intro→toolbar, scout→audit-note и audit-note→layout шли вплотную (замеры до: gaps `[0, 14, 0, 0]`; `scout-card` имел только `margin-top:14px`). Добавлены root-оверрайды в новом `src/client/ui-overrides-styles.ts` (`display:flex; flex-direction:column; gap:12px;` + обнуление margin у scout-card/note/layout), подключены в `App` (стили не трогают legacy `styles.ts`). После: gaps `[12, 12, 12, 12]`; скриншот `docs/assets/dsh-skills-spacing.png`.
- **Чат:** нативный `<select>` в шапке (28 px, системный вид macOS) заменён на кастомный DSH-подобный popover-пикер `ChatSessionPicker` (trigger 32 px + меню `role=listbox` с заголовком сессии, числом сообщений, галочкой активной, hover/selected/focus, закрытие по клику вне/Escape, стрелки/Home/End, возврат фокуса на trigger); «Новый чат» — тоже 32 px (было 28 vs 32). Кнопка/селектор одного размера; в шапке чата нет нативных `<select>`. RU-плюрализация: «1 сообщение / 2 сообщения / 5 сообщений». Файлы: `ChatSessionPicker.tsx`, `ChatSessionBar.tsx`, `chat-session-styles.ts`, `chat-session-strings.ts`.
- **Preview E2E:** skills gaps `[12,12,12,12]`; trigger 32 = newChat 32, native selects 0; меню открывается (1 опция, `aria-selected=true`, «1 сообщение»), Escape закрывает; «Новый чат» → 0 обменов; выбор старой сессии → восстановлен текст; 0 ошибок. Скриншот `docs/assets/dsh-chat-session-picker.png`.

## 4. Canvas в реальном Web GUI (Playwright)

Сценарий: Chromium headless (`chromium_headless_shell-1187`), viewport 1600×1000, locale `ru-RU`, URL с token; закрыть onboarding-модалку «Войдите…» (кнопка «Закрыть»), кликнуть **Orchestrator** в сайдбаре.

Проверено:

- Sidebar содержит пункт **Orchestrator**; клик открывает main-панель.
- Доска рендерится: заголовок «ЦЕНТР УПРАВЛЕНИЯ / Orchestrator», селектор run, бейджи `Jev fallback`, `Онлайн`, `ДЕМО`; вкладки `Доска 7`, `Команда 8`, `Скилы 15`, `Настройки`; pipeline strip; 6 колонок; 7 карточек; финальный гейт.
- Свежий mount: `.orch-inspector` = 0 (детали не открываются сами). Клик по карточке → inspector = 1; закрытие (кнопка/Еscape) → 0.
- Вкладки Команда / Скилы / Настройки рендерятся и работают с реальным API: роли 8, скилы 15, предупреждение о совпадении модели reviewer/автора, редактор SKILL.md, импорт-карантин, Jev/лимиты/Test Jev.
- «Новый запуск» открывает модалку: запрос, режим (Демо/Живой), плейбук, рабочая папка; кнопка запуска.
- Ошибок страницы/консоли: **0** (pageerror + console.error).
- Скриншот реального DSH: [docs/assets/dsh-real-canvas.png](assets/dsh-real-canvas.png).

После финальной сборки клиента (container query: 6 колонок помещаются в 1288px контента DSH; inspector открывается только по клику и закрывается Escape) реальный DSH проверен повторно: inspector=0 после открытия панели, карточка открывает детали, Escape закрывает, вкладки Команда/Скилы/Настройки и модалка «Новый запуск» работают, ошибок консоли 0.

Standalone preview (те же компоненты, мок-клиент): `node scripts/build-preview.mjs && node scripts/serve-preview.mjs`; сценарий `preview/screenshot.mjs` снял RU/EN/dark доску, детали, команду, скилы, настройки → `docs/assets/`. На скриншотах виден mid-flight fullstack-run с задачами во всех колонках, находками blocker/major и blocked-задачей.

---

## 5. Jev

- **JEV-9B Core ML** на `100.69.142.107:8011` проверен live: `/health` (JEV-9B-CoreML, bucket 256), `/decide` (17 вопросов, ~1.9–2.8 с), auto-детект, сжатие state, маппинг `choice`/`noul`/`score`, `route.decided` с `source=jev`, `mode=decide`, `model=JEV-9B-CoreML`; подробности — §3.4.
- JEV-9B — не TypeSafe `/v1/systemone` и не AutoJev; `mode: decide` (или auto по `/health`) выбирает `/decide`; `/v1/systemone` остаётся для Kev/JevStyle/TypeSafe.
- AutoJev :9527 в `auto` не опрашивается; явный `baseUrl` :9527 в `auto` объясняет, что это LLM-router, и предлагает `mode: openai`; в `openai` source = `llm-router`.
- Моками проверено: System One (choice/noul/score), JEV-9B `/decide` + auto-detect, confidence-порог/выбранная вероятность, низкая уверенность/abstain → fallback, noul-порог, additive роли/скилы, guardrails, отсутствие утечки ключа на auto-хост, ошибки сети/мусор → attempt error без исключения, `tooLong` → fallback.
- Kev/JevStyle/AutoJev/TypeSafe hosted live не проверялись; hosted TypeSafe из этой сети отдаёт HTTP 451.

## 6. Что НЕ проверено

- **Live-пайплайны coding/fullstack/bugfix/design/research** с реальными моделями. Проверены live только `review_only` и `quick_answer` (см. §3.3–3.4); остальные playbook'и — M1.
- **Kev/JevStyle/AutoJev/TypeSafe hosted** в реальном запуске (проверен только JEV-9B Core ML); primary **Alfagen/DeepSeek 4.1 Flash** live (VPN отключён; fallback проверен);
- Skill Scout: только GitHub `SKILL.md`; анонимные лимиты GitHub без `GITHUB_TOKEN`; LLM-анализ может деградировать в эвристику; импорт только в карантин (авто-активации нет);
- **чат:** demo-прогон проверен end-to-end в реальном DSH; live-чат отдельно не E2E-проверялся в temp (deepseek-account network);
- **chat artifact state:** проверено preview E2E (generating → disabled/лоадер → completed → viewer); в реальном Desktop после HMR не перепроверялось (GUI требует токен; HMR/сборка выполнены, preview использует те же компоненты);
- **DSH session integration:** live-вызов `orchestrator_run` из обычной сессии в temp не проверялся (модели недоступны); demo/HTTP/резолверы проверены; инструменты доступны в текущей standard-сессии; prompt-секция и пресет «Orchestrator Teamlead» проверены в temp web-UI (меню/выбор); пресет появляется после перезапуска DSH; вложенные run из субагентов запрещены prompt-политикой (не guard); пресет без DSH-скилов/office/веб;
- **lead model / tool PR:** live-прогон `tool_pr` с реальным тимлидом в temp не завершался; PR открыт на seeded completed run в реальном GitHub (PR #1 OPEN, не смержен); GitVerse-публикация не выполнена (placeholder-токен, 401); выбранная локальная модель в live не проверялась; community tools активируются только после merge+rebuild; отдельного OpenAI-совместимого локального runner'а нет — локальная модель = провайдер из каталога DSH;
- **add member:** live-завершение `role_design` в temp не подтверждено (analyze на qwen-tailscale не завершился; run отменён); ручное создание, TDD (14), preview E2E и HTTP-маршруты (201/409/400/400/200) — да; удаление пользовательских ролей в UI не добавлено (роль можно отключить/перенастроить); `role_design` — явный playbook (Jev его не выбирает); компетенции — метаданные/ориентир промпта, отдельного гейта нет;
- **skill review:** live-завершение `skill_review` в temp не подтверждено (analyze не завершился >120 с на qwen-tailscale; run отменён); preview E2E, demo-HTTP (201/400/200) и TDD (9 тестов) — да; `skill_review` — явный playbook (Jev его не выбирает), доступен в New Run picker; встроенные скилы не анализируются/не удаляются; approve только после завершённого run с валидным вердиктом; при неструктурированном ответе — только повтор или удаление;
- **UI/UX:** независимый дизайн-ревьюер не завершил отчёт; замеры и ревью — авторские (lead) в Chromium/preview и temp-Web DSH, без реального Electron-масштабирования ОС;
- полный перезапуск Desktop с новым профилем (HMR-загрузка проверена);
- artifact viewer: реальный запуск VS Code/IDEA (только dryRun + поиск приложений); чтение README-файла из `artifact.files` (код есть; live-проверка текстового артефакта — да); live LLM-планировщик тимлида в temp-профиле (demo-эвристика проверена; в рабочем Desktop аккаунт deepseek-account доступен);
- **Desktop-профиль**: установка в рабочий `~/.dsh/profiles/desktop` и реальный Electron shell. Проверен scratch web-профиль на том же установленном runtime. Скрипт `scripts/install-desktop.sh` проверен на копии профиля (link + pnpm install).
- **HMR/горячая перезагрузка** клиента, React 19, DSH 0.3.x, мульти-пир/remote/TLS.
- **Онлайн-поиск скилов**, SSE, worktree, удалённые воркеры, LLM-планировщик тимлида (для revision-плана реализован; для playbook-плана — шаблон).
- **Verification-команды** из playbook'ов: движок умеет запускать и прикладывать evidence, встроенные playbook'и команд не содержат.
- **Стоимость/качество** на реальных моделях: метрики M1 (first-pass rate, caught/escaped defects, cost/latency) ещё не снимались.

---

## 7. Воспроизведение

1. `cd ~/IdeaProjects/dsh-orchestrator && pnpm install && pnpm build && pnpm typecheck && pnpm test && node scripts/verify.mjs`.
2. Scratch DSH: команды из §2–3; открыть URL с token; при необходимости `curl -b cookies`.
3. Browser: `node /tmp/dsh-real-shot.cjs`-подобный сценарий или вручную; для preview — `preview/screenshot.mjs`.
4. Если порт 38991 занят — взять другой; после проверки остановить background-процесс (`job_kill`/Ctrl-C), чтобы не оставлять сервер.

---

## 8. Независимый аудит

Отчёт независимого ревьюера: [docs/review/M0-REVIEW.md](review/M0-REVIEW.md) (если ещё не создан на момент чтения — см. `docs/review/`). Найденные им дефекты и их статус фиксируются в отчёте и в финальном сообщении.
