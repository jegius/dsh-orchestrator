# Архитектура DSH Orchestrator (baseline, обязательна к соблюдению)

Статус: **действующая**. Любое изменение границ, слоёв, протокола или зависимостей требует обновления этого файла и ADR-записи (раздел 11). Машинная проверка: `scripts/check-architecture.mjs` (`pnpm arch`), `eslint.config.mjs` (запреты импортов), `tsconfig*.json` (изоляция host/client).

## 1. Цели и приоритеты

1. **Производительность** — горячие пути (state poll, HTTP-маршруты, board, chat, run driver) O(n), с ограниченными коллекциями и без лишних аллокаций. Бюджеты: `docs/PERFORMANCE.md`.
2. **Корректность и безопасность** — независимый гейт, owner-only маршруты, валидация на границе, path confinement, никаких секретов в state/логах.
3. **Понятность и сопровождаемость** — маленькие файлы (≤300 строк), один модуль = одна ответственность, явные контракты.
4. **TDD** — поведение закреплено тестами до/вместе с реализацией: `docs/TDD.md`.

## 2. Слои и правила зависимостей

    ┌──────────────────────────────────────────────────────────────┐
    │ DSH Desktop / Web GUI (React 18, Cordis, owner-only routes)  │
    └───────────────▲──────────────────────────────▲───────────────┘
                    │ HTTP /api/orchestrator/*      │ slots (React)
    ┌───────────────┴───────────────┐   ┌───────────┴────────────────┐
    │ src/host — DSH/Node слой     │   │ src/client — React/DOM      │
    │ routes, tools, service,      │   │ App, panels, model, api,    │
    │ store, Jev, adapters, scout  │   │ strings, styles, ui         │
    └───────────────┬───────────────┘   └───────────┬────────────────┘
                    │ импорт core (только)          │ импорт core (только)
                    ▼                               ▼
    ┌──────────────────────────────────────────────────────────────┐
    │ src/core — чистая доменная логика (без Node/DOM/DSH/React)  │
    │ types, settings, roles, skills, playbooks, router, run,      │
    │ review, prompts, demo, board, protocol                       │
    └──────────────────────────────────────────────────────────────┘
                    ▲
    preview/ (dev-стенд: mock-client, mock-data, main, screenshot.mjs)
    test/ (unit/contract/integration; импортирует все слои)
    scripts/ (build, verify, lint/arch ratchet, serve-preview, install)

| Слой | Пути | Может импортировать | Запрещено |
|---|---|---|---|
| core | `src/core/**` | только core (относительные) | node:*, react, @deepseek-ai/*, host, client |
| host | `src/host/**` | core, node:*, @deepseek-ai/* (кроме runtime dsh-client-*), свои модули | client, react, react-dom, runtime dsh-client-* |
| client | `src/client/**` | core, react, react-dom, свои модули | host, node:*, runtime DSH; type-only DSH slot types — только в entrypoint |
| preview | `preview/**` | client, core, react, моки | host, node:* (кроме screenshot.mjs — tooling) |
| test | `test/**` | все слои (в т.ч. host для интеграционных) | — |
| scripts | `scripts/**` | node:* | бизнес-логика (только tooling) |

Импорты внутри репозитория — с расширением `.ts/.tsx` (NodeNext + rewriteRelativeImportExtensions). Type-only импорты DSH допустимы для типов слотов и аугментации connection; runtime-бандл client не содержит DSH/Node.

## 3. Карта модулей

### core (чистый домен)
- `types.ts` — все доменные типы (Run, Task, Review, GateDecision, Artifact, RoleConfig, SkillRecord, ChatTurn, RoutingDecision, настройки, события).
- `settings.ts` — дефолты, strict-валидация и merge настроек (включая editor, Jev, лимиты).
- `roles.ts` — архетипы ролей, модели/fallback, merge ролей.
- `skills.ts` — каталог встроенных скилов из `skills/` (host-загрузчик в `src/host/skills.ts`).
- `playbooks.ts` — 7 playbook'ов, DAG-задачи, review/final-политики.
- `protocol.ts` — HTTP-контракт: `API_ROUTES`, request/response-типы, ошибки.
- `router.ts` — heuristic-роутинг, Jev-ответы → RoutingDecision, guardrails.
- `run.ts` — state machine run/task: begin, submit, review, final gate, cancel, retry, replan.
- `review.ts` — валидация вердикта, gate-матрица, бюджеты, финальный гейт, evidence.
- `prompts.ts` — сборка промптов эксперта/ревьюера/финального гейта.
- `board.ts` — производные для доски (колонки, прогресс, pipeline, метрики).
- `demo.ts` — детерминированный DemoAdapter (симуляция экспертов/ревью).
- `index.ts` — публичный фасад core для host/client/test.

### host (DSH/Node)
- `index.ts` — Cordis Service `OrchestratorService`, inject tools/agents/subagents/llm; регистрация tools и HMR-safe mount/unmount.
- `service.ts` — тонкий фасад `OrchestratorService`: состояние, recovery, создание run, drive/process/finalize, делегирование подсистемам. Вынесенные доменные модули: `artifact-ops.ts` + `artifact-revision.ts`/`revision-plan.ts`/`revision-status.ts` (чтение/открытие артефакта, ревизии, план/статус), `verification-ops.ts` (команды/checks), `run-actions.ts` (cancel/retry/replan/manual/delete), `settings-ops.ts`, `model-catalog.ts` (каталог DSH-моделей), `ops-types.ts` (интерфейсы зависимостей), плюс ранее вынесенные `chat-service.ts`, `chat-store.ts`, `artifact-bundle.ts`, `run-delete.ts`, `role-design.ts`, `tool-pr.ts`.
- `routes.ts` — точные owner-only маршруты DSH (`API_ROUTES`), валидация body, маппинг ошибок; динамических сегментов нет.
- `store.ts` — durable state: settings/roles/skills/chat/active-run/runs/events; атомарные записи, восстановление, лимиты.
- `runner.ts` — интерфейс адаптера задач + DemoAdapter; `runner-dsh.ts` — live DSH-субагенты, `modelCandidates` fallback.
- `jev-client.ts` — JEV-9B/System One/AutoJev транспорт, таймауты, парсинг ответов.
- `scout.ts` — Skill Scout: GitHub search/tree/raw, эвристика/LLM-ранжирование, risk-скоринг.
- `skills.ts` — парсинг SKILL.md/frontmatter, загрузка builtin, hash.
- `tools.ts` — LLM-tools `orchestrator_run/status/cancel` (если выделены).

### client (React)
- `index.tsx` — entrypoint: слоты `main` + `sidebar.panellist`, inject `slots`.
- `App.tsx` — **composition root**: только сборка shell из hooks и чистых view. Бизнес-логика — в hooks: `useAppPolling` (snapshot, adaptive poll 1s/4s, sequence guard), `useAppToasts`, `useRunSelection` (run/task-якоря, focus-restore), `useAppNavigation` (tabs/overlays/клавиатура), `useRunLauncher` (new run/demo), `useTaskActions` (retry/manual accept), `useRunLifecycle` (cancel/delete). Чистые view: `AppHeader`/`AppTopbar`/`AppBrand`/`RunPicker`/`AppTopbarActions`/`AppTabs`, `AppPanels`/`ChatTab`/`BoardTab`, `AppOverlays`, `AppToasts`, `AppBoot`.
- `ChatPanel.tsx` — composition; `chat/` — `useChatController` (draft/mode/send), `useChatScroll` (pinning), `chat-selectors` (pure overview + lead/revision view), `ChatThread`, `ChatLeadMessage`, `ChatLeadParts`, `ChatEmptyState`, `ChatComposer`, `ChatSessionBar`/`ChatSessionPicker`.
- `TeamPanel.tsx`, `SkillsPanel.tsx`, `SettingsPanel.tsx` — composition из hooks (`useTeam*`, `useSkills*`, `useSettings*`) и чистых секций/карточек (`Team*`, `Skills*`, `Settings*`); pure draft/validation — в `*-draft.ts`/`*-model.ts`.
- `Board.tsx` — composition; `board-*` (pure derivations/columns/task view) + `useBoardView` + `BoardPipelineStrip`/`BoardRunBanner`/`BoardFinalGate`/`BoardTaskCard`/`BoardColumn`/`BoardEmptyState`; `TaskDetail.tsx` — composition; `useTaskDetail` + `task-detail-*` (model/sections); `NewRunModal`, `AddMemberModal`, `MemberManualForm`/`MemberDesignPanel`, `SkillLibraryList`/`SkillReviewPanel`, `TaskUsagePanel`, `RunLifecycleBar`.
- `ArtifactViewer.tsx` — composition; `ArtifactTree`, `ArtifactEditor`, `artifact-viewer-hooks/model/comments/strings/styles`.
- `ui.tsx`, `icons.tsx`, `ui-overrides-styles.ts` — примитивы/иконки/локальные оверрайды.
- `model.ts` → `model/` (pure селекторы/форматтеры), `strings.ts` → `strings/` (RU/EN по доменам), `styles.ts` → `styles/` (CSS по секциям) — тонкие агрегаторы с прежним публичным API; импорты `./model.ts`/`./strings.ts`/`./styles.ts` не меняются.
- `api.ts` + `api-*.ts` — HTTP-клиент, парсеры и типы ошибок.

### preview / test / scripts / skills / docs
- `preview/` — standalone стенд на mock-клиенте (без host): `mock-client.ts`, `mock-artifact.ts`, `mock-chat.ts`, `data/` (seed-данные по доменам, агрегатор `mock-data.ts`); `scripts/build-preview.mjs` собирает `preview/dist`.
- `test/` — `core.test.ts`, `host.test.ts`, `scout.test.ts`; node:test + tsx; без сети/LLM.
- `scripts/` — `build-client.mjs`, `verify.mjs`, `check-architecture.mjs`, `lint.mjs`, `serve-preview.mjs`, `install-desktop.sh`.
- `skills/` — 15 встроенных SKILL.md (экспертные + review + delivery); `skills/frontend` и `skills/backend` содержат проектные правила разработки.
- `docs/` — DESIGN, ARCHITECTURE (этот файл), DEVELOPMENT_RULES, TDD, PERFORMANCE, UI-UX-REVIEW, verification, review, research.

## 4. Поток данных

### Создание run
1. UI (`NewRunModal` / `ChatPanel`) → `POST /api/orchestrator/runs` или `/chat` (chat создаёт turn и run с `origin: chat`).
2. `routes.ts` валидирует JSON → `service.createRun / sendChatMessage`.
3. `core/router`: Jev (если включён) → heuristic fallback → `RoutingDecision` (playbook, роли, скилы, reviewDepth).
4. `core/playbooks.expandPlaybook` → `TaskSeed[]`; `core/run.createRunState` → `Run` (DAG, лимиты, события).
5. `stateStore.saveRun` (атомарно) + `events.ndjson`; `drive(runId)` запускает волны задач.

### Исполнение
- `service.driveLoop`: готовые задачи → адаптер (DemoAdapter или DshSubagentAdapter) → `submitArtifact` → независимый reviewer → `core/review.evaluateReview` → pass/revise/reject/escalate → `promoteReadyTasks` → финальный гейт (`recordFinalReview`) → `completed | needs_human`.
- Каждое изменение run сохраняется атомарно; `/state` отдаёт снимок (runs, chat, activeRunId, settings, roles, skills, jev, capabilities).
- UI опрашивает `/state`: 1 с, пока активен любой run; 4 с в покое; мутации возвращают свежий state (sequence guard от stale poll).

### Артефакт и доработка
- `run.artifact` → `POST /artifacts/read|open`; README/файл ищется в `run.cwd` (path confinement), иначе текст материализуется в `$stateDir/artifacts/<runId>/README.md`.
- Комментарии → `POST /artifacts/revisions` → teamlead planning (LLM с fallback → эвристика) → **новый revision-run** (`revisionOf`, stage `revision`, обязательное ревью + финальный гейт) → `source.artifactRevisions[]`; UI (чат/просмотрщик) показывает sub-state последней ревизии.

### Чат с тимлидом
- `ChatTurn` хранится в `chat.json`/state.chat (до 200); ответы тимлида выводятся из связанного run (маршрут, прогресс, итог, ревизия), не дублируются в хранилище. Один активный чат-run: пока он идёт, композер блокирует отправку.

## 5. Владение состоянием и инварианты

- **Единственный писатель:** один процесс host; запись через `StateStore` (atomic temp+rename, очередь `persistChain`).
- **Файлы:** `settings.json`, `roles.json`, `user-skills.json`, `chat.json`, `active-run.json`, `runs/<id>/run.json`, `runs/<id>/events.ndjson`, `artifacts/<runId>/README.md`.
- **Лимиты:** runs в окне 24; события 1000/4 МБ; chat 200; artifact content/summary ограничены; запрос ≤ MAX_REQUEST_CHARS; skill content ≤120 000.
- **Инварианты гейта:** задача не становится `done` без независимого pass-ревью и покрытых критериев; финальный гейт не пропускает незавершённые/непокрытые задачи; manual accept не считается независимым ревью; run не завершается при manual-only задаче.
- **Идемпотентность:** cancel/retry/replan/manual_accept проверяют статус и возвращают no-op/conflict; revision создаёт новый run, не мутируя исходный артефакт.

## 6. Расширение системы (рецепты)

### Новый playbook
1. Тест в `test/core.test.ts` (или новом файле ≤300): route → expandPlaybook → этапы/роли/политики.
2. Определение в `src/core/playbooks.ts` (или отдельном модуле если файл >300): stages, review/final policy, tasks.
3. `router.ts` heuristic/Jev-маппинг; `prompts.ts` при необходимости; UI подхватывает из `BUILTIN_PLAYBOOKS`.
4. `pnpm verify`; обновить DESIGN/README.

### Новый HTTP-маршрут
1. Тест в `test/host.test.ts` (fake service + dispatch, статус/валидация).
2. `protocol.ts`: `API_ROUTES` + request/response-типы.
3. `service.ts`: метод с валидацией; `routes.ts`: точный путь POST/GET, owner-only; `client/api.ts`: метод + парсер; UI.
4. `docs/DESIGN.md` API-таблица; `pnpm verify`.

### Новый UI-экран/панель
1. Тест/сценарий: pure-логика в `model.ts` (unit), UI — Playwright-preview/DSH.
2. Компонент ≤300 строк; строки в `strings.ts` (RU+EN); стили в `styles.ts` (или модуль); доступность (роли, focus, aria, reduced-motion).
3. Только `client → core`; API через `client/api.ts`; никаких host/node.
4. Скриншоты/замеры отступов; `docs/UI-UX-REVIEW.md` при UX-изменениях.

### Новый скил
1. `skills/<id>/SKILL.md` с frontmatter (name, description, version, roles, tags, source: builtin, trust: curated); ≤300 строк; без секретов; проверяемые инструкции.
2. `test/host.test.ts` проверяет загрузку/количество; обновить `skills/README.md`; импорт внешних — только в карантин.

## 7. Обработка ошибок и контракты

- Ошибки API: `OrchestratorError` (`code`, `message`, HTTP-статус) через `routes.ts`; клиент парсит `{error: {code, message}}`.
- Валидация на границе: типы + проверки длины/enum/диапазонов; неизвестные поля игнорируются/отклоняются явно.
- Асинхронность: `AbortSignal` доходит до fetch/run; таймауты Jev/LLM/verify; отмена run отменяет задачи; никаких «висящих» промисов (lint `no-floating-promises`).
- Ошибки адаптеров: fallback модели (primary→degraded) с событием `run.model_fallback`; ошибка/мусор ревьюера → retry → blocked/needs_human; auto-pass запрещён.

## 8. Производительность в архитектуре

- State snapshot: O(runs+tasks) на poll; ≤24 runs; без пересчёта тяжёлых derived в хранилище (derived — в `core/board.ts`/UI memo).
- Хранилище: атомарные записи через очередь; чтение один раз при старте; `Map`/индексы по id; без сканирования всех runs на каждый запрос (использовать `store.getRun`).
- События/история ограничены; артефакты не раздувают state (контент читается по запросу из run/файла).
- UI: poll 1 с только при активном run; memo/derived; список задач/карточек без O(n²); CSS-анимации только transform/opacity; reduced-motion.
- Адаптеры: независимые задачи — параллельно в пределах `maxConcurrentTasks`; независимый I/O — `Promise.all`; последовательные шаги — только при зависимости.
- Бюджеты и профилирование — `docs/PERFORMANCE.md`.

## 9. Технический долг и декомпозиция (baseline)

После архитектурного рефакторинга 2026-12-20 (отчёт: `docs/architecture/REFACTOR-REVIEW.md`) долг существенно сокращён и зафиксирован ratchet-baseline:
- `docs/architecture/file-size-baseline.json` — **13 файлов / 7 720 строк** >300 (было 25 / 22 438): `service.ts` 1193, `test/core.test.ts` 757, `jev-client.ts` 694, `preview/mock-client.ts` 670, `core/types.ts` 636, `core/playbooks.ts` 584, `core/review.ts` 563, `core/router.ts` 515, `test/host.test.ts` 470, `core/run.ts` 463, `scout.ts` 447, `store.ts` 402, `core/protocol.ts` 326. Клиентских legacy-файлов >300 **нет**.
- `docs/architecture/lint-baseline.json` — **431 находка / 140 бакетов** (было 662 / 220; сожжено 80 бакетов); новые находки запрещены, baseline может только уменьшаться.
- Декомпозировано: `styles.ts` → `styles/` (26), `strings.ts` → `strings/` (12), `model.ts` → `model/` (8), `preview/mock-data.ts` → `preview/data/` (21), `ui.tsx` → `ui-pills/ui-review/ui-cancel`; `App/Chat/Team/Skills/Settings/Board/TaskDetail` → hooks + pure views; `service.ts` → 12 доменных host-модулей.
- Остаточный план (M1): (1) `jev-client` → транспорт/парсинг/кандидаты; `scout` → GitHub/LLM/risk; `store` → репозитории; `mock-client` → доменные мутации; (2) `test/core.test.ts`, `test/host.test.ts` → `test/core/*`, `test/host/*` по доменам; (3) `core/types/playbooks/review/router/run/protocol` → доменные файлы + реэкспорт; (4) дальнейший burn-down lint по правилам (restrict-plus-operands, explicit-return, complexity, no-array-index-key); (5) arch-guard на запрет `./api.ts`/async-состояний в презентационных компонентах (после стабилизации структуры).
- Любая декомпозиция: тесты зелёные до/после, поведение не меняется, public API сохраняется (реэкспорт), baseline обновляется `pnpm arch:baseline`/`pnpm lint:baseline` только в сторону уменьшения.

## 10. Тестирование (архитектурно)

- `test/core.test.ts` — pure unit: settings, routing, playbooks, gate, run state machine, prompt invariants, demo lifecycle.
- `test/host.test.ts` — store (temp dir), JevClient (fetch injection), model fallback, DemoAdapter, routes (fake service), artifact/chat route contracts.
- `test/scout.test.ts` — GitHub/LLM mock, risk, heuristic fallback.
- Будущее: выделить тесты в `test/core/*.test.ts`, `test/host/*.test.ts` при декомпозиции (≤300 строк каждый).
- UI/интеграция — Playwright preview + реальный DSH (см. `docs/verification.md`); unit-логика UI — в `model.ts`.
- Подробно: `docs/TDD.md`.

## 11. ADR (ключевые решения)

| # | Решение | Причина / последствия |
|---|---|---|
| A1 | Cordis Service-плагин + exact HTTP-маршруты DSH | контракт DSH 0.2.2; owner-only; id в body; HMR-safe mount/unmount |
| A2 | Чистое ядро `src/core` без Node/DOM | тестируемость, переносимость, запрет утечек слоёв |
| A3 | Один писатель состояния, атомарные JSON + events.ndjson | простота M0; лимиты; SQLite — при multi-machine |
| A4 | Jev — советник, не источник истины; guardrails/heuristic fallback | устойчивость при недоступности/низкой уверенности |
| A5 | Независимый review + финальный гейт; manual accept не считается ревью | self-validation; запрет auto-pass |
| A6 | Artifact revision = новый run (`revisionOf`) c обязательным ревью/гейтом | исходный артефакт не перезаписывается; аудит; чат показывает sub-state |
| A7 | Чат с тимлидом = обычный чат + оркестрируемый run (`origin: chat`) | простой вход; процесс виден на доске/в артефакте; один активный чат-run |
| A8 | Строгий TS/ESLint + ratchet-baseline для legacy | нельзя остановить разработку, но новые нарушения запрещены; долг видим и уменьшается |
| A9 | Редактор по умолчанию (VS Code/IDEA) в настройках; open через macOS `open -a` | безопасный dryRun; path confinement; без запуска приложений в тестах |
| A10 | ROOT `tsconfig.json` — solution для IDE; build/client — отдельные конфиги | IDE видит все файлы с DOM/JSX/strictest; host остаётся без DOM; 0 ошибок TS |
| A11 | Строгий toolchain: ESLint 9 + typescript-eslint 8 + unicorn 60 + react/hooks/a11y + ratchet-baseline; bench; rules-тесты | только devDependencies (runtime-зависимости не менялись); новые правила сразу enforced, legacy-долг видим и уменьшается; альтернатива «сразу всё переписать» отклонена из-за риска регрессий |
| A12 | **Client: container / hook / selector / pure view.** Бизнес-логика (state, effects, API, async, валидация) — только в hooks (`use*`) и чистых селекторах; компоненты — чистый рендер по props; derived-состояние выводится якорями/селекторами без setState-синхронизации в эффектах; refs принадлежат view и передаются в hooks. Legacy-панели/ассеты декомпозированы по ответственности (см. `docs/architecture/REFACTOR-REVIEW.md`) | тестируемость логики без DOM, меньше регрессий при UI-правках; DOM/экспорты/поведение сохранены; baseline только уменьшается |

Новое архитектурное решение → добавить строку в таблицу + обновить `docs/DESIGN.md` при необходимости. Изменение границ слоёв → обновить `scripts/check-architecture.mjs` и `eslint.config.mjs` в том же PR.

## 12. Definition of Done (архитектурная часть)

- Слой и владелец данных определены; импорты не нарушают матрицу; новых циклов нет.
- Файлы ≤300 строк; новые модули — по ответственности; public API сохранён. Client: бизнес-логика в hooks/селекторах, компонент — чистый рендер (без `client.*`/async-состояний/доменных вычислений в JSX), DOM-селекторы/ARIA/тексты сохранены.
- Тесты (red→green) на поведение и негативные кейсы; `pnpm verify` зелёный; `pnpm lint` без новых находок; `pnpm arch` PASS.
- Производительность: сложность и бюджеты проверены; нет неограниченных коллекций/циклов; горячий путь не ухудшен.
- Документация/ADR/строки RU+EN/скриншоты (для UI) обновлены; baseline не вырос.
