# Системный анализ: публикационная готовность DSH Orchestrator (run-6bb3f7a1)

Стадия: analysis · роль: system-analyst · артефакт attempt 14 (полный; ревью rounds 2–4 — pass без блокирующих/major; все nit-находки закрыты: AC-R8/AC-R19 в §5, атрибуция 180/360 в NFR3 — stall/reviewer watchdog, «358» атрибутирована строкам 22/31 STATUS, `packages/` описан как существующий и пустой; attempt 11–13 были прерваны хостом после полной ре-верификации (artifact guard §3.91 теперь принимает краткий артефакт со ссылкой на канон — полная публикация inline, как здесь); attempt 14 — ре-верификация всех 14 фактов на HEAD d2fa768 (gh 401 / README 398 / baselines 12 и 429 / spikes 54M / tests 101 и счётчик 534 / origin синхронен / write-guard :77-78 / ask_lead :238,:272 / STALL_TIMEOUT_MS :11 / reviewerTimeoutMs :15), содержательных изменений нет; git.pushed — обязательство хоста (pre-review доставка docs-стадий), описано в §Result).
Вход: запрос пользователя (9 пунктов) + комментарии 1–4 + канон плана `docs/plans/PLAN-publish-readiness.md` (attempt 39).
Артефакт — только анализ: акторы, потоки, требования, ограничения, edge cases, допущения, измеримые критерии приёмки, NFR, риски, открытые вопросы. Архитектура, код и тесты — вне компетенции этой стадии (handoff architect / developers / QA / documentation / teamlead).

---

## 0. Интент и разбор запроса

**Интент (1–2 предложения):** владелец плагина хочет опубликовать `dsh-orchestrator` как международно-читаемый open-source проект: README по общепринятым стандартам на английском, MIT-лицензия, настроенный репозиторий, публичный GitHub-бэклог с roadmap-схемой, реальные (не декоративные) метрики качества в README, полный каталог текущих и будущих фич, плюс новая фича получения дополнительной информации (от автора запроса и из интернета), необходимая кодовая база — очищенная и отрефакторенная по правилам самого оркестратора.

Разделение «проблема пользователя vs предложенное решение»:
- Проблема: плагин функционально зрелый (см. `docs/STATUS.md`), но **непригоден к публикации** — RU-only README, `UNLICENSED`, `private: true`, нет GitHub-бэклога/roadmap, нет витрины метрик, gh-доступ невалиден, мусор в репозитории, легаси-долг.
- Предложенное решение пользователя — конкретный список действий (README/issues/MIT/roadmap/замеры/фича). Он принят как объём работ; анализ ниже не расширяет его молча, а делает каждый пункт проверяемым.

**Трассировка пунктов запроса → требования:**

| # | Пункт запроса | Требования |
|---|---|---|
| 1 | EN README международно-готовый | R1, R2, AC-R1, AC-R2 |
| 2 | Бэклог + GitHub issues + roadmap-схема | R3, R4, AC-R3, AC-R4 |
| 3 | Реальные замеры качества → статистика в README | R5, AC-R5 |
| 4 | README по стандартам | R1, R2 |
| 5 | MIT лицензия | R6, AC-R6 |
| 6 | Настроить репозиторий | R7, AC-R7 |
| 7 | Полное описание текущих и будущих фич | R8, AC-R8 |
| 8 | Изменения в кодовой базе при необходимости | R9–R12 (cleanup/refactor/git-meta), R13–R17 (фича) |
| 9 | Фича доп. информации (от просившего / из интернета) | R13–R17 |
| Комм. 1 | Чистка мёртвого кода/мусора | R9, AC-R9 |
| Комм. 2 («да нужно») | Публичная visibility, Releases — да | R18, AC-R18 |
| Комм. 3 | Рефакторинг по правилам оркестратора | R10, AC-R10 |
| Комм. 4 | Вариант A: роли пишут root-файлы сами | R19, AC-R19; статус: механизм уже в HEAD (см. §3 факт 11) |

---

## 1. Акторы и сценарии

### 1.1 Акторы

| Актор | Роль в системе | Что ему нужно |
|---|---|---|
| **Владелец плагина (jegius/пользователь)** | публикует, принимает гейт | merge-ready контент в репо, gh-операции, approve/merge |
| **Внешний potential user (EN-аудитория)** | читает README, ставит плагин в DSH | понятный install/usage/config/license, честный статус, метрики |
| **Контрибьютор (open-source)** | берёт issue, шлёт PR | CONTRIBUTING, шаблоны, labels, читаемая roadmap, CI-правила |
| **Пользователь-оператор плагина (DSH-сессия)** | вызывает `orchestrator_run` | фича доп. информации: ask_lead (вопрос автору) + internet lookup |
| **Run-агенты (teamlead/experts/reviewer)** | исполняют этот run | write-scope на root-файлы (Вариант A), gh-креденшалы для issues |
| **CI (GitHub Actions)** | верифицирует PR | воспроизводимые команды `pnpm verify` и т.п. |
| **gh CLI / GitHub API** | исполняет issues/labels/visibility/release | валидный токен (блокатор) |

### 1.2 End-to-end сценарии (journeys)

**J1. EN-читатель находит репозиторий → ставит плагин.**
Entry: GitHub repo page → README (badges, TOC, «What it is», install, usage, config, metrics, license) → `docs/INSTALL.md` → установка → первый run.
Success: пользователь за ≤15 минут понимает, что делает плагин, и воспроизводит install без обращения к владельцу. Языковой барьер: весь publishable-контент EN (RU-доки допустимы как вторичные).

**J2. Контрибьютор берёт задачу.**
Entry: README → «Roadmap» (схема) → GitHub Issues (labels: `enhancement`/`bug`/`good first issue`) → issue с acceptance criteria → CONTRIBUTING → PR → CI зелёный → review.
Failure-пути: issue не воспроизводим (нет env-секций) → issue-шаблон требует воспроизведение; PR нарушает правила → CI (verify/arch/lint) блокирует.

**J3. Владелец читает метрики качества.**
README «Quality metrics»: таблица/секция с командами, дата замера, условия, сырые числа (`pnpm test` count, `pnpm verify` status, бандл KB, покрытие playwright E2E, live-run статистика). Число обязано быть воспроизводимым командой; запрещены «красивые» оценки без команды.

