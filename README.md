# DSH Orchestrator

[![CI](https://github.com/jegius/dsh-orchestrator/actions/workflows/ci.yml/badge.svg)](https://github.com/jegius/dsh-orchestrator/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/jegius/dsh-orchestrator)](https://github.com/jegius/dsh-orchestrator/releases) [![License](https://img.shields.io/github/license/jegius/dsh-orchestrator)](LICENSE)

> Плагин-оркестратор для DeepSeek Harness: динамические пайплайны, эксперты-субагенты, обязательный независимый ревьюер, Jev-роутинг, библиотека скилов и живая canvas-доска.

**Статус: M0 — scaffold + проверенный demo/live-контур; JEV-9B Core ML и fallback моделей проверены live.** Плагин установлен в текущий `desktop`-профиль DSH и подхвачен HMR. Live-режим проверен реальными субагентами: Jev-маршрутизация `quick_answer` (`source=jev`, `mode=decide`, `http://100.69.142.107:8011/decide`, уверенность 0.97; эксперт `qwen-tailscale`, ревьюер — `deepseek-account/deepseek-flash`) с реальной доработкой после blocker-находки, и `review_only` с fallback для task/reviewer. Smart-роли настроены на **DeepSeek V4.1 Flash (Alfagen)** как primary, но корпоративный VPN сейчас не подключён (DNS `10.171.84.19` не отвечает), поэтому live использует документированный fallback `deepseek-account/deepseek-flash` (видно в событиях `task.model_fallback`/`run.model_fallback` и evidence). Live coding/fullstack/bugfix и primary Alfagen **не проверялись** (см. [ограничения](#ограничения-и-что-дальше)).

![Canvas board](docs/assets/canvas-preview-ru.png)

*Скриншот standalone preview (те же компоненты, что в DSH; мок-данные). В реальном DSH канвас проверен Playwright-сценарием — см. [docs/verification.md](docs/verification.md).*

---

## Зачем

Идея: снизить число ошибок в агентской работе и дать небольшим моделям (Qwen 30–35B, Qwen 3.8 Flash-Next и т.п.) работать на уровне, близком к сильным моделям, за счёт процесса, а не только размера модели.

Ключевые принципы:

- **Ни один результат не становится `done` без независимого ревью.** Ревьюер — отдельный субагент со свежим контекстом и ревью-скилами; он не видит скрытых рассуждений автора.
- **Гейт применяет движок, а не ревьюер.** `pass` засчитывается только при отсутствии blocker/major находок, пройденных обязательных проверках с evidence и трассировке всех критериев приёмки. Противоречивый `pass` не проходит.
- **Jev выбирает из каталога, а не пишет план/код.** Jev (System One) — быстрый bounded-роутер: playbook, роли, скилы, глубина ревью, риск. План задач строит playbook + тимлид; Jev не может отменить обязательного ревьюера.
- **Пайплайн соответствует задаче.** Простой вопрос → один эксперт + ревьюер; research → только ресерчеры + ревьюер; coding/fullstack → анализ, архитектура, план, реализация, интеграция, тесты, финальный гейт.
- **Всё наблюдаемо.** Задачи, ревью, находки, проверки, доказательства, решения роутера и эскалации видны на доске и сохраняются на диске.
- **Готовность к нескольким машинам.** Control plane (состояние, доска, Jev, скилы) отделён от execution plane; задачи/lease/артефакты спроектированы так, чтобы позже добавить удалённых воркеров без переписывания ядра.

Подробный разбор требований, корректировки и архитектура — в [docs/DESIGN.md](docs/DESIGN.md); архитектурное ревью и декомпозиция 2026-12-20 — в [docs/architecture/REFACTOR-REVIEW.md](docs/architecture/REFACTOR-REVIEW.md). Исследования: [DSH plugin contract](docs/research/dsh-plugin-contract.md), [Jev integration](docs/research/jev-integration.md).

---

## Что уже работает (M0)

- **10 playbook'ов:** `quick_answer`, `research`, `design`, `bugfix`, `coding`, `fullstack`, `review_only`, `skill_review`, `role_design`, `tool_pr`; DAG задач с зависимостями и обязательным review-гейтом на каждой задаче.
- **Строгие архетипы и цепочка ролей:** у каждого встроенного архетипа жёсткий контракт компетенций (owns / forbidden / handoff / домены записи / readOnly): teamlead декомпозирует, распределяет, заводит дополнительные задачи и ревьюит (не пишет код/тесты/дизайн/анализ); system-analyst — системный анализ; solution-architect — только архитектура и контракты (не код/скрипты/тесты/алгоритм); frontend-dev — только frontend-слой; backend-dev — только backend-слой; tester — только тесты/проверки/дефекты (не меняет production); researcher — исследование; reviewer/researcher-reviewer — только ревью, readOnly. Каждая задача получает строгий competence-блок, stage contract, эффективный write scope и handoff-артефакты предыдущих стадий; ревьюер и финальный гейт проверяют границы ролей и цепочку (out-of-competence = blocking finding); старые prompt-ы встроенных ролей мигрируют один раз (archetypeVersion 2), правки пользователя и модели/скилы сохраняются. **Жёсткий write-guard:** write/edit-tool-call вне разрешённого scope (или вне cwd и не /tmp) немедленно abort-ит child; изменения через bash/run_code ловятся снимком workspace до/после; нарушение = blocked + needs_human (role boundary violation). QA-задача в запуске забирает test-scope у разработчиков; root-cause и ревью — read-only. **Цепочки:** coding plan(teamlead)→analysis(analyst)→architecture(architect)→backend/frontend→tests(tester)→lead-review(teamlead); fullstack plan→analysis→architecture→backend+frontend→tests(QA E2E)→lead-review; bugfix plan→QA reproduce→dev root-cause(read-only)→dev fix→QA regression→lead-review; design plan→analysis→architecture→lead-review. **Доп. задачи тимлида:** plan/lead-review могут добавить follow-up задачи через fenced JSON followUpTasks (stage/role/scope/deps/acceptance, DAG-валидация, max 8, all-or-nothing, task.added/task.add_rejected); они встают в очередь и проходят ревью как обычные задачи. TDD test/role-chain.test.ts (12), test/role-guard.test.ts (8), test/task-additions.test.ts (8), test/execution-guard.test.ts (8), test/whole-app-review.test.ts (7), test/small-prs-git.test.ts (10), test/small-prs-prompts.test.ts (4); всего 261 тест. **Guard scoped doc writes (2026-12-21):** в design-only стадиях разрешены shell-запись доков (heredoc/redirection/cat >, tee, sed -i, cp/mv/rm) только внутри allowed write scopes (docs/...); запись в src/ или /tmp, интерпретаторы/тесты/команды/опасные awk по-прежнему блокируются; см. verification §3.42. **Guard-фикс (2026-12-21):** в design-only стадиях разрешены read-only `awk` (без system/getline/redirect/file-script) и `mkdir -p`/`touch` только внутри allowed write scopes (например docs/...), чтобы подготовка доков не блокировала архитектора; `sed -i`/heredoc/redirection/интерпретаторы/тесты по-прежнему запрещены; см. verification §3.41. Проверено после HMR demo-fullstack запуском run-da743291 (7/7 задач новой цепочки, 11 review-раундов, финальный гейт pass); live LLM-прогон новой цепочки ещё не выполнялся. **Execution guard (2026-12-21):** для planning/analysis/architecture/lead-review bash read-only (allowlist), run_code/интерпретаторы/тесты/оракулы/sed -i/redirection/tee/мутирующий git и /tmp-скретч запрещены → ранний abort с role boundary violation; архитектор получает контракт «только дизайн для девелопера: структура/контракты/инварианты/псевдокод/края/сложность/риски/обязанности тестов, без прототипов, оракулов и экспериментов», аналитик — «только анализ по условию, без исполняемых оракулов»; см. verification §3.38. **Whole-application QA и ревью (2026-12-21):** QA и ревью проверяют не только задачу/дифф, а ВСЁ приложение и качество решения в его контексте: tester — новый функционал + существующий regression suite/build/typecheck + смежные/интеграционные потоки + app-level дефекты (не «task-local green»); reviewer — артефакт + окружающие модули/вызовы/контракты/конвенции/интеграцию/регрессию/blast radius/качество решения в приложении (task-local pass, ломающий/деградирующий приложение = blocking); lead review и финальный гейт — whole application delivery (cross-task интеграция, регрессии, консистентность, app-level evidence); аналитик/архитектор/разработчики работают в контексте существующего приложения (affected flows, integration points, compatibility, blast radius); см. verification §3.39.
- **9 ролей-архетипов:** `teamlead`, `solution-architect`, `system-analyst`, `researcher`, **`researcher-reviewer`** (независимый ревьюер исследовательских статей: проверяет определения терминов, отсутствие необъяснённого жаргона, источники/цитаты/даты, исполнение примеров и структуру), `frontend-dev`, `backend-dev`, `tester`, `reviewer` + **свои участники**: «Команда» → «Добавить участника» — вручную (название, описание, компетенции, скилы, модель/fallback, промпт) или **через тимлида** (`role_design`: тимлид по описанию роли подбирает скилы, модели и компетенции, независимый ревьюер проверяет, финальный гейт pass → роль добавляется в команду). Модели и скилы редактируются в UI; провайдер и модель выбираются из **каталога DSH**; для каждой роли показан fallback, компетенции — в карточке.
- **Self-validation:** структурированный вердикт (`verdict`, `findings`, `checks`, `criteria`, `confidence`), бюджеты ревизий (на задачу и run), эскалация при исчерпании. Каждый `passed`-check и каждый критерий `met`/`n/a` обязаны иметь непустое evidence; `required`-команды засчитываются только по `required`-проверкам; неизвестный вердикт не проходит. Ручное принятие — только явным действием с причиной и пометкой `source: manual`; оно **не считается независимым ревью**.
- **Малые пулл-реквесты и human gate (2026-12-21):** в live-запусках coding/fullstack/bugfix в чистом git-репозитории на main/master каждый кодер (backend-dev/frontend-dev) и QA (tester: тесты/фикстуры) поставляет изменения **маленькими PR**: ветка от base (orchestrator/<run>/<task>-p<n>), коммит и PR-док (pull-requests/PR-01-<task>.md с файлами/строками/diff/human checklist). Лимиты: **≤5 файлов в PR, ≤300 изменённых строк на файл**; >5 файлов авто-разбиваются на несколько PR, файл >300 changed lines блокирует задачу до разбиения/рефакторинга (binary отклоняется). Каждый PR ревьюится (ревьюер видит ветки/лимиты и проверяет diff), тестируется QA в интегрированном приложении, затем lead-review переводит в ready_for_merge. **Human gate ON (по умолчанию):** после pass финального гейта run → needs_human, PR-доки и секция «Small pull requests» в артефакте, база не меняется; в карточке финального гейта — PR-список, лимиты, reviewer note (≥3) и кнопка **«Approve & merge PRs»** (действие approve_merge): PR мержатся в base (git merge --no-ff по порядку, с предварительным сбросом PR-путей к base), затем run completed; конфликт → merge_failed/needs_human с повтором. **Human gate OFF (аналог full access):** чекбокс в New Run (или humanGate:false в CreateRunRequest/orchestrator_run) — после pass финального гейта PR авто-мержатся в base и run завершается без человека; при сбое merge — needs_human. Не-git/грязный worktree/не-base-ветка/demo → delivery.skipped, обычный direct-flow без PR и гейта. Ограничения: локальные git-ветки/PR-доки (удалённый GitHub PR для app-репозитория не открывается), «300 строк» = changed lines на файл; live LLM-прогон PR-flow не выполнялся (интеграционные тесты на temp git-репо + HMR/demo проверка). TDD test/small-prs-git.test.ts (10), test/small-prs-prompts.test.ts (4), UI/final-gate tests; всего 257 тестов; verification §3.40, addendum 33.
- **Финальный гейт:** для `design`/`bugfix`/`coding`/`fullstack`/`research` отдельный финальный ревьюер проверяет весь run: все задачи done, у каждой есть **независимый** pass-ревьюер (не `manual`), последние ревью без blocker/major, каждый критерий приёмки каждой задачи трассирован, проверки/evidence покрыты. `revise/reject` или непокрытый критерий → `needs_human`, не auto-pass; карточка гейта на доске даёт человеку явные действия: **«Принять результат вручную»** (owner override с причиной, событие `run.manual_accept`, артефакт собирается, вердикт гейта остаётся в аудите), **«Повторить финальный гейт»** (перезапуск финального ревьюера, задачи остаются `done`) и **«Отменить запуск»**. `quick_answer`/`review_only` не имеют отдельного финального гейта, но каждая их задача всё равно проходит независимое ревью; run с manual-only задачей не завершается без явного `accept_final`.
- **Jev:** фактический сервис — **JEV-9B Core ML** (`:8011`, `POST /decide`) на машине Qwen Station; `mode: auto` определяет его по `/health`, `mode: decide` — явно; также `systemone` (JevStyle/Kev), `openai` (AutoJev/LLM-router, `source: llm-router`), `heuristic`. Fallback при недоступности/низкой уверенности/абстракции; ключ не уходит на авто-обнаруженный хост.
- **Скилы:** 15 встроенных курируемых `SKILL.md` (экспертные + ревью), библиотека в UI, создание/редактирование, импорт по URL **всегда в карантин**, **Skill Scout** — поиск лучших скилов в интернете (GitHub), анализ эвристикой + LLM и загрузка лучших в карантин; версия/hash. **Анализ скила тимлидом** (`skill_review`): тимлид прогоняет SKILL.md через пайплайн (анализ → независимое ревью → финальный гейт), выдаёт вердикт approve/revise/reject, ответ и рекомендации/риски; владелец может согласиться — вывести скил из карантина или удалить его.
- **Интеграция в обычную DSH-сессию (как эта):** плагин регистрирует `orchestrator_run/status/cancel` как обычные DSH-инструменты (доступны в стандартной сессии), добавляет глобальную prompt-секцию «DSH Orchestrator delegation» (модель знает, когда делегировать содержательную работу в оркестратор, как передать `cwd`/`leadProvider`/`leadModel`, про human gate у `tool_pr` и запрет вложенных запусков из субагентов) и **agent preset «Orchestrator Teamlead»** в меню режимов новой сессии (персона тимлида + read-only контекст/терминал/ask/todo/compaction; обычная история DSH-сессии, а работа уходит в self-validating пайплайны). `orchestrator_run` принимает `playbookId` (включая `skill_review`, `role_design`, `tool_pr`), `cwd` (по умолчанию рабочая папка сессии), `leadProvider`+`leadModel` (локальная модель на run). Проверено в этой сессии: prompt-секция видна в системном промпте, `orchestrator_run` demo → `run-b5491ed0` completed (1 задача, 1 review), `orchestrator_status` подтвердил; preset виден и выбирается в web-UI (скриншот `docs/assets/dsh-session-preset.png`); 4 TDD-теста на prompt-секцию, маппинг аргументов и вызов `createRun` с overrides/parent.
- **Модель тимлида на запуск + локальная нейросеть:** в New Run можно выбрать модель тимлида из каталога DSH (`overrides.leadModel`): она применяется только к этому run — тимлид-автор, тимлид-ревьюер и финальный гейт; сохранённые роли не меняются. Выбор локального провайдера (`qwen-tailscale`, `qwen-station` и т.п.) позволяет оркестрировать локально, без облака; подсказка в пикере помечает локальные провайдеры. Модель по умолчанию для всех запусков по-прежнему задаётся в «Команде» у роли Team Lead; fallback сохраняется.
- **Tool PR с обязательным human gate:** playbook `tool_pr` — тимлид проектирует новый инструмент оркестратора (DSH `defineTool`-модуль + `node:test` + docs), независимый ревьюер проверяет безопасность/read-only/тесты, финальный гейт проверяет обзор; после pass хост **открывает PR** в репозиторий плагина (GitHub/GitVerse API по env `ORCHESTRATOR_REPO`, `ORCHESTRATOR_REPO_PROVIDER`, `GITHUB_TOKEN`/`GITVERSE_TOKEN`) и **никогда не мержит**: PR остаётся открытым, человек ревьюит, ждёт зелёный CI и мержит сам; после merge+сборки инструмент подхватывается динамическим загрузчиком `src/host/community-tools` (или owner-ретрай `POST /api/orchestrator/tools/pr {runId}`). В PR body — обязательный чеклист human gate; опасные паттерны (network/process/fs/eval/env/secrets/suppressions) отклоняются до PR. PR-ссылка пишется в событие `tool_pr.created` и в артефакт run.
- **Чат с тимлидом (по умолчанию):** вкладка «Чат» — внешне обычный чат; каждое сообщение создаёт оркестрируемый run (по умолчанию живой, можно переключить на демо). Тимлид показывает маршрут, команду, ревью и прогресс задач, затем итог; кнопки «Открыть процесс» (доска с этим run) и «Итоговый артефакт». История чата сохраняется в chat.json, чат по умолчанию связан с тимлидом.
- **Токены и активность модели по задаче:** в карточке задачи (TaskDetail) — панель «Токены и активность модели»: вход / выход / **рассуждения** / кэш / всего (вход + кэш + выход) / запросов / шагов / вызовов инструментов / модели; во время live-run счётчики обновляются по мере ответов модели (спиннер «идёт работа»), внизу — лимиты защиты и итог по run (включая финальный гейт). Источник — реальные события DSH `assistant/message` (`TokenUsage`), `assistant/attempt`, `step/start`, `tool/call`; usage пишется в `Task.usage`, `Review.usage`, `Run.usage`. Если провайдер не отдал `reasoningTokens`, панель честно показывает «— / провайдер не сообщил» (DeepSeek flash в DSH usage не отдаёт reasoning-токены). `totalTokens` DSH включает кэш (у DeepSeek на шаг ~100k cacheRead), поэтому кэш показан отдельной ячейкой и подписью «вход + кэш + выход». Скриншоты: [live-счётчики](docs/assets/dsh-task-tokens.png), [после завершения](docs/assets/dsh-task-tokens-done.png).
- **Jev `/decide` без `tooLong`:** предупреждение `decide-error: decision failed: tooLong(tokens: 288, bucket: 256)` возникало из-за описаний playbook'ов в вариантах вопроса: после добавления `skill_review`/`role_design`/`tool_pr` (11 вариантов) самый длинный вопрос занимал 288 токенов при bucket 256. Теперь варианты playbook — короткие `id — title` (≤20 символов, без описаний), state сжат (request ≤140, короткий hint), а при `tooLong` один раз автоматически повторяется compact-запрос (только id + state ≤80). Live JEV-9B: вопрос playbook — **179/256 токенов**, `ok:true`; замыкания JS → `quick_answer` (0.984, review light); длинный запрос 1250 символов → `fullstack` (0.96). `test/jev-decide.test.ts` (5): компактность, нормализация полных label'ов, retry on `tooLong`, JevClient-ретрай.
- **Research-статья «простым языком»:** playbook `research` (strict) — исследователь пишет подробную разжёвывающую статью на языке запроса (интуиция → определения каждого термина → пошаговое объяснение → аналогии → runnable-примеры с точными выводами → типичные ошибки/края → recap + глоссарий → Sources; closed-book по каноническим источникам), а независимый архетип **`researcher-reviewer`** (DeepSeek primary / Qwen fallback) ревьюит задачу и финальный гейт: проверяет определения каждого термина, отсутствие необъяснённого жаргона, канонические источники и корректность примеров. Роутер сам отправляет в `research` запросы с «требуется исследование», «простыми словами», «подробная статья», «разжёвыва…», `deep dive`, `explain in simple terms`; простые вопросы остаются `quick_answer`. `run-artifact` для research отдаёт README = статью, а evidence/ревью — файлами в `tasks/`. TDD: `test/research-quality.test.ts` (6), `test/run-artifact.test.ts` (5). **Live-статус:** полная статья про замыкания получена исследователем и сохранена в [docs/articles/javascript-closures.md](docs/articles/javascript-closures.md) (+ [evidence](docs/articles/javascript-closures-evidence.md)); автоматический live-run с pass-ревью не завершён из-за недоступности Qwen/Jev и обрезки длинного текста лимитом вывода DeepSeek-fallback (подробно — verification §3.28).
- **Параллельная работа команды:** `maxConcurrentTasks` = 4; непрерывный планировщик запускает задачи сразу при освобождении слота (не ждёт всю пачку); QA/integration/regression стартуют по **артефактам** зависимостей (`in_review`), не дожидаясь ревью: backend и frontend пишутся одновременно; интеграция и QA идут параллельно ревью реализации; coding QA стартует по артефакту реализации; bugfix regression — по артефакту fix. Demo `run-7b5cedbc`: `impl-backend`+`impl-frontend` старт одновременно, `integration`+`tests` — до `review_started` реализации. TDD: `test/parallelism.test.ts` (3), `test/live-concurrency.test.ts` (2 — 2 и 4 одновременные активации субагентов на fake DSH runtime). Ограничение: LLM-планировщик тимлида (динамическое создание задач) — M1; DAG пока шаблонный.
- **Полноценный итоговый артефакт:** финальный артефакт больше не собирается из одних заголовков/`summary` — одиночная задача (`quick_answer`, `review_only`, ревизия) сохраняет **полный `artifact.content`** (статья/ответ целиком), мульти-задачный run склеивает полные тексты задач под заголовками; `summary` остаётся кратким для чата/сниппетов. Исправлен баг, из-за которого статья про замыкания JS прошла все гейты, но в итоговом артефакте остались только две строки заголовка (`aggregateArtifact` брал `artifact.summary` вместо `content`). `src/core/run-artifact.ts`, TDD `test/run-artifact.test.ts` (3).
- **Отмена и удаление запусков:** в верхней панели выбранного запуска — «Отменить запуск» (для активных) и «Удалить запуск» (для завершённых/`needs_human`/отменённых; у активного кнопка disabled с подсказкой «сначала отмените»). Удаление (`POST /actions {action:'delete_run'}`) чистит `runs/<id>/`, удаляет turn'ы чата, ссылки ревизий и переключает active-run; отмена — существующий `cancel` (abort драйвера, задачи → cancelled). TDD `test/run-delete.test.ts` (2); preview E2E: active delete disabled → cancel («Запуск отменён») → delete enabled → «Запуск удалён», run исчез из селектора; скриншот `docs/assets/dsh-run-delete.png`.
- **Смена моделей в команде применяется к старым запускам:** модель роли резолвится заново на каждую попытку автора (включая доработки/ретраи) и каждый review-раунд, а не фиксируется на старте задачи; при замене модели Team Lead у незавершённых запусков (`planning`/`running`/`needs_human`) снимается per-run `leadModel`-pin (остальные per-run overrides и fallback сохраняются), завершённые запуски сохраняют историю; таймауты задачи/ревью тоже читаются из текущих настроек, поэтому ретрай старого запуска использует актуальные лимиты. In-flight запрос, уже отправленный в модель, не переключается на лету — новая модель применяется со следующей попытки/раунда. TDD `test/model-refresh.test.ts` (3).
- **Запуск = чат (единая сущность):** у каждого run ровно один привязанный чат-тред (runId в сессии; несвязанный тред — черновик «Новый чат»). Шапка (RunPicker) и селектор чатов выбирают одно и то же: выбор run в шапке переключает активный тред/run (POST /chat/sessions/select {runId}), выбор треда переключает run (или черновик → run не выбран); доска, артефакты, инспектор и чат всегда следуют выбранному run, при смене run закрываются старый инспектор/артефакт. «Доска» больше не перетирает выбор шапки. Первое сообщение в черновике создаёт run и привязывает тред (turn request); следующие сообщения в привязанном треде — runtime-комментарии лиду (turn comment, событие run.comment, без нового run), которые подставляются в промпты следующих шагов, ревью задач и финального гейта; композер в привязанном треде не блокируется («Комментарий тимлиду…»), комментарии видны в бабле лида («Комментарии пользователя»). Команда запуска = вся текущая команда (все enabled-роли: в чате и в баннере доски), а не снимок routing.roleIds. chat.json v2: миграция старого плоского формата и разделение старых multi-run сессий на треды; новый запуск (включая revision) сразу получает тред и становится активным (selectRunThread в createRun/requestArtifactRevision); boot syncChatOnBoot читает сохранённый active-run до синхронизации, active-run авторитетен и чинит устаревший/отсутствующий чат-выбор; удаление run удаляет его тред, удаление треда — привязанный терминальный run (каскад; 409 при активном; последний тред защищён); reconcileRunLinks чистит осиротевшие треды/turn-ы. TDD test/chat-sessions.test.ts (6), test/chat-delete.test.ts (6), test/run-delete.test.ts (2), test/client-chat-selectors.test.ts (4), test/chat-board.test.ts (3), test/run-chat-unity.test.ts (5), test/board-archive.test.ts (4); preview E2E /tmp/run-chat-unity-e2e.cjs 28/28, /tmp/delete-thread-e2e.cjs 11/11; скриншоты docs/assets/dsh-run-chat-unity.png, docs/assets/dsh-chat-sessions.png.
- **Защита от зацикливания и зависаний:** loop guard на дочернюю активацию — 120 шагов, 240 вызовов инструментов, 120 вызовов одного инструмента, 8 одинаковых вызовов всего, 5 одинаковых подряд (порог шагов поднят с 80 после реального live-прогона, где tester потратил 78 шагов) (`src/core/loop-guard.ts`); при срабатывании активация отменяется (`dispose`), задача блокируется с причиной `Loop guard: ...`, fallback-модель не перезапускает цикл. Дедлайн задачи/ревью теперь реально отменяет subagent: `raceWithAbort` + `dispose` (раньше ожидание `activation.result` могло пережить таймаут); ожидание `dispose()` ограничено 3 с. Таймауты: задача 900 с, ревью 360 с (настраиваются в `review.taskTimeoutMs`/`reviewerTimeoutMs`; старые запуски читают текущие значения), отображаются в панели; частично потраченные токены сохраняются при блокировке. Существующие границы ревизий/ретраев и guard 1000 итераций driveLoop сохранены. **Живой лог и stall-watchdog (2026-12-21):** trace — скользящее окно последних записей (старые вытесняются, truncated=true; retry-попытка больше не теряется после исчерпания лимита attempt 1); task.progress каждые ~5 с (шаг/инструмент/шаги/токены, task.updatedAt, persist); heartbeat каждые 30 с тишины (Agent silent for Ns…); stall-watchdog по умолчанию 180 с тишины (env DSH_ORCHESTRATOR_STALL_MS, мин. 5 с) эмитит task.stalled и отменяет дочернюю активацию с stalled: no activity for Ns (last: step N, tool X; N steps, N tokens) → задача blocked, run needs_human; вместо 15 минут тишины — 3 минуты и причина в логе. TDD test/task-progress.test.ts (4), test/agent-trace.test.ts (6, sliding/retry); всего 222 теста.
- **Статус генерации артефакта в чате:** пока run ещё идёт и артефакт не сгенерирован, кнопка **«Итоговый артефакт»** показана, но **недоступна** (disabled, `aria-disabled`, спиннер, подпись «Итоговый артефакт генерируется…», tooltip «Артефакт ещё не сгенерирован…»); в сообщении оркестратора отображается строка с лоадером **«Идёт генерация итогового артефакта…»** (для доработки — «…артефакта доработки…»). После завершения run кнопка становится активной и открывает просмотрщик; если артефакта нет у терминального run — disabled с подписью «Итоговый артефакт недоступен». Клик по disabled ничего не делает и не открывает пустой просмотрщик. Проверено preview E2E: generating → disabled + лоадер; after completed → enabled → viewer открылся; скриншот `docs/assets/dsh-chat-generating.png`.
- **Итоговый артефакт как директория (editor-like viewer):** артефакт материализуется в `~/.dsh/orchestrator/artifacts/<runId>/` — `README.md` (полный ответ/статья), `tasks/NN-<key>.md` (артефакт каждой задачи + evidence/ссылки/ревью), `sources.md`, `files/<path>` (связанные файлы из workspace), `deliverables/`. Вьювер показывает **дерево файлов** (папки/файлы, размеры, иконки), **вкладки** как в редакторе, breadcrumb, нумерацию строк; файл или папку можно **перетащить из дерева в редактор** (drop-hint; папка открывает все файлы табами; для абсолютного root — `file://` URI для drag-out во внешний редактор); «Открыть папку» открывает всю директорию в VS Code/IDEA, «Открыть файл» — активный файл. **Комментарии к файлам:** строка/выделение/общий комментарий привязываются к активному файлу, pending-список и история доработок показывают `file:line — quote`, отправка тимлиду запускает revision-run с независимым ревью и финальным гейтом. Скриншоты: [дерево](docs/assets/dsh-artifact-tree-open.png), [комментарии к файлам](docs/assets/dsh-artifact-tree-comments.png), [drop-hint](docs/assets/dsh-artifact-tree-drop-hint.png). TDD: `test/artifact-bundle.test.ts` (2) + Playwright 47/47.
- **Артефакты на доске:** в баннере запуска — кнопка «Артефакты (N)» (итоговый артефакт + артефакты задач; при 0 — disabled); открывает модальный браузер артефактов: список (первым «Итоговый артефакт», затем задачи с артефактами), справа — полный артефакт (summary, content с сворачиванием, files, links, evidence). Для финала — «Открыть итоговый артефакт» (полный directory-viewer с деревом/комментариями/доработкой), для задачи — «Открыть задачу» (инспектор). В инспекторе задачи — «Открыть в просмотрщике» (тот же браузер сразу на артефакте задачи); на карточках задач с артефактом — chip «артефакт». Escape/backdrop/× закрывают браузер, инспектор остаётся. TDD test/board-artifacts.test.ts (5, включая SSR), preview E2E 15/15; скриншот docs/assets/dsh-board-artifacts.png.
- **Рассуждения агентов из задачи:** в инспекторе задачи — секция «Рассуждения агентов» (счётчик записей + «Открыть рассуждения»), на карточке с трассой — chip «рассуждения». Модальный браузер показывает рассуждения модели (reasoning), сообщения ассистента, вызовы инструментов (аргументы) и результаты (успех/ошибка) с разбивкой по агентам: автор (попытка 1..N) и ревьюер (раунд 1..N), модель/шаг; незавершённые попытки, ошибки, усечение и отсутствие reasoning помечаются. Трасса пишется в live-режиме из событий дочерних агентов (reasoning-блоки/stream, assistant/message, assistant/attempt, tool/call, tool/result), хранится в task.agentTrace (run.json), лимиты 240 записей / 90k символов; demo и старые запуски — empty hint. TDD test/agent-trace.test.ts (6), test/agent-trace-view.test.ts (5), preview E2E 13/13; live-прогон run-dd2d4ddf: 29 записей (5 reasoning, 11 tool calls, 11 results, 2 messages); скриншот docs/assets/dsh-agent-trace.png. **Обновление 2026-12-21:** trace хранит скользящее окно последних записей (до 240 записей / 90k символов; старые вытесняются, truncated=true, «показаны последние записи»), поэтому retry и длинная попытка не теряют лог; live-прогресс/тишина/stall — см. «Защита от зацикливания и зависаний».
- **Canvas:** вкладки **Чат** (по умолчанию) / Доска / Команда / Скилы / Настройки; 6 колонок (Backlog, In Progress, In Review, Changes Requested, Blocked, Done), pipeline strip, статистика, карточки, детали задачи (критерии, артефакт, evidence, findings, checks, история ревью), New Run, RU/EN, светлая/тёмная тема, polling с last-good snapshot (1 с, пока активен любой run).
- **Host:** durable state (`$DSH_HOME/orchestrator`), atomic JSON + `events.ndjson`, восстановление прерванных run'ов в `needs_human`, owner-only HTTP-маршруты DSH (`/api/orchestrator/*`), tools `orchestrator_run/status/cancel`.
- **Demo-режим:** детерминированная симуляция без моделей; задачи реально двигаются по колонкам, ревью находит дефекты и возвращает на доработку. Проверено в реальном DSH.
- **Live-режим:** `DshSubagentAdapter` (anchor/live agent + `ctx.subagents.startActivation`, `outputSchema` для ревьюера) и `runVerification` (shell-команды + evidence) реализованы и **проверены** на реальных субагентах для `quick_answer` (с Jev-маршрутизацией) и `review_only`; fallback primary→degraded-модель с аудитом; coding/fullstack/bugfix live и primary Alfagen — ещё нет.

## Публикация, установка и релизы

- **Публичный репозиторий:** [github.com/jegius/dsh-orchestrator](https://github.com/jegius/dsh-orchestrator) (GitHub; GitVerse-зеркало/публикация — см. «GitVerse» ниже).
- **Релиз v0.1.0:** [github.com/jegius/dsh-orchestrator/releases/tag/v0.1.0](https://github.com/jegius/dsh-orchestrator/releases/tag/v0.1.0) — ассеты `dsh-orchestrator-0.1.0.tgz` (проверен SHA-256), `SHA256SUMS`, `install-release.sh`; CI и Release workflows зелёные.
- **Установка из релиза:** скачайте `dsh-orchestrator-<version>.tgz` (и `SHA256SUMS`) из раздела Releases и запустите `bash scripts/install-release.sh ./dsh-orchestrator-<version>.tgz` — скрипт проверит checksum, распакует плагин и установит его в DSH-профиль (см. [docs/INSTALL.md](docs/INSTALL.md)). Установка из исходников: `bash scripts/install-desktop.sh`.
- **CI/CD:** `.github/workflows/ci.yml` + `release.yml` и `.gitverse/workflows/ci.yml` + `release.yml`: на push/PR — `pnpm verify` + сборка артефакта; на тег `v*` — проверка версии, `pnpm verify:release`, публикация `dist/dsh-orchestrator-<version>.tgz` + `SHA256SUMS` как workflow-артефакта и ассета релиза.
- **GitVerse:** публикация в GitVerse требует валидного токена и владельца репозитория (см. [docs/INSTALL.md](docs/INSTALL.md)); API-совместимые workflow уже лежат в `.gitverse/workflows/`, а `ORCHESTRATOR_REPO_PROVIDER=gitverse` включает PR-адаптер GitVerse (`https://api.gitverse.ru`). В этой сессии GitVerse-токен в `~/.config/cv-gitverse/env` оказался placeholder'ом, поэтому фактически опубликован GitHub-репозиторий; для GitVerse достаточно создать публичный репозиторий и выполнить `git push` + `git push --tags`.
- **Интеграция в обычную сессию:** инструменты оркестратора видны в standard-сессии; prompt-секция и пресет «Orchestrator Teamlead» доступны после установки/перезагрузки плагина. В этой сессии проверен `orchestrator_status`; пресет проверен в temp web-UI (виден в меню и выбирается). Live-прогон из обычной сессии (модель вызывает `orchestrator_run` live) не выполнялся в temp из-за недоступности live-моделей; demo/live-механика та же, что у New Run. Пресет содержит read-only/терминал-инструменты и не монтирует DSH-скилы/office — при необходимости состав расширяется в `cordis.patch.yml`.
- **Tool PR / human gate:** PR-ы инструментов открываются только при настроенных `ORCHESTRATOR_REPO` + токене; без них run завершается с событием `tool_pr.skipped` и повтором через `POST /api/orchestrator/tools/pr`.

Скриншоты (preview, мок-данные): [доска RU](docs/assets/canvas-preview-ru.png), [EN](docs/assets/canvas-preview.png), [dark](docs/assets/canvas-preview-dark.png), [детали задачи](docs/assets/canvas-preview-detail.png), [команда](docs/assets/canvas-preview-team.png), [скилы](docs/assets/canvas-preview-skills.png), [настройки](docs/assets/canvas-preview-settings.png), [пустое состояние](docs/assets/canvas-preview-empty.png), [mobile](docs/assets/canvas-preview-mobile.png). Реальный DSH: [доска](docs/assets/dsh-real-canvas.png), [селектор моделей DSH в тёмной теме](docs/assets/dsh-team-models.png), [Skill Scout в тёмной теме](docs/assets/dsh-skills-scout.png), [чат с тимлидом](docs/assets/dsh-chat-done.png), [пустой чат](docs/assets/dsh-chat-empty.png), [доработка в чате](docs/assets/dsh-chat-revision.png), [доработка выполняется](docs/assets/dsh-chat-revision-running.png), [доска после чата](docs/assets/dsh-chat-process.png), [анализ скила тимлидом](docs/assets/dsh-skill-review.png), [добавление участника через тимлида](docs/assets/dsh-team-add-member.png), [карточка нового участника](docs/assets/dsh-team-member-card.png), [пресет Orchestrator Teamlead в новой сессии](docs/assets/dsh-session-preset.png), [генерация итогового артефакта в чате](docs/assets/dsh-chat-generating.png), [токены и активность модели в задаче](docs/assets/dsh-task-tokens.png), [сессии чата](docs/assets/dsh-chat-sessions.png), [отмена/удаление запуска](docs/assets/dsh-run-delete.png), [отступы в скилах](docs/assets/dsh-skills-spacing.png), [селектор сессий чата](docs/assets/dsh-chat-session-picker.png), [дерево итогового артефакта](docs/assets/dsh-artifact-tree-open.png), [статья про замыкания (полный текст)](docs/articles/javascript-closures.md), [комментарии к файлам артефакта](docs/assets/dsh-artifact-tree-comments.png), [drag-and-drop файла в редактор](docs/assets/dsh-artifact-tree-drop-hint.png).

---

## Быстрый старт (разработка)

```bash
cd ~/IdeaProjects/dsh-orchestrator
pnpm install
pnpm build          # tsc -p tsconfig.build.json (host/core) + esbuild browser bundle -> lib/index.js, lib/client.js
pnpm typecheck      # root (IDE/all) + build (host) + client
pnpm lint           # строгий ESLint + burn-down baseline (новые находки = fail)
pnpm arch           # 300 строк/слои/запрет подавлений
pnpm test           # 125 тестов: core (27) + host (9) + scout (2) + rules (5) + skill-review (5) + skill-review-host (4) + role-design (7) + role-design-host (5) + role-design-store (2) + lead-model (4) + tool-pr (7) + tool-pr-host (4) + session-integration (4) + chat-artifact-state (2) + model-usage (3) + loop-guard (4) + child-observer (3) + subagent-child (4) + live-parent (2) + nested-orchestrator-run-repro (4) + model-refresh (3) + chat-sessions (4) + run-artifact (3) + run-delete (2) + run-artifact repair + jev-decide (5)
pnpm bench          # микробенч горячих путей core
pnpm verify         # build + typecheck + lint + arch + test + verify.mjs
node scripts/verify.mjs   # 10 проверок артефактов/манифеста/бандла
```

Standalone preview (без DSH, мок-данные):

```bash
node scripts/build-preview.mjs
node scripts/serve-preview.mjs   # http://127.0.0.1:4173/?lang=ru
```

Опции preview: `?lang=ru|en`, `?theme=dark|light`, `?empty=1`. Preview использует тот же `App.tsx`; в шапке бейдж «Preview · mock data».

---

## Установка в DeepSeek Harness

### Проверенный способ: отдельный scratch web-профиль

Рабочий `desktop`-профиль при этом **не затрагивается**; используется отдельный `DSH_HOME`.

```bash
cd ~/IdeaProjects/dsh-orchestrator
pnpm install && pnpm build

export DSH_HOME=/tmp/dsh-orch-home
APP='/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness'
DSH='/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js'

# 1. Инициализировать web-профиль из шаблона
ELECTRON_RUN_AS_NODE=1 "$APP" "$DSH" web --help >/dev/null
# 2. Добавить локальный плагин (link + bundle)
ELECTRON_RUN_AS_NODE=1 "$APP" "$DSH" plugin --profile web add "$PWD"
# 3. Проверить композицию: должна быть строка '# == dsh-orchestrator'
ELECTRON_RUN_AS_NODE=1 "$APP" "$DSH" --profile web --dump-config | grep -A8 dsh-orchestrator
# 4. Запустить отдельный web-хост (напечатает URL с token)
ELECTRON_RUN_AS_NODE=1 "$APP" "$DSH" --profile web --no-open --port 38991
```

Откройте напечатанный URL с `?token=...`, войдите (cookie), затем выберите **Orchestrator** в левом сайдбаре. В профиле `web` нет ключей/настроек аккаунта — для демо они не нужны; для live-режима нужны настроенные провайдеры моделей (см. ниже).

Проверено 2026-12-19: установка, `--dump-config`, реальный boot, `/api/orchestrator/state`, `/demo`, canvas в Playwright (ru-RU), вкладки/модалка/детали, ноль ошибок консоли. Детали и точные результаты — [docs/verification.md](docs/verification.md).

### Desktop-профиль

Рабочий `~/.dsh/profiles/desktop` **не изменялся**. Чтобы подключить плагин к Desktop (потребуется перезапуск приложения):

```bash
cd ~/IdeaProjects/dsh-orchestrator
pnpm install && pnpm build
bash scripts/install-desktop.sh          # бэкап package.json + link + bundle + pnpm install
# полностью перезапустить DeepSeek Harness, затем открыть Orchestrator в сайдбаре
# откат: bash scripts/install-desktop.sh restore
```

Скрипт проверен на копии профиля; **в этом окружении он уже применён к рабочему `desktop`-профилю** (2026-12-19, бэкап `~/.dsh/profiles/desktop/package.json.bak-orchestrator-20261219-205613`). Запущенный DSH подхватил плагин через HMR (tools `orchestrator_*` доступны без перезапуска; live-прогоны прошли в этом же процессе). Если пункт Orchestrator не появился в сайдбаре — обновите окно (Cmd+R); при проблемах перезапустите DSH. Альтернатива для распространения — npm/GitHub + раздел Plugins.

---

## Как пользоваться

1. **Чат (по умолчанию).** Напишите задачу тимлиду как в обычном чате и нажмите Enter. Тимлид покажет маршрут/команду/ревью и прогресс; по завершении — итог и кнопки «Открыть процесс» / «Итоговый артефакт». Чат по умолчанию связан с тимлидом; режим «Живой»/«Демо» переключается в композере.
2. **Orchestrator → Новый запуск.** Опишите результат; выберите режим:
   - **Демо** — детерминированная симуляция (модели не вызываются, задачи двигаются по доске, ревью находит дефект и возвращает на доработку).
   - **Живой** — реальные DSH-субагенты; требует настроенных провайдеров/моделей и рабочей папки (опционально).
   Плейбук можно оставить «Авто» (Jev/heuristic) или выбрать вручную.
3. **Доска.** Наблюдайте задачи в колонках; клик по карточке открывает детали: критерии приёмки со статусами, артефакт и evidence, находки ревью с severity/evidence/requiredFix, проверки, историю раундов, кнопки Retry / Manual accept / Cancel run. В селекторе запусков видны прогресс done/total и статус запуска; отменённые задачи — в архиве под доской. В баннере запуска кнопка **«Артефакты (N)»** открывает браузер итогового и task-артефактов; в инспекторе задачи — **«Открыть в просмотрщике»**; на карточках задач с артефактом — chip «артефакт». В инспекторе задачи секция **«Рассуждения агентов»** → **«Открыть рассуждения»**: reasoning, сообщения, вызовы инструментов и результаты по автору и ревьюеру; у задач с трассой на карточке chip «рассуждения».
4. **Команда.** Редактор ролей: DSH-провайдер/модель или OpenAI-совместимый URL + имя env с ключом; набор скилов; системный промпт; предупреждение, если модель ревьюера совпадает с моделью автора.
5. **Скилы.** Библиотека, редактор `SKILL.md`, импорт по URL (попадает в карантин; в задачи не подключается, пока не подтверждён/отредактирован), теги/роли/версия.
6. **Настройки.** Jev (режим, URL, таймаут, порог, ключ-env), режим выполнения по умолчанию, конкурентность, лимиты ревью; кнопка **Test Jev**.
7. **В чате/headless.** Модель может вызвать tools: `orchestrator_run` (блокируется до завершения/эскалации), `orchestrator_status`, `orchestrator_cancel`. `orchestrator_run` в live-режиме использует вызывающего агента как parent для субагентов.

### Статусы и гейт

- Колонки: Backlog (`backlog`/`ready`) → In Progress → In Review → Changes Requested → Blocked → Done.
- Переход в `done` возможен только из `in_review` с валидным `pass`-ревью и выполненными правилами гейта.
- `revise` → `changes_requested`, задача возвращается тому же эксперту с feedback и прошлым артефактом; попытки ограничены (`maxRevisionsPerTask`, `maxRevisionsPerRun`).
- `reject` или исчерпание бюджета → `blocked` + run `needs_human`; ручное принятие возможно только явным действием с причиной и помечается `source: manual`. Повторная попытка (`retry_task`/`replan`/`unblock`) даёт ещё один проход эксперта, но не сбрасывает счётчик ревизий: при исчерпанном бюджете любой `revise` снова эскалирует; clean `pass` принимается. После manual-accept задача становится `done`, пайплайн может продолжить зависимые задачи, но финальный гейт (или no-final-gate ветка) не завершит run, пока у каждой задачи нет независимого pass-ревью: manual-only run остаётся `needs_human`.
- Ошибка/мусор в ответе ревьюера → один повтор, затем `blocked`/`needs_human`; **auto-pass невозможен**.

### Финальный гейт: как принять или отменить

**Что проверяет финальный гейт.** Для `design`/`bugfix`/`coding`/`fullstack`/`research` после того, как **все** задачи стали `done`, запускается отдельный финальный ревьюер (у `coding`/`fullstack`/`bugfix`/`design` — тимлид; у `research` — `researcher-reviewer`). Он проверяет: все задачи `done`; у каждой есть независимый `pass` (source ≠ `manual`); в последних ревью нет blocker/major; каждый критерий приёмки каждой задачи трассирован в финальных `criteria`; обязательные проверки/evidence покрыты. Только при всём этом run становится `completed` и собирается итоговый артефакт. Иначе run → `needs_human`, задачи автоматически не переоткрываются.

**Если гейт не пройден (`needs_human`).** На доске карточка «Финальный гейт» раскрывается сама и показывает решение/причины и финальное ревью; в ней доступны действия человека:

1. **«Принять результат вручную»** — введите причину (≥3 символов) и подтвердите. Это явный **owner override**: run → `completed`, артефакт собирается из артефактов задач, в аудит пишутся события `run.manual_accept` (с причиной) и `run.completed`, а вердикт/решение гейта остаются в истории. Карточка после этого показывает «Результат принят вручную» и причину. Это не `pass` независимого ревьюера.
2. **«Повторить финальный гейт»** — для playbook'ов с финальным гейтом: старые `finalReviewRecord`/`finalReviewDecision` очищаются, задачи остаются `done`, финальный ревьюер запускается заново (полезно, если гейт упал из-за сбоя/невалидного ответа модели или нужно перепроверить после ручных принятий задач).
3. **«Отменить запуск»** — run → `cancelled`, все незавершённые задачи → `cancelled`, завершённые остаются `done`; после отмены (или для завершённого/упавшего run) в верхней панели доступно **«Удалить запуск»** — удаляет run, его файлы, turn'ы чата и ссылки ревизий.

Если в run остались `blocked`/`changes_requested`/незавершённые задачи, карточка гейта подсказывает сначала разобрать их: откройте задачу на доске и используйте **«Повторить задачу»** (`blocked`/`failed` → очередь; бюджет ревизий не сбрасывается) или **«Принять вручную…»** (`blocked`/`changes_requested`; причина ≥3 символов; `source: manual`, не pass ревьюера). После этого карточка гейта предложит принять результат или повторить проверку.

**Отмена задачи.** Отдельной отмены одной задачи в UI нет: отмена всегда на уровне запуска — **«Отменить запуск»** в верхней панели или в карточке гейта/баннере. API `POST /actions {action:'reject_task', taskId, reason?}` (отклонить задачу → `blocked` + `needs_human`) доступен для автоматизации, но отдельной кнопки в UI у него нет; в ручном сценарии используйте Retry / Manual accept / Cancel run.


---

## Чат с тимлидом: задача как в обычном чате

- **Вход:** вкладка **«Чат»** открывается по умолчанию; чат по умолчанию связан с тимлидом (бейдж «По умолчанию: тимлид»). Внешне — обычный чат: сообщения пользователя, ответы тимлида, композер, Enter — отправить, Shift+Enter — новая строка, история сохраняется между перезагрузками.
- **Доработка из чата:** «Итоговый артефакт» → комментарий → «Отправить на доработку» остаётся в чате: тимлид показывает «Доработка #N: роль · скилы», прогресс и итог ревизионного run; «Открыть процесс»/«Итоговый артефакт» ведут на последний ревизионный run. Вкладка не прыгает на доску.
- **Под капотом:** каждое сообщение — обычный оркестрируемый run (run.origin = 'chat'): маршрут Jev/эвристика, playbook, роли/скилы, DAG задач, независимое ревью и финальный гейт. Режим по умолчанию — **живой**; переключатель «Живой/Демо» в композере (демо — быстрая симуляция без моделей).
- **Что видно в чате:** маршрут/playbook, команда (роли), глубина ревью и число задач; во время работы — прогресс-бар, статусы задач и текущая задача; по завершении — итог и фрагмент артефакта; при needs_human — причина и ссылка на процесс. Кнопки **«Открыть процесс»** (доска с выбранным run) и **«Итоговый артефакт»** (просмотрщик с комментариями/доработкой).
- **Запуск ↔ чат ↔ доска:** один выбор (run) управляет всем. В шапке — селектор run и селектор чатов (треды запусков + черновик); при переключении run подгружаются его чат-тред, доска, артефакты и инспектор; над чатом — бар «Связанная доска: <запрос> · статус · Открыть доску»; на доске — контекст-бар «Чат: <название>» и кнопка «К чату». Выбранный run всегда совпадает с активным тредом; «Доска чата»/«из другого чата» больше не расходятся. Черновик без run: в шапке placeholder «— Новый чат (запуска ещё нет) —», в чате — empty-state, на доске — «Новый чат — запуска ещё нет». При удалении run его тред исчезает, активный тред/run переключаются на оставшийся; при удалении последнего run остаётся черновик. **Активация и видимость задач:** новый запуск сразу получает тред и выбирается активным; после HMR/перезагрузки active-run авторитетен и чинит устаревший чат; селектор запусков показывает запрос… · done/total и метку статуса (✓ completed, ⊘ cancelled, ✕ failed, ! needs_human, … active), так что закрытые и отменённые запуски видны сразу; отменённые задачи (cancelled) остаются вне 6 колонок, но показываются в архиве под доской «Отменённые задачи (N)» с кликабельной карточкой (инспектор/ревью/артефакт), а при всех отменённых задачах вместо пустых колонок — «Все задачи этого запуска отменены.» + архив. Борда показывает один запуск за раз; остальные запуски/закрытые задачи — в селекторе запусков и селекторе чатов.
- **Удаление чата и запусков:** в поповере сессий у строки (когда тредов > 1) «×» → «Удалить чат и его запуски?»: удаляется тред и привязанный к нему терминальный run (файлы, артефакты, ссылки ревизий); при активном run — 409 «Cancel the active run before deleting this chat». Последний тред удалить нельзя. Удаление run из шапки (RunLifecycleBar) удаляет и его чат-тред; активный тред/run синхронизируются. reconcileRunLinks при старте чистит осиротевшие треды/висячие turn-ы; пустые привязанные треды живых run сохраняются; legacy-turn-ы привязываются к run.
- **API/хранение:** POST /api/orchestrator/chat {message, mode?, playbookId?} → {turn, run, state}; для черновика создаёт run + bind треда + turn kind=request; для привязанного треда — turn kind=comment + onComment (run.comment, persist), run не создаётся. POST /chat/sessions/select принимает {sessionId} или {runId}; POST /chat/sessions — новый черновик; POST /chat/sessions/delete — каскад треда и run. ChatSession/ChatSessionSummary.runId, ChatTurn.kind; транскрипт — $DSH_HOME/orchestrator/chat.json, state.chat (активный тред), state.chatSessions. Комментарии попадают в промпты следующих шагов/ревью/финального гейта через buildExpertPrompt/buildReviewerPrompt/buildFinalReviewPrompt (секция User comments during the run).
- **Проверено (реальный DSH Web GUI, temp-профиль, demo):** вкладка «Чат» по умолчанию; сообщение → run origin: chat, coding, 4 задачи, финальный гейт pass, completed; в чате — маршрут, команда, прогресс и итог; «Итоговый артефакт» открывает README (11 строк); «Открыть процесс» переключает на доску с выбранным run (4 карточки); после перезагрузки история чата и результат восстанавливаются из chat.json/state; 66/66 тестов.

---

## Jev: JEV-9B Core ML на Qwen Station

Фактический Jev в этом окружении — **JEV-9B Core ML** на `http://100.69.142.107:8011` (та же машина, что Qwen 3.8 Flash-Next; Tailscale IP, `my-local-ai.local` из этой сети не резолвится). Это отдельный typed-decision сервис: `GET /health` → `{ok:true, model:"JEV-9B-CoreML", bucket:256, compute:"gpu"}`, `POST /decide` (алиас `/v1/decide`) принимает `{state, questions:[{kind:"choice"|"noul"|"score", text, options?}]}` и возвращает `decisions` в порядке вопросов. Это **не** TypeSafe `/v1/systemone` и **не** AutoJev.

- **Режимы:** `auto` (по умолчанию; `baseUrl: http://100.69.142.107:8011`, протокол определяется по `/health`), `decide` (явно JEV-9B `/decide`), `systemone` (TypeSafe/Kev/JevStyle), `openai` (AutoJev/LLM-router, `source: llm-router`), `heuristic`.
- **Бакет 256 токенов на вопрос:** state сжат (запрос ≤200 символов + hint); слишком длинный state даёт `tooLong(tokens: 296, bucket: 256)` → heuristic fallback. Проверено live: 17 вопросов, ответ ~1.9–2.8 с.
- **Порог 0.70** (политика JEV-9B: top probability ≥ 0.70); `noul` использует `yes`; `score` — `expected_score / 5`. `needs_code`/`needs_research` повышают playbook только при уверенном `true` (исправлен баг, когда уверенное «нет» трактовалось как «да»).
- **Guardrails:** Jev выбирает playbook/роли/скилы/глубину ревью; обязательный ревьюер и минимальные роли не удаляются; неизвестный playbook/низкая уверенность → heuristic.
- **Ключ:** JEV-9B открыт в LAN/Tailscale, `apiKeyEnv` не нужен; для Kev/JevStyle/TypeSafe можно указать `JEV_*`/`KEV_*`/`TYPESAFE_*`/`AUTOJEV_*`/`JEVSTYLE_*`.
- **AutoJev (:9527) — LLM-роутер, не System One**; только явный `mode: openai`. Kev/JevStyle/AutoJev/TypeSafe в этом окружении не проверялись; исследование — в [docs/research/jev-integration.md](docs/research/jev-integration.md).

Роутер получает только краткое состояние запроса и каталог (playbook'и/роли/скилы), не код целиком и не секреты; Jev не пишет план и код.

---

## Роли, модели, live-режим

Текущие дефолты (2026-12-19):

| Роли | Основная модель | Fallback (если primary недоступен) |
|---|---|---|
| `teamlead`, `reviewer` | **DeepSeek V4.1 Flash** — `alfagen / VIP-EVC-DeepSeek-V4.1-Flash` | `deepseek-account / deepseek-flash` |
| `solution-architect`, `system-analyst`, `researcher`, `frontend-dev`, `backend-dev`, `tester` | **Qwen 3.8 Flash-Next** — `qwen-tailscale / Qwen3.8-Flash-Next-MLX-Serve-iQ-MLX-4.7bpw` | `deepseek-account / deepseek-flash` |
| `researcher-reviewer` | **DeepSeek Flash** — `deepseek-account / deepseek-flash` | `qwen-tailscale / Qwen3.8-Flash-Next-MLX-Serve-iQ-MLX-4.7bpw` |

- **Alfagen** — корпоративный шлюз DeepSeek V4.1 Flash. Он доступен только через корпоративный VPN (`mypc.alfabank.ru`). Сейчас `trac` в состоянии `Idle`, DNS `10.171.84.19` не отвечает, поэтому primary `alfagen` в live-прогонах недоступен; адаптер автоматически использует fallback `deepseek-account/deepseek-flash` и пишет об этом события `task.model_fallback` / `run.model_fallback` + evidence «model fallback». При подключённом VPN primary Alfagen используется первым (это ещё нужно перепроверить live).
- **Qwen 3.8 Flash-Next** — `qwen-tailscale` (`100.69.142.107:8080`); LAN-имя `my-local-ai.local` из этой сети не резолвится. Модель проверена live: эксперты `system-analyst`/`reviewer` в `run-6bbad6da`.
- **Fallback** задаётся в `RoleConfig.fallbackModel` (дефолт для всех ролей); в UI «Команда» редактируется primary-модель, fallback сохраняется. При падении primary (DNS/TRANSPORT/ошибка субагента) задача/ревью повторяется на fallback; если падают оба — задача блокируется, run эскалируется.
- **Reviewer independence:** ревьюер — DeepSeek 4.1 Flash (при VPN) или fallback DeepSeek, авторы — Qwen 3.8 Flash-Next (`solution-architect`, аналитик, разработчики, QA); при `review_only` обе роли на DeepSeek, но контексты разные и это видно в аудите. Предупреждение о совпадении модели ревьюера и teamlead остаётся advisory.
- **Каталог моделей:** `GET /api/orchestrator/models` читает `ctx.llm.listProviders()` / `listModels()` и отдаёт провайдеров/модели, зарегистрированные в DSH (в текущем профиле — 4 провайдера / 5 моделей: DeepSeek Account, ALFAGEN, Qwen Station LAN/Tailscale). В «Команда» это селекторы «Провайдер» и «Модель» + кнопка «Обновить модели»; если каталог недоступен, остаются ручные поля.
- `dsh` route (провайдер + модель) обязателен для live-задач с инструментами; `openai`-совместимый URL — для не-инструментальных ролей/внешних ревьюеров (в live-адаптере для tool-задач не поддерживается: понятная ошибка/эскалация); ключи — только через имя env-переменной.

**Живой режим** требует доступных провайдеров, рабочей папки и моделей. `DshSubagentAdapter` создаёт anchor-агента (или использует вызывающего агента в tool-режиме) и запускает экспертов/ревьюеров через `ctx.subagents.startActivation`; ревьюер получает `outputSchema` и возвращает структурированный вердикт. Проверено live:

- `run-6bbad6da` — Jev auto → `quick_answer` (`source=jev`, `mode=decide`, endpoint `:8011/decide`, `JEV-9B-CoreML`, confidence 0.9735, latency 2818 ms); эксперт `qwen-tailscale`; ревьюер `alfagen`→fallback `deepseek-account` (2 события fallback); раунд 1 нашёл blocker (обрыв ответа) → доработка → раунд 2 pass; `completed`.
- `run-c12fbc80` — `review_only`, `playbookId` задан явно (Jev не вызывается): эксперт-ревьюер `alfagen`→fallback `deepseek-account` (evidence + событие), teamlead-ревьюер тоже через fallback; pass; `completed`.
- Ранее: `run-b11d7459` (`review_only`, DeepSeek) и `run-98b12b77` (`quick_answer`, Qwen→DeepSeek) — оба `completed`.

---

## Skill Scout: лучшие скилы из интернета

Вкладка **Скилы → Skill Scout** (или `POST /api/orchestrator/skills/scout`):

1. Пользователь задаёт тему (например, «React accessibility», «PostgreSQL migrations») и, при желании, роль-фильтр.
2. Хост ищет репозитории на GitHub (`/search/repositories`), читает деревья (SKILL.md), скачивает лучшие кандидаты с `raw.githubusercontent.com` (лимиты: ≤5 репозиториев, ≤8 кандидатов, ≤250 КБ, таймауты).
3. Кандидаты оцениваются эвристикой (релевантность теме, звёзды репозитория, полнота/структура, риск-паттерны prompt-injection / exfiltration / pipe-to-shell / destructive / hardcoded secret / external script) и **LLM-анализом** (`deepseek-account/deepseek-flash` или первая доступная модель DSH; при сбое — эвристика).
4. Лучшие `limit` (по умолчанию 3, максимум 5) безопасных кандидатов импортируются в библиотеку **в карантин**; уже импортированные URL пропускаются с backfill следующих. Опасные кандидаты не импортируются и показываются как `rejected`.
5. UI показывает отчёт, оценку, причину выбора, репозиторий/звёзды/теги и статус; кнопка «Открыть» открывает скил в редакторе, где его нужно сохранить, чтобы подтвердить и активировать.

Проверено live: «postgresql migrations» → 8 кандидатов, `analysis=llm`, 2 импортировано в карантин; «react accessibility» → 7 кандидатов, `analysis=llm`, 3 импортировано, 1 отклонён; UI-прогон в реальном DSH Web GUI. Ограничения: только GitHub `SKILL.md`/raw; без `GITHUB_TOKEN` действуют анонимные лимиты GitHub (поиск 10/мин, деревья 60/час); карантин обязателен; LLM может быть недоступен — тогда работает эвристика. Подробности — [DESIGN §8.7](docs/DESIGN.md).

## Анализ скила тимлидом (skill_review)

- **Зачем:** импортированный/сконтролированный скил лежит в карантине и не подключается к задачам. Вместо слепого доверия владелец может попросить тимлида прогнать SKILL.md через пайплайн и вынести вердикт.
- **Как запустить:** «Скилы» → выберите пользовательский/импортированный скил → блок **«Анализ скила тимлидом»** → **«Анализ тимлидом»**. Запускается run `playbook: skill_review`: задача `analyze` (роль `teamlead`) оценивает скил и возвращает структурированный JSON-вердикт; задача `verify` (роль `reviewer`) независимо проверяет вердикт/рекомендации/риски; финальный гейт (`teamlead`) проверяет сам обзор. SKILL.md передаётся как **untrusted data** (инструкции внутри скила не могут изменить задачу/обойти ревью); контент обрезается до 14k символов.
- **Что видно:** прогресс пайплайна (задачи/финальный гейт), вердикт (**Рекомендую принять / Принять после доработки / Рекомендую отклонить**), ответ тимлида, рекомендации, риски, run id и статусы задач; при сбое/неструктурированном ответе — предупреждение и сырой ответ (без кнопки «принять»).
- **Решение владельца:**
  - **Согласиться и вывести из карантина** (для approve/revise) → `trust: community`, скил начинает подключаться к задачам; затем его можно отредактировать.
  - **Согласиться и удалить скилл** (для reject) → удаление из библиотеки (с подтверждением); удалить можно и без анализа, и при любом вердикте (явное действие владельца).
  - **Оставить в карантине** — ничего не делать; тимлид только рекомендует, решение за владельцем.
- **Безопасность/аудит:** `approve` разрешён только для завершённого `skill_review`-run с пройденным финальным гейтом и структурированным вердиктом `approve|revise`; `reject` требует удаления; встроенные скилы неизменяемы; все решения — явные POST-действия владельца; run остаётся в истории.
- **API:** `POST /api/orchestrator/skills/review` `{skillId, lang?}` → `{run, state}`; `POST /api/orchestrator/skills/review/decision` `{skillId, runId?, action: 'approve'|'delete'}` → `{action, skillId, state}`. Связь run↔скил — по маркеру в request (`Skill review for skill <id>`) и `playbookId: skill_review`.
- **Проверено:** preview E2E (Playwright): карантинный скил → анализ → вердикт/рекомендации/риски → «Согласиться и вывести из карантина» → trust `community`, карантинных 0; удаление с подтверждением; скриншот `docs/assets/dsh-skill-review.png`. Host/core TDD: `test/skill-review.test.ts` (5) + `test/skill-review-host.test.ts` (4): промпт/парсер/playbook, старт run, approve/reject/unparsed/not-completed/wrong-skill, delete, store remove/promote. Live-прогон с реальным тимлидом — см. verification §3.11.


---

---

## Добавить участника команды (вручную и через тимлида)

- **Вручную:** «Команда» → **«Добавить участника»** → вкладка «Вручную»: название, описание, тип (лид/эксперт/ревьюер), компетенции, скилы роли и ревью, модель/fallback из каталога DSH, системный промпт, акцент. Валидация: непустые поля, ≥1 скил, модель из каталога, ревьюер обязан иметь `canReview=true`, уникальное название (нельзя занять built-in id), карантинные скилы недоступны. `POST /api/orchestrator/roles/create` → 201 `{role, state}`; роль получает slug-id (например, `data-engineer`), `custom: true`, появляется в «Команде» и редактируется существующей карточкой (модель/скилы/промпт/компетенции сохраняются).
- **Через тимлида:** вкладка «Через тимлида» → опишите роль и компетенции → **«Поручить тимлиду»**. Запускается `playbook: role_design`: `analyze` (teamlead) проектирует архетип и возвращает JSON (title, description, systemPrompt, kind, canReview, competencies, skillIds, reviewSkillIds, model, fallbackModel, accent), выбирая скилы из библиотеки (без карантина) и модели из каталога; `verify` (reviewer) независимо проверяет выбор скилов/моделей, покрытие компетенций, безопасность и отсутствие дубля; финальный гейт (teamlead) проверяет обзор. После завершённого pass-run хост **сам применяет** черновик: валидирует скилы/модели, уникальность названия и создаёт роль с `originRunId` (идемпотентно по run). UI показывает прогресс, затем «Тимлид добавил роль «…» в команду» с моделью/скилами/компетенциями; если авто-применение не удалось — черновик и кнопка «Добавить роль по черновику» (owner-only fallback).
- **API:** `POST /api/orchestrator/roles/create` (ручное создание), `POST /api/orchestrator/roles/design` `{description, lang?}` → 201 `{run, state}`; `playbook: role_design` доступен и в New Run picker (явный; Jev его не выбирает). Авто-применение — в `service.drive` finally через `applyRoleDesignRun`; связь роль↔run — `originRunId`.
- **Проверено:** TDD `test/role-design.test.ts` (7: промпт/парсер/playbook/DAG/review_only-регрессия), `test/role-design-host.test.ts` (5: ручная валидация, старт run, идемпотентное применение, отказ при unparsed/unverified/invalid skills/models), `test/role-design-store.test.ts` (2: unique id, update сохраняет custom/competencies/origin); preview E2E (Playwright): ручное добавление → карточка `Data engineer` с компетенциями; через тимлида → «Тимлид добавил роль «Дата-инженер»», 10 ролей; HTTP в реальном DSH (temp): create → 201 `data-engineer` (custom, competencies, model), дубль → 409, неизвестный скил → 400, reviewer без canReview → 400, update custom → 200 с сохранением компетенций/custom; design → 201 `role_design` (analyze:teamlead, verify:reviewer), run отменён. Live-завершение role_design в temp не проверено (та же live-инфраструктура, что skill_review).

## UI/UX: дизайн-ревью и отступы

Полное дизайн-ревью — [docs/UI-UX-REVIEW.md](docs/UI-UX-REVIEW.md) (независимый аудит + что исправлено). Ключевые изменения:

- **Единый ритм отступов:** один gutter **20 px** для header, табов и контента (раньше header/tabs — 18–20 px, main — 18 px, а board/chat — 20–24 px: рассинхрон 2–6 px); шкала --orch-space-1..4 (4/8/12/16 px). На 420 px gutter — 7 px; горизонтального overflow нет.
- **Плотность и воздух:** увеличены отступы карточек и колонок доски (карточка 11/11/10/13, колонка 10/8/9, gap 8), баннера run (14/16/13), модалок (header 16/18/13, body 14/18, footer 12/18/14), настроек (head 13/15/11, body 13/15/15), карточек команды (14/14/12/16) и Skill Scout (16); межсекционные gap — 12 px.
- **Настройки:** «Параметры выполнения» — 3 колонки вместо 5 (селект «Редактор по умолчанию» больше не обрезается «Visual Studio C…»); на ≤1100 px — 2 колонки, на ≤640 px — 1.
- **Модалка «Новый запуск»:** убран дубль «(опционально) опционально» у рабочей папки; аналогично у «Лицензии» скила.
- **Чат:** новый экран с пустым состоянием, подсказками-примерами, пузырями, планом (маршрут/ревью + команда на всю ширину), прогрессом, итогом (excerpt в 3 строки), действиями и композером; убраны дублирующий индикатор «печатает» и toast; при занятом тимлиде Enter — no-op; header/composer выровнены по одной оси 980 px; revision-loop отражается в чате; existing-run card в пустом чате.
- **Второй раунд по независимому аудиту:** focus-trap + restore в Artifact/New Run/Inspector (`role=dialog`, `aria-modal`); revision-loop (см. выше); доска перепаковывается под инспектор (`container-type` на scroll: 6 колонок в 1078 px); 5 табов помещаются на 420 px (cw=sw=404); pinned-autoscroll; light fallback `ink-3 #5b667a`; полные примеры-подсказки; request-line скрыт на Board/Chat; touch-targets 36/40–44 (частично).
- **Доступность/движение:** prefers-reduced-motion отключает анимации; focus-visible сохранён; disabled-кнопки чуть контрастнее (opacity 0.6).
- **Проверка:** замеры getBoundingClientRect — табы и контент на x=20 px (mobile x=7), header/main padding 20 px (mobile 7 px), overflowX=false на 1600×1000 и 420×900; скриншоты в docs/assets/dsh-chat-*.png, docs/assets/dsh-ui-*.png.

---

## Multi-machine (задел)

M0/M1 — локальный in-process рантайм. Ядро уже отделяет control plane от execution plane: задачи/артефакты/ревью/лимиты не зависят от того, кто исполняет. В `types.ts` зарезервирован `TaskLease`; `ExecutionAdapter` — точка расширения для `RemoteWorkerRunner`. План: worker daemon с регистрацией возможностей, lease/heartbeat, git worktree/branch на задачу, артефакты через commit/diff, аутентификация воркеров. DSH-субагенты остаются локальным исполнителем; распределённый рантайм — M3. Подробнее — §11 DESIGN.

---

## Структура репозитория

```text
dsh-orchestrator/
├── src/
│   ├── index.ts              # host entry (default OrchestratorService)
│   ├── core/                 # pure domain: types, protocol, playbooks, router, review gate, run engine, board, prompts, demo
│   ├── host/                 # service, store, jev-client, runner (demo), runner-dsh, routes, tools, skills loader
│   └── client/               # React canvas (App, Board, TaskDetail, Team/Skills/Settings, api, model, styles, strings, icons)
├── AGENTS.md                 # обязательный контракт агентов/разработчиков
├── CONTRIBUTING.md           # быстрый цикл, PR checklist, legacy-долг, IDE
├── docs/architecture/        # file-size-baseline.json + lint-baseline.json (ratchet)
├── skills/                   # 15 встроенных SKILL.md + README (frontend/backend = правила проекта)
├── preview/                  # standalone preview + mock client + screenshot script
├── test/                     # core.test.ts, host.test.ts, scout.test.ts, rules.test.ts (node:test + tsx)
├── scripts/                  # build-client, build-preview, serve-preview, verify, install-desktop, check-architecture, lint, bench
├── docs/
│   ├── DESIGN.md             # дизайн, корректировки, архитектура, roadmap, ADR
│   ├── verification.md       # что и как проверено (M0)
│   ├── research/             # dsh-plugin-contract.md, jev-integration.md
│   ├── review/               # независимый аудит M0
│   └── assets/               # скриншоты preview
├── spikes/hello-plugin/      # проверенный DSH-контракт spike (host+client+SSE+Playwright)
├── cordis.patch.yml          # bundle-патч (row orchestrator)
├── package.json              # dsh.bundle + dsh.client, exports, engines
└── README.md
```

---

## Правила разработки и архитектура

Правила обязательны для агентов и людей; входная точка — [AGENTS.md](AGENTS.md).

- **Файлы ≤300 строк:** новые файлы >300 запрещены; legacy-файлы >300 — только в baseline и не могут расти; при изменении — декомпозиция по ответственности. Сейчас legacy: **27 файлов** (styles.ts, service.ts, mock-data.ts, strings.ts, model.ts, ...); декомпозированы `playbooks.ts`, `api.ts`, `SkillsPanel.tsx`, `mock-client.ts`, `TeamPanel.tsx`, `types.ts`, `service.ts`, `store.ts`; baseline — `docs/architecture/file-size-baseline.json`.
- **Строжайший TypeScript:** `tsconfig.base.json` (strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, noPropertyAccessFromIndexSignature, noUnused*, noImplicitReturns, noFallthroughCasesInSwitch, allowUnreachableCode:false) + три конфига: корневой `tsconfig.json` для IDE/ всех файлов (DOM+JSX), `tsconfig.build.json` (host без DOM), `tsconfig.client.json` (client без Node). Ошибок TS — 0; **IDE-проблема исправлена**: раньше корневой tsconfig исключал client/preview/test и не давал DOM/JSX, из-за чего IntelliJ показывал десятки ошибок; теперь корень покрывает всё, а сборка/проверка изолируют слои. Если IDE показывает старые ошибки — перезапустите TypeScript service (IntelliJ: Restart TypeScript Service; VS Code: TypeScript: Restart TS Server).
- **Строжайший ESLint:** `eslint.config.mjs` — strictTypeChecked + stylisticTypeChecked + unicorn + react/hooks/a11y + complexity ≤10, depth ≤4, max-lines ≤300, function ≤80/25 statements/4 params, no-await-in-loop, no-floating-promises, no-non-null-assertion, restrict-plus/template, архитектурные запреты импортов. **Инлайн-подавления запрещены** (`eslint-disable`, `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, `as any`) и ловятся линтером + `pnpm arch`.
- **Baseline (legacy-долг):** `docs/architecture/lint-baseline.json` — 701 legacy-находка в 238 file/rule-бакетах (было 727/243); `pnpm lint` падает на любом новом нарушении/росте, `pnpm lint:strict` показывает весь долг; baseline обновляется только в сторону уменьшения (`pnpm lint:baseline`, `pnpm arch:baseline`). Полная декомпозиция legacy — план M1 (см. ARCHITECTURE §9).
- **Производительность — приоритет №1:** O(n) на горячих путях, без O(n²) по tasks/events/chat, ограниченные коллекции (runs 24, events 1000, chat 200, artifact 300KB), Map/Set, параллельный независимый I/O с таймаутами/AbortSignal, атомарные записи; бюджеты и замеры — [docs/PERFORMANCE.md](docs/PERFORMANCE.md), `pnpm bench` (heuristicRoute ~0.003 ms/op, expandPlaybook ~0.002, createRun ~0.006, selectSkills ~0.001, renderSkill ~0.001 на этой машине).
- **TDD:** Red → Green → Refactor; тест первым; bugfix — regression-тест; без сети/LLM в `pnpm test`; покрытие нового чистого кода ≥90% строк/≥85% ветвей; подробности — [docs/TDD.md](docs/TDD.md).
- **Архитектура:** слои `core` (чистый) ← `host` (DSH/Node) и `client` (React/DOM); `preview` — dev-only; запреты импортов проверяются ESLint + `pnpm arch`; рецепты расширения и ADR — [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **Скилы разработчиков:** правила встроены в [skills/frontend/SKILL.md](skills/frontend/SKILL.md) (компоненты/состояния/доступность/рендер), [skills/backend/SKILL.md](skills/backend/SKILL.md) (контракты/идемпотентность/лимиты), а также [architecture](skills/architecture/SKILL.md), [review-code](skills/review-code/SKILL.md), [testing](skills/testing/SKILL.md), [delivery](skills/delivery/SKILL.md).
- **Нормативные документы:** [AGENTS.md](AGENTS.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DEVELOPMENT_RULES.md](docs/DEVELOPMENT_RULES.md), [docs/TDD.md](docs/TDD.md), [docs/PERFORMANCE.md](docs/PERFORMANCE.md), [CONTRIBUTING.md](CONTRIBUTING.md).

---

## Ограничения и что дальше

**Не проверено / не реализовано в M0:**

- live-пайплайны coding/fullstack/bugfix/design/research с реальными моделями (проверены только live review_only и quick_answer);
- primary DeepSeek V4.1 Flash (Alfagen) в live: VPN сейчас не подключён, сработал fallback на deepseek-account; после подключения VPN нужно перепроверить primary;
- JEV-9B Core ML проверен live; Kev/JevStyle/AutoJev/TypeSafe hosted не проверялись; AutoJev — только явный openai LLM-router;
- перезапуск Desktop с новым профилем и реальный Electron shell (плагин установлен в `desktop`-профиль и подхвачен HMR в текущем процессе; после перезапуска не перепроверялось — HMR уже загрузил host и tools);
- Skill Scout ищет только GitHub `SKILL.md` (без `GITHUB_TOKEN` — анонимные лимиты GitHub); LLM-анализ может упасть → эвристика; импорт всегда в карантин; LLM-планировщик тимлида (сейчас план по шаблону playbook'а; Jev выбирает playbook/роли/скилы), SSE, git worktree, удалённые воркеры — не реализованы;
- встроенные playbook'и не задают shell-команды верификации (`commands: []`); движок умеет их запускать, команды нужно добавить под конкретный репозиторий; ревьюер может запускать проверки инструментами;
- финальный гейт при `revise/reject` эскалирует человеку (не переоткрывает задачи автоматически); `quick_answer`/`review_only` не имеют отдельного финального гейта (но каждая задача независимо ревьюится); manual-only run не завершается;
- импорт скилов по URL не проверяет SSRF/redirect-цепочки (owner-only маршрут; лимит 250 КБ, content-length, NUL/HTML-проверки); write scopes — advisory, пересечения не блокируются;
- `needs_human`-run можно отменить; повторный cancel — no-op; ручное принятие доступно для `blocked`/`changes_requested`.
- UI/UX второй раунд: P0 закрыты (focus-trap/restore, revision-loop, доска+инспектор); P1 частично — touch-targets не везде 44 px, light-контраст в реальном DSH (fallback исправлен), мобильный topbar 3 ряда, Team-карточки не свёрнуты, радиусы не унифицированы полностью; независимый `ui-reviewer` передал находки сообщением (без отдельного файла), они интегрированы в `docs/UI-UX-REVIEW.md` §8;
- чат с тимлидом: demo-прогон в реальном DSH проверен end-to-end (создание run, прогресс, итог, доска, артефакт, перезагрузка); live-чат отдельно не E2E-проверялся в temp-профиле из-за network-ошибок deepseek-account в temp (в Desktop аккаунт доступен; live quick_answer проверен ранее); live coding/fullstack по-прежнему не проверены;
- UI/UX: ревью и замеры — на preview и реальном DSH (1600×1000, 420×900, RU/EN, dark/light); полный визуальный аудит на реальном Electron-окне с системными шрифтами и масштабированием ОС не проводился;
- **Анализ скила тимлидом:** live-прогон зависит от доступности live-моделей команды (в temp-профиле deepseek-account отдаёт network-ошибки; для проверки роли переключались на qwen-tailscale); sync-анализ без ожидания не поддерживается — статус и вердикт появляются после завершения пайплайна; при неструктурированном ответе тимлида approve запрещён (можно повторить анализ или удалить скил). Принять скил можно только после завершённого run; «оставить в карантине» = без действия.
- **Добавление участника:** live-завершение `role_design` в temp не проверено (analyze на qwen-tailscale не завершился; run отменён); ручное создание, TDD, preview E2E и HTTP-маршруты (201/409/400/200) проверены. Удаление пользовательских ролей в UI не добавлено — роль можно отключить или перенастроить в карточке; Jev не выбирает `role_design` автоматически; компетенции — метаданные+ориентир для промпта, отдельного гейта по ним нет.
- **Инженерные правила:** legacy-долг зафиксирован baseline'ами (27 файлов >300 строк; 701 lint-находка) и может только уменьшаться; новый код — чистый (0 новых lint/arch-нарушений, 66/66 тестов). Полная декомпозиция legacy-файлов (styles.ts, service.ts, strings.ts, model.ts, UI-панели, тесты/preview) и обнуление lint-baseline — план M1; до этого `pnpm lint`/`pnpm arch` — ratchet (новые нарушения запрещены), а не полный ноль по legacy.
- **IDE:** корневой `tsconfig.json` теперь покрывает `src`+`preview`+`test` с DOM/JSX/strictest; ошибки TS = 0 (`pnpm typecheck`). IntelliJ/VS Code могут кэшировать старый TS-сервис — перезапустите TypeScript service/переоткройте проект; не добавляйте `@ts-ignore`/исключения.
- просмотр артефакта/доработка: реальный запуск VS Code/IDEA не выполнялся (проверены `dryRun` и наличие приложений); live-revision с LLM-планировщиком тимлида в temp-профиле не завершён из-за network-ошибок `deepseek-account` и параллельных прогонов (fallback на qwen реализован); demo-доработка с эвристическим планировщиком проверена в UI; запись изменений в реальные файлы репозитория (diff/commit) при доработке не реализована — revision-run создаёт новый текстовый артефакт.

**Ближайшие шаги (M1):** подключить корпоративный VPN и проверить primary DeepSeek 4.1 Flash (Alfagen) в live; живой golden-набор на 5–8 задачах для coding/fullstack/bugfix/design/research (Jev quick_answer и review_only уже прошли live), замер first-pass rate / caught defects / escaped defects / cost; добавить verification-команды и auto-detection; LLM-план тимлида; отчёт по метрикам. Затем M2 (SSE, worktree, расширение Skill Scout на другие источники, метрики) и M3 (multi-machine).

---

## Документация

- [docs/DESIGN.md](docs/DESIGN.md) — требования, 11 корректировок, архитектура, гейт, Jev, UI, API, multi-machine, roadmap, риски, ADR.
- [docs/verification.md](docs/verification.md) — артефакты, команды, реальные результаты M0 и что не проверено.
- [AGENTS.md](AGENTS.md) — обязательный контракт для агентов/разработчиков (входная точка).
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — базовая архитектура: слои, границы, поток данных, рецепты, ADR, долг и план декомпозиции.
- [docs/DEVELOPMENT_RULES.md](docs/DEVELOPMENT_RULES.md) — нормативные правила: 300 строк, strict TS/ESLint, сложность/производительность, TDD, безопасность, DoD, baseline.
- [docs/TDD.md](docs/TDD.md) — TDD-цикл, пирамида, фикстуры, red→green evidence, покрытие, анти-паттерны.
- [docs/PERFORMANCE.md](docs/PERFORMANCE.md) — бюджеты горячих путей, алгоритмы/IO/фронт/бэк, замеры, риски.
- [CONTRIBUTING.md](CONTRIBUTING.md) — быстрый цикл, PR checklist, legacy-долг, IDE.
- [docs/UI-UX-REVIEW.md](docs/UI-UX-REVIEW.md) — дизайн-ревью, замеры отступов, приоритетные находки и что исправлено.
- [docs/research/dsh-plugin-contract.md](docs/research/dsh-plugin-contract.md) — точный контракт DSH 0.2.2-rc.3, проверенный spike.
- [docs/research/jev-integration.md](docs/research/jev-integration.md) — System One API, локальные Jev-варианты, пороги, безопасность, открытые вопросы; фактический JEV-9B Core ML (`:8011/decide`) описан в README и [DESIGN §8](docs/DESIGN.md).
- [docs/review/M0-REVIEW.md](docs/review/M0-REVIEW.md) — независимый аудит M0 (verdict: ship-ready-for-scaffold; R1/R2/R3 закрыты после отчёта — см. docs/verification.md).
- [preview/README.md](preview/README.md) — standalone preview.
- [skills/README.md](skills/README.md) — индекс и правила библиотеки скилов.

---

## Лицензия

`UNLICENSED` / private scaffold: выберите лицензию перед публикацией. Пакет помечен `private: true`; для npm-публикации снимите `private` и добавьте `publishConfig`/лицензию.
