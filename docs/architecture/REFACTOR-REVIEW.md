# Архитектурное ревью и рефакторинг плагина (2026-12-20)

Статус: **выполнено** (см. §6 «Результаты»). Базовая точка: `d5b5137`. Скоуп: `src/client`, `src/host`, `preview` (ассеты/моки), документация архитектуры. Поведение и публичные контракты (HTTP-маршруты, DSH tools, экспорты компонентов, DOM-селекторы/ARIA/тексты) не менялись.

## 1. Метод

1. Замер базовой точки: размеры файлов, количество `useState`/`useEffect`/`useRef` и вызовов `client.*` в компонентах, `pnpm arch`, `pnpm lint`, `pnpm test`, состав `file-size-baseline.json`.
2. Ручной разбор потока данных: `App → панели → api/core`; поиск мест, где компонент одновременно: (а) владеет состоянием/эффектами, (б) вызывает транспорт, (в) вычисляет доменные производные, (г) рендерит большой JSX.
3. Сверка с `docs/ARCHITECTURE.md` (слои, `core` без I/O, `client → core`, 300 строк, TDD) и `docs/DEVELOPMENT_RULES.md` §8.
4. Рефакторинг по паттерну **container / hook / selector / pure view**; каждый шаг — поведение-сохраняющий, с проверкой `tsc`, `eslint`, `arch`, `test`, preview-Playwright и сравнением снятых DOM-снимков/сценариев «до».

## 2. Метрики «до» (HEAD `d5b5137`)

| Метрика | Значение |
|---|---|
| Клиентский код | 58 файлов, **17 697** строк |
| Legacy-файлы >300 строк | **25** (суммарно 22 438 строк в baseline) |
| Lint-долг | **662** находки / 220 бакетов (0 новых разрешено) |
| Тесты | 139/139 |
| `src/host/service.ts` | **2 076** строк |
| `src/client/styles.ts` / `strings.ts` / `model.ts` / `preview/mock-data.ts` | 4 843 / 1 557 / 865 / 1 822 |
| UI-компоненты >300 строк | App 673, ChatPanel 381, Board 681, TaskDetail 544, TeamPanel 635, SkillsPanel 702, SettingsPanel 719, ui.tsx 391 |
| Хуки бизнес-логики | 2 (`useRunLifecycle`, `artifact-viewer-hooks`) + hooks внутри `artifact-viewer-comments` |

Смешение рендера и бизнес-логики «до»:

| Компонент | Состояние/эффекты/refs | Прямые вызовы API | Что вычислялось в компоненте |
|---|---|---|---|
| `App` | 5 useState / 5 useEffect / 3 useRef | 3 метода `client.*` | polling + sequence guard, выбор run/task, модалки, toasts, launch/demo, task actions, lifecycle, tab-клавиатура |
| `ChatPanel` | 2 / 3 / 3 | `sendChatMessage` | draft, send-flow, scroll-pinning, derived overview/last revision, lead-view по каждому turn |
| `Board` | 0 / 1 / 0 | — | stage counts, fix-preview/note-text, колонки/прогресс, scroll к выбранной карточке |
| `TaskDetail` | 4 / 1 / 0 | через props | retry/manual-accept flow, reason validation, pending/error, history/content-expand, focus/escape |
| `TeamPanel` | 2 / 2 / 0 | 3 метода | drafts/dirty/saving refs, catalog load, validation/conflict, save flow |
| `SkillsPanel` | 9 / 1 / 1 | 3 метода | draft/dirty, import, scout, filter/count, save/delete/duplicate, review-flow |
| `SettingsPanel` | 3 / 1 / 2 | 2 метода | draft, field validation, save/reset, testJev |

## 3. Архитектурные находки

| # | Severity | Находка | Влияние |
|---|---|---|---|
| F1 | High | **Render + business logic в одном компоненте** (App, ChatPanel, Team, Skills, Settings, TaskDetail): сетевые вызовы, async-состояния, refs и доменные производные живут в JSX-функциях | нельзя переиспользовать/протестировать логику без DOM; любой UI-рефакторинг рискует поведением; высокий порог входа |
| F2 | High | **God-object `OrchestratorService` (2 076 строк)**: драйвер run + review/verification + run actions + roles/skills CRUD + artifacts/revisions + scout + settings/Jev | нарушение SRP; сложно менять независимые подсистемы; тесты вынуждены использовать fake-service целиком |
| F3 | Medium | **God-модули ассетов**: `styles.ts` 4 843, `strings.ts` 1 557, `model.ts` 865, `preview/mock-data.ts` 1 822 | конфликтные правки, плохая навигация, baseline маскирует долг |
| F4 | Medium | **Доменные производные внутри компонентов** (Chat lead-view/revision override, Board stage counts/fix preview, TaskDetail section state) | дублирование, отсутствие прямых unit-тестов, риск рассинхрона с `core` |
| F5 | Low | **Крупные UI-примитивы/тесты**: `ui.tsx` 391, `test/core.test.ts` 757, `test/host.test.ts` 470 | долг; не блокирует основные сценарии |
| F6 | Info | **Позитив:** слои соблюдены (`pnpm arch` — 0 нарушений), `core` чистый, review/final gate инвариантны, `ArtifactViewer` уже декомпозирован (283 строки + `ArtifactTree`/`ArtifactEditor`/`artifact-viewer-*`) — использован как эталонный паттерн | — |