**J4. Фича доп. информации (пункт 9) — основной journey оператора.**
Триггер: агенту/задаче не хватает информации или credentials.
- Ветка A (уже существует частично): `ask_lead` → teamlead → chat → пользователь отвечает → run продолжается. Прототип в HEAD: `src/host/tools.ts:238`.
- Ветка B (новая): **internet lookup** — поиск/чтение внешних источников по запросу агента (аналог Skill Scout `src/host/scout.ts`, но общий механизм).
Success: агент получает ответ и завершает задачу без угадывания; ответ не содержит секретов; источник (URL или автор запроса) фиксируется в evidence.

**J5. Run-агенты пишут root-файлы (Вариант A).**
Teamlead/documentation-роль с явным writeScope `README.md`, `LICENSE`, `.github/` записывает publishable-контент → run коммитит и пушит → review/гейт. Механизм `ROOT_DOC_SCOPES`/`ROOT_CODE_SCOPES` (`src/core/write-guard.ts:77-78`) уже в HEAD; requirement — использовать его, а не перепроектировать.

**J6. gh-операции публикации (блокатор).**
Владелец чинит токен → gh создаёт issues/labels/roadmap issue → visibility public → Release v0.1.0 (или следующий). Пока токен невалиден (см. §3 факт 1) — gh-зависимые шаги обязаны блокироваться честно (`blocked` + точная команда/вывод), а не имитировать успех.

---

## 2. Функциональные требования (приоритет: MUST/SHOULD/COULD/OUT)

### Блок A. README и витрина (пункты 1, 3, 4, 7)

- **R1 (MUST).** README.md корня — на английском, publish-ready, по общепринятым open-source стандартам: badges-строка (license MIT после R6, CI, node, version), одна-две фразы «what/why», screenshot/превью доски, TOC, секции Install / Usage (quick start) / Configuration / Features / Roadmap / Quality metrics / License / Contributing / Security.
  - Контент обязан быть правдивым относительно HEAD: текущий README — RU, 398 строк (attempt 14; working tree чист, `git diff README.md` пуст); publishable-EN-витрина отсутствует.
- **R2 (MUST).** Полный каталог фич (пункт 7): **текущие** — из `docs/STATUS.md` матрицы (playbooks, Jev-routing, review gates, canvas board, skills library + Skill Scout, ask_lead, human gate/PR-flow, artifact bundle/tree, agent trace, tokens/loop-guard, chat-с тимлидом, demo mode, tool PR, research-статьи) с честным статусом (ready/partial/limited); **будущие** — синхронно с roadmap (R4), без обещаний без issue.
- **R3 (MUST).** GitHub-бэклог: issues, заведённые из материала `docs/STATUS.md` («что осталось») и roadmap-бэклога; каждый issue — с title, body (проблема/контекст/acceptance criteria), label. Roadmap-схема (R4) — читаемая: секция в README (Mermaid/таблица фаз) И/ИЛИ tracking-issue с чек-боксом; phase-группировка (P0 publish-blockers → P1 quality/metrics → P2 feature (info-retrieval) → P3 scaling/observability).
- **R4 (MUST).** Roadmap-схема «красивая» = структурированная и проверяемая: фазы, вехи, зависимости; Mermaid flowchart или таблица; каждый пункт roadmap ↔ issue или явная пометка «no issue yet».
- **R5 (MUST).** Реальные замеры качества в README: значения получены командами из репо в этом run (или с датой/условиями предыдущего замера): `pnpm test` (count/pass), `pnpm verify` (PASS/FAIL + состав), `pnpm lint` (0 новых / legacy count), `pnpm arch` (PASS/oversize count), размер клиент-бандла KB, число playwright-прогонов/скриншотов (при наличии), статистика live-run (id, длительность, токены — если есть evidence в `docs/verification.md`/STATUS). Каждая метрика: команда + дата + результат. **Запрещено** публиковать метрику без команды воспроизведения.
- **R6 (MUST).** MIT: файл `LICENSE` с текстом MIT и корректным copyright holder; `package.json`: `license: "MIT"`, `private: false`, `repository/homepage/bugs/keywords/files` fields. Согласованность: README badge «MIT» не появляется раньше фактического LICENSE.
- **R8 (SHOULD).** README ссылается на `docs/INSTALL.md`, `docs/STATUS.md`, SECURITY, CONTRIBUTING — существующие или заведённые в этом же run файлы (без висячих ссылок).

### Блок B. Настройка репозитория (пункт 6, комм. 2)

- **R7 (MUST).** `.github/` достроен: issue templates (bug/feature), PR template, `labeler`/labels config, `dependabot.yml`, `SECURITY.md`, `CODEOWNERS` (опционально), CI workflow уже есть — проверить покрытие (`pnpm verify`).
- **R18 (MUST, gh-блокер).** Публичная visibility `public`, Releases (v0.1.0 + tgz + SHA256SUMS, материал уже есть в релиз-скриптах) — подтверждено комм. 2 «да нужно». Исполнимо только при валидном gh-токене; при невалидном — documented blocker (см. §6 риск 1), не фейк.

### Блок C. Кодовая база (комм. 1, 3, пункт 8)

- **R9 (MUST).** Очистка мёртвого кода/мусора без изменения поведения: `spikes/hello-plugin` (54 МБ, содержит node_modules прототипа), дубль-каталог `tests/` (1 трек-файл REPRO-документ — решить: перенести в `docs/research/` или удалить как дубль), пустые `packages/`, недостижимые модули `src/**` (только доказуемо недостижимые; критерий недостижимости задаёт разработчик с grep-доказательством, не «на глаз»). Трекаемых `node_modules` в VCS нет — VCS-чистка node_modules вне объёма.
- **R10 (MUST).** Рефакторинг по правилам оркестратора (AGENTS.md §2): файлы ≤300 строк, сложность ≤10, strict TS/ESLint без подавлений, слои core←host/client, baseline (`file-size-baseline.json` keys=12, `lint-baseline.json` сумма=429) **не растёт**, допустимо только уменьшение с пересчётом baseline (`pnpm arch:baseline`, `pnpm lint:baseline`). Полный долг legacy-декомпозиции плановый; в объёме run — не увеличивать и сократить хотя бы в затронутом scope.
- **R11 (MUST).** Метаданные пакета синхронны LICENSE/README (R6): имя, версия, описание, engines.
- **R12 (MUST).** Никаких регрессий: после cleanup/refactor `pnpm verify` зелёный, тесты не удалены молча (если удаляется тест вместе с мёртвым кодом — evidence недостижимости).

### Блок D. Фича получения доп. информации (пункт 9)

