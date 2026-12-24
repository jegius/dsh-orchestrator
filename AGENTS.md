# AGENTS.md — обязательный контракт для агентов и разработчиков

Этот файл — входная точка для любого агента (DSH, Cursor, Claude, Codex, Jev) и человека, который меняет код в `dsh-orchestrator`. Правила ниже **обязательны** (MUST), а не рекомендации. Нарушение = красный ревью и запрет merge.

## 1. Порядок чтения перед любым изменением

1. `AGENTS.md` (этот файл) — краткий контракт.
2. `docs/ARCHITECTURE.md` — слои, границы, поток данных, куда добавлять код.
3. `docs/DEVELOPMENT_RULES.md` — нормативные правила (300 строк, линт, сложность, TDD, безопасность, DoD).
4. `docs/TDD.md` — как писать тесты и red-green-refactor.
5. `docs/PERFORMANCE.md` — бюджеты и правила производительности (приоритет №1).
6. `docs/UI-UX-REVIEW.md` — если меняете UI/UX.

## 2. Золотые правила (MUST)

1. **TDD.** Сначала падающий тест на поведение, затем минимальный код до зелёного, затем рефакторинг. Без теста не принимается production-код (исключение: docs/config/чистый рефакторинг без изменения поведения — и то с зелёными существующими тестами). Для багфикса — сначала regression-тест, воспроизводящий баг.
2. **Максимум 300 строк на код-файл.** Новые файлы >300 строк запрещены. Файл >300 строк нельзя наращивать: сначала декомпозиция по ответственности, потом изменение. Legacy-файлы >300 перечислены в `docs/architecture/file-size-baseline.json`; baseline может только уменьшаться. `pnpm arch` падает на новом oversize, росте или новом нарушении слоёв.
3. **Строжайший TypeScript + ESLint.** `tsconfig.base.json` включает strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, noPropertyAccessFromIndexSignature, noUnused*, noImplicitReturns, noFallthroughCasesInSwitch, allowUnreachableCode:false. `eslint.config.mjs` включает strictTypeChecked + stylisticTypeChecked + unicorn + react/hooks/a11y + complexity/max-lines/no-await-in-loop + архитектурные запреты импортов.
4. **Никаких отключений линта и TS.** Запрещены `eslint-disable`, `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, `as any`. Проблема исправляется в коде/типах/декомпозиции. Архитектурный чекер и `no-restricted-syntax` ловят это автоматически. Менять правило можно только осознанно в `eslint.config.mjs` с обоснованием в PR (не инлайн).
5. **Архитектурные границы.** `core` — чистая логика (без Node/DOM/DSH/React); `host` — DSH/Node/persistence/HTTP; `client` — React/DOM; `preview` — dev-only. Запрещены импорты: core→host/client/node/react/DSH; host→client/react/react-dom/runtime dsh-client-*; client→host/node/runtime DSH; preview→host/node. Type-only импорты DSH slot-типов допустимы в client entrypoint и для аугментации connection в host. Направление зависимостей: `client → core`, `host → core`, `preview → client/core`, `test → всё`.
6. **Сложность и производительность — приоритет №1.** Бюджеты: цикломатическая сложность ≤10, вложенность ≤4, функция ≤80 строк / ≤25 statements / ≤4 параметров, ≤3 вложенных callback. Горячие пути (state poll, route, board, chat progress) — O(n) и без лишних аллокаций; коллекции ограничены (runs 24, events 1000, chat 200, artifact 300KB); независимый I/O — параллельно (не `await` в цикле); никаких неограниченных циклов/очередей. Подробности — `docs/PERFORMANCE.md`.
7. **Никаких новых зависимостей без ADR.** Новая зависимость допустима только при доказанной выгоде, проверке размера/лицензии/безопасности/производительности; фиксируется в `package.json` и `docs/ARCHITECTURE.md` (ADR). Предпочитайте стандартную библиотеку и существующие модули.
8. **Безопасность по умолчанию.** Валидация на границе; owner-only маршруты DSH; id только в body; пути артефактов строго внутри `run.cwd`; никаких секретов в коде/логах/state; никакого `eval`/`new Function`/небезопасного HTML; внешние URL проверяются.
9. **Definition of Done.** Красный тест → зелёный; `pnpm typecheck`, `pnpm lint`, `pnpm arch`, `pnpm test`, `pnpm verify` зелёные (`pnpm verify` теперь HMR-safe: build идёт в temp, live `lib/` не трогается); `pnpm build` — только для деплоя/в isolated worktree, **не** в живом linked-репо (запись `lib/` вызывает DSH HMR: UI плагина закрывается и открывается чат); новые/изменённые файлы ≤300 строк; нет новых lint-находок (baseline не растёт); документация/ADR обновлены; ревью пройдено. Для UI — скриншот/Playwright-проверка ключевых состояний.
10. **Долг не растёт.** Baseline — только для существующего legacy. Нельзя добавлять файл в baseline, увеличивать лимит, отключать правило или скрывать ошибку. Уменьшение долга приветствуется: декомпозируй файл/исправляй правило и обновляй baseline командой (`pnpm arch:baseline`, `pnpm lint:baseline`) в том же PR.
11. **Работа в команде.** У каждого агента — непересекающийся write-scope; общие файлы (`package.json`, `tsconfig*`, `eslint.config.mjs`, `docs/ARCHITECTURE.md`, baseline) меняет только владелец задачи. После параллельных правок — интеграция и полный прогон проверок.
12. **IDE.** Корневой `tsconfig.json` — единый solution-конфиг для IDE (все `src`, `preview`, `test`; DOM + JSX + strictest). Если IDE показывает старые ошибки — перезапустите TypeScript service / переоткройте проект; не добавляйте `@ts-ignore` и не исключайте файлы из проверки. Все ошибки IDE должны быть реальными ошибками кода.

## 3. Куда что класть

| Что | Где | Правила |
|---|---|---|
| Типы, протокол, playbook'и, роутинг, гейт, run-движок, промпты | `src/core/**` | без Node/DOM/DSH/React; чистые функции; тесты в `test/` |
| DSH-адаптеры, store, Jev, Skill Scout, сервис, HTTP-роуты, tools | `src/host/**` | импорт core; без client/react; валидация на границе |
| React-компоненты, строки, стили, клиент API, модель | `src/client/**` | импорт core; без host/node; доступность; i18n RU+EN |
| Preview-стенд и моки | `preview/**` | только dev; не импортировать host |
| Тесты | `test/**` | TDD; без сети/LLM; фикстуры рядом |
| Инструменты/правила | `scripts/**`, `eslint.config.mjs`, `tsconfig*` | сами проходят lint; без инлайн-подавлений |
| Скилы | `skills/<id>/SKILL.md` | frontmatter; встроенные = curated; правила разработки в frontend/backend |
| Документация | `docs/**` | архитектура, правила, TDD, производительность, verification, review |

## 4. Команды

    pnpm install
    pnpm test:watch        # TDD-цикл (node:test watch)
    pnpm test              # все тесты
    pnpm typecheck         # root (IDE/all) + build (host) + client
    pnpm lint              # строгий ESLint с burn-down baseline
    pnpm lint:strict       # сырой строгий ESLint (показывает весь долг)
    pnpm arch              # 300 строк, слои, запреты подавлений
    pnpm build             # live host + client bundle; ТОЛЬКО deploy/isolated worktree (в живом linked-плагине HMR закроет UI/откроет чат)
    pnpm verify            # HMR-safe: build в temp + verify.mjs + typecheck/lint/arch/test; live lib/ не трогает
    pnpm preview:build && pnpm preview:serve
    pnpm arch:baseline     # ТОЛЬКО после декомпозиции/исправления
    pnpm lint:baseline     # ТОЛЬКО после исправления долга

## 5. Legacy-долг (честно)

Проект унаследовал крупные файлы и нарушения строгих правил: 27 файлов >300 строк и 701 lint-находка. Они зафиксированы в `docs/architecture/file-size-baseline.json` и `docs/architecture/lint-baseline.json`; `pnpm lint`/`pnpm arch` не пропускают **новые** нарушения и рост долга. Полная декомпозиция legacy — плановая работа (см. `docs/ARCHITECTURE.md`, раздел «Технический долг»); любой новый или существенно изменяемый код должен быть чистым сразу. **Запрещено** расширять baseline или отключать проверки.

## 6. Ссылки

- Архитектура: `docs/ARCHITECTURE.md`
- Правила разработки: `docs/DEVELOPMENT_RULES.md`
- TDD: `docs/TDD.md`
- Производительность: `docs/PERFORMANCE.md`
- UI/UX: `docs/UI-UX-REVIEW.md`
- Верификация: `docs/verification.md`
- Скилы разработчиков: `skills/frontend/SKILL.md`, `skills/backend/SKILL.md`, `skills/architecture/SKILL.md`, `skills/review-code/SKILL.md`
