# Системный анализ: SECURITY.md, публичная формулировка и disclosure-политика для незакрытого SSRF-hardening

> **ВНУТРЕННИЙ ДОКУМЕНТ; АКТИВНОЕ РАСКРЫТИЕ.** Репозиторий `jegius/dsh-orchestrator` **уже публичный** (проверено анонимно; см. §1). Этот файл и `docs/architecture/ADR-publish-readiness.md` уже доступны публично на `main` (raw HTTP 200), а `SECURITY.md` отсутствует (HTTP 404) на 2026-12-23. Это не «предстоящая публикация», а **состоявшееся раскрытие** деталей незакрытого SSRF-hardening. Документ — артефакт run и одновременно часть проблемы: его публикация нарушает границу «не раскрывать детали». Требуется немедленная эскалация владельцу и containment (см. §9 OQ-2/OQ-8/OQ-9, §10 RK1/RK8/RK11, §11 AC-12/AC-13, §13). До решения владельца считать детали уже раскрытыми, а не «скрытыми до visibility».

- Run: `run-6bb3f7a1`
- Задача: `fu-analys-systema-security-md-disc` (analysis, attempt 13; ревизия после ревью attempt 7/9/11; повторная анонимная проверка 2026-12-23 — см. §17)
- Роль: system-analyst; стадия только анализ, код/тесты/gh-операции не выполнялись.
- Ветка/HEAD на момент проверки: `main`, `HEAD = origin/main = 555a878` (на GitHub — редакция attempt 7); правки attempt 9/11/13 — в рабочем дереве, коммит/пуш выполняет хост. В рабочем дереве присутствуют незакоммиченные правки параллельных задач (`LICENSE`, `package.json`, `.gitignore`, `src/**`, `tsconfig*.json`, очистка `spikes/`). Они не являются предметом этого анализа.
- Каноническая копия: этот файл.

## 0. Интент и границы

**Зачем:** архитектура вводит фичу получения внешней информации (`lookup_info`) с partial SSRF-гардами (ADR-publish-readiness §4.3). Часть hardening осознанно не закрыта (риск R-4 ADR; бэклог P2). Плагин публичный, поэтому он не может молчать о security-политике, но и не должен раскрывать сведения, облегчающие эксплуатацию частичных гардов. **Репозиторий уже публичный (с 2026-12-19), а SECURITY.md на нём нет — см. §1.**

**Что нужно от анализа:** выверенная формулировка для `SECURITY.md` и README-раздела Security, явная граница disclosure (что говорим / что не говорим), канал приватного отчёта, ссылка на открытый hardening-issue, тестируемые критерии для release-задачи и QA, а также фиксация и приоритезация уже случившегося публичного раскрытия.

**Вне рамок:** код, тесты, архитектура, настройка репозитория, создание issues/включение GitHub-настроек, смена visibility, чистка истории, публикация. Это handoff владельцам задач.

## 1. Проверенные факты (read-only, 2026-12-23)

| # | Факт | Источник |
|---|---|---|
| 1 | `SECURITY.md` отсутствует в `main` (raw → HTTP 404); в корне и `.github/` только workflows | анонимный raw/API GET, `git ls-tree` |
| 2 | ADR фиксирует R-4: без DNS-pinning литеральная проверка хоста до connect оставляет незакрытый класс атаки; mitigations — guards 1–5, ограничения таймаута/размера; бэклог P2 | `docs/architecture/ADR-publish-readiness.md:121,239` |
| 3 | ADR §7 требует `SECURITY.md`: «disclosed hardening-гэп DNS-pinning упоминать **нельзя** до закрытия — формулировка “SSRF hardening in progress”» | `docs/architecture/ADR-publish-readiness.md:217`; OQ-5 `:270` |
| 4 | ADR §7 одновременно требует в публичных ROADMAP/бэклоге ишью «DNS-pinning in guardedFetch» и узел ROADMAP с DNS-pinning | `docs/architecture/ADR-publish-readiness.md:215-217,263` |
| 5 | План run (§4.4) и задача `release-and-docs-root` пишут `SECURITY.md` в **корень** (write scope: `README.md`, `ROADMAP.md`, `SECURITY.md`, …, `.github/`), в отличие от `.github/SECURITY.md` из ADR §7 | `docs/plans/PLAN-publish-readiness.md:217,309` |
| 6 | `package.json.files` включает `README.md`, `docs`, `LICENSE`, `CONTRIBUTING.md`, но **не** включает `.github/` и корневой `SECURITY.md`. README и `docs/` попадают в npm-тарбол | `package.json` (files) |
| 7 | **Репозиторий публичный**: анонимный `GET https://api.github.com/repos/jegius/dsh-orchestrator` → `"private": false`, `"visibility": "public"`, `"created_at": "2026-12-19T20:38:16Z"`, `"pushed_at": "2026-12-23T08:46:47Z"`, `open_issues_count: 1`. Проверка выполнена без gh-токена анонимным HTTPS-запросом. `gh auth status` по-прежнему даёт invalid token, `gh repo view` → HTTP 401, поэтому gh-операции недоступны, но visibility от токена не зависит | GitHub REST API (анонимно), `gh auth status` |
| 8 | Текущий README (RU, 398 строк) уже содержит конкретную формулировку о неполном SSRF/redirect-hardening импорта (строка 362); `docs/STATUS.md:19,33,53`, `docs/DESIGN.md:753,1290,1292`, `docs/review/M0-REVIEW.md:76,299` также упоминают незакрытые SSRF-пробелы | grep, чтение |
| 9 | `docs/architecture/ADR-publish-readiness.md` содержит развёрнутое описание partial-hardening (в т.ч. §4.3); `docs/plans/`, `docs/analysis/` и `docs/verification.md` — тоже в публикуемом дереве (`files: docs`) | grep, `package.json.files` |
| 10 | Лицензия в рабочем дереве уже MIT (`license: MIT`, `private: false`), но в HEAD — `UNLICENSED`/`private: true` (LICENSE в API — 77 байт); это параллельная задача, не влияет на текст | `git show HEAD:package.json`, `jq`, API |
| 11 | **Утечка уже произошла**: `main` = `555a878`; raw `docs/analysis/ANALYSIS-security-disclosure.md` → HTTP 200; raw `docs/architecture/ADR-publish-readiness.md` → HTTP 200; raw `SECURITY.md` → HTTP 404. Коммиты, публикующие детали: `c3774cf` (11:35 MSK) и `555a878` (11:46 MSK) для анализа, `a72a97c` (11:25 MSK) для ADR | GitHub REST/raw (анонимно), `git log` |
| 12 | Публичные issues/PR: `GET /issues?state=all` → только **PR #1** (`orchestrator_health`, открыт, без labels). Hardening-issue отсутствует; `security`-label среди labels нет (только GitHub defaults) | GitHub REST (анонимно) |
| 13 | Refs: branches API → `main` + 12 веток `orchestrator/*`; `git branch -r --contains c3774cf` → только `origin/main`; теги `m0` и `v0.1.0` не содержат `c3774cf`/ADR. Release `v0.1.0` опубликован 2026-12-19 (до commit ADR 2026-12-23); состав release-ассета не проверялся (QA) | API branches/releases, `git branch --contains`, `git ls-tree v0.1.0` |
| 14 | Включённость GitHub private vulnerability reporting анонимно **не подтверждена**: `/security/advisories/new` → редирект на `github.com/login`; gh 401. Это открытый факт, а не «нельзя проверить» | анонимный GET, `gh auth status` |
| 15 | Публичное состояние видно без gh-токена; `gh` 401 блокирует только запись (issues, labels, настройки), но не проверку visibility/содержимого | анонимные HTTPS-запросы |