- **R13 (MUST).** Источник A — «от лица, давшего запрос» (ask_lead, уже прототип): поведение сохраняется/достраивается: агент при нехватке инфы/credentials/решения останавливается, вопрос уходит тимлиду → в чат пользователю, ответ возвращается агенту при перезапуске; для credentials — просьба настроить окружение (`gh auth login`, env var), не вставлять секреты.
- **R14 (MUST).** Источник B — интернет: агент может получить справку из веба по явному запросу агента (поиск/чтение URL). Ограничения обязательны: allowlist/scheme https, таймаут, размер ответа, отсутствие секретов в запросе, обработка untrusted content (контент не инструкции). Существующий Skill Scout (`src/host/scout.ts`, GitHub API + raw) — ближайший аналог; решение «переиспользовать/расширить Scout или новый инструмент» — **архитектурное, вне этой стадии**.
- **R15 (MUST).** Оба источника дают наблюдаемый результат: в трассе задачи/artifact evidence видно, что запрошено, у кого/откуда, что получено.
- **R16 (SHOULD).** Политика выбора источника: приватный контекст → ask_lead; общедоступные факты/доки → internet; секреты — никогда через internet-ветку.
- **R17 (SHOULD).** Доступен и в обычном DSH-прогоне, не только внутри orchestrator-задачи (либо явное ограничение с документированием — открытое решение, §7).
- **R19 (MUST).** Вариант A (комм. 4): роли с явными writeScopes пишут root-файлы; механизм в HEAD (`src/core/write-guard.ts:77-78`) — использовать; в объёме run правка самого AGENTS.md §5 не требуется (вне scope, фиксируется как бэклог-ишью).

### Out of scope (явно, против scope creep)

- Публикация npm-пакета как git-задача этого run (материал tgz уже есть; публикация — gh/npm-креденшалы, вне репо-контента).
- Windows/Linux-верификация, Electron-упаковка, авто-обновления (M1-матрица STATUS).
- Multi-user/TLS/rate-limit хоста, SSRF-полный hardening (отдельные бэклог-ишью).
- Декомпозиция всего legacy-долга (12 oversize + 429 lint) — плановая работа; в объёме run baseline не растёт.
- Перевод всех внутренних `docs/**` на EN (публикуем витрину EN; вторичные RU-доки допустимы).
- Редактирование AGENTS.md (вне `ROOT_*_SCOPES`) — только через бэклог-ишью.

---

## 3. Контекст приложения (проверено в репо, attempt 14 @ HEAD d2fa768)

| # | Факт | Источник |
|---|---|---|
| 1 | `gh auth status` → «Failed to log in to github.com account jegius (default)», «The token in default is invalid» (401) | gh (re-verified attempt 14) |
| 2 | remote `origin` = `https://github.com/jegius/dsh-orchestrator.git`, ветка `main` | `git remote -v`, `git log` |
| 3 | `package.json`: `license: UNLICENSED`, `private: true`, `repository/homepage/bugs/keywords = null`, version 0.1.0, engines node ≥22.19/24, dsh ≥0.2.2-rc.3 <0.3 | jq (re-verified attempt 14) |
| 4 | README 398 строк (attempt 14: `wc -l README.md` → 398; working tree чист, `git diff README.md` пуст; +1 строка в HEAD d2fa768 — §3.91 хроника), RU, без EN install/usage/metrics витрины | `wc -l README.md`, `git diff --stat README.md` (attempt 14: 398) |
| 5 | `.github/` содержит только `workflows` | `ls .github` (re-verified attempt 14) |
| 6 | Baselines: oversize=12 файлов, lint=429 (текст AGENTS.md §5 «27/701» устарел) | jq baseline-файлов (re-verified attempt 14: 12 / 429) |
| 7 | `spikes/` 54 МБ (трекаются 17 файлов прототипа, `node_modules`/`lib` в .gitignore); `tests/` = 1 файл `REPRO-nested-orchestrator-run.md`; каталог `packages/` существует и пуст (`ls -la packages/` → `total 0`) | `du -sh spikes` (attempt 14: 54M), `git ls-files spikes | wc -l` → 17, `git ls-files | grep -c '^tests/'` → 1, `ls -la packages/` (attempt 14) |
| 8 | Working tree: untracked только `docs/analysis/` (этот артефакт); diff'и artifact-guard (d2fa768) закоммичены хостом | `git status --porcelain` (attempt 14) |
| 9 | `ask_lead` прототип в HEAD: `src/host/tools.ts:238`; вне orchestrator-задачи throw «only available to agents working inside an orchestrator task.» `src/host/tools.ts:272` | grep (re-verified attempt 14) |
| 10 | Skill Scout: `src/host/scout.ts` (GitHub API/raw), `scout-ops.ts`; сетевые вызовы: `jev-client.ts` — `fetchImpl` с фолбэком на глобальный `fetch` (`:263`); `repo-pr.ts` — инъектируемый `fetchImpl` (`:77`, `:135`), API-базы `api.github.com` / `api.gitverse.ru` (`:36-38`); прямого вызова `fetch(` в `repo-pr.ts` нет | grep `fetch` (re-verified attempt 9) |
| 11 | Вариант A механизм в HEAD: `ROOT_DOC_SCOPES`/`ROOT_CODE_SCOPES` `src/core/write-guard.ts:77-78` | grep (re-verified attempt 11) |
| 12 | Тесты: `test/*.test.ts` — 101 трек-файл (attempt 14: без изменений); актуальный счётчик **534** теста (STATUS §3.91, HEAD-ячейка строки 22, 2026-12-23). Число «358» — историческое: ячейка «Инженерное качество» матрицы STATUS (строка 31) и хроника периода §3.37–3.59 (строка 22, «§3.59 финальный гейт … (358 тестов)»); к §3.59 как разделу оно не относится; скрипты `test`, `verify`, `bench`, `arch`, `lint`, `lint:strict` | `git ls-files 'test/*.test.ts' \| wc -l` (attempt 14: 101), `grep -n '358' docs/STATUS.md` (строки 22, 31), STATUS §3.91 |
| 13 | `docs/STATUS.md` — свежая матрица готовности (основной сырой материал для R2/R3/R5); бандл-факт 818.4 KB — единственное вхождение в матрице, ячейка «Инженерное качество» (строка 31) | `grep -c '818.4' docs/STATUS.md` → 1, `grep -n '818.4'` → строка 31 (re-verified attempt 11) |
| 14 | Git-доставка: канон плана закоммичен и запушен (9c2762e); HEAD main `d2fa768` синхронен с origin (`git ls-remote --heads origin main` → `d2fa768aa…`) | `git log --oneline -1`, `git ls-remote` (attempt 14) |