## 4. Целевая архитектура client

```
view (App / Panel / Subcomponent)   — только props → JSX; без вызовов client.*, без async-состояний, без доменных вычислений
        ▲ props/callbacks                  │ события
        │                                  ▼
hooks (useApp*, useChat*, useTeam*, useSkills*, useSettings*, useBoard*, useTaskDetail, useRunLifecycle, artifact-viewer-hooks)
        │  владеют state/useEffect/async/ref-логикой, вызывают client, коммитят snapshot, уведомляют
        ▼
pure selectors/helpers (*-selectors.ts, *-model.ts, *-draft.ts)  — чистые функции без React/DOM/IO; покрываются unit-тестами
        ▼
api (OrchestratorClient) → core (model/board/review/run)          — существующие слои без изменений
```

Правила, закреплённые в `docs/ARCHITECTURE.md` (ADR A12) и `docs/DEVELOPMENT_RULES.md` §8:

1. **Компонент — чистый рендер.** Никаких `client.*`, `fetch`, `useEffect` для загрузки/сохранения, `useState` для серверных данных, доменных вычислений в JSX. Допустимы локальные UI-состояния, не являющиеся бизнес-логикой (например, открыт ли dropdown) — но и они выносятся в хук, если участвуют в сценарии.
2. **Бизнес-логика — в хуках.** Один хук = одна ответственность (polling, toasts, selection, navigation, launcher, task actions, chat controller, team/skills/settings controller, board view, task detail). Хук принимает зависимости явно (`client`, `t`, callbacks) и возвращает данные + действия; JSX не содержит ветвлений бизнес-правил.
3. **Производные — в чистых селекторах.** `*-selectors.ts` / `*-draft.ts` / `*-model.ts`: без React, без I/O; покрываются `node:test`.
4. **Без setState-синхронизации в эффектах.** Состояние выводится (derived) из snapshot/якорей: например, выбранная задача привязана к `runId`, видимость artifact-viewer — к `runId`, для которого он открыт. Эффекты — только внешние подписки (polling, keydown, DOM-скролл/фокус) с cleanup.
5. **Refs принадлежат view.** Если хуку нужен DOM-ref, view создаёт `useRef` и передаёт его в хук; хук не возвращает ref-объекты для чтения в render.
6. **Размеры.** Новые файлы ≤300 строк, функции ≤80, complexity ≤10, ≤4 параметров (объект props = 1 параметр). Legacy-файлы только уменьшаются; baseline обновляется в сторону уменьшения.
7. **Публичные контракты и DOM неизменны.** Экспорты компонентов/пропсов, классы, `id`, `aria-*`, тексты и порядок элементов сохраняются — preview-E2E и пользовательские сценарии не ломаются.

## 5. План рефакторинга (по подсистемам)

| Подсистема | До | После (ответственности) |
|---|---|---|
| App shell | `App.tsx` 673 | `App.tsx` (composition, ~90) + hooks `useAppPolling`, `useAppToasts`, `useRunSelection`, `useAppNavigation`, `useRunLauncher`, `useTaskActions`, `useRunLifecycle` + pure views `AppHeader`/`AppTopbar`/`AppBrand`/`RunPicker`/`AppTopbarActions`/`AppTabs`, `AppPanels`/`ChatTab`/`BoardTab`, `AppOverlays`, `AppToasts`, `AppBoot` |
| Chat | `ChatPanel.tsx` 381 | `ChatPanel.tsx` (~52, composition) + `chat/useChatController`, `chat/useChatScroll`, `chat/chat-selectors` + pure `ChatThread`, `ChatLeadMessage`, `ChatLeadParts`, `ChatEmptyState`, `ChatComposer` |
| Team / Settings / Skills | 635 / 719 / 702 | hooks контроллеров + pure секции/карточки; draft/validation — в чистых модулях; см. §6 |
| Board / TaskDetail | 681 / 544 | `Board` + pure `PipelineStrip`/`RunBanner`/`FinalGateCard`/`TaskCard`/`BoardColumn`/`EmptyState` + `useBoardView`/`board-*`; `TaskDetail` + `useTaskDetail` + pure секции |
| Host service | `service.ts` 2 076 | тонкий фасад + `artifact-ops`, `artifact-revision`, `revision-plan`, `revision-status`, `verification-ops`, `settings-ops`, `model-catalog`, `ops-types` (+ существующие `chat-service`, `artifact-bundle`, `run-delete`, `role-design`, `tool-pr`) |
| Ассеты | styles/strings/model/mock-data | `src/client/styles/*`, `src/client/strings/*`, `src/client/model/*`, `preview/data/*` + тонкие агрегаторы с прежним API |
| Тесты | `client-chat-selectors` новый | + unit-тесты чистых селекторов чата (overview, revision override, роли, busy) |