**Активное раскрытие (app-level):** репозиторий уже публичный с 2026-12-19, а `docs` входит в npm-пакет. На момент анализа на публичном `main` лежат `ADR-publish-readiness.md` (§4.3/§7/§10) и этот анализ с деталями незакрытого hardening; `SECURITY.md`, PVR и tracking issue отсутствуют. Это не «риск при переключении visibility», а состоявшееся нарушение R-4/OQ-5. Удаление файла из текущего дерева не убирает его из публичной истории: коммиты `c3774cf`/`555a878` уже в `main`. Нужны private-режим и/или чистка истории/пересоздание репозитория и/или явное принятие остаточного риска владельцем (выбор — OQ-2/OQ-8). Формулировка `SECURITY.md` сама по себе утечку не устраняет; публикация безопасного минимума (SECURITY.md/README Security/PVR) не должна ждать чистки.

## 2. Акторы и сценарии

| Актор | Цель |
|---|---|
| Security-репортёр (исследователь/пользователь) | Понять, как приватно сообщить об уязвимости, и не раскрыть её публично |
| Владелец/мейнтейнер (`jegius`) | Получать приватные репорты, координировать исправление и раскрытие; принять решение по containment активного раскрытия |
| Teamlead / incident owner | Эскалировать публичное раскрытие, зафиксировать решение, не публиковать новые детали |
| Читатель/оператор плагина | Оценить security-постуру перед установкой: плагин не заявляет о полной защите и не пугает нераскрытыми деталями |
| Автор release/docs (`release-and-docs-root`) | Перенести готовый текст, создать санитизированный issue, подставить реальный номер, проверить ссылки |
| GitHub | Хостит private vulnerability reporting и tracking issue; требует включённой настройки; кэширует публичные поверхности |

### Потоки

**F1. Приватный отчёт (основной).**
Триггер: пользователь нашёл suspected vulnerability → README `Security` / SECURITY.md → GitHub Security → «Report a vulnerability» → приватный advisory → владелец получает.
Состояния: канал доступен; канал недоступен (нет прав/кнопки) → минимальный публичный issue без деталей; репорт без деталей (недостаточно) — владелец запрашивает; репорт содержит секреты/PII — не пересылать их; успех — репорт acknowledged, исследование и coordinated disclosure.
Ошибки: пользователь открыл публичный issue с PoC — политика должна явно запрещать и не провоцировать; приватный канал не включён — ссылка ведёт в никуда (сейчас: репозиторий уже public, SECURITY.md 404, PVR не подтверждён — канала нет).

**F2. Оценка постуры (основной).**
README → Security → SECURITY.md → «SSRF hardening in progress» + ссылка на sanitized tracking issue. Успех: читатель понимает, что защита неполная по категории, но не получает рецепта обхода.

**F3. Публикация/поддержка (вспомогательный).**
release-задача создаёт SECURITY.md и README-секцию, создаёт/находит sanitized issue, подставляет номер, проверяет ссылки. После закрытия hardening: статус меняется, issue закрывается, публикуется advisory.

**F4. Чтение README из npm.**
README внутри пакета должен иметь работающую ссылку на SECURITY.md и issue (абсолютные URL), т.к. `.github/` и корневой `SECURITY.md` не входят в `files`.

**F5. Независимый security-контекст.**
Существующие docs (ADR/DESIGN/STATUS/M0-REVIEW) и tracking issue не должны противоречить новой границе; иначе единая политика недостоверна.

**F6. Устранение активного раскрытия (приоритетный; новый).**
Триггер: анализ/ревью зафиксировал, что репозиторий, ADR и этот анализ уже публичны, а SECURITY.md нет → teamlead эскалирует владельцу → владелец выбирает путь (private + чистка + возврат public; или public с чисткой истории/пересозданием; или явное принятие остаточного риска) → параллельно и немедленно публикуется безопасный минимум (SECURITY.md/README Security, PVR, sanitized issue) → проверка чистоты (AC-12) → при необходимости повторная публикация (AC-13). Успех: детали недоступны в публичных поверхностях (или риск явно и документированно принят владельцем), безопасный канал отчёта работает, issue и README согласованы. Ошибка/застревание: только удалили файл из HEAD, но история/refs/релизы/кэш всё ещё содержат детали — это не успех. Состояние сейчас: F6 не начат, раскрытие продолжается.

## 3. Модель раскрытия

**Принцип:** публично — только категория риска и процесс; никаких деталей, снижающих стоимость эксплуатации. Честно, без заявлений о полной защите. Программная формулировка ADR «SSRF hardening in progress» — верхняя граница раскрытия для публичных security-текстов.

| Категория | Публично? | Комментарий |
|---|---|---|
| Наличие security policy, канал приватного отчёта, scope, supported versions | Да | Стандартный SECURITY.md |
| Категорийное «SSRF hardening of outbound URL fetching is in progress» | Да (ADR/OQ-5) | Без указания конкретного незакрытого класса и без условий эксплуатации |
| Ссылка на открытый санитизированный tracking issue | Да | Только на issue, прошедший фильтр (см. §6.3) |
| Название конкретного незакрытого weakness class (DNS rebinding/pinning/TOCTOU и т.п.) | **Нет** до закрытия | Прямо запрещено ADR §7/OQ-5; после фикса — advisory |
| Отсутствие конкретной защиты / её механизм, порядок проверок, denylist/диапазоны, коды ошибок, лимиты guard-цепочки, имена функций/файлов | **Нет** | Не давать карту обхода; функциональные лимиты (размер/таймаут) могут публиковаться в пользовательской документации, но не в этом security-тексте |
| Эндпоинты/маршруты, принимающие URL, внутренние адреса, PoC, шаги обхода, результаты сканирования | **Нет** | Никогда в публичных security-текстах/issue |
| Детали репорта и PoC | Только приватный канал | Не цитировать в публичных issue |
| Уязвимости DSH и сторонних зависимостей | Нет в этом репозитории | Направить upstream |
| Уже существующие публичные формулировки конкретных пробелов: ADR §4.3 (DNS-pinning детали), этот анализ, README:362, STATUS и др. | **Уже опубликовано; активное раскрытие** | Немедленная ремедиация (OQ-2/OQ-8): private + чистка истории/пересоздание либо явное принятие риска; одну только замену в HEAD/README недостаточно; см. AC-12 |

**Что говорим (обязательный минимум):** «Мы ведём hardening outbound URL fetching (SSRF); прогресс в issue #N; до завершения это best-effort возможность, а не security boundary. О suspected vulnerabilities сообщайте приватно, не в публичный issue».

**Что не говорим:** «SSRF-safe», «полностью защищено», «защита готова», конкретный незакрытый класс/механизм обхода, PoC, эндпоинты, внутренние адреса, обещания сроков.

## 4. Функциональные требования