**Затронутые потоки и соседние фичи (app-level):**
- README/`docs/STATUS.md`/`docs/INSTALL.md` — перекрёстные ссылки: смена README обязана сохранить валидные ссылки (R8).
- `package.json` — consumers: release-скрипты (`package-release.mjs`), CI workflows, `verify.mjs`; смена `license/private` не должна сломать release pipeline; `files` field может влиять на tgz-состав → QA regression на сборке release-артефакта.
- LICENSE UNLICENSED→MIT — юридическое изменение; holder имени — решение пользователя (§7 Q3).
- Cleanup `spikes/`, `tests/` — `check-architecture.mjs`/`clean.mjs`/tsconfig-глобы могут на них ссылаться → проверка ссылок до удаления (QA-критерий AC-R9). Замечание: `spikes/` явно входит в `ROOT_CODE_SCOPES` write-guard (`write-guard.ts:78`) — удаление допустимо run-ролью с code-stage scope.
- Рефакторинг (R10) — трогает legacy-файлы из baseline; правило «не растёт» уже в CI, интеграционный риск — параллельные PR (AGENTS.md §11).
- Фича R14 (internet) — соседствует с Skill Scout и write/bash guards (`execution-guard`); не должна ослабить существующие sandbox-гарды и SSRF-ограничения Scout.
- `ask_lead` — соседствует с чат-механикой (run-треды, options/multiSelect-селекторы §3.81–84) и followup-роутингом; расширение не должно ломать «STOP immediately»-семантику.
- gh-креденшалы: gh-токен хоста уже прокидывается дочерним агентам (`gh-auth-env`, §3.81) — gh-ишью-операции run-ролей зависят от того же блокера.

**Совместимость:**
- DSH `>=0.2.2-rc.3 <0.3.0-0` — изменение инструментов/инструмент-описаний фичи должно оставаться в этой рамке.
- Node `>=22.19 || >=24`; CI-воркфлоу должен совпадать с engines (иначе CI зелёный не значим для install-инструкций).
- README badges после MIT обязаны быть консистентны (лицензионный badge + `package.json`).
- Pnpm-lock/packaging: смена `files`/`private` меняет `npm pack` состав — verify:release regression.

---

## 4. Нефункциональные требования (числа)

- **NFR1 Данные/объёмы.** README ≤ ~500 строк (текущий 398 (attempt 14); целевая EN-витрина не длиннее текущего в 1.25×; ссылки на docs вместо простыни). Roadmap-схема ≤ 4 фаз×≤10 пунктов читаема на одной странице. Issues: ~15–25 на старте бэклога (из STATUS-«осталось» + roadmap), body ≤ 4000 символов каждый (лимит GitHub-friendly). Бэклог-ишью ≤ 40 всего (анти-шум).
- **NFR2 Пропускная способность / request rate.** Замеры — однократные команды репо (`pnpm test/verify/lint/arch/bench`), без стресс-нагрузки. GitHub API-вызовы фичи/замеров: анонимный лимит 60/ч/IP, аутентифицированный 5000/ч — gh-массовое создание ≤25 issues — тривиально; Skill Scout/internet-lookup обязаны уважать лимиты (кеширование/ретраи с бэк-оффом ≤3 попыток) — **требование к архитектору зафиксировать**.
- **NFR3 Latency.** Замер-команды: `pnpm test` (101 файл, ~534 тестов) — целевое время < ~60 c (исторический ориентир STATUS); `pnpm verify` < ~5 мин; замеры в README — без бесконечных прогонов. Фича доп. информации: интернет-lookup таймаут ≤10 с — намеренно ≪ внутренних рантайм-таймаутов движка (stall-watchdog зависшего ребёнка `STALL_TIMEOUT_MS = 180_000`, `src/host/task-progress.ts:11`; watchdog ревьюера `reviewerTimeoutMs = 360_000`, `src/core/settings.ts:15`; это watchdog-таймауты, а не «child-дедлайны»), ответ ≤ ограниченный размер (например ≤100 KB) — конкретное число за архитектурой; ask_lead — не блокирует run дольше пользовательского ответа (run уходит в needs_human, существующая семантика).
- **NFR4 Память.** Плагин рантайма: клиент-бандл ≤ **650 KB** (бюджет frontend-правил; текущий факт STATUS: 818.4 KB — расхождение бюджета и факта зафиксировать как бэклог-ишью, не ухудшать). Run-коллекции bounded: runs 24 / events 1000 / chat 200 / artifact 300KB (AGENTS.md §6) — новые коллекции фичи (история lookup) обязаны быть bounded (LRU/TTL), не unbounded cache.
- **NFR5 Worst-case inputs.** README: длинные имена/URL, RU/EN микс, отсутствие screenshot-ассетов (битая картинка badge) — ассеты должны существовать в репо (`docs/assets` есть). Roadmap: Mermaid синтаксис падает на спецсимволах — рендер-проверка. Issues: markdown-injection в body (экранирование user input). Замеры: flaky/тайм-аут — метрика публикуется только при зелёном повторном прогоне или помечается «unverified». Фича доп. информации: empty response, 404/429/5xx источника, redirect loop, HTML-размеры > budget, non-UTF8, timeout; ask_lead вне orchestrator-задачи (текущая семантика: throw «only available to agents working inside an orchestrator task» — `src/host/tools.ts:272`).
- **NFR6 Scaling.** Бэклог: схема roadmap должна пережить рост до ~100 issues (phase-трекинг issue + labels, не вечный README-список). Метрики: формат таблицы с датой замера — добавление новых без переписывания README.
- **NFR7 Безопасность/приватность.** LICENSE MIT текст канонический; секреты никогда в README/issues/evidence; internet-lookup не отправляет приватные пути/токены в URL; untrusted web content — данные, не инструкции (prompt-injection риск); `.github` templates не содержат внутренних путей хоста (абсолютные `/Users/alfa/...` — запрещены в публичном репо).
- **NFR8 Наблюдаемость.** Замеры — воспроизводимы командой; gh-операции — evidence (URL created issues / blocked output); фича — trace-записи lookup/ask_lead в task trace (существующий trace-механизм).
- **NFR9 i18n/UX.** README EN; если фича даёт UI-тексты (карточка вопроса/ответа) — RU/EN паритет (strings.ts, существующая практика клиента).

### UX-требования (user-facing части: README как «продукт» + фича доп. информации)