## 6. Результаты

### 6.1. Метрики «до → после»

| Метрика | До (`d5b5137`) | После | Δ |
|---|---:|---:|---|
| Legacy-файлы >300 строк (baseline) | 25 файлов / 22 438 строк | **13 файлов / 7 720 строк** | **−48% файлов, −66% строк** |
| Lint-долг (baseline) | 662 находки / 220 бакетов | **431 находка / 140 бакетов** | **−35% находок, −36% бакетов**; 80 бакетов сожжено, 0 новых |
| Клиент: файлы / строки | 58 / 17 697 | 201 / 21 516 | +143 файла, +21.6% строк (модульные границы/импорты); все ≤300, крупнейший 296 |
| Клиент: legacy >300 | 11 файлов | **0** | все клиентские legacy-файлы декомпозированы |
| Хуки бизнес-логики | 2 (+ hooks в artifact-viewer-comments) | **27 модулей / 1 915 строк** | вся логика App/Chat/панелей/Board/TaskDetail — в хуках |
| Чистые селекторы/draft-модели | разрозненно в компонентах/`model.ts` | 11 модулей / 1 591 строка + `model/` (8 доменов) | покрыты unit-тестами (чат) и E2E |
| `src/host/service.ts` | 2 076 | **1 193** | −883 (−42.5%), +12 доменных модулей |
| Host: файлы / строки | 33 / 7 041 | 45 / 7 812 | +12 модулей; 4 legacy >300 (было 4, service ужался) |
| `styles.ts` / `strings.ts` / `model.ts` / `preview/mock-data.ts` | 4 843 / 1 557 / 865 / 1 822 | **69 / 99 / 16 / 27** (агрегаторы) | 26 + 12 + 8 + 21 модулей по доменам |
| UI-примитивы `ui.tsx` | 391 | **11** (агрегатор) | 4 presentational-модуля |
| Тесты | 139 | **143** | +4 unit-теста чистых селекторов чата (`test/client-chat-selectors.test.ts`) |
| Бандл клиента | 778.4 KB | 818.4 KB | +40 KB (+5.1%) из-за модульной обвязки; жёсткого бюджета в verify нет |
| `pnpm verify` | PASS | **PASS** | 143/143, lint 431/0 new, arch PASS, 10 artifact checks |

Крупнейшие клиентские файлы после: `styles/chat.ts` 296, `artifact-viewer-hooks.ts` 286, `styles/inspector-content.ts` 285, `ArtifactViewer.tsx` 283, `api.ts` 279. Legacy-остаток: `service.ts` 1193, `test/core.test.ts` 757, `jev-client.ts` 694, `mock-client.ts` 670, `core/types.ts` 636, `core/playbooks.ts` 584, `core/review.ts` 563, `core/router.ts` 515, `test/host.test.ts` 470, `core/run.ts` 463, `scout.ts` 447, `store.ts` 402, `core/protocol.ts` 326.

### 6.2. Что сделано по подсистемам