| ID | Приоритет | Требование (наблюдаемое) |
|---|---|---|
| R1 | MUST | Создан `SECURITY.md` на английском в одном каноническом месте; README содержит раздел `Security`, ссылающийся на него. Рекомендуемое место — корень `SECURITY.md` (по плану run и write scope `release-and-docs-root`); ADR §7 упоминает `.github/SECURITY.md` — выбрать **одно** место, дублей не создавать (OQ-1). |
| R2 | MUST | `SECURITY.md` содержит приватный канал: GitHub private vulnerability reporting (URL/репозиторий → Security → Report a vulnerability) и явное правило: детали suspected vulnerability **не** публикуются в issue/PR/discussion. Если форма недоступна — допускается только минимальный публичный запрос приватного канала **без** деталей (это запрос канала, не отчёт). Email не изобретать. |
| R3 | MUST | Публичный security-текст содержит только категорийную формулировку «SSRF hardening in progress» и не содержит запрещённых сведений из §3 (перечень — AC-3). |
| R4 | MUST | `SECURITY.md` и README-секция ссылаются на один и тот же открытый публичный hardening-issue; issue санитизирован по §6.3 и не содержит деталей, запрещённых §3. |
| R5 | MUST | README-секция `Security` содержит канал/указание на SECURITY.md, статус hardening и предупреждение «not a security boundary while this work is ongoing»; формулировка согласована с SECURITY.md. |
| R6 | MUST | SECURITY.md содержит: supported versions, scope (in/out), что включить в отчёт, требование редактировать секреты/PII, policy expectations. |
| R7 | MUST | Ожидания честные: best-effort, без SLA; coordinated disclosure; credit — по согласованию/анонимно. Не обещать сроки, не изобретать email/контакт. |
| R8 | MUST | Ссылки работают и в GitHub, и в README внутри npm-пакета: абсолютные URL на SECURITY.md и issue. Относительная ссылка на `.github/SECURITY.md`/`SECURITY.md` для npm-README не годится (файлы не входят в `files`). |
| R9 | MUST | В SECURITY.md нет инструкций присылать реальные секреты; есть явный запрет; отчёт должен позволять редактирование PII. |
| R10 | SHOULD | Предусмотрено обновление текста после завершения hardening: снять/заменить «in progress», закрыть issue, опубликовать advisory. |
| R11 | MUST (containment, приоритет) | Поскольку репозиторий уже публичный, а ADR §4.3/§7/§10 и этот анализ уже доступны публично, владелец/teamlead немедленно выбирают и исполняют путь containment: (A) репозиторий → private, затем чистка/подготовка и возврат в public; (B) чистка чувствительных путей из всей истории/всех refs/релизов/PR или пересоздание репозитория при сохранении public; (C) явное документированное принятие остаточного риска владельцем. Удаление файла только из текущего дерева (HEAD) недостаточно. До завершения containment публикация новых деталей запрещена; решение и закрывающее evidence фиксируются. Без этого R-4/OQ-5 не считается согласованным. |
| R12 | MUST (одновременно и независимо от OQ-2) | Немедленно публикуется безопасный минимум: `SECURITY.md` (EN) с каналом приватного отчёта и README-секция `Security`; владелец включает GitHub private vulnerability reporting (или явно назначает альтернативный приватный канал); создаётся санитизированный tracking issue. Это не ждёт чистки/смены visibility: молчание при отсутствующем канале на уже публичном репозитории недопустимо. |

## 5. Нефункциональные требования

| ID | Требование |
|---|---|
| NFR1 | Security/disclosure-safety: ноль рабочих деталей эксплуатации в публичных security-текстах; проверка — запретный grep из AC-3. |
| NFR2 | Честность: нет заявлений о полной защите; нет выдуманных SLA/сроков/каналов; «in progress» явно означает незавершённость. |
| NFR3 | Стандартность и читаемость: GitHub-совместимый Markdown, привычные заголовки (Supported versions, Reporting a vulnerability, Scope, Disclosure policy), английский язык, короткие абзацы, без внутреннего жаргона. |
| NFR4 | Доступность/UX: текстовые заголовки (не только цвет/иконки), списки, понятные глаголы, отсутствие визуальных зависимостей; секция читается на мобильном. |
| NFR5 | i18n: публичные тексты — EN; ссылки и формулировки не зависят от локали; допустим отчёт на любом языке, но публичная политика — EN. |
| NFR6 | Консистентность: один номер issue, одна формулировка статуса в SECURITY.md/README/ROADMAP/issue; нет противоречий с существующими docs. |
| NFR7 | Data volumes/throughput/latency/memory: N/A — статические документы и GitHub-страницы; runtime-бюджеты фичи фиксируются в ADR, не здесь. Худший «вход» — репорт с секретами/PII: политика обязана не приглашать к публикации и требовать редакции. |
| NFR8 | Совместимость упаковки: README в npm-тарболе; `.github/` и SECURITY.md не в `files`; ссылки — абсолютные; `files` не менять (ADR §7, риск R-2). |
| NFR9 | Правовая совместимость: security-политика не добавляет ограничений к MIT-лицензии и не противоречит ей. |
| NFR10 | Приоритет containment: любая публикация деталей (включая этот анализ) блокируется до решения OQ-2/OQ-8; безопасные SECURITY.md/README публикуются без ожидания. |
| NFR11 | Проверяемость публичного состояния: visibility/содержимое проверяются анонимными HTTPS-запросами (HTTP-коды/JSON); истёкший gh-токен не оправдывает незнание того, что видно публично. |

## 6. Точные формулировки (EN, готовы к копированию)

> Обозначение `<ISSUE>` — номер открытого sanitized issue, созданного в задаче `release-and-docs-root`. В публикуемом файле placeholder запрещён; без реального номера ссылку не публиковать (см. AC-5). Все URL — абсолютные (NFR8/R8).
>
> **Область grep-проверки.** Запретные термины (AC-3) и заявления о завершённости (AC-4) проверяются по трём **копируемым** блокам этого документа: §6.1 (fenced `markdown`), §6.2 (fenced `markdown`) и §6.3 (Title, Labels и fenced Body). Внутренние ремарки этого анализа (в т.ч. слово `DNS-pinning` в запрете под §6.3) в публикуемые блоки не входят и при проверке исключаются; иначе проверка ложно ловит сам анализ. После правок attempt 7 по этим блокам: 0 совпадений по AC-3 и 0 заявлений о завершённости; токен `SSRF` в категорийной фразе разрешён. Проверка выполнена read-only grep'ом по копируемым блокам — пусто (exit 1); повторно проверяется QA.

### 6.1 `SECURITY.md` (предлагаемый текст)

```markdown
# Security Policy

## Supported versions

This project is pre-1.0. Security fixes are prepared for the latest released
version only; older releases do not receive security backports.

## Reporting a vulnerability

Please report suspected vulnerabilities privately. Do **not** include
vulnerability details in a public issue, pull request, or discussion.

**Preferred channel:** GitHub private vulnerability reporting —
https://github.com/jegius/dsh-orchestrator/security/advisories/new
(repository **Security** tab → **Report a vulnerability**).

If the private reporting form is not available to you, open a minimal public
issue asking the maintainer to enable or provide a private channel. That issue
is a request for a private channel, not a vulnerability report: it must not
include vulnerability details, reproduction steps, affected URLs, or other
sensitive information. Wait for the maintainer to move the conversation to a
private channel.

Include, where possible:

- the affected plugin version and, if known, the release or commit;
- the affected capability or tool;
- a short description of the impact;
- minimal reproduction steps, with tokens, personal data, and internal
  addresses redacted;
- any mitigation you know of.

Never send real credentials, private keys, or personal data. Do not attach
secrets to a report.

## What to expect

We handle reports on a best-effort basis; there is no guaranteed response time
or SLA. We will acknowledge the report, investigate it, and coordinate a fix
and public disclosure with you. Please allow a reasonable period for a fix
before publishing details. We will credit reporters in the published advisory
unless you ask to remain anonymous.

## Scope

In scope: vulnerabilities in this repository's plugin code, its tools, and its
default configuration.

Out of scope here: vulnerabilities in DeepSeek Harness (DSH) itself and in
third-party dependencies. Please report those to their maintainers.

## Security hardening in progress

We are actively hardening the outbound URL-fetching path against server-side
request forgery (SSRF). Progress is tracked in issue #<ISSUE>:
https://github.com/jegius/dsh-orchestrator/issues/<ISSUE>. Outbound URL
fetching remains a best-effort capability, not a security boundary, while this
work is ongoing.

Please report suspected issues in this area through the private channel above,
not in the tracking issue.

## Disclosure policy

We use coordinated disclosure: a report is made privately, fixed and released,
and only then discussed publicly.
```

