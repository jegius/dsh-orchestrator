# Правила разработки (нормативные)

Статус: **обязательно для всех** (агенты и люди). Нарушение = блокирующее замечание ревью. Машинные проверки: `pnpm typecheck`, `pnpm lint` (strict + baseline), `pnpm arch`, `pnpm test`, `pnpm verify`. Архитектура: `docs/ARCHITECTURE.md`. TDD: `docs/TDD.md`. Производительность: `docs/PERFORMANCE.md`.

## 1. Размер файла и декомпозиция (MUST)

- **Максимум 300 строк** на любой код-файл (`src`, `preview`, `test`, `scripts`; docs/skills — не код). Считаются все строки, включая комментарии и пустые.
- Новый файл >300 строк запрещён. Файл >300 строк **нельзя наращивать**: сначала декомпозиция, затем изменение.
- Декомпозиция — **по ответственности**, не «по 300 строк»: компонент → подкомпоненты/хуки; стили → CSS-модули по секциям; строки → i18n-модули по домену; сервис → доменные модули + тонкий фасад; типы → доменные файлы + реэкспорт; тесты → файлы по доменам/сценариям; фикстуры → отдельные модули.
- Публичный API сохраняется (реэкспорт из прежнего модуля), чтобы не ломать импорты; импорты — с расширением `.ts/.tsx`.
- Legacy-файлы >300 перечислены в `docs/architecture/file-size-baseline.json`. Они могут только уменьшаться. Нельзя добавлять запись в baseline, поднимать лимит, исключать файл из проверки. После декомпозиции — `pnpm arch:baseline` (уменьшит baseline) в том же PR.
- Если ты добавляешь функциональность в legacy-файл >300: вынеси новое в отдельный модуль и/или декомпозируй файл; рост baseline запрещён (`pnpm arch` упадёт).

## 2. TypeScript — строжайший режим (MUST)

