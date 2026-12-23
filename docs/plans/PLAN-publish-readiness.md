# План: публикационная готовность DSH Orchestrator (run-6bb3f7a1, attempt 39)

Владелец артефакта: teamlead (стадия planning). Артефакт — только планирование: код, тесты, архитектура и
системный анализ в этом прогоне teamlead'ом не написаны; они переданы ролям по цепочке. Ключевое отличие
attempt 17/26/34/39: **полный план (включая единственный fenced followUpTasks-блок) публикуется inline в артефакте
задачи plan** — гейт проверяет artifact.content, а не файл; этот файл — та же каноническая копия.

## 1. Результат «готово»

Плагин `dsh-orchestrator` публикуется как международно-читаемый open-source проект: англоязычный README по
общепринятым стандартам (badges, TOC, реальные метрики), MIT LICENSE вместо UNLICENSED, настроенный
репозиторий (`.github/`: issue/PR-шаблоны, labels, CI, SECURITY, dependabot), публичная visibility и Releases
(подтверждено пользователем — комм. 2 «да нужно»), GitHub-бэклог с issues и читаемой roadmap-схемой, полное
описание текущих и будущих фич, реальные замеры качества из прогонов (не из документации), необходимая
кодовая база (фича получения дополнительной информации — от автора запроса или из интернета), очищенная от
мёртвого кода и мусора и приведённая к правилам самого оркестратора.

**Публичная часть «готово» требует gh-доступа (issues/roadmap, visibility/Release).** Credential-запрос
уже ретранслирован корнем (run.json inputRequests input-2, kind credential); ответ пользователя: «Вариант A —
расширить компетенции ролей… тогда run запишет эти файлы сам» (§4.4/§6). Пока `gh auth status` показывает
невалидный токен, gh-зависимые шаги обязаны блокироваться честно (blocked + точная команда/вывод); при
заблокированном gh определение «готово» читается как «весь publishable-контент в репозитории, код и метрики
готовы; gh-операции (visibility/issues/Release) ожидают credential». Это documented blocker уровня run, а не
success-критерий задачи (§5.1, риск 1).

## 2. Ключевые решения пользователя

- **Комм. 1:** чистка репозитория от мёртвого кода и мусора — в объёме (`spikes/` 54 МБ — в её составе
  `node_modules` прототипа; дубль `tests/`; пустые `packages/`; недостижимые модули `src/**`). Уточнение:
  трекаемых `node_modules` в VCS **нет** (`git ls-files | grep -c node_modules` → 0; `.gitignore` содержит
  `node_modules/`), поэтому VCS-чистка `node_modules` в объём не входит (замечание ревью Р4 minor).
- **Комм. 2 («да нужно»):** публичная visibility репозитория, публикация GitHub Releases и npm-пакета — да.
- **Комм. 3:** рефакторинг всего кода плагина по правилам самого оркестратора (AGENTS.md, DEVELOPMENT_RULES,
  PERFORMANCE, TDD): 300 строк/файл, сложность ≤10, строгий TS/ESLint без подавлений, архитектурные слои,
  bounded коллекции, TDD, отсутствие мёртвого кода.
- **П.9 запроса:** фича получения доп. информации — оба источника (от давшего запрос и из интернета).
- **Комм. 4 / ответ на ask-lead: Вариант A** — расширить компетенции ролей с правом записи в корень на уровне
  хоста/плагина, чтобы run записывал root-файлы сам (не сокращать объём до `docs/plans/release-pack/`).

## 3. Инспекция фактического состояния (evidence)

| # | Факт | Источник |
|---|---|---|
| 1 | README.md 396 строк (содержательно обновлён: badges, статус, превью, но язык RU, стандартные publish-секции EN — install/usage/config/metrics/license EN-витрина — отсутствуют) | `wc -l README.md`, `head README.md` (attempt 34, re-checked attempt 39: 396) |
| 2 | `LICENSE` = UNLICENSED; `package.json`: `license: UNLICENSED`, `private: true` | `cat LICENSE`, jq |
| 3 | gh отдаёт **HTTP 401** на `gh repo view` / `gh issue list` → репозиторий не публичен (перепроверено attempt 39) | вывод gh |
| 4 | `gh auth status` → «The token in default is invalid» (перепроверено attempt 39) | вывод gh |
| 5 | GitHub backlog/roadmap отсутствуют; сырой материал — `docs/STATUS.md`, README «Ограничения и что дальше» | `ls docs/`, gh 401 |
| 6 | Мусор: `spikes/hello-plugin` **54 МБ**; дубль `tests/` рядом с `test/`; пустые `packages/` | `du -sh spikes`, `ls` |
| 7 | Working tree (attempt 39): **чисто, кроме untracked `docs/plans/`** (`git status --porcelain` → `?? docs/plans/`); guard/info-механизмы уже в HEAD (#12) | `git status --porcelain` |
| 8 | `.github/` есть (только workflows); issue-templates, dependabot, SECURITY, CODEOWNERS — нет | `ls .github` |
| 9 | Инструментарий замеров: `pnpm test`/`bench`/`verify`/`arch`/`lint:strict`; legacy-долг в `docs/architecture/*baseline.json`: **фактически 12 oversize-файлов (`file-size-baseline.json`, keys=12) и 429 lint-записей (`lint-baseline.json`, сумма значений ключей «file\|rule» = 429)**; текст AGENTS.md §5 («27 файлов, 701 находка») устарел относительно baseline-файлов; AGENTS.md — вне `ROOT_DOC_SCOPES`/`ROOT_CODE_SCOPES` (`write-guard.ts:77-78`), поэтому правка его текста в задачи run не входит; расхождение фиксируется как бэклог-ишью через ROADMAP (`release-and-docs-root`) | `jq keys docs/architecture/file-size-baseline.json`, `jq 'to_entries\|map(.value)\|add' docs/architecture/lint-baseline.json` (attempt 34) |
| 10 | Прототипы искомой фичи есть: `ask_lead` (вопрос автору запроса) и Skill Scout (`src/host/tools.ts`, `src/host/skill-scout*`) | grep по src |
| 11 | Ветка `main`, remote `origin` → `jegius/dsh-orchestrator` | `git remote -v` |
| 12 | **Механизм Варианта A уже в HEAD (закоммичен):** `src/core/write-guard.ts` (`ROOT_DOC_SCOPES`/`ROOT_CODE_SCOPES` при явном scope задачи), `competencies.ts`, тест `test/root-repo-scopes.test.ts`, `src/host/gh-auth-env.ts` (wired в `runner-dsh.ts`) | `git ls-files`/`git status --porcelain` (чисто), `git diff HEAD` пуст по этим файлам |

Вывод по #7 и #10: план **не** объявляет «чисто/готово» по контенту; working tree attempt 39 чист (кроме
untracked `docs/plans/`), а часть фичи уже существует в разных слоях — это вход для analysis, а не готовый
результат.