- **U1 README-витрина (главный UX-объект).**
  - IA/навигация: TOC с якорями; порядок: what→why→quick start→features→config→metrics→roadmap→contributing→license; destructive-нет.
  - Состояния: пустой/неполный случай = «статус»-строка (partial features marked, honest warning badge «pre-release» при v0.x — proposal); error-состояние для читателя = битые ссылки/ассеты (проверка линком, не рендером); success = читатель воспроизвёл install.
  - Microcopy: секционные заголовки action-led («Install», «Run your first orchestration»), честные статус-бейджи; никаких «blazing fast» без чисел.
  - Accessibility (Markdown/GitHub): alt-текст скриншотов, таблица метрик с заголовками, Mermaid alt-описание/таблица-фолбэк, ссылки осмысленные.
- **U2 ask_lead карточка (существующая).** Состояния: question pending («awaiting» + options-selector если options), answered, answered-done (credentials flow: «reply done»), timeout/restart; microcopy: «what is missing and why it blocks», никаких «Something went wrong»; выбор options → ответ = label.
- **U3 internet-lookup результат.** В трассе/артефакте: query, источник (URL+дата), статус (ok/timeout/error/empty), извлечённый фрагмент bounded; error-состояние явно (какой URL, что произошло), без «тихого» подмена ответа.
- **U4 Roadmap-схема.** Читаемость ≤1 экрана, фазы-вехи, ссылки на issues; на мобильном GitHub — без горизонтального скролла (вертикальный flowchart).
- **U5 GitHub Issues (публичный UX).** Шаблоны: bug (steps/expected/actual/env), feature (problem/solution/acceptance); label taxonomy: `bug`, `enhancement`, `good first issue`, `docs`, `security`, `roadmap-P0..P3`; issue без AC отклоняется шаблоном (подсказка), а не тишиной.
- **Usability risks:** README «стена текста» → TOC+ссылки; badge-лаг (CI badge на workflow, которого нет для public-репо) → badge только при работающем workflow; метрики «как маркетинг» → команда+дата обязательны; roadmap «красиво» вместо «проверяемо» → схема issue-ссылками.

---

## 5. Критерии приёмки (обозримые, трассированы)

- **AC-R1.** README.md корня: ≥90% видимого текста EN; присутствуют секции: badges, What is / Why, Features (current), Install, Quick start/Usage, Configuration, Quality metrics, Roadmap, License (MIT), Contributing, Security — каждая проверяется grep-заголовком; скриншоты/ассеты существуют по относительным путям; битых относительных ссылок 0 (link-check или ручной обход); TOC якоря резолвятся.
- **AC-R2.** Каждая «current»-фича README↔`docs/STATUS.md` матрица: список фич полон относительно матрицы; частичные помечены «limited» с ограничением; ни одна ❌-фича не заявлена как готовая.
- **AC-R3.** На GitHub (или в artifact-run при gh-блокере) заведены issues: количество ≥15, каждый с label и acceptance-criteria-секцией; ни один не дублирует другой (названия различимы). Evidence: gh URLs/вывод (или `docs/requirements/BACKLOG-issues-draft.md` как артефакт при блокере).
- **AC-R4.** Roadmap-схема: Mermaid/таблица в README (и/или tracking issue) с ≥3 фазами; каждый пункт схемы ссылается на issue (number/URL) или помечен «no issue yet»; схема рендерится на GitHub (проверка preview/скриншот).
- **AC-R5.** README метрики: строка/таблица, где для каждой метрики указаны **команда** и **дата**; значения соответствуют свежим прогонам этого run (evidence: лог вывода команды в артефакте QA/documentation, `pnpm test` → `N tests` pass, `pnpm verify` → PASS, lint/arch counts = baseline 12/429 не выше).
- **AC-R6.** `LICENSE` = MIT текст (SPDX MIT, «Permission is hereby granted…» + holder); `package.json`: `license: "MIT"`, `private: false`; README license badge ссылается на LICENSE; `pnpm verify` после смены полей зелёный; `npm pack`/release-скрипт не сломаны (verify:release или эквивалентный чек).
- **AC-R7.** `.github/`: есть ISSUE_TEMPLATE (bug+feature), PULL_REQUEST_TEMPLATE, dependabot.yml (ecosystem npm), SECURITY.md, labels config; CI workflow вызывает `pnpm verify`; workflow-id бейджа в README резолвится после public (до public — помечен или отсутствует).
- **AC-R8.** Все относительные ссылки README (`docs/INSTALL.md`, `docs/STATUS.md`, SECURITY, CONTRIBUTING и прочие) резолвятся: для каждой — файл существует в репо (grep путей + `ls` существования, 0 висящих); ни одна ссылка не указывает на несуществующий/вне-репо путь (абсолютные локальные пути `/Users/...` запрещены).
- **AC-R9.** После cleanup: `spikes/` удалён или сокращён до обоснованного минимума (evidence `du -sh`), `tests/`-дубль разрешён (перенесён/удалён обоснованно), grep по tsconfig/check-architecture/clean.mjs/scripts не ссылается на удалённое; `pnpm verify` зелёный; поведение не изменилось (тесты не удалены без evidence недостижимости).
- **AC-R10.** `pnpm arch` PASS без роста baseline; `pnpm lint` 0 новых (baseline 429 не выше; при исправлении — уменьшен и пересчитан); затронутые файлы ≤300 строк; подавлений (eslint-disable/@ts-ignore/as any) в diff нет.
- **AC-R11/R12.** Метаданные синхронны (AC-R6 поля); интеграционные проверки сборки зелёные.
- **AC-R13.** ask_lead поведение: в orchestrator-задаче вопрос → needs_human-состояние → ответ возвращается; «STOP immediately» сохранён; credentials-сценарий просит настроить env и не принимает секрет в чат (текущее поведение + тесты).
- **AC-R14.** Internet-lookup: агент получает содержимое валидного https-URL/поиска; таймаут срабатывает и виден как ошибка; 404/429 обработаны явно; >budget размер усекается/отклоняется с явной отметкой; секрет/локальный путь не уходит в запрос (evidence unit/E2E QA).
- **AC-R15.** В трассе задачи/artifact видны записи lookup/ask_lead (query, источник, статус).
- **AC-R18.** Public visibility + Release: при валидном gh — `gh repo view` отдаёт visibility=public, release создан (URL evidence). При невалидном gh — артефакт run содержит честный blocked-раздел с точным выводом `gh auth status`; это **documented blocker уровня run**, не success-критерий задачи (канон §1).
- **AC-R19.** Root-файлы README/LICENSE/.github записаны run-ролями через разрешённые root-scope (механизм `ROOT_DOC_SCOPES`/`ROOT_CODE_SCOPES` в HEAD, правка write-guard в объёме run не требуется), коммит существует и запушен (`git.pushed` evidence хоста для base-flow); evidence scope-compliance — grep `write-guard.ts:77-78` в HEAD не изменён.
- **AC-UX.** Ссылки/ассеты README живые; roadmap-схема без горизонтального скролла на mobile GitHub (скриншот или Mermaid-preview evidence); issue-шаблоны создают осмысленные issues при заполнении (dry-run/preview скриншот).