- Корневой `tsconfig.json` — IDE/typecheck для всех `src`, `preview`, `test`: `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUnusedLocals`, `noUnusedParameters`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `allowUnreachableCode:false`, `allowUnusedLabels:false`, `useUnknownInCatchVariables`.
- `tsconfig.build.json` — host-only (без DOM), `tsconfig.client.json` — client-only (без Node). Оба — строгие; сборка/typecheck проверяют изоляцию.
- Запрещено: `any` (явный и через `as any`), `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, `eslint-disable`, non-null assertion `!` в новом коде (используй проверки/раннее возвращение/локальные переменные), приведение через `unknown as X` без проверки.
- `exactOptionalPropertyTypes`: если поле может очищаться в `undefined`, тип должен явно допускать `| undefined`; не полагайся на неявное.
- Индексация: `obj['key']` для index-signature; для массивов — проверяй длину/элемент (`noUncheckedIndexedAccess`).
- Ошибки: `catch (error: unknown)`; сужай (`instanceof Error`) перед сообщением; не глотай ошибки.
- **IDE:** открой корень репозитория; корневой `tsconfig.json` покрывает всё; если видишь старые красные ошибки — перезапусти TypeScript service (IntelliJ: Restart TypeScript Service / Invalidate caches; VS Code: TypeScript: Restart TS Server). Не подавляй ошибки и не исключай файлы. Ноль ошибок TS — обязательное состояние.

## 3. Линтинг — строжайший, без отключений (MUST)

Конфиг: `eslint.config.mjs`. Включены:
- `typescript-eslint` **strictTypeChecked** + **stylisticTypeChecked** (type-aware);
- `eslint-plugin-unicorn` (correctness/consistency; шумные стилевые правила отключены осознанно в конфиге, не инлайн);
- `react`, `react-hooks` (rules-of-hooks, exhaustive-deps), `jsx-a11y`;
- `@typescript-eslint`: no-floating-promises, no-misused-promises, no-explicit-any, no-non-null-assertion, ban-ts-comment, consistent-type-imports, explicit-function-return-type, restrict-plus-operands, restrict-template-expressions и др.;
- сложность/размер: `complexity ≤10`, `max-depth ≤4`, `max-lines ≤300`, `max-lines-per-function ≤80`, `max-statements ≤25`, `max-params ≤4`, `max-nested-callbacks ≤3`, `no-await-in-loop`, `no-loop-func`, запрет `for...in`/`with`/labels/`eval`/`new Function`/`alert`;
- архитектурные запреты импортов по слоям (см. `docs/ARCHITECTURE.md`); запрет инлайн-подавлений через `no-restricted-syntax`.

Правила:
- **Нельзя** `eslint-disable`, `eslint-enable`, `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error` — ни в коде, ни в тестах, ни в скриптах. Архитектурный чекер и линтер это ловят. Проблема решается кодом, типами или декомпозицией.
- Нельзя «подкрутить» правило под конкретный файл/строку. Изменение конфига правил — только осознанное, с обоснованием в PR и (для ослабления) ADR/записью в этом файле; ослабление ради обхода ошибки запрещено.
- **Baseline:** `docs/architecture/lint-baseline.json` фиксирует только legacy-находки. `pnpm lint` падает на любом новом нарушении или росте счётчика. `pnpm lint:baseline` запускается **только** после реального исправления/уменьшения долга; вручную редактировать baseline нельзя.
- `pnpm lint:strict` показывает весь долг (сырой ESLint); цель M1 — его обнуление и удаление baseline.
- Автофикс (`eslint --fix`) допустим, только если тесты/typecheck/arch зелёные; автофикс не должен менять поведение.
- В новом/изменённом коде — **0 находок** `pnpm lint:strict` для затронутых файлов (кроме строк, которые уже были в baseline и не менялись; любая новая строка должна быть чистой).

## 4. Сложность и производительность — приоритет №1 (MUST)

Бюджеты (проверяются ESLint и ревью):
- цикломатическая сложность ≤10; вложенность ≤4; функция ≤80 строк, ≤25 statements, ≤4 параметров; ≤3 вложенных callback'а;
- алгоритмы на горячих путях (state poll, routing/expandPlaybook, review gate, run transitions, board/chat selectors, routes): O(n) или O(n log n); **запрещены O(n²)** на коллекциях задач/событий/чатов; для поиска — `Map`/`Set` вместо `.find`/`.includes` в цикле; один проход вместо повторных `.filter/.map/.find` по тому же массиву;
- коллекции и циклы ограничены: runs 24, events 1000, chat 200, tasks ≤ maxTasksPerRun (≤50), artifact ≤300KB; никаких `while(true)` без явного лимита/отмены; рекурсия — только с глубиной ≤64 или замени на стек;
- независимый I/O — параллельно (`Promise.all` / `Promise.allSettled`) с ограничением конкурентности; `await` в цикле запрещён (`no-await-in-loop`) для независимых операций; для зависимых — обоснование в комментарии/PR;
- запрещены: синхронный FS/CPU-тяжёлый код в HTTP/UI горячем пути; полное сканирование state на каждый запрос; лишние клоны/сериализация; `JSON.parse(JSON.stringify())` в горячем пути; неограниченные `Promise.all` по пользовательским коллекциям;
- frontend: derived-состояние не дублировать; `useMemo`/селекторы для тяжёлых вычислений; стабильные ключи; без fetch в render; без каскадных setState; списки >100 — виртуализация/пагинация; анимации — transform/opacity; poll 1 с только при активном run;
- backend: валидация O(1)/O(n) на границе; атомарные записи батчами; `AbortSignal`/таймауты; backpressure; не блокировать event loop; лимиты тела/строк; кэшировать каталог моделей/Jev health с TTL;
- любое ухудшение производительности горячего пути требует замера до/после (`pnpm bench`, профилирование) в PR; см. `docs/PERFORMANCE.md`.

## 5. Архитектура (MUST)

- Следуй `docs/ARCHITECTURE.md`: слои, направление зависимостей, владение состоянием, рецепты расширения.
- `core` — чистый; `host` — DSH/Node; `client` — React/DOM; `preview` — dev-only. Нарушение ловит `pnpm arch`/`lint`.
- Новые файлы — по ответственности; публичные контракты — через `protocol.ts`/фасады; без «удобных» импортов внутренностей чужого слоя/домена.
- Новый HTTP-маршрут: протокол → сервис → роут → клиент API → UI → тесты (см. рецепт в ARCHITECTURE).
- Изменение архитектуры/границ/новых зависимостей — ADR в `docs/ARCHITECTURE.md` + обновление чекера/линта в том же PR.

## 6. TDD (MUST)

- Цикл **Red → Green → Refactor**: сначала тест, который падает по правильной причине; затем минимальная реализация; затем рефакторинг при зелёных тестах. Без исключений для production-кода.
- Bugfix: сначала regression-тест, воспроизводящий баг (падает до фикса), затем фикс; в PR/отчёте — evidence red→green.
- Тесты — на поведение через публичный интерфейс, не на внутренности; негативные кейсы, границы, ошибки, отмена, конкурентность/повторы (где применимо); детерминированно (без сети/LLM/реального времени; `now`/`fetch` инъектируются).
- Пиши тест на каждое новое правило/ветку гейта/маршрут/состояние UI; покрытие нового/изменённого чистого кода — цель ≥90% строк и ≥85% ветвей (критичные `review`/`router`/`run` — ≥95% ветвей); общий coverage не должен падать.
- Подробности, структура, фикстуры, анти-паттерны — `docs/TDD.md`.

## 7. Качество кода, безопасность, UX (MUST)

- Именование по смыслу; маленькие функции; ранние возвраты; без «магических» чисел/строк (константы/enum-подобные union); комментарии объясняют «почему», не «что».
- Никаких секретов/токенов/ключей в коде, тестах, state, логах; ключи — только имя env-переменной.
- Валидация входа на границе (длина, enum, диапазон, пути); owner-only маршруты; path confinement; экранирование; без `dangerouslySetInnerHTML`, `eval`, `new Function`, небезопасных URL; SSRF-минимум для импорта.
- Ошибки: осмысленные сообщения, коды, статусы; не раскрывать внутренности/стек в ответах; логировать без PII/секретов.
- UI: все состояния (loading/empty/error/partial/disabled/submitting/success), доступность (роли/имена/focus/клавиатура/контраст/44px на mobile), RU+EN, `prefers-reduced-motion`, измерения отступов и скриншоты; см. `docs/UI-UX-REVIEW.md`.

## 8. Frontend-специфика (React/DOM)

- Только `client → core`; никаких host/node/DSH runtime; DSH slot-типы — type-only в entrypoint.
- Состояние: локальное по умолчанию; поднятие только при необходимости; derived не хранить; эффекты с cleanup/AbortController; без гонок и stale closures; `useCallback`/`useMemo` — только при измеримой пользе.
- **Разделение render/business (обязательно):** компонент — чистый рендер по props (без `client.*`/fetch, без async-состояний и доменных вычислений в JSX); состояние, эффекты, вызовы API, валидация и refs-логика — в hooks (`use*`); чистые производные — в `*-selectors.ts`/`*-model.ts`/`*-draft.ts` и покрываются unit-тестами; UI-сценарии — Playwright-preview/E2E. Один хук = одна ответственность; крупные хуки делятся по сценариям.
- **Derived вместо sync-эффектов:** не синхронизируй state через `useEffect`/`setState`; выводи из snapshot/якорей (например, выбранная задача привязана к `runId`; overlay виден только для своего `runId`). Эффекты — только внешние подписки (polling, keydown, DOM-скролл/фокус) с cleanup/AbortController. Refs создаёт view и передаёт в хук; хук не возвращает ref-объекты для чтения в render.
- Компоненты ≤300 строк: выноси подкомпоненты/хуки; pure-логика — в `model.ts`/селекторы и покрывается unit-тестами; UI — Playwright-preview/E2E. Публичные экспорты/пропсы, DOM-классы, `aria-*` и тексты при рефакторинге не меняются.
- Доступность: семантические элементы, `aria-*`, focus-trap/restore в модалках/инспекторе, `role=log` для чата, клавиатура (Enter/Shift+Enter, Escape), видимый focus, контраст ≥4.5 (light/dark), 44px touch на mobile.
- Стили: токены `--orch-*`; gutter 20px (mobile 7), шкала 4/8/12/16; не хардкодить цвета; новые стили — в модуль/секцию, не раздувать `styles.ts` (legacy >300: новые стили — отдельный модуль с импортом).
- Производительность: без тяжёлых вычислений в render; memo для списков/карточек; ключи стабильные; не создавать контексты/компоненты в render; анимации transform/opacity; poll только при активном run.

## 9. Backend-специфика (Node/DSH)

- Только `host → core`; без client/react/runtime dsh-client-*; node:* — в host/scripts.
- Валидация каждого входа; id — в body (никаких path-сегментов); owner-only; ошибки через `OrchestratorError`.
- Хранилище: атомарные записи (temp+rename), очередь `persistChain`, лимиты (events/runs/chat/artifact), восстановление прерванных run'ов, идемпотентные операции (cancel/retry/replan/manual_accept), никаких частичных записей.
- Асинхронность: `AbortSignal`/таймауты для LLM/Jev/verify; ограниченная конкурентность; без необработанных promise; без блокировки event loop.
- Внешние вызовы: Jev/LLM/GitHub — таймауты, ретраи с backoff (где безопасно), fallback; ключи — env; URL/redirect/размер/контент-проверки; никаких секретов в логах.
- Производительность: O(1) доступ к run по id; не сканировать все runs; индексы/Map; батчи; лимиты; замеры.

## 10. DoD и ревью

Перед merge/сдачей:
- [ ] Тест(ы) написаны первыми и падали по правильной причине (red→green evidence).
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm arch`, `pnpm test`, `pnpm verify` — зелёные (`pnpm verify` HMR-safe: build в temp, live `lib/` не трогает). `pnpm build` — только для деплоя/в isolated worktree, не в живом linked-плагине (иначе DSH HMR закроет UI плагина и откроет чат).
- [ ] Новые/изменённые файлы чисты по `lint:strict`; baseline не вырос; файлы ≤300 (или декомпозированы).
- [ ] Архитектура: слои/импорты/контракты соблюдены; новые зависимости — ADR.
- [ ] Производительность: сложность/бюджеты проверены; нет O(n²)/неограниченных коллекций; замер при риске.
- [ ] Безопасность/валидация/ошибки/отмена/лимиты; секретов нет.
- [ ] UI: состояния/доступность/RU+EN/скриншоты/замеры; либо backend: контракт/ошибки/идемпотентность/лимиты.
- [ ] Документация обновлена (ARCHITECTURE/DESIGN/README/verification/ADR); baseline уменьшен, если долг закрыт.

Ревьюер обязан проверять эти пункты и отклонять PR с инлайн-подавлениями, ростом baseline, O(n²) на горячем пути, отсутствием тестов или нарушением слоёв.

## 11. Исключения и изменения правил

- Единственный способ отступить от правила — **изменить правило явно** в этом файле/конфиге с обоснованием, оценкой риска и (для архитектуры/зависимостей) ADR; инлайн-исключения запрещены.
- Baseline — не исключение из правил, а учёт унаследованного долга; он не может расти.
- Правила пересматриваются при изменении требований/масштаба; предложения — через PR с обновлением AGENTS/ARCHITECTURE/RULES/TDD/PERFORMANCE и скилов.

## 12. Скилы разработчиков

Правила зашиты в `skills/frontend/SKILL.md` и `skills/backend/SKILL.md` (адаптированно: фронт — компоненты/состояния/доступность/производительность рендера; бэк — контракты/транзакции/лимиты/идемпотентность), а также в `skills/architecture/SKILL.md` и `skills/review-code/SKILL.md`. При изменении правил обновите скилы и `skills/README.md`.