## 4. Ограничения платформы (жёсткие; перечитаны из исходников плагина)

Эти ограничения определяют форму плана; нарушить их нельзя:

1. **Стадии follow-up'ов**: только `analysis, architecture, implementation, fix, rootcause, testing,
   regression, reproduce` (`competencies.ts` → `ADDABLE_STAGES`). Стадий «docs»/«metrics»/«release» нет —
   контентный объём упаковывается в implementation/testing/regression.
2. **Роли×стадии** (`STAGE_ROLES`): implementation/fix/rootcause — только backend-dev/frontend-dev;
   testing/regression/reproduce — только tester; analysis — system-analyst; architecture — solution-architect.
3. **Write-scopes резолвятся через `effectiveAllowedScopes`** (`write-guard.ts`), которую вызывает валидатор
   follow-up'ов (`task-additions.ts` → `checkScope`); scope вне компетенции отклоняет **весь batch**
   (all-or-nothing); `MAX_ADDITIONS = 8`; DAG-цикл отклоняет batch.
4. **Root-level файлы (`README.md`, `LICENSE`, `ROADMAP.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `SECURITY.md`,
   `.github/`, `package.json`, `.gitignore`, `scripts/`, `spikes/`) разрешены ролям только при ЯВНОМ указании
   их в write scope задачи** — механизм Варианта A, одобренного пользователем (комм. 4) и реализованного в
   host-коде (#12): `ROOT_DOC_SCOPES` доступны любой не-readOnly роли при явном scope; `ROOT_CODE_SCOPES`
   (`package.json`, `.gitignore`, `scripts/`, `spikes/`) — только code-стадиям. Роли-владельцы root-контента:
   backend-dev (root-код/конфиг + root-тексты на implementation). Зафиксировано тестом
   `test/root-repo-scopes.test.ts`.
5. **Абсолютные write-scopes (например `/tmp`) отклоняются валидатором** (`checkScope`); в batch их нет —
   QA-артефакты пишутся в role-домен `test-results/`.
6. **Стадия planning read-only по bash + write только в `docs/plans/`/`notes/`**; gh-writes на planning
   запрещены (кроме backlog issue create/comment), credential-запрос уже выполнен корнем ранее.
7. **Code-стадии (`implementation`/`fix`) не получают `docs/`** (docs-фильтр снимается на
   analysis/architecture/planning): аналитические реестры живут в `docs/`, корневые артефакты — на
   implementation с явным scope.
8. **QA owns tests (hasQa=true):** в ране есть tester (`tests`, t5) → `batchHasQa` (`task-additions.ts:222`)
   даёт `hasQa=true`, и `effectiveAllowedScopes` (`write-guard.ts:113`) **не** добавляет backend-dev
   test-домены (`test/`, `**/*.test.*`) в write-scopes; явный scope `test/` у backend-задачи отклоняет весь
   batch. Следствие attempt 26: backend-задачи не имеют `test/` в writeScopes и не пишут тесты
   (`competencies.ts` forbidden: «writing tests when the run has a QA/tester task»); интеграционные/юнит
   покрытия в `test/` создаёт tester (owner `tests`/`quality-metrics-after-review`), backend предоставляет
   публичный контракт и green-прогоны.
9. **`dependsOn` резолвится по КЛЮЧАМ задач** (`task-additions.ts:232` `keys = run.tasks.map(t => t.key)`;
   `validateTaskDag` `playbooks.ts:229-231` «task X depends on unknown task <dep>»): t-нотация (`t3/t5/t6`)
   не является контрактом и отклоняет batch → в блоке только ключи: `architecture`, `tests`, `lead-review`
   и ключи этого блока.

### 4.1 Хроника замечаний ревью (закрыты)

- Раунд 1 blocker 1: fenced-блок `followUpTasks` отсутствовал в inline-артефакте → attempt 17: весь план
  публикуется inline в артефакте задачи plan вместе с блоком (§10).
- Раунд 1 blocker 2: writeScopes вне доменов → перепланировано по Варианту A (#12, §4.4); root-файлы объявлены
  явно в scopes тех задач, которые их пишут; `/tmp` из задач убран.
- Раунд 1 major: цикл tests↔metrics → `quality-metrics-after-review` зависит от `tests(t5)` и `lead-review(t6)`;
  рёбер назад в t1–t6 нет (§5).
- Раунд 1 major: gh 401 → credential-запрос подан корнем и answered (Вариант A); план фиксирует §5.1 и явное
  условное «готово»; gh-задачи блокируются честно.
- Раунд 1 major: метрики не назначены → `quality-metrics-after-review` (tester, regression) после lead-review.
- Раунд 1 major: acceptance по README вне scope → owner README — `release-and-docs-root` с явным
  `writeScopes:["README.md", ...]`; метрики README берутся из `test-results/metrics/`.
- Раунд 2 major: mega-задача (info-фича + чистка + MIT + root-конфиг в одной) → разбита на
  `src-cleanup-mit-license` (чистка/рефакторинг/MIT/root-config) и `info-feature` (отдельно) — small-PR/SRP.
- Раунд 2 nit: `docs/plans/` untracked при настроенном remote → git-обязательство: коммит/пуш base-ветки
  хостом (см. §11); сам planning git-writes не выполняет.
- Раунд 3 blocker: writeScope `test/` у backend-задач отклоняется при hasQa=true (есть tester t5;
  `write-guard.ts:113` не отдаёт testDomains code-стадии при QA) → attempt 26: `test/` убран из writeScopes
  обеих backend-задач; юнит-тесты (`*.test.ts`) пишет backend-dev через glob-домены `**/*.test.*`/
  `**/*.spec.*` (разрешены только при hasQa=false, а QA в ране есть → нет); интеграция/прогоны и метрики —
  tester (`test/`, `test-results/`); acceptance backend-задач переформулированы без требования писать
  юнит-тесты.
- Раунд 3 major: `dependsOn` вида `t3/t5/t6` не резолвится контрактом: `task-additions.ts:232` строит
  `keys` из ключей задач (`plan/analysis/architecture/impl-frontend/tests/lead-review`), а `validateTaskDag`
  (`playbooks.ts:229-231`) даёт «depends on unknown task t3» и отклоняет batch → attempt 26: все `dependsOn`
  переведены на ключи (`architecture`, `tests`, `lead-review`).
- Раунд 3 fact-check (для honesty §3 #12): guard-изменения (#12) **уже закоммичены в HEAD**
  (`git status --porcelain` чисто; `git ls-files` показывает `write-guard.ts`, `competencies.ts`,
  `test/root-repo-scopes.test.ts`, `gh-auth-env.ts`; `git diff HEAD` по ним пуст) — «guard-коммит первой
  задачей» отменён как несуществующая работа; `src-cleanup-mit-license` начинается сразу с чистки/рефакторинга.
- Раунд 3 minor: acceptance не требуют от backend-задач писать тесты в `test/` (QA owns tests); ред-грин
  переложен на QA-контракт (QA пишет красные интеграционные тесты по acceptance → backend зелёнит).
- Раунд 4 (reviewer pass + non-blocking notes): (a) minor «node_modules в VCS» — ложный факт → §2 исправлен
  (трекаемых node_modules нет: `git ls-files | grep -c node_modules` → 0, `.gitignore` содержит
  `node_modules/`; мусор node_modules живёт только внутри `spikes/`); (b) minor per-feature метрики → C
  (`quality-metrics-after-review`) получает `feature-metrics.md`: ≥1 метрика на каждую фичу инвентаря
  analysis либо явное `unmeasured` с причиной, D (README) обязана цитировать feature-metrics.md включая
  unmeasured-записи; (c) minor UI-дедупликация → B (`info-feature`) явно НЕ делает UI (acceptance-критерий
  «UI-компоненты не добавлены»), UI info-фичи — exclusively `impl-frontend`(t4) по тому же
  architecture-контракту (§5, §6); (d) nit git → в §11 выставлен явный `git.push_skipped` с причиной.
- Раунд 5 (reviewer pass, вердикт plan attempt 33; minor — цифры legacy-долга): §3 #9 исправлен с
  перепроверкой attempt 34: `file-size-baseline.json` = 12 ключей, `lint-baseline.json` = 429 записей
  (команды приведены в строке #9); устаревший текст AGENTS.md §5 (27/701) помечен как расхождение; его
  правка вне write-scopes (AGENTS.md нет в ROOT_DOC_SCOPES guard'а) → зафиксирована как бэклог-ишью в
  ROADMAP-контракте `release-and-docs-root`. nit (untracked
  `docs/plans/`, явный `git.push_skipped`) оставлен как есть — осознанно, см. §11.

## 5. Граф работ (фактический, ациклический)

```
базовый (host, не переопределяется):
  plan(t1) → analysis(t2) → architecture(t3) → impl-frontend(t4) → tests(t5) → lead-review(t6)

добавляемые (attempt 26; ключи задач, dependsOn — ключами):
  src-cleanup-mit-license         ← architecture                                 [backend-dev, implementation]  (A: чистка/рефакторинг src/** + MIT LICENSE + package.json license/private + .gitignore + spikes/; guard уже в HEAD)
  info-feature                    ← architecture, src-cleanup-mit-license      [backend-dev, implementation]  (B: info-фича core+host, поверх чистой кодовой базы; тесты — QA)
  quality-metrics-after-review    ← tests, lead-review                          [tester, regression]           (C: финальная верификация + реальные метрики)
  release-and-docs-root           ← architecture, src-cleanup-mit-license, quality-metrics-after-review
                                                                                 [backend-dev, implementation]  (D: README/ROADMAP/.github/SECURITY/CHANGELOG + gh-скрипты; gh-операции после credential)
```

- `src-cleanup-mit-license` ∥ `impl-frontend` (оба после architecture): write-scopes не пересекаются
  (`src/core/`, `src/host/`, LICENSE, package.json, .gitignore, scripts/, spikes/ против client-слоя).
- `info-feature` сериализована ПОСЛЕ `src-cleanup-mit-license`: обе пишут в `src/core/`, `src/host/`
  (пересечение write-scopes запрещено AGENTS.md §11); info-фича строится на уже очищенной кодовой базе.
  Тестовые файлы обеих задач не пересекаются: в этом ране их не пишут backend-роли (hasQa, §4.8).
- Host-`tests(t5)` остаётся зависимым только от `impl-frontend(t4)` (как в host-графе run.json) и НЕ
  переопределяется; backend-ветка закрывается прогонами t5 на интеграции и финальной регрессией C.
- UI info-фичи: владелец — **только** host-`impl-frontend(t4)` (после `architecture`, по client-домену
  `src/client/` и пр. из его writeScopes в run.json). Backend-`info-feature`(B) не трогает `src/client/` и
  не добавляет UI-компонентов (acceptance-критерий в блоке §10); отношение B ↔ impl-frontend по UI
  зафиксировано: B поставляет публичный core/host-контракт (handoff), impl-frontend рендерит по нему;
  дублирование UI двумя задачами — blocker lead-review.
- `quality-metrics-after-review` идёт ПОСЛЕ `lead-review(t6)` — обратного ребра `tests ← metrics` нет;
  рёбер назад в t1–t6 нет → **граф ацикличен** (топологический порядок: t3 → A → B; t5, t6 → C; t3, A, C → D).
- `release-and-docs-root` после `src-cleanup-mit-license` (config-ядро `package.json`/`.gitignore` уже легло
  там; D дописывает scripts/exports поверх) и после `quality-metrics-after-review` (README цитирует реальные
  метрики из `test-results/metrics/`). Пересечений параллельных write-scopes нет; общие файлы меняет только
  владелец задачи, AGENTS.md §11.
- Разбиение mega-задачи (major ревьюера: пользовательские комм. 1 и 3 — чистка и рефакторинг — не должны
  быть запечены в один PR с info-фичей и MIT): (A) чистка/рефакторинг/MIT/root-config и (B) info-фича —
  отдельные задачи с непересекающимися зависимостями.
- Хост рантайма: при добавлении follow-up'ов хост делает reviewed-task (`plan`) зависимым от них и пере-
  запускает plan после их завершения — тогда lead-review и финальный гейт оценят доставленный контент.

### 5.1 Заблокированный внешний ресурс (credential) — статус

`gh auth status` → «The token in default is invalid» (перепроверено в прогоне). Ход работ:
1. Корневой агент **уже подавал credential-ask** (run.json `inputRequests`: input-2 kind=credential — gh auth +
   выбор объёма root-файлов); пользователь ответил **Вариант A** (комм. 4) — расширение прав реализовано (#12).
2. Требуется от владельца окружения (повторно, одним блоком): `gh auth refresh -h github.com -s repo`
   (или `gh auth login -h github.com`) и подтверждение публичной visibility + права на Release/npm; для
   npm — `npm login`/`NPM_TOKEN`. **Точный статус pending-решения (run.json `inputRequests`):**
   `input-c30fa595` (kind=decision) формально остаётся `pending`, потому что его опция «A + done» состояла из
   двух половин — (а) Вариант A и (б) восстановление gh-доступа: половина (а) получена (комм. 4, механизм #12
   в HEAD), половина (б) **не подтверждена** — `gh auth status` по-прежнему «token in default is invalid»,
   `gh repo view` → HTTP 401 (перепроверено в этом прогоне). План не считает input-c30fa595 закрытым:
   gh-зависимые шаги моделируются условно (§1, риск 1) и блокируются честно.
3. Пока доступ не предоставлен: `release-and-docs-root` выполняет всё локальное (файлы, коммит-ветка,
   `bash -n` скриптов, красные проверки) и **честно блокирует** gh-часть (visibility/issues/Release) с
   командой и выводом; run не объявляет публикацию выполненной. Механизм токена для дочерних процессов уже
   в коде (`gh-auth-env.ts`): после успешного `gh auth login` на хосте задачи получат `GH_TOKEN` автоматически.
   Стадия planning не выполняет gh-writes и не может одновременно вызывать ask_lead — повторный credential-ask
   делает владелец окружения/корень вне этой стадии (помечено в финальном ответе).

## 6. Владение root-level артефактами (Вариант A: записывает сам run)

| Артефакт | Владелец | Стадия | Явный write scope |
|---|---|---|---|
| Реестр мёртвого кода/мусора (grep-доказательства), инвентарь фич (текущие/будущие), требования info-фичи | system-analyst | analysis (t2) | `docs/` (домен) |
| ADR: MIT vs `private:true`, контракт info-фичи, границы core/host/client, план метрик | solution-architect | architecture (t3) | `docs/` (домен) |
| `src-cleanup-mit-license` (A): рефакторинг/чистка мёртвого кода в `src/**`, MIT `LICENSE`, patch `package.json` (`license: MIT`, `private:false`), `.gitignore` (+исключение `spikes/`), удаление `spikes/` | backend-dev | implementation | `src/core/`, `src/host/`, `LICENSE`, `package.json`, `.gitignore`, `scripts/`, `spikes/` (без `test/` — §4.8) |
| `info-feature` (B): info-фича core+host (контракт, обработчик, SSRF/лимиты) | backend-dev | implementation | `src/core/`, `src/host/` (после A, сериализовано; тесты — QA, §4.8) |
| UI info-фичи (RU+EN, все состояния, доступность) | frontend-dev | implementation (t4) | client-слой (домен) |
| Тесты info-фичи и backend-ветки в `test/` (TDD red по acceptance → green), QA прогоны | tester | testing (t5) | `test/`, `test-results/` (домен QA) |
| QA прогоны backend-ветки и t5, отчёты | tester | testing (t5) | `test-results/` (домен) |
| Реальные метрики (test/bench/verify/arch/lint + smoke + coverage; feature-metrics.md: ≥1 метрика на фичу инвентаря или unmeasured с причиной) в `test-results/metrics/` | tester | regression | `test-results/` (домен) |
| **EN `README.md`** (standard-readme), **`ROADMAP.md`** (Mermaid), `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `.github/` (issue/PR-templates, dependabot, CODEOWNERS), gh-скрипты в `scripts/` | backend-dev | implementation | `README.md`, `ROADMAP.md`, `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `.github/`, `scripts/` |
| gh-операции: visibility=public, issues+labels бэклога, Release | backend-dev в `release-and-docs-root` (после credential) | implementation | внешние gh-вызовы (не write scope) |

Правила: каждая задача обязана держать root-правки в своих scope; общие файлы (`package.json`, `.gitignore`)
меняет только владелец задачи в своей задаче; после параллельных правок — интеграционный прогон
(`tests(t5)`, `quality-metrics-after-review`). Удаление `spikes/` — только с grep-гейтом нерелевантности +
зелёный `pnpm test` + отдельный коммит (риск 5). Teamlead root-файлы не пишет и gh-операции не выполняет (§9).

## 7. Traceability: запрос → работа → проверка (каждый пункт → код → QA-evidence)

| Пункт запроса | Работа (owner) | Проверка (evidence) |
|---|---|---|
| EN README по международным стандартам | `release-and-docs-root` (backend-dev, корневой README.md) | reviewer inspect `README.md` в diff; чек-лист standard-readme (name/desc/badges/TOC/install/usage/features/metrics/license/support) в отчёте QA |
| Бэклог + GitHub issues + roadmap-схема | `release-and-docs-root`: `ROADMAP.md` (Mermaid) + бэклог из инвентаря analysis + `scripts/gh-backlog.sh`; gh issues — в той же задаче после credential | валидность Mermaid; `gh issue list` с выводом либо честный blocked (команда+401); бэклог-таблица в ROADMAP |
| Реальные замеры качества в README | `quality-metrics-after-review` (метрики в `test-results/metrics/` с датой+SHA) → числа в README в `release-and-docs-root` | сырой вывод команд рядом с числами; QA-чек «README↔metrics сверены, расхождение = major» |
| README по общепринятым стандартам | `release-and-docs-root` | чек-лист секций + review-вердикт задачи |
| MIT лицензия | ADR в `architecture`; `src-cleanup-mit-license` пишет канон `LICENSE` + `package.json license:MIT` | diff канона MIT vs SPDX MIT-1.0; `jq .license package.json` |
| Настроить репозиторий (публично/релизы — «да нужно») | `release-and-docs-root`: `.github/`, SECURITY, dependabot, CODEOWNERS, gh-скрипты; gh visibility/Release после credential | файлы в diff; `bash -n` скриптов; gh-ивиденс или blocked |
| Все фичи текущие и будущие | analysis (инвентарь) → architecture → README features-секция (`release-and-docs-root`) | полнота против кода + `docs/STATUS.md`; reviewer сверяет инвентарь↔README |
| Изменения в кодовой базе при необходимости | `src-cleanup-mit-license`, `info-feature`, `impl-frontend(t4)` | `pnpm verify` + diff review |
| Фича доп. информации (автор запроса / интернет) | analysis → architecture → `src-cleanup-mit-license` → `info-feature` + `impl-frontend` → `tests(t5, QA тесты в test/)` → `quality-metrics-after-review` (smoke) | QA unit/host/E2E в `test/` (owner tester) + negative (SSRF, https-only, лимиты, таймаут) + smoke-вывод |
| (комм. 1) чистка мёртвого кода/мусора | analysis (реестр grep) → `src-cleanup-mit-license` (`src/**`, `spikes/`, `.gitignore`) | grep-доказательства + зелёный `pnpm verify`; git diff удаления |
| (комм. 3) рефакторинг по правилам оркестратора | `src-cleanup-mit-license` (реестр analysis, лимит PR ≤5 файлов/файл ≤300 строк) | `pnpm arch`/`pnpm lint` baseline не растёт (и уменьшен); изменённые файлы чисты; остаток legacy → issue бэклога |
| Целостность всего приложения | `tests(t5)`, `quality-metrics-after-review`, lead-review | полный `pnpm verify` + smoke главного пути на финальном состоянии |

## 8. Риски и меры

1. **Credential-блокер gh (401)** → §5.1: локальная часть выполняется, gh-часть честно blocked; «готово»
   условное (§1); run не объявляет публикацию выполненной.
2. **Root-правки опираются на guard #12, уже закоммиченный в HEAD** → guard-механизм (`ROOT_DOC_SCOPES`/
   `ROOT_CODE_SCOPES` в `write-guard.ts` + `test/root-repo-scopes.test.ts`) активен; первая кодовая задача
   (`src-cleanup-mit-license`) начинает сразу с реестра analysis и перед root-правками докладывает зелёный
   `pnpm test/typecheck/lint/arch` на HEAD; если проверки красные — root-правки не выполнять, эскалация
   teamlead.
3. **Грязный working tree (изменённые/новые файлы)** → кодовые задачи идут поверх текущего состояния, не
   откатывают чужие diff'ы, не трогают файлы вне scope; интеграция — на `tests(t5)`/`quality-metrics-after-review`.
4. **Ложный «рефакторинг сделан»** → acceptance требуют вывод команд; baseline `docs/architecture/*baseline.json`
   не растёт; «рефакторинг всего» = назначенный реестром объём + backlog-issues на остаток (A8), не обещание
   всех legacy-файлов baseline (12 oversize-файлов, §3#9) в одном PR.
5. **Мёртвый код удалён неверно / удаление `spikes/`** → grep-гейт + зелёный `pnpm test` + отдельный коммит;
   удаление из git не трогает историю; `node_modules` в `spikes/` уходит вместе с ней.
6. **Метрики «из головы»** → только вывод реальных прогонов с датой и git SHA; README-числа сверяются QA
   против логов; расхождение = major.
7. **npm-публикация (комм. 2)** → патч `package.json` и инструкция в задаче; фактический `npm publish`
   выполняется владельцем после доступа; npm-статус в README не заявляется до факта публикации.
8. **Info-фича: SSRF/утечка секретов/зависание run** → ADR (https-only, allowlist, лимиты, таймаут, bounded
   queue, idempotency, секреты вне payload) + negative-тесты + smoke; референс — существующий `ask_lead`.
9. **Параллельные правки общего `package.json`** → сериализованы: `src-cleanup-mit-license` пишет
   config-ядро, `release-and-docs-root` дописывает scripts/exports поверх; конфликт = blocker lead-review.
10. **README RU теряет историю** → история сохраняется в `docs/verification.md`/`docs/STATUS.md` (A1).

## 9. Предположения и границы

- A1: публичный README — English; внутренние `docs/` могут оставаться RU (RU+EN parity обязателен для UI-строк).
- A2: npm-имя `dsh-orchestrator` свободно/под контролем владельца — **не проверено**, требует решения владельца.
- A3: roadmap-схема = рендерируемый Mermaid в `ROADMAP.md` (+ GitHub Project, если gh даст доступ).
- A4: «красивая схема» — читаемая, рендерируемая на GitHub (фазы → вехи → эпик/issue), не внешний сервис.
- A5: `spikes/hello-plugin`, `tests/` (дубль), пустые `packages/` — кандидаты на удаление (решение analysis с
  grep-доказательствами; `tests/`-дубль вне write-scopes задач — фиксируется в ROADMAP/backlog-issue).
- A6: реальные замеры = `pnpm test`/`bench`/`verify`/`arch`/`lint` на текущем HEAD + длительность прогонов;
  метрики фич = покрытие сценариев из инвентаря analysis.
- A7: `ask_lead` и Skill Scout — база info-фичи; дедупликация вместо параллельной реализации.
- A8: **12** legacy-файлов >300 строк (`file-size-baseline.json`, keys=12; 429 lint-записей) не декомпозируются
  все в одном run (лимит PR); run закрывает реестр, ratchet и назначенные модули; остаток — issues бэклога
  (цифры baseline-файлов, §3#9; текст AGENTS.md §5 «27/701» устарел и синхронизируется бэклог-ишью).
- A9: Вариант A означает запись root-файлов самим run в задачах с явным scope (§4.4) — сокращённый
  release-pack-обход (`docs/plans/release-pack/`) отменён как основной путь; артефакты планирования
  teamlead остаются только в `docs/plans/`.
- **Non-goals teamlead:** написание README/LICENSE/SECURITY/кода/тестов, gh-операции, реализация фичи.

## 10. Follow-up задачи (валидированы против competencies.ts / write-guard.ts / task-additions.ts)

4 задачи (лимит 8; mega-задача разбита на `src-cleanup-mit-license` + `info-feature` по замечанию ревьюера —
small-PR/SRP). Каждый writeScope резолвится через `effectiveAllowedScopes` с `hasQa=true` (в ране tester):
backend-dev implementation → домены `src/core/`, `src/host/` + явно перечисленные root-scope'ы (`LICENSE`,
`package.json`, `.gitignore`, `scripts/`, `spikes/`, `README.md`, `ROADMAP.md`, `SECURITY.md`,
`CONTRIBUTING.md`, `CHANGELOG.md`, `.github/`); **`test/` в backend-задачах отсутствует** (§4.8: при
hasQa=true test-домены не выдаются, явный `test/` отклонил бы весь batch); tester → `test-results/`.
Абсолютных путей нет. `dependsOn` — только **ключи** задач хоста (`architecture`, `tests`, `lead-review`)
или ключи этого блока (§4.9); обратных рёбер в базовый граф нет, цикл tests↔metrics исключён (§5).

Доказательство контрактной валидации (evidence-прогон, см. §11): `planFollowUpTasks(клон run-6bb3f7a1,
enabled-роли из ~/.dsh/orchestrator/roles.json, artifact.content)` должен вернуть `errors: []` и 4 seeds с
`dependsOnKeys`, резолвящимися по ключам.

**Текст блока ниже каноничен и дословно включён в inline-артефакт задачи plan (гейт проверяет inline):**

```json
{"followUpTasks":[
 {"key":"src-cleanup-mit-license","title":"Backend: dead-code cleanup + orchestrator-rules refactor + MIT/root config","description":"Guard-механизм root-scopes уже закоммичен в HEAD (#12): начать сразу с реестра analysis. По реестру: рефакторинг назначенных модулей к правилам репо (<=300 строк, сложность <=10, вложенность <=4, <=4 параметра, без однобуквенных имён, слои core/host, bounded коллекции, без O(n^2)/N+1/неограниченных кэшей) и удаление недостижимого/мёртвого кода src/** с grep-доказательствами. Root: канонический MIT LICENSE, package.json license:MIT + private:false, .gitignore с исключением spikes/, удаление spikes/ отдельным коммитом после grep-гейта; расхождение текста AGENTS.md §5 (27/701) против baseline-файлов (12/429) НЕ править в этой задаче (AGENTS.md отсутствует в ROOT_DOC_SCOPES/ROOT_CODE_SCOPES write-guard.ts:77-78 и отклонил бы batch) — зафиксировать как бэклог-ишью через ROADMAP/release-задачу. Не трогать src/client/ и чужие изменения working tree; info-фичу НЕ делать (отдельная задача); UI info-фичи не делать (owner impl-frontend); тесты в test/ не писать (owner QA, §4.8); PR <=5 файлов (крупные наборы — несколько последовательных коммитов-PR в той же задаче).","roleId":"backend-dev","stage":"implementation","dependsOn":["architecture"],"writeScopes":["src/core/","src/host/","LICENSE","package.json",".gitignore","scripts/","spikes/"],"acceptanceCriteria":["pnpm test (включая test/root-repo-scopes.test.ts), pnpm typecheck, pnpm lint, pnpm arch зелёные без новых находок и без роста baseline","удалённый мёртвый код подкреплён grep-доказательствами нерелевантности до удаления; pnpm test зелёный после удалений","рефакторинг изменённых модулей: pnpm arch/lint baseline не растёт (или уменьшен), изменённые файлы <=300 строк, нет eslint-disable/@ts-ignore/as any","LICENSE побайтово = канон MIT (SPDX MIT), package.json license=MIT и private=false; .gitignore содержит spikes/; spikes/ удалена отдельным коммитом после grep-гейта","pnpm verify зелёный; git.pushed"],"producesCode":true},
 {"key":"info-feature","title":"Backend: info-request feature (asker/internet) core+host on cleaned codebase","description":"После src-cleanup-mit-license (на очищенной кодовой базе), по контракту analysis/architecture: core-модель InfoRequest (asker/internet, pending/answered/expired/disabled, bounded queue, идемпотентность) в src/core/ без импортов node/DSH/client; host-обработчик в src/host/ (deliver/await/timeout/idempotency; интернет только через host capability + allowlist https URL, SSRF-защита, лимит payload, таймаут; секреты вне payload) и маршрутизация в DSH; дедупликация с существующим ask_lead (не параллельная реализация). UI НЕ делать: UI info-фичи — exclusively impl-frontend(t4) по тому же architecture-контракту (серверная часть этой задачи = data/контракт для UI); не трогать src/client/ и чужие изменения working tree; тесты в test/ не писать (owner QA, §4.8): публичный контракт + green-прогоны, покрытие создаёт tester. PR <=5 файлов.","roleId":"backend-dev","stage":"implementation","dependsOn":["architecture","src-cleanup-mit-license"],"writeScopes":["src/core/","src/host/"],"acceptanceCriteria":["core InfoRequest не импортирует node/DSH/client (pnpm arch зелёный); host возвращает ответ либо корректный timeout/disabled без зависания run","happy path asker/internet, timeout, idempotent повтор, disabled и SSRF/не-https отклонение проверены зелёными прогонами (pnpm test, pnpm verify) и контрактом; юнит/E2E покрытие тестов в test/ создаёт QA (owner test/)","нет eslint-disable/@ts-ignore/as any; новые/изменённые файлы <=300 строк; коллекции ограничены","UI-компоненты не добавлены (UI — impl-frontend); публичный core/host контракт задокументирован в handoff для impl-frontend","pnpm verify зелёный; git.pushed"],"producesCode":true},
 {"key":"quality-metrics-after-review","title":"Regression: final full-app verification + real quality metrics for README","description":"После tests и lead-review: на финальном состоянии прогнать и сохранить в test-results/ точные команды и вывод pnpm build, typecheck, lint, arch, test, verify, bench; собрать в test-results/metrics/ метрики (число/длительность тестов, покрытие, бенчмарки, длительность прогонов оркестрации) с датой и git SHA — только из реальных прогонов, не из документации. По инвентарю фич analysis: минимум одна измеренная метрика на каждую фичу, либо явная запись unmeasured с причиной (feature-metrics.md). Прогнать smoke главного пути (запуск run -> задачи -> review -> артефакт) и фичевых сценариев info-фичи (в т.ч. negative: https-only/SSRF/лимиты/таймаут) с выводом. Проверить регрессию существующих фич (board, chat, review-гейт, ask_lead, Skill Scout) по docs/STATUS.md. Дефекты — находки с severity и шагами; production-правок src/ не делать.","roleId":"tester","stage":"regression","dependsOn":["tests","lead-review"],"writeScopes":["test-results/"],"acceptanceCriteria":["pnpm verify зелёный на финальном состоянии, полный вывод сохранён в test-results/","test-results/metrics/ содержит метрики с датой и git commit из фактических прогонов (не из документации)","feature-metrics.md: по инвентарю analysis каждая фича имеет >=1 измеренную метрику либо запись unmeasured с причиной; покрытие 100% инвентаря","smoke-прогон главного пути и info-фичи с negative-случаями (SSRF/https-only/таймаут/лимиты) сохранён с выводом","регрессия существующих фич по инвентарю docs/STATUS.md закрыта или оформлена находками с severity","чек README-готовности: список метрик, которые README должен процитировать, с путями к сырым выводам"],"producesCode":true},
 {"key":"release-and-docs-root","title":"Release/docs: international README, ROADMAP+backlog, repo config in repo root; gh after credential","description":"После src-cleanup-mit-license и метрик quality-metrics-after-review: записать в корень репозитория publish-ready контент на английском: README.md по standard-readme (name/description/badges/TOC/install/usage/config/features текущие и будущие/quality metrics из test-results/metrics/ с датой и SHA/license/support), ROADMAP.md с рендерируемой Mermaid-схемой развития (фазы->вехи->issue) и бэклог-таблицей из инвентаря analysis (включая ишью «sync AGENTS.md §5 legacy-debt figures with docs/architecture/*baseline.json: 12/429 vs 27/701»), SECURITY.md, CONTRIBUTING.md, CHANGELOG.md (1.0.0), .github/ (ISSUE_TEMPLATE/, pull_request_template.md, dependabot.yml, CODEOWNERS). В scripts/: gh-backlog.sh (issues+labels из ROADMAP), gh-release.sh, gh-set-visibility.sh с bash -n проверкой. Затем, ЕСЛИ gh-доступ предоставлен (gh auth status зелёный / GH_TOKEN): выполнить visibility=public, создать issues+labels, создать Release — и приложить вывод gh issue list / gh release list; ЕСЛИ НЕТ — оставить gh-часть честно blocked с точной командой и выводом 401, не имитировать. package.json/.gitignore не переписывать с нуля, только дописать scripts/exports поверх текущего состояния.","roleId":"backend-dev","stage":"implementation","dependsOn":["architecture","src-cleanup-mit-license","quality-metrics-after-review"],"writeScopes":["README.md","ROADMAP.md","SECURITY.md","CONTRIBUTING.md","CHANGELOG.md",".github/","scripts/"],"acceptanceCriteria":["README.md EN содержит полный standard-readme чек-лист секций; features-секция полна против инвентаря analysis (текущие+будущие); metrics-секция цитирует test-results/metrics/ и feature-metrics.md с датой и SHA без расхождений (в т.ч. переносит явные unmeasured-записи с причинами)","ROADMAP.md: валидный Mermaid (рендерится на GitHub) + бэклог-таблица; SECURITY/CONTRIBUTING/CHANGELOG и .github/ файлы на месте и консистентны","bash -n всех скриптов зелёный; dry-run gh-backlog.sh показывает корректные payload без secrets","gh-операции: либо gh issue list/gh release list с выводом (доступ есть), либо честно blocked с командой и выводом 401 — без имитации","git.pushed; в diff корневые файлы совпадают со scope задачи"],"producesCode":true}
]}
```

## 11. Финальная самопроверка (attempt 39; facts re-verified in this attempt: gh auth invalid, gh repo view 401, baseline 12/429)

- Inline-артефакт задачи plan **сам является полным планом** и содержит этот же единственный fenced
  `followUpTasks`-блок дословно → `parseFollowUpTasks` даёт present=true, `leadFollowUpGateReasons` пуст.
- Каждая задача валидирована против каталога ролей run (backend-dev, tester enabled в `roles.json`),
  `STAGE_ROLES` (implementation→backend-dev, regression→tester), `ADDABLE_STAGES`, slug-ключей, `dependsOn`
  (**ключи**: `architecture`, `tests`, `lead-review` и ключи блока — §4.9) и `checkScope`/
  `effectiveAllowedScopes` с `hasQa=true` (§4.8): backend-dev implementation без `test/` + явные root-scope'ы
  резолвятся (root-ветка guard покрыта `test/root-repo-scopes.test.ts`; `test/` не запрашивается), tester
  `test-results/` — домен; `/tmp` нет.
- Доказательство контрактной валидации: `planFollowUpTasks(клон run-6bb3f7a1/run.json, enabled-роли из
  `~/.dsh/orchestrator/roles.json`, artifact.content)` → `errors: []`, 4 сида, `dependsOnKeys` резолвятся по
  ключам (`architecture`, `tests`, `lead-review` + ключи блока), DAG ацикличен, повторный apply отклоняется
  дублями ключей (идемпотентность). Прогон независимо воспроизведён reviewer'ом (стадия review) на **копии**
  run.json в /tmp через `node --import tsx` с импортом чистых функций `src/core/task-additions.ts` — это
  запись в /tmp-копию, не в плагин, и воспроизводимо безопасно; сам teamlead на read-only стадии planning
  интерпретаторы не выполнял (§4.6), артефакт опирается на статический разбор контракта (`task-additions.ts:232`
  keys=ключи задач, `playbooks.ts:229-231` unknown-dep отклоняет batch, `write-guard.ts:113` test-домены только
  при hasQa=false, `task-additions.ts:222` batchHasQa при tester в ране) плюс этот подтверждённый reviewer-прогон.
- Обе backend implementation-задачи (`src-cleanup-mit-license`, `info-feature`) — stage=implementation
  (не fix): иначе write-guard снял бы `src/core/`.
- Циклов нет: A ← architecture; B ← architecture, A; C ← tests, lead-review; D ← architecture, A, C;
  host-рёбра базового графа не изменены. Топологический порядок: architecture → A → B; tests, lead-review →
  C → D (D дополнительно ← architecture, A).
- Пересечений write-scopes параллельных задач нет: A ∥ impl-frontend (src/core, src/host, root-config против
  client-слоя); B сериализована после A из-за общего src/core, src/host; D трогает только
  root-docs/README/scripts. Тестовые файлы в этом ране пишет только QA (hasQa, §4.8).
- Mega-задача разбита (major ревьюера закрыт): чистка/рефакторинг/MIT/root-config =
  `src-cleanup-mit-license`; info-фича = `info-feature`; каждая ≤ лимитов small-PR (несколько
  последовательных PR в задаче допустимы host'ом).
- Каждое acceptance-требование проверяемо и лежит внутри writeScopes его задачи (README — только в
  `release-and-docs-root`, чей scope явно `README.md`; тесты в `test/` — только в QA-задачах).
- Код, тесты, архитектура, анализ teamlead не писал: изменены только файлы планирования в `docs/plans/`.
- Git-обязательство: remote `origin` настроен (jegius/dsh-orchestrator); `docs/plans/` — task-scope
  документация, коммит и пуш base-ветки (main) выполняет хост (сам planning git-writes не выполняет,
  `git commit/push` запрещены стадией); gh-push при невалидном токене может дать git.push_failed — это
  фиксируется честно, без заявлений о pushed. **Ограничение механизма (честно):** `src/host/git-delivery.ts`
  эмитит `git.push_skipped` только при отсутствии remote (:36); path-обвязки, коммитящей planning-доки при
  настроенном remote, в коде нет, поэтому при текущем механизме хоста untracked `docs/plans/` остаётся на
  владельце окружения. **Явный маркер: `git.push_skipped` (причина: стадия planning запрещает git-writes;
  untracked `docs/plans/PLAN-publish-readiness.md` подлежит коммиту/пушу на base-ветку main владельцем
  окружения/хостом, не агентом).**
- Credential-статус: gh-ask уже ретранслировался корнем (input-2), ответ — Вариант A; повторный gh-auth
  запрос — вне стадии planning (§5.1), помечен в финальном ответе.