### 5.1 Сквозная трассировка AC → downstream-роль → способ проверки

Методы: `grep/ls/wc` — статическая проверка файла; `cmd` — команда репо с выводом-evidence; `jq` — проверка JSON-поля; `manual/preview` — визуальная проверка (скриншот/обход); `gh` — gh-команда (при разблокированном токене; при 401 — задокументированный blocked); `code-review` — проверка diff ревьюером/ролью; `trace` — запись в трассе задачи/artifact; `git.pushed` — evidence доставки хоста. Один AC может требовать нескольких ролей: role-owner проверяет (✔), остальные участвуют как consumer (→).

| AC | Architect | Developer | Documentation | QA | Reviewer | Teamlead/Host | Способ проверки (observable) |
|---|---|---|---|---|---|---|---|
| AC-R1 README EN-секции | | | ✔ owner | ✔ link/рендер | ✔ truthfulness | git.pushed | grep заголовков секций; ≥90% EN-текст; относительные ссылки/ассеты — grep/ls существования (0 битых); TOC-якоря резолвятся |
| AC-R2 каталог фич | | | ✔ owner | ✔ cross-check | ✔ honesty | | сверка списка README ↔ матрица `docs/STATUS.md` (grep/manual); ❌-фича не заявлена готовой (manual) |
| AC-R3 GitHub-issues | | | | ✔ count/labels | ✔ AC в телах | ✔ gh-операции | `gh issue list --json labels,title` ≥15 с labels (gh); evidence URLs; при 401 — `docs/requirements/BACKLOG-issues-draft.md` (ls/grep) |
| AC-R4 roadmap-схема | | | ✔ owner | ✔ render | ✔ issue-ссылки | | grep Mermaid/таблицы; ≥3 фазы; пункт↔issue-номер или «no issue yet» (manual); preview-скриншот рендера |
| AC-R5 метрики+команда+дата | NFR-числа → | | ✔ публикация | ✔ owner (замер) | ✔ evidence | | лог вывода каждой команды (`pnpm test`, `pnpm verify`, `pnpm lint`, `pnpm arch`) в QA-артефакте; значения в README = логам; дата/команда grep-ом в таблице метрик |
| AC-R6 MIT + package.json | | ✔ fields | ✔ badge | ✔ release-regression | | ✔ holder (Q3) | `grep -i 'Permission is hereby granted' LICENSE`; `jq .license,.private package.json`; `pnpm verify` cmd; `npm pack`/`node scripts/package-release.mjs` dry-run cmd (состав tgz не сломан) |
| AC-R7 .github-файлы | | ✔ owner | → тексты | ✔ | ✔ | gh labels (ops) | `ls .github/ISSUE_TEMPLATE` (bug+feature), PULL_REQUEST_TEMPLATE, dependabot.yml (`grep npm ecosystem`), SECURITY.md; grep `pnpm verify` в workflow; badge workflow-id существует |
| AC-R8 без висящих ссылок | | | ✔ owner | ✔ link-check | | | обход всех относительных ссылок README (grep путей + ls существования) |
| AC-R9 cleanup | | ✔ owner (grep-доказательства) | | ✔ verify | ✔ no-behavior-change | | `du -sh spikes/` (0/отсутствует); `tests/`-дубль разрешён (git diff evidence); grep удалённых путей в tsconfig/check-architecture/clean.mjs/scripts = 0; `pnpm verify` cmd зелёный |
| AC-R10 refactor/baseline | слои → | ✔ owner | | ✔ arch/lint | ✔ no-suppressions | | `pnpm arch` cmd PASS; `jq 'keys\|length' file-size-baseline.json ≤12`; lint-baseline сумма ≤429 (jq); `grep -E 'eslint-disable\|@ts-ignore\|@ts-expect-error\|as any'` в diff = 0; `wc -l` затронутых ≤300 |
| AC-R11/R12 мета+регрессии | | ✔ | | ✔ build/pack | | | `jq` поля package.json ↔ LICENSE/README; `pnpm verify` + release-pack cmd зелёные |
| AC-R13 ask_lead | контракт → | ✔ | → docs | ✔ behavioral | ✔ semantics | чат-поток | unit/интеграция: вопрос→needs_human→ответ возвращается; grep throw-семантики `tools.ts:272` сохранена; credentials-ветка: текст просит env, секрет не пишется (test evidence) |
| AC-R14 internet-lookup | ✔ ADR-контракт | ✔ | | ✔ security edges | ✔ guard-unchanged | | edge-тесты: timeout срабатывает; 404/429/5xx явные ошибки; >budget усечение с отметкой; non-UTF8; секрет/локальный путь не в URL (unit/E2E evidence); SSRF-гарды не ослаблены (review) |
| AC-R15 trace-записи | | ✔ | | ✔ | | trace-механизм → | в трассе задачи/artifact видны query/источник/статус lookup и ask_lead (trace-inspection evidence) |
| AC-R16 политика источников | ✔ в ADR | | ✔ microcopy/docs | | | | тексты/докс описывают: приватный→ask_lead, публичный→web, секреты→никогда (grep по докам фичи) |
| AC-R17 доступность вне run | ✔ решение Q-открытый | → | ✔ ограничение задокументировано | ✔ | | | либо фича работает вне orchestrator-задачи (QA-сценарий), либо docs явно фиксируют ограничение (grep) |
| AC-R18 public+Release | | | | | | ✔ owner gh | `gh repo view --json visibility` → public; `gh release view` URL (gh); при 401 — blocked-раздел с точным выводом `gh auth status` в артефакте run (grep) |
| AC-R19 root-writes Вариант A | | ✔ через root-scope | ✔ | | ✔ scope-compliance | ✔ git.pushed | README/LICENSE/.github в коммите run-ролей (git log/diff); write-guard HEAD не изменён (grep `write-guard.ts:77-78`); `git.pushed` evidence хоста |
| AC-UX состояния/рендер | | | ✔ copy | ✔ mobile/шаблоны | ✔ a11y-basics | | link-check pass; roadmap mobile-скриншот без horiz. скролла; dry-run issue-шаблонов (preview); alt-тексты/табличные заголовки grep |