- **App:** `App.tsx` 673 → **93**; логика — `useAppPolling` (snapshot/sequence guard/adaptive 1s/4s + `.then/.finally` без гонок), `useAppToasts`, `useRunSelection` (run/task-якоря + focus-restore), `useAppNavigation` (tabs/overlays/клавиатура; artifact-видимость выводится из `runId`-якоря вместо sync-эффекта), `useRunLauncher`, `useTaskActions`, `useRunLifecycle`; чистые view — `AppHeader`/`AppTopbar`/`AppBrand`/`RunPicker`/`AppTopbarActions`/`AppTabs`, `AppPanels`/`ChatTab`/`BoardTab`, `AppOverlays`, `AppToasts`, `AppBoot`.
- **Chat:** `ChatPanel.tsx` 381 → **52**; `chat/useChatController` (draft/mode/send), `chat/useChatScroll` (pinning; refs принадлежат view), `chat/chat-selectors` (pure overview + lead/revision view; +4 unit-теста), pure `ChatThread`/`ChatLeadMessage`/`ChatLeadParts`/`ChatEmptyState`/`ChatComposer`. Поведение `clip`/`needs_human`/`failed`/revision-override сохранено 1:1.
- **Team/Settings:** `TeamPanel` 635 → **81**, `SettingsPanel` 719 → **94**; хуки `useTeamController/Catalog/Drafts/Save`, `useSettingsController/Draft/Save/JevTest`; pure `team-role-view`, `settings-draft`, presentational `TeamRole*`, `Settings*Section/Fields/SaveBar`.
- **Skills:** `SkillsPanel` 702 → **65**; хуки `useSkillsLibrary/Draft/Selection/Save/Editor/Import/Scout/Controller`; pure `skills-draft` (effect-free reconciliation выбранного скила), presentational `SkillsToolbar/Notes/ScoutCard/ScoutResult/Library/Editor*`. Ноль `useEffect` в новых файлах.
- **Board/TaskDetail:** `Board` 680 → **85**, `TaskDetail` 543 → **83**; pure `board-model`/`board-task-model`/`board-columns` + `useBoardView`, `task-detail-model`/`task-artifact-model`/`task-actions-model` + `useTaskDetail`; presentational `Board*` и `TaskDetailHeader/Intro/Criteria/Artifact/Review/Identity/Events/Actions`.
- **Host:** `service.ts` 2076 → **1193**, 12 новых модулей: `artifact-ops`, `artifact-revision`, `revision-plan`, `revision-status`, `run-actions`, `role-ops`, `skill-ops`, `settings-ops`, `model-catalog`, `verification-ops`, `scout-ops`, `ops-types`; все 25 публичных методов/сигнатуры/события/ошибки/порядок персистентности сохранены; циклы с await переписаны в эквивалентную рекурсию.
- **Ассеты:** `styles/` 26 CSS-секций (`ORCHESTRATOR_CSS` байт-в-байт 120 581 символ), `strings/` 12 i18n-доменов (723 ключа × 2 локали, 0 value-diff), `model/` 8 доменов (87 экспортов, 0 runtime-diff), `preview/data/` 21 seed-модуль (20 runtime-экспортов; `stepSimulatedRun` 9 прогонов × 4 concurrency × 60 шагов — 0 diff), `ui.tsx` → `ui-pills`/`ui-review`/`ui-review-icons`/`ui-cancel` (+ исправлены 16 legacy-lint находок ui.tsx).
- **Тесты/проверка:** `test/client-chat-selectors.test.ts` (4) — overview, revision override, роли, busy/existing-run; `pnpm test` 143/143; `tsc` (root/client/build) 0 ошибок; lint 431 baseline / 0 new; arch PASS; `pnpm verify` PASS; preview-E2E: smoke **16/16**, `ui-panels-smoke` **79/79**, `skills-smoke` **35/35**, extra **20/20**, artifact-viewer **47/47**, board **20/20** + 11 detail-сценариев, 0 page/console errors; DOM-диффы: Team/Settings/Skills **37/37** и **18/18** снимков идентичны, Board/TaskDetail **24/24 + 9/9** идентичны.
- **Не проверено в рантайме:** сетевые error-ветки (каталог моделей/сохранение/Jev-test/Team no-skills) — в preview mock всегда успешен; это прямые переносы прежней логики (tsc/eslint/test зелёные).

### 6.3. Trade-offs

- Клиентский код вырос на ~22% строк и в 3.5 раза по числу файлов: это цена явных границ (hooks/selectors/views, импорты, props-контракты) и декомпозиции ассетов. Взамен: 0 legacy-компонентов >300, компоненты в среднем ~107 строк, логика тестируема без DOM, DOM/поведение подтверждены снимками и E2E; baseline сокращён на 66% строк.
- Бандл +40 KB (+5.1%) — модульная обвязка; verify не имеет жёсткого лимита, при необходимости — code-splitting/минификация отдельным решением.


## 7. Остаточный долг и следующие шаги

- `src/client/ui.tsx` (391) и `test/core.test.ts` (757) / `test/host.test.ts` (470) — следующие кандидаты на декомпозицию (примитивы UI и тесты по доменам); не входили в критический путь этого прохода.
- Host: `jev-client.ts` (693), `scout.ts` (447), `store.ts` (401), `routes.ts` (279) — декомпозировать по доменам (транспорт/парсинг Jev, GitHub/LLM scout, storage-репозитории).
- Дальнейший burn-down lint-долга по правилам (restrict-plus-operands, explicit-return, complexity) и `model/types/playbooks/review/router` — по плану из `docs/ARCHITECTURE.md` §9.
- Arch-guard: добавить в `scripts/check-architecture.mjs`/ESLint запрет импорта `./api.ts` из презентационных компонентов (после стабилизации структуры) и правило «компонент не импортирует `useState/useEffect`» для новых файлов — отдельным ADR.