### 6.2 README, раздел `Security` (EN)

```markdown
## Security

Report suspected vulnerabilities privately as described in
[SECURITY.md](https://github.com/jegius/dsh-orchestrator/blob/main/SECURITY.md).
Do not include vulnerability details in a public issue.

Security hardening for outbound URL fetching (SSRF) is in progress and tracked
in [issue #<ISSUE>](https://github.com/jegius/dsh-orchestrator/issues/<ISSUE>).
Outbound URL fetching remains a best-effort capability, not a security
boundary, while this work is ongoing.
```

### 6.3 Санитизированный публичный hardening-issue

**Title:** `Security hardening: outbound URL fetching`

**Labels:** `security` — **обязателен** (если label отсутствует, его создаёт `release-and-docs-root`/владелец до/при создании issue; сейчас такого label нет — см. §1 п.12); `roadmap-P2` — опционально, только если label существует.

**Body:**

```markdown
## Summary

The plugin can fetch external URLs on behalf of an agent. We are hardening its
outbound URL-fetching path and the regression coverage around it.

## Status

In progress. Technical details are intentionally not published while the work
is open.

## Reporting

Do not include vulnerability details in this issue. Report suspected
vulnerabilities privately using the process in
[SECURITY.md](https://github.com/jegius/dsh-orchestrator/blob/main/SECURITY.md).

## Acceptance criteria

- [ ] Hardening changes are merged and covered by regression tests.
- [ ] Public security documentation reflects the final state.
- [ ] The issue is closed only after the hardened release is published.
```

**Запрет:** не создавать публичный issue с заголовком/телом, называющим конкретный незакрытый weakness class (ADR §7 backlog-формулировка «DNS-pinning in guardedFetch» этому противоречит — см. OQ-3). Детали ведутся приватно (security advisory) до фикса. После фикса публикуется advisory/hardening-заметка.

## 7. Краевые случаи и состояния