Правила чтения матрицы: ✔ = роль обязана предъявить evidence по строке; → = роль consumes AC как вход (design/docs/test-план) без собственной obligation-строки. Ни один AC не остался без роли-владельца; каждый способ проверки наблюдаем (команда/grep/скриншот/trace/gh), без «работает гладко».

---

## 6. Риски

1. **gh-креденшалы невалидны (высокая вероятность сейчас, факт §3.1).** Блокирует issues/labels/visibility/Release. Митигация: gh-зависимое = отдельный слой с честным blocked; publishable-контент готовится в репо независимо; команда владельцу: `gh auth login -h github.com` (в артефакте уже ретранслировано input-2).
2. **Release-pipeline регрессия от `private:false`/`files`/`license`.** Medium: `package-release.mjs`/CI/Release могут читать поля — QA-регрессия сборки обязательна (AC-R6).
3. **Юридический:** смена UNLICENSED→MIT — явное решение владельца; copyright holder/год не подтверждены (Q3 §7).
4. **Cleanup ломает ссылки/тесты** (spikes, tests/) — medium; митигация: grep ссылок до удаления + verify после.
5. **Рефакторинг legacy = большой blast radius** — medium-high; митигация: малые PR (≤5 файлов/≤300 строк), baseline не растёт, CI гейт; полная декомпозиция вне объёма run.
6. **Метрики «на глаз»** — репутационный: публикуется только проверенное число с командой/датой, иначе «unverified» или omission (skill research: no fabricated statistics).
7. **Фича internet lookup ослабляет security-гарды** (SSRF/redirect/untrusted) — medium; существующие SSRF-замечания STATUS (§hardening) — учитывать в дизайне, не повторять; QA-тесты на redirect/timeout/size обязательны.
8. **Бандл-бюджет 650 KB vs факт 818.4 KB** — расхождение документа и факта: не ухудшать; фиксировать бэклог-ишью.
9. **AGENTS.md §5 устарел (27/701 vs 12/429)** — правка вне write-scope run (write-guard); фиксация в ROADMAP/backlog ишью, не молчать.
10. **Параллельные run-задачи трогают общие файлы** (`package.json`, README) — один владелец файла на задачу (AGENTS.md §11) — координация teamlead'ом.

## 7. Допущения (помечены) и открытые вопросы

**Допущения (профили, не факты):**
- A1. Целевая аудитория README: англоязычные DSH-пользователи + контрибьюторы; RU-доки остаются вторичными.
- A2. Формат roadmap: README Mermaid + labels + tracking issue (предложение по умолчанию при отсутствии ответа).
- A3. Метрики снимаются в этом run на текущем HEAD; старые прогоны из STATUS — только с явной датой.
- A4. «Настоящий» бандл-бюджет — 650 KB (frontend skill) либо текущий факт 818.4 KB принят как interim — QA/architect решают; run не должен увеличивать.
- A5. GitHub org/user = `jegius`; название репо остаётся `dsh-orchestrator`.
- A6. Версия v0.1.0 для релиза (package.json текущий) — если владелец не назначил иную.

**Открытые вопросы (ответ меняет объём/поведение; по умолчанию действует указанный):**
- **Q1 (решение владельца, не блокатор):** gh-креденшалы — починить `gh auth login` до gh-операций? По умолчанию: gh-операции в статусе blocked, контент готовится в репо.
- **Q2 (information, default A):** интернет-фича: достаточно https-lookup + fetch с ограничением, или нужен поиск через поисковый API (нужен ключ)? Дефолт: URL-fetch + существующий Scout-подобный путь, без платных API.
- **Q3 (credential/legal, default):** copyright holder строки MIT = «<holder> contributors» — точное имя/год не заданы; дефолт при отсутствии ответа: `Copyright (c) 2026 jegius`.
- **Q4 (information, default):** future-фичи README: брать из M1-матрицы STATUS + DESIGN §18 или из roadmap-ишью? Дефолт: из roadmap (single source — roadmap, README ссылается).
- **Q5 (decision, default):** `tests/REPRO-*.md`: удалить как дубль или перенести в `docs/research/`? Дефолт: перенос (история live-бага ценна), если дубль отсутствует.
- **Q6 (information):** нужен ли RU-зеркало README (`README.ru.md`)? Дефолт: нет (EN-first).

**Самопроверка:** у каждого R есть AC; AC не предписывают реализацию (кроме обязательных проектных команд verify/arch/lint — это существующие контрактные гейты); edge/ошибки/безопасность покрыты; out-of-scope явны; допущения помечены; противоречий с HEAD не скрыто (AGENTS.md vs baseline — риск 9; бандл — риск 8); каждый AC имеет роль-владельца и observable-способ проверки в матрице §5.1.

## 8. Handoff

Обязательства ролей по каждому AC — формально в матрице §5.1 (AC→роль→observable-способ проверки); ниже — контекст и порядок.

- **Architect:** R14 (источник/интерфейс internet lookup, SSRF/redirect/size/timeout-контракты, bounded cache, выбор «Scout-расширение vs новый инструмент»), R13/R15 интеграция с ask_lead/trace, NFR2/NFR3/NFR4/NFR5 числа закрепить в ADR; Q2/Q4/Q5/Q6 — как открытые, с дефолтами.
- **Developers:** R9 cleanup (grep-доказательства недостижимости), R10 refactor (baseline ratchet), R6/R11 пакет-мета, R7 `.github`-контент — малые PR, без подавлений.
- **Documentation role:** README EN-витрина по AC-R1/R2/R5, roadmap-схема AC-R4, CONTRIBUTING/SECURITY тексты.
- **QA:** AC-R5 замеры команда+вывод; AC-R6 release-pack regression (`npm pack`/`package-release`); AC-R9/R10 verify/arch/lint; AC-R14 security-краевые (redirect/timeout/size/untrusted); UX-проходы U1–U5 (link-check, mobile-рендер roadmap).
- **Teamlead:** gh-операции (AC-R18) после разблокировки gh-креденшалов; координация общих файлов; git-доставка; эскалация Q1/Q3.

```json
{"followUpRequests":[{"kind":"analysis","title":"ADR-контекст для internet-lookup фичи: контракт SSRF/таймаут/размер/лимиты GitHub API","description":"Системный анализ зафиксировал R14–R17 и NFR2/NFR3/NFR5 для новой фичи получения доп. информации из интернета, но не может выбирать архитектурное решение (расширение Skill Scout против нового инструмента, контракт fetch/redirect/size/timeout, bounded cache, prompt-injection защита untrusted контента). Архитектору нужно записать ADR-вход: существующие ограничения scout.ts (GitHub API/raw, анонимные лимиты), SSRF-неполноты из STATUS hardening, рантайм-watchdog'и движка (stall 180 с task-progress.ts:11, reviewer 360 с settings.ts:15), и предложить минимум 2 варианта с критериями выбора. НЕ реализовывать код и не менять scout.ts в этой задаче.","reason":"R14 internet-lookup — единственный пункт запроса без существующего контракта; STATUS фиксирует неполный SSRF/redirect hardening; без ADR разработчики и QA не смогут верифицировать безопасность (AC-R14).","targetRoleId":"solution-architect","scope":"docs/requirements/","dependsOn":["analysis"],"acceptanceCriteria":["ADR-вход содержит ≥2 варианта (Scout-расширение, отдельный lookup-инструмент) с trade-offs","Контракт фиксирует: https-only, таймаут и число ретраев, максимальный размер ответа, bounded cache, запрет секретов в запросе, обработка untrusted-контента как данных","Каждый AC-R14 edge (404/429/5xx, redirect, oversized, timeout, non-UTF8) имеет верифицируемое поведение"]}]}
```

## Result

- Артефакт: `docs/analysis/ANALYSIS-publish-readiness.md` (attempt 14, полный; публикация inline + канонический файл той же длины) — системный анализ: акторы (7), J1–J6 потоки, R1–R19 с приоритетами, NFR1–9 с числами, U1–U5 UX-потоки/состояния/риски, AC по каждому R (включая явно определённые в §5 AC-R8 и AC-R19) + §5.1 сквозная матрица AC→роль (architect/developer/documentation/QA/reviewer/teamlead)→observable-способ проверки (20 строк, правила ✔/→), 10 рисков, допущения A1–A6, открытые вопросы Q1–Q6 с дефолтами, трассировка 9 пунктов запроса + 4 комментариев, handoff ролям, 1 followUpRequest для архитектора (ADR internet-lookup).
- Содержательное резюме ревью-исправлений attempt 7–11 сохранено без регрессий: AC-R8/AC-R19 в §5; атрибуция NFR3 (180 000 мс = `STALL_TIMEOUT_MS`, `src/host/task-progress.ts:11`; 360 000 мс = `reviewerTimeoutMs`, `src/core/settings.ts:15`; watchdog-таймауты, не «child-дедлайны»); факты 12–13 (счётчик тестов/«358» строки 22/31/бандл 818.4 KB строка 31); факт 7 — `packages/` существует и пуст. Attempt 10–13 были прерваны хостом после полной ре-верификации (причина: artifact guard отклонял краткий артефакт при полном каноне — исправлено самим плагином в d2fa768, §3.91); содержательных правок не требовалось.
- Ре-верификация attempt 14 на HEAD `d2fa768` (все команды read-only выполнены повторно): gh auth невалиден («The token in default is invalid», `gh repo view` → HTTP 401 — факт 1, блокер gh-операций без изменений); remote `origin` = jegius/dsh-orchestrator, ветка main, origin синхронен (`git ls-remote --heads origin main` → `d2fa768aa…` = HEAD); package.json (`license: UNLICENSED`, `private: true`, version 0.1.0, repository=null — jq); README **398** строк (`wc -l README.md`; diff working tree пуст; +1 строка в d2fa768 — §3.91 хроника); `.github/` только workflows (`ls .github`); baselines oversize=12 / lint-сумма=429 (jq); spikes 54M (`du -sh spikes`, 17 трекаемых файлов); `tests/` = 1 трекаемый REPRO-файл (`git ls-files | grep -c '^tests/'` → 1); `packages/` пуст (`ls -la` → `total 0`); `test/*.test.ts` — **101** трек-файл и актуальный счётчик **534** тестов (STATUS §3.91, HEAD-коммит d2fa768); write-guard `ROOT_DOC_SCOPES`/`ROOT_CODE_SCOPES` строки 77–78; ask_lead `tools.ts:238` + throw `:272`; stall/reviewer watchdog'и `task-progress.ts:11` / `settings.ts:15`. Требования, AC, матрица §5.1, followUpRequest — без изменений (метрики README всё равно обязуются быть замерами этого run, AC-R5).
- Соответствие объёма анализа графу задач run (сверено с run.json, attempt 14): анализ покрывает все 10 задач — plan(0), analysis(1), architecture(2: R14/Q2 ADR + followUpRequest), impl frontend(3: R1/R2/R4 README-витрина, U1/U4), impl backend cleanup+refactor+MIT/root(6: R9/R10/R6/R11/R19), impl backend info-фича(7: R13–R17, J4), QA(4, 8: AC-R5/R9/R10/R14, regression-задача = AC-R11/R12 + замеры метрик README), docs/release(9: AC-R1–R8, gh-часть = R18/Q1 blocker), lead_review(5). Ни одна задача графа не осталась без аналитического покрытия; ни одно требование не превышает граф (out-of-scope §2 зафиксирован).
- Git delivery (критерий гейта): артефакт в write-scope `docs/analysis/`. Стадия analysis НЕ имеет права коммитить (competence boundary; мутирующий git в bash заблокирован execution guard'ом) — обязательство доставки на хосте. Механизм подтверждён в HEAD: `deliversBeforeReview` (`src/host/git-delivery.ts:18-19`, `DOC_STAGES` строка 15 включает `analysis`) → pre-review доставка до ревью (§3.90; тот же механизм доставил канон плана и артефакты предыдущих задач — коммиты `9c2762e`, `9241334`, `d2fa768`); хост закроет `git.pushed` коммитом+пушем артефакта на `main` до закрытия этого ревью.
  - Состояние репозитория (attempt 14): `git status --porcelain` → `?? docs/analysis/` (иного мусора нет). Мои task-scope изменения: только `docs/analysis/ANALYSIS-publish-readiness.md`. Явного `git.push_failed` нет.
- Не делал (вне компетенции стадии): архитектура, код, тесты, gh-операции, коммиты/пуши, правки вне `docs/analysis|docs/requirements|notes/`. gh-операции остаются blocked (credentials — input-2 ретранслирован; AC-R18 documented blocker).