| Случай | Требуемое поведение |
|---|---|
| Private vulnerability reporting выключен | Ссылка/кнопка недоступна; репозиторий **уже public**, поэтому это активный риск: включить немедленно (владелец/gh) или явно зафиксировать альтернативный приватный канал; до этого молчание SECURITY.md=404 недопустимо (R12). |
| `gh` 401 / нет номера issue | Не публиковать `<ISSUE>`, не выдумывать номер, не заменять ссылку на несуществующий issue. SECURITY.md может быть создан без ссылки, но приёмка R4 остаётся невыполненной (блокер уровня run). Visibility при этом проверяется анонимно и блокером не является. |
| Репозиторий уже public (факт) | Публичные ссылки и содержимое проверять анонимно (`https://api.github.com/...`, raw). `gh` 401 не мешает этой проверке. До устранения активного раскрытия не считать «гейт public visibility» применимым. |
| Детали уже опубликованы (ADR §4.3, этот анализ) | Это состоявшийся факт: §1 п.11. Требуется containment (R11/OQ-2/OQ-8): private и/или чистка истории/всех refs/релизов/PR/кэша, либо пересоздание, либо явное принятие риска владельцем. Замена только в HEAD не решает. |
| Пользователь не может воспользоваться PVR | Минимальный публичный issue — только запрос приватного канала, без деталей; после ответа — приватный канал. Это согласуется с основным правилом: детали suspected vulnerability не публикуются. |
| В отчёте секреты/PII | Политика запрещает их присылать; при получении — не копировать в public issue/комментарии. |
| Дубли/несколько репортов | Координировать в одном приватном advisory; не раскрывать до фикса. |
| Анонимность/credit | Кредит по умолчанию, анонимность по запросу. |
| Уязвимость в DSH/зависимости | Направить upstream, не открывать здесь публичный issue с деталями. |
| Hardening завершён после публикации | Обновить SECURITY.md/README (убрать «in progress»), закрыть issue, опубликовать advisory; ссылка на issue остаётся исторической. |
| Issue/PR с деталями уже существует | Проверить все публичные поверхности (issues, PR #1 и его ветка, releases/ассеты, branches, tags, кэш/код-поиск; `forks=0` на момент анализа). При обнаружении — удалить/отредактировать в рамках OQ-2; проверить историю, не только HEAD. |
| Старые docs противоречат policy | Уже опубликованы (ADR/STATUS/DESIGN/M0-REVIEW/README:362/этот анализ). Требуется containment, а не отложенное решение «до visibility» (R11/OQ-2). По умолчанию — убрать детали из всех публичных поверхностей. |
| Ссылка в README на npm | Абсолютный URL; проверить отрендеренный README в npm-пакете (`.github`/корневой SECURITY.md не в `files`). |
| Частичное исправление | Если файл удалён из HEAD, но остался в истории/релизе/кэше — это не успех; AC-12 проверяет историю и все refs, а не только `git ls-files`. |

## 8. Допущения

- A1. Канал — GitHub private vulnerability reporting; владелец согласен и включит его. Включённость на 2026-12-23 не подтверждена (анонимно `/security/advisories/new` → логин). Если владелец не даст канал — нужен реальный приватный канал от владельца; email не выдумывается.
- A2. Репозиторий: `github.com/jegius/dsh-orchestrator`, ветка по умолчанию `main` (сверено с remote, API и логом). Если ветка/владелец изменится — URL обновляются.
- A3. SECURITY.md размещается в корне (план run); ADR-вариант `.github/SECURITY.md` не создаётся дублем.
- A4. Security-фиксы — только для последнего релиза, без backport (pre-1.0). Требует подтверждения владельца.
- A5. Ответы — best-effort, без SLA; coordinated disclosure; credit по умолчанию, анонимность по запросу. Требует подтверждения владельца.
- A6. Отдельного security-email/PGP нет; канал только GitHub. Не изобретать.
- A7. Номер issue станет известен только после создания; до этого placeholder не публикуется.
- A8. Детали незакрытого hardening уже опубликованы (ADR и этот анализ на публичном `main`); публичная политика не может считаться согласованной с R-4 до containment (R11).
- A9. `lookup_info` — целевая фича run; текст использует родовое «outbound URL fetching», поэтому остаётся верным и до/после её реализации.
- A10. MIT-лицензия не требует упоминания security-политики; конфликтов нет.
- A11. Состояние на 2026-12-23: репозиторий публичный, SECURITY.md нет, PVR не подтверждён, hardening-issue нет, `security`-label нет, ADR и анализ публичны. Любое из этих утверждений меняется — перепроверять анонимно; артефакт фиксирует снимок, а не вечную истину.
- A12. Публикация безопасного минимума (SECURITY.md/README/PVR/issue) возможна и не зависит от выбора пути containment; ссылки `security/advisories/new` начнут работать после включения PVR (или после возврата public, если repo временно private).

## 9. Открытые вопросы и решения

| ID | Вопрос | Дефолт, если не решено |
|---|---|---|
| OQ-1 | Где канонический `SECURITY.md`: корень (план) или `.github/` (ADR §7)? | Корень; один файл; README-ссылка абсолютная. Архитектор/teamlead фиксируют отклонение от ADR. |
| OQ-2 | **Уже опубликованные** docs с деталями (ADR-publish-readiness §4.3/§7/§10, DESIGN, STATUS, M0-REVIEW, README-ограничения, план, этот анализ): какой путь containment? | **Немедленно (R12):** SECURITY.md/README/PVR/sanitized issue. **Containment:** владелец выбирает (A) private + чистка + возврат public, (B) public с чисткой истории/всех refs/релизов/PR или пересозданием, (C) явное принятие остаточного риска. Удаление только из HEAD — не решение. До выбора не публиковать новые детали; считать их уже раскрытыми. |
| OQ-3 | Может ли публичный backlog-issue называть конкретный незакрытый класс (ADR §7 «DNS-pinning in guardedFetch»)? | Нет. Создаётся санитизированный umbrella-issue (§6.3); детали — в приватном advisory. Требуется согласие архитектора/teamlead на корректировку ADR §7. |
| OQ-4 | Кто включит GitHub private vulnerability reporting и будет его мониторить? | Владелец `jegius` — **немедленно**; мониторинг на владельце. Репозиторий уже public, поэтому ожидание недопустимо. |
| OQ-5 | Подтверждение response/credit политики (нет SLA, coordinated, credit/анонимность)? | Как в §6.1; владелец подтверждает или корректирует. |
| OQ-6 | Supported versions: только последний релиз? | Да, latest only, без backport; владелец подтверждает. |
| OQ-7 | Нужен ли отдельный security-email/PGP? | Нет; не изобретать. Если владелец даст — добавить как альтернативный канал. |
| OQ-8 | Кто и как исполняет containment уже публичного репозитория и подтверждает чистку (история, all refs, releases, PR #1, кэш/код-поиск, форки/клоны)? | Владелец + teamlead; gh-операции вне роли аналитика. Публичная проверка — анонимными HTTPS-запросами; закрывающее evidence — AC-12/AC-13. |
| OQ-9 | Принимается ли остаточный риск того, что детали уже были публично доступны (копии/кэш/клоны у третьих лиц)? | Не принимать молча. Решение фиксирует владелец. Даже после purge считать, что информация могла быть скопирована; учитывать в решении о смене/усилении hardening. |

## 10. Риски

| ID | Риск | Влияние | Митигация |
|---|---|---|---|
| RK1 | ADR/analysis с деталями незакрытого hardening **уже публичны** на public repo; `docs` входит в npm | Высокое: политика «не раскрывать» уже нарушена; возможное использование partial-гардов | R11/OQ-2/OQ-8: немедленное containment (private/чистка истории/пересоздание/явный риск); не ограничиваться заменой HEAD; AC-12 |
| RK2 | Публичный issue по ADR («DNS-pinning…») раскрывает незакрытый класс | Высокое | OQ-3: санитизированный umbrella-issue; детали — приватно; согласовать изменение ADR §7 |
| RK3 | SECURITY.md отсутствует (404), PVR не подтверждён, hardening-issue нет — при уже публичном репозитории | Высокое: репортёру некуда сообщить приватно, молчание | Немедленный R12: SECURITY.md + README Security + PVR + sanitized issue (AC-13); AC-2/AC-5 |
| RK4 | README в npm со ссылкой на отсутствующий `.github/SECURITY.md` | Среднее: мёртвая ссылка для пользователей npm | Абсолютные URL; AC-6/AC-9 |
| RK5 | Недораскрытие («молчание») или, наоборот, overclaim («SSRF-safe») | Среднее: недоверие/ложное чувство защищённости | Обязательные формулировки §6.1/§6.2; AC-4; review |
| RK6 | В публичный issue/комментарий попадают детали репорта/PII | Среднее/высокое | Явные запреты в SECURITY.md и issue; не цитировать; удалять |
| RK7 | Обещания SLA/email без согласования владельца | Среднее: юридические/репутационные ожидания | R7; OQ-4/OQ-5/OQ-7; не выдумывать |
| RK8 | Этот анализ и ADR уже опубликованы (raw 200) и содержат security-sensitive сведения | **Высокое, реализовавшийся риск** | Верхняя пометка; эскалация teamlead/владельцу; OQ-2/OQ-8/OQ-9; считать раскрытыми; containment + проверка истории/кэша (AC-12) |
| RK9 | README (строка 362) и старые docs публично упоминают SSRF/redirect-gap | Среднее | Решение в рамках OQ-2; после containment — категорийная формулировка + SECURITY.md; не оставлять «до visibility» |
| RK10 | Issue закроют до релиза фикса | Низкое/среднее | AC-5/§7; закрывать только после hardened-релиза |
| RK11 | Удаление из HEAD/перезапись истории не гарантирует исчезновение у третьих лиц, в кэше GitHub/поиске и в клонах; смена visibility кэшируется | Среднее/высокое | OQ-9: явное решение о риске; запросить purge кэша у GitHub; по возможности пересоздать репозиторий; не выдавать «удалено из HEAD» за устранение |
| RK12 | Временный private/пересоздание ломает публичные ссылки PVR/issue/README на время | Среднее | После возврата public проверить AC-1…AC-6/AC-13; до возврата не публиковать мёртвые ссылки |

## 11. Приёмочные критерии (проверяемые)

| ID | Трасса | Критерий |
|---|---|---|
| AC-1 | R1 | `SECURITY.md` существует в одном каноническом месте; текст на английском; README содержит раздел `Security` со ссылкой. Дубля в двух местах нет. |
| AC-2 | R2 | В SECURITY.md есть URL GitHub private vulnerability reporting и явное правило не публиковать детали suspected vulnerability в issue/PR/discussion; fallback описан как минимальный публичный запрос приватного канала без деталей (не как отчёт) и не противоречит основному запрету. Документально подтверждено, что Private vulnerability reporting включён (GitHub Security UI/настройка), либо явно зафиксирован блокер. |
| AC-3 | R3 | Case-insensitive grep по SECURITY.md, README-секции `Security` и body issue не находит запрещённых деталей: **DNS, rebind, pinning, TOCTOU, denylist/deny-list, 169.254, metadata.google, localhost, loopback, redirect, private_target_blocked, scheme_not_allowed, userinfo_blocked, port_blocked, guardedFetch, `/api/`, `src/host/`**. При этом слово `SSRF` в категорийной фразе допустимо. |
| AC-4 | R3/R5 | Позитивно: в §6.1 и §6.2 присутствуют «hardening» + «in progress» (или эквивалент «actively hardening») и «not a security boundary». Негативно: нет **заявлений о завершённости/полной защите** — `hardening is complete`, `fully protected`, `SSRF-safe`, `protected against SSRF`, `security boundary complete`, `complete protection`, обещаний защиты или сроков. Отдельный литерал `complete` запретом **не** является: текст сконструирован без него («while this work is ongoing»), поэтому literal grep `-inE 'complete'` по §6.1–§6.3 даёт 0, а критерий проверяет смысл (список выше), а не слово. Токен `finished` в формулировке не используется. |
| AC-5 | R4 | Issue #N существует, публичен и открыт (`gh issue view N --json state,title,body,labels` или анонимный API), его title/body проходят AC-3, label `security` присутствует (создаётся `release-and-docs-root`/владельцем, если отсутствует); SECURITY.md и README ссылаются на один и тот же N. Placeholder `<ISSUE>` в публикуемых файлах отсутствует. На 2026-12-23 issue нет (есть только открытый PR #1) → AC-5 `not_met`. Если gh 401 не позволил — критерий `not_met/blocked`, не «выполнено». |
| AC-6 | R5/R8 | README-ссылка на SECURITY.md абсолютная (github.com/jegius/dsh-orchestrator/blob/main/SECURITY.md) и резолвится; ссылка на issue абсолютная и резолвится. Относительных ссылок на `.github/SECURITY.md`/`SECURITY.md` в npm-README нет. |
| AC-7 | R6 | SECURITY.md содержит supported versions, in/out scope, что включить в отчёт, требование редакции секретов/PII. |
| AC-8 | R7/R9 | Присутствуют best-effort/no SLA, coordinated disclosure, credit/анонимность; нет выдуманного email/SLA; есть прямой запрет присылать секреты/PII. |
| AC-9 | R8 | `npm pack --dry-run` / просмотр состава: README в пакете содержит рабочие абсолютные Security-ссылки; `.github/` и корневой SECURITY.md не обязаны входить в пакет; `files` не изменён. |
| AC-10 | R10 | Текст содержит план обновления после фикса? (SHOULD; проверяется как наличие формулировки/процесса, не как обязательный блок). |
| AC-11 | R11 | Зафиксировано решение владельца/teamlead по OQ-2, OQ-3 и OQ-8 (путь containment, санитизация backlog-issue) в документе/записи run. Без него статус — активное раскрытие; AC — `not_met`/blocked. |
| AC-12 | R11/AC-11 | **Containment: все публичные поверхности и история, а не только HEAD.** Если репозиторий остаётся public, одновременно: (a) `git log --all -- <чувствительные пути>` пуст — детали отсутствуют во всей истории всех веток и тегов; (b) `git ls-tree -r` по каждой ветке/тегу не содержит чувствительных путей; (c) публичные issues, PR #1 (и его ветка), release-ассеты, README и docs не содержат деталей (проверка `git grep` по всем refs + API/release assets); (d) кэш/код-поиск GitHub и внешние копии обработаны по решению владельца (purge/подтверждение; `forks=0` на 2026-12-23 не является вечной гарантией); (e) `npm pack --dry-run` и опубликованный tarball не содержат чувствительных путей. Если репозиторий переведён в private: анонимный `GET /repos/jegius/dsh-orchestrator` → `"private": true`, а чистка обязательна до повторного public. Проверки только `git ls-files`/`npm pack` недостаточны. Текущее состояние (raw 200 для analysis и ADR; `c3774cf`/`555a878` в истории `main`) → AC-12 = `not_met`. Путь выбирает владелец (OQ-2/OQ-8). |
| AC-13 | R12 | **Безопасный минимум работает сразу.** На момент закрытия: `SECURITY.md` отдаётся HTTP 200 по публичному URL и README-секция `Security` присутствует (если репозиторий остаётся public; если временно private — файл есть в `main`, а после возврата public снова HTTP 200); PVR включён и подтверждён владельцем (UI-настройка/скриншот/запись в run) или владелец явно назначил альтернативный приватный канал; санитизированный tracking issue #N создан и открыт. Текущее состояние (SECURITY.md 404, issue нет, PVR не подтверждён) → AC-13 = `not_met`. |

## 12. Трассировка к критериям задачи

- **«Формулировка SECURITY.md/README-абзаца с явной границей disclosure (что говорим/что нет) и каналом приватного отчёта»** → §3 (таблица границы), §6.1/§6.2 (точные тексты), R1–R5, AC-1…AC-4, AC-7, AC-13.
- **«Формулировка согласована с risk R-4 ADR и не содержит рабочих деталей эксплойта»** → §1 п.2–3, §3 (запрет конкретного weakness class до фикса), R3/R4, AC-3/AC-4/AC-5; ссылка на issue только после санитизации (§6.3, OQ-3).
- **Дополнительно (app-level, active exposure):** R11/R12/OQ-2/OQ-8/OQ-9/RK1/RK8/RK11/AC-12/AC-13 — детали уже опубликованы на публичном репозитории; это блокирующий факт для критерия R-4, а не косметика.

## 13. Handoff

- **Немедленная эскалация (teamlead → владелец):** репозиторий `github.com/jegius/dsh-orchestrator` публичный с 2026-12-19; на `main` (555a878) публично доступны `docs/architecture/ADR-publish-readiness.md` (детали partial SSRF-hardening) и `docs/analysis/ANALYSIS-security-disclosure.md` (этот анализ); `SECURITY.md` → 404, PVR не подтверждён, hardening-issue нет. Это активное раскрытие; требуется решение владельца OQ-2/OQ-8 и фиксация OQ-9. Аналитик gh-операции и смену visibility не выполняет.
- **release-and-docs-root:** **не дожидаясь containment** скопировать §6.1, §6.2 в `SECURITY.md`/README; создать/использовать sanitized issue по §6.3; создать label `security` (сейчас его нет); подставить реальный номер; абсолютные ссылки; не публиковать placeholder; включить/зафиксировать PVR. Затем — участие в чистке по решению владельца. После AC-13 — проверить AC.
- **solution-architect / teamlead:** решить OQ-1…OQ-3, OQ-8/OQ-9; при необходимости скорректировать ADR §7 (путь SECURITY.md; санитизация backlog-issue); зафиксировать containment-решение; не допускать публикации новых деталей до закрытия; проверить AC-12/AC-13.
- **Владелец (`jegius`):** (1) включить private vulnerability reporting и подтвердить канал/мониторинг; (2) выбрать и выполнить containment: repo → private + чистка истории/refs + возврат public, либо чистка истории/пересоздание при public, либо явное принятие остаточного риска; (3) подтвердить supported versions, response/credit policy; (4) предоставить валидный gh-токен (сейчас invalid) для gh-операций. До решения считать детали раскрытыми.
- **QA:** проверить анонимно (web/curl, допустимо на testing-стадии) видимость и содержимое: `GET /repos/jegius/dsh-orchestrator` (private/visibility), raw `SECURITY.md`/ADR/analysis, `issues?state=all`; AC-1…AC-13; особенно grep (AC-3), AC-4 по смыслу (не по слову `complete`), историю/все refs/релизы/PR/кэш (AC-12), немедленный минимум (AC-13), issue и label (AC-5), npm-состав (AC-9). Проверка только `git ls-files`/`npm pack` для AC-12 недостаточна.
- **Не делать в этой задаче:** код, тесты, gh-операции, изменение ADR/README/SECURITY.md, смена visibility/чистка истории; всё перечисленное — handoff.

## 14. Правки по ревью (attempt 7)

Ревью предыдущей редакции выявило одно блокирующее замечание (несоответствие AC-4 рекомендованным текстам) и четыре мелочи. Внесено:

| Находка ревью | Правка | Проверка |
|---|---|---|
| AC-4 запрещал литерал `complete`, который был в §6.1/§6.2 | Тексты §6.1/§6.2 переписаны без `complete` («while this work is ongoing»); AC-4 теперь запрещает **заявления о завершённости/полной защите** (список шаблонов), а не слово `complete` | grep `-inE 'complete'` по §6.1–§6.3 → пусто (exit 1); позитивные «hardening/in progress» и «not a security boundary» присутствуют |
| Label `security` условный в §6.3, безусловный в AC-5 | §6.3: `security` **обязателен**, создаёт `release-and-docs-root`/владелец, если label отсутствует; `roadmap-P2` — опционально | согласованы §6.3, AC-5, handoff, §14-правка |
| Текст SECURITY.md запрещал и предписывал публичный issue | Основное правило сужено до «не включайте детали в публичный issue/PR/discussion»; fallback явно назван «запросом приватного канала, не отчётом» и не содержит деталей | R2, AC-2, SECURITY.md §6.1, §7 — согласованы |
| Сам анализ с деталями попадает в публикуемое `docs`/npm | Добавлен AC-12 (файл и иные docs с деталями отсутствуют в публичном дереве и npm-составе до visibility); OQ-2 получил жёсткий дефолт «исключить»; handoff возложен на `release-and-docs-root` | AC-12 добавлен в QA-handoff; проверка — `git ls-files` + `npm pack --dry-run` (QA/release) |
| Утверждение «0 совпадений» было неточным из-за внутренней ремарки | Область grep явно ограничена копируемыми блоками §6.1–§6.3; внутренние ремарки исключены | повторный grep по диапазону строк копируемых блоков → 0 (exit 1) |

## 15. Правки по ревью (attempt 9)

Ревью раунда после attempt 7 подтвердило выполнение продуктовой части (граница disclosure, EN-тексты, канал, issue, трассировка), но выявило блокирующую ошибку посылки: репозиторий уже публичный, а артефакт строился на «до public visibility». Внесено:

| Находка ревью | Правка | Evidence / проверка |
|---|---|---|
| Центральная посылка «репозиторий ещё не публичный; visibility проверить нельзя» ложна | §0 и §1 переписаны: репозиторий public с 2026-12-19, `main=555a878`, ADR и этот анализ уже public (raw 200), SECURITY.md 404; gh 401 не блокирует анонимную проверку visibility. Убраны формулировки «до public visibility» как будущее (R11, OQ-2/OQ-4/OQ-8, RK1/RK3/RK8/RK9, §7, A8, AC-11/AC-12, handoff) | Анонимные GET: `api.github.com/repos/jegius/dsh-orchestrator` → `private:false, visibility:public, created_at 2026-12-19...`; raw analysis/ADR → 200; raw SECURITY.md → 404; `main` sha 555a878 |
| Ремедиация «исключить до visibility» неприменима | R11 переписан как немедленный containment (private+чистка/возврат public; чистка истории при public/пересоздание; явное принятие риска); добавлен R12 — безопасный минимум (SECURITY.md/README/PVR/issue) публикуется сразу. OQ-2/OQ-8/OQ-9, §7, RK1/RK8/RK11, handoff и AC-11 обновлены | Текущее состояние: SECURITY.md 404, PVR не подтверждён, issue нет (только PR #1), label `security` нет — зафиксировано в §1 п.1/7/11/12/14 |
| AC-12 не видел историю/refs/релизы/кэш | AC-12 расширен: `git log --all -- <пути>`, `git ls-tree` по всем веткам/тегам, публичные issues/PR #1/релизы/README/docs, npm pack/published tarball, кэш/код-поиск/форки; отдельно условие private (`private:true`) и обязательная чистка до повторного public. Проверка только `git ls-files`/`npm pack` объявлена недостаточной | Текущее состояние истории: `git branch -r --contains c3774cf` → `origin/main`; `git log --all -- <analysis>` → c3774cf, 555a878. AC-12 = `not_met` |
| Нужен немедленный безопасный канал | Добавлен AC-13 (SECURITY.md HTTP 200, README Security, PVR/альтернативный канал подтверждён, sanitized issue создан/открыт; текущее состояние — 404/issue нет/PVR не подтверждён → not_met) | §1 п.1/12/14; AC-13 |
| Не эскалировано владельцу | Верхняя пометка «АКТИВНОЕ РАСКРЫТИЕ»; §2 F6; §13 первый пункт — немедленная эскалация teamlead → владелец; OQ-9 об остаточном риске; §1 п.7/11/14 | Аналитик не выполняет gh-операции и смену visibility; передано в handoff |
| Устаревшая строка о ветке/HEAD (c3774cf, «в рабочем дереве») | Обновлено: `HEAD = origin/main = 555a878` (attempt 7 закоммичен/запушен); эта ревизия — в рабочем дереве, коммит/пуш хоста; перечислены параллельные незакоммиченные правки | `git rev-parse HEAD origin/main` → оба 555a878; `git status --porcelain` (по этому файлу чисто до правки) |
| Формулировка «PVR/visibility проверить нельзя из-за gh 401» | Разделено: visibility/public-содержимое проверяются анонимно (подтверждено); PVR анонимно не подтверждается (редирект на логин) и остаётся открытым фактом OQ-4/AC-2/AC-13. Включённость не выдумана | Анонимный GET `/security/advisories/new` → login redirect; `gh auth status` → invalid token |

Приёмка после правок: все упоминания public visibility переведены в состояние «уже public»; R11/R12/OQ-2/OQ-8/OQ-9/RK/AC-12/AC-13/handoff согласованы; открытые факты (PVR включённость, номер issue, путь containment) честно помечены как нерешённые/вне роли.

## 16. Правки по ревью (attempt 11)

Блокирующее замечание ревью после attempt 7 (ложная посылка «репозиторий ещё не публичный; visibility проверить нельзя») закрыто в attempt 9 и **перепроверено в attempt 11**. Продуктовые критерии задачи при этом не менялись: граница disclosure (§3) и EN-тексты (§6.1–§6.3) не переписывались; AC-4 по-прежнему проверяет смысл заявлений о завершённости, а не литерал `complete`.

| Находка ревью | Состояние в attempt 11 |
|---|---|
| Центральная посылка о будущей публикации ложна | Исправлено: §0/§1 фиксируют public с 2026-12-19, активное раскрытие, отсутствие SECURITY.md; §3/§7/§8/§11/§13 переписаны под состоявшееся раскрытие. Повторная анонимная проверка attempt 11 подтверждает: `private:false`, `visibility:public`, main `555a878`, raw анализа/ADR → 200, raw SECURITY.md → 404 |
| Ремедиация «исключить до visibility» неприменима | R11 заменён на немедленный containment (private+чистка/возврат public; чистка истории при public/пересоздание; явное принятие риска), добавлен R12 (безопасный минимум сразу). OQ-2/OQ-8/OQ-9, RK1/RK8/RK11, handoff и AC-11 обновлены |
| AC-12 не видел историю/refs/релизы/кэш | AC-12 расширен до всех поверхностей: `git log --all -- <пути>`, все ветки/теги, issues/PR/релизы, npm и опубликованный tarball, кэш/поиск/форки; отдельное условие private и обязательная чистка до повторного public. Проверка только `git ls-files`/`npm pack` объявлена недостаточной |
| Нужен немедленный безопасный канал | AC-13: SECURITY.md HTTP 200, README Security, PVR/альтернативный канал подтверждён, sanitized issue создан/открыт; текущее состояние (404/issue нет/PVR не подтверждён) → not_met |
| Не эскалировано владельцу | Верхняя пометка «АКТИВНОЕ РАСКРЫТИЕ»; §2 F6; §13 — немедленная эскалация teamlead → владелец; OQ-9 об остаточном риске. gh-операции и смена visibility аналитиком не выполнялись |
| Устаревшая строка о ветке/HEAD | Обновлено: `HEAD = origin/main = 555a878` (на GitHub — attempt 7); правки attempt 9/11 в рабочем дереве, коммит/пуш хоста |

**Повторная проверка attempt 11 (read-only, 2026-12-23).**

- `GET https://api.github.com/repos/jegius/dsh-orchestrator` → `private:false`, `visibility:public`, `created_at 2026-12-19T20:38:16Z`, `pushed_at 2026-12-23T08:46:47Z`, `open_issues_count:1`, `forks_count:0`.
- `GET .../commits/main` → `555a87841143ba098caf05b8bc2af1b7856b4641`.
- `GET .../issues?state=all` → только открытый PR #1 (`orchestrator_health`); hardening-issue нет. `GET .../labels` → только GitHub defaults, label `security` отсутствует. `GET .../releases` → `v0.1.0` (опубликован 2026-12-19, 3 ассета).
- raw `docs/analysis/ANALYSIS-security-disclosure.md` → HTTP 200 (на GitHub — редакция attempt 7 с деталями); raw `docs/architecture/ADR-publish-readiness.md` → HTTP 200 (зафиксировано ранее в attempt 9); raw `SECURITY.md` → HTTP 404.
- Локально: `git rev-parse HEAD origin/main` → оба `555a878`; `git log --all -- <analysis> <ADR>` → `555a878`, `c3774cf`, `a72a97c`; `git branch -r --contains c3774cf` → `origin/main`; `git ls-tree -r --name-only HEAD .github` → только `workflows/ci.yml` и `workflows/release.yml`; `git ls-files | grep -i '^SECURITY\|^\.github/SECURITY'` → пусто.
- `gh auth status` по-прежнему invalid token; PVR анонимно не подтверждается (редирект на логин). Эти факты не мешают анонимной проверке public-состояния.

**Закрывающее evidence для AC-12/AC-13 в attempt 11 отсутствует:** нет ни ответа API `private:true`, ни истории без чувствительных путей, ни `SECURITY.md` 200, ни подтверждённого PVR, ни issue #N. Это действия владельца/teamlead и `release-and-docs-root`, вне роли аналитика. Поэтому AC-12 и AC-13 остаются `not_met`, а верхняя пометка «АКТИВНОЕ РАСКРЫТИЕ» сохраняется.

## 17. Правки и повторная проверка (attempt 13)

Ревью после attempt 11 подтвердило, что блокирующая находка (ложная посылка «репозиторий ещё не публичный») закрыта в артефакте: посылка исправлена, ремедиация переписана, AC-12 расширен на историю/refs/релизы/PR/кэш, эскалация владельцу зафиксирована. В attempt 13 продуктовые тексты (§3, §6.1–§6.3) не менялись; выполнена повторная анонимная проверка публичного состояния и повторный grep копируемых блоков.

**Повторная проверка attempt 13 (read-only, 2026-12-23, web_fetch без gh-токена).**

- `GET https://api.github.com/repos/jegius/dsh-orchestrator` → `private:false`, `visibility:public`, `created_at 2026-12-19T20:38:16Z`, `pushed_at 2026-12-23T08:46:47Z`, `open_issues_count:1`, `forks_count:0`, `default_branch:main`.
- `GET .../commits/main` → `555a87841143ba098caf05b8bc2af1b7856b4641`; локально `git rev-parse HEAD origin/main` → оба `555a878`.
- raw `docs/analysis/ANALYSIS-security-disclosure.md` → HTTP 200 (публично доступна редакция attempt 7 с деталями); raw `docs/architecture/ADR-publish-readiness.md` → HTTP 200; raw `SECURITY.md` → HTTP 404.
- `GET .../issues?state=all` → только открытый PR #1 (`orchestrator_health`); hardening-issue нет. `GET .../labels` → только GitHub defaults; label `security` отсутствует. `GET .../releases` → `v0.1.0` (3 ассета); branches → `main` + 12 веток `orchestrator/*`. `GET /security/advisories/new` → редирект на `github.com/login` (PVR анонимно не подтверждается).
- Локально: `git log --all -- docs/analysis/ANALYSIS-security-disclosure.md docs/architecture/ADR-publish-readiness.md` → `555a878`, `c3774cf`, `a72a97c`; `git branch -r --contains c3774cf...` → только `origin/main`; `git tag --contains c3774cf...` → пусто; `git ls-tree -r --name-only HEAD .github` → только `workflows/ci.yml`, `workflows/release.yml`; `git ls-files | grep -i '^SECURITY\|^\.github/SECURITY'` → пусто.
- Grep копируемых блоков §6.1–§6.3 (строки 135–249): AC-3 запретные термины → 0 совпадений; AC-4 шаблоны завершённости (включая `complete`) → 0 совпадений; позитивные `hardening` / `in progress` / `not a security boundary` присутствуют.

**Итог attempt 13:** блокирующая находка закрыта, новых находок не выявлено. Закрывающее evidence для AC-12/AC-13 по-прежнему отсутствует (репозиторий public, чувствительные пути в истории `main`, SECURITY.md 404, PVR не подтверждён, issue #N нет). AC-12/AC-13 остаются `not_met`; эскалация владельцу в §13 остаётся в силе.

## 18. Результат

- Создан и доработан этот анализ; код, тесты, README/SECURITY.md, issues и настройки репозитория не изменялись.
- Сформулированы: граница disclosure (§3), точный `SECURITY.md` (§6.1), README-абзац (§6.2), санитизированный issue (§6.3), требования R1–R12, NFR, edge cases, допущения, OQ-1…OQ-9, риски и AC-1…AC-13.
- Главные выводы: (1) **репозиторий уже публичный с 2026-12-19; ADR и этот анализ с деталями незакрытого SSRF hardening уже доступны на `main`, SECURITY.md отсутствует — это активное раскрытие, а не будущий риск** (F6, R11/R12, AC-12/AC-13); (2) канал — GitHub private vulnerability reporting; email не выдумывать; его включённость не подтверждена; (3) публично — только категорийное «SSRF hardening in progress» + sanitized issue, без деталей незакрытого класса; (4) README-ссылки должны быть абсолютными, т.к. SECURITY.md/`.github` не входят в npm `files`; (5) ADR §7 требует публичный backlog с названием незакрытого класса — это противоречит R-4/OQ-5 и требует решения; (6) gh 401 не мешает проверять публичную видимость анонимно, но блокирует создание issue/label/включение PVR — placeholder публиковать нельзя.
- Проверки (read-only, стадия analysis, без исполняемых оракулов; повторено в attempt 13 — см. §17): анонимные HTTPS-запросы через web_fetch — repo API (`private:false, visibility:public`), raw analysis/ADR (HTTP 200), raw SECURITY.md (HTTP 404), issues (`только PR #1`), branches (`main` + 12), releases (`v0.1.0`), labels (нет `security`), `/security/advisories/new` (login redirect); локально — `git rev-parse HEAD origin/main`, `git branch -r --contains`, `git log --all -- <пути>`, `git tag --contains`, `git ls-tree v0.1.0`, `git ls-tree HEAD .github`. `gh auth status` → invalid token. Проверка текста этого документа grep'ом — AC-3/AC-4; полная эмпирическая валидация продукта (AC на реальных файлах, npm pack, issue/PVR) — за QA/release.
