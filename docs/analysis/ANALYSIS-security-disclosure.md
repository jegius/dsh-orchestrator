# Системный анализ: SECURITY.md, публичная формулировка и disclosure-политика для незакрытого SSRF-hardening

> **ВНУТРЕННИЙ ДОКУМЕНТ.** Файл содержит описание незакрытого security-гэпа и границы раскрытия. Его нельзя оставлять в публичном дереве репозитория / npm-пакете после перевода репозитория в public: он сам нарушает политику «не раскрывать детали». До public visibility он должен быть исключён из публикуемого состава либо перенесён в приватный трекер (см. OQ-2). Это не отменяет его роли как артефакта run.

- Run: `run-6bb3f7a1`
- Задача: `fu-analys-systema-security-md-disc` (analysis, attempt 7; ревизия после ревью attempt 6)
- Роль: system-analyst; стадия только анализ, код/тесты/gh-операции не выполнялись.
- Ветка/HEAD: `main`, `c3774cf` (ред. attempt 4 в HEAD); правки этой ревизии — в рабочем дереве, коммит/пуш выполняет хост. В рабочем дереве присутствуют незакоммиченные правки параллельных задач (`LICENSE`, `package.json`, `.gitignore`, `src/**`, `tsconfig*.json`, очистка `spikes/`). Они не являются предметом этого анализа.
- Каноническая копия: этот файл.

## 0. Интент и границы

**Зачем:** архитектура вводит фичу получения внешней информации (`lookup_info`) с partial SSRF-гардами (ADR-publish-readiness §4.3). Часть hardening осознанно не закрыта (риск R-4 ADR; бэклог P2). Плагин публичный (MIT), поэтому он не может молчать о security-политике, но и не должен раскрывать сведения, облегчающие эксплуатацию частичных гардов.

**Что нужно от анализа:** выверенная формулировка для `SECURITY.md` и README-раздела Security, явная граница disclosure (что говорим / что не говорим), канал приватного отчёта, ссылка на открытый hardening-issue, тестируемые критерии для release-задачи и QA.

**Вне рамок:** код, тесты, архитектура, настройка репозитория, создание issues/включение GitHub-настроек, публикация. Это handoff владельцам задач.

## 1. Проверенные факты (read-only)

| # | Факт | Источник |
|---|---|---|
| 1 | `SECURITY.md` отсутствует; `.github/` содержит только `workflows/` | `ls`, glob |
| 2 | ADR фиксирует R-4: без DNS-pinning литеральная проверка хоста до connect оставляет незакрытый класс атаки; mitigations — guards 1–5, ограничения таймаута/размера; бэклог P2 | `docs/architecture/ADR-publish-readiness.md:121,239` |
| 3 | ADR §7 требует `SECURITY.md`: «disclosed hardening-гэп DNS-pinning упоминать **нельзя** до закрытия — формулировка “SSRF hardening in progress”» | `docs/architecture/ADR-publish-readiness.md:217`; OQ-5 `:270` |
| 4 | ADR §7 одновременно требует в публичных ROADMAP/бэклоге ишью «DNS-pinning in guardedFetch» и узел ROADMAP с DNS-pinning | `docs/architecture/ADR-publish-readiness.md:215-217,263` |
| 5 | План run (§4.4) и задача `release-and-docs-root` пишут `SECURITY.md` в **корень** (write scope: `README.md`, `ROADMAP.md`, `SECURITY.md`, …, `.github/`), в отличие от `.github/SECURITY.md` из ADR §7 | `docs/plans/PLAN-publish-readiness.md:217,309` |
| 6 | `package.json.files` включает `README.md`, `docs`, `LICENSE`, `CONTRIBUTING.md`, но **не** включает `.github/` и корневой `SECURITY.md`. README попадает в npm-тарбол | `package.json` (files) |
| 7 | GitHub-доступ недоступен: `gh auth status` → invalid token; `gh repo view` → HTTP 401. Ни visibility, ни наличие/отсутствие issues, ни включённость private vulnerability reporting проверить нельзя | `gh auth status`, `gh repo view` |
| 8 | Текущий README (RU, 398 строк) уже содержит конкретную формулировку о неполном SSRF/redirect-hardening импорта; `docs/STATUS.md:19,33,53`, `docs/DESIGN.md:753,1290,1292`, `docs/review/M0-REVIEW.md:76,299` также упоминают незакрытые SSRF-пробелы | grep, чтение |
| 9 | `docs/architecture/ADR-publish-readiness.md` содержит развёрнутое описание partial-hardening (в т.ч. §4.3); `docs/plans/`, `docs/analysis/` и `docs/verification.md` — тоже в публикуемом дереве (`files: docs`) | grep, `package.json.files` |
| 10 | Лицензия в рабочем дереве уже MIT (`license: MIT`, `private: false`), но в HEAD — `UNLICENSED`/`private: true`; это параллельная задача, не влияет на текст | `git show HEAD:package.json`, `jq` |

**Ключевое противоречие (app-level):** репозиторий задуман публичным, а `docs` входит в npm-пакет. Значит, если ничего не делать, детали незакрытого hardening (ADR §4.3, §7, §10; STATUS; DESIGN; M0-REVIEW; README-ограничения; план и этот анализ) станут публичными одновременно с `SECURITY.md`. Это несовместимо с R-4/OQ-5 и с критерием «не раскрывать детали, помогающие эксплуатировать partial SSRF-гарды». Формулировка `SECURITY.md` сама по себе проблему не решает; нужно решение владельца о составе публикуемых внутренних документов.

## 2. Акторы и сценарии

| Актор | Цель |
|---|---|
| Security-репортёр (исследователь/пользователь) | Понять, как приватно сообщить об уязвимости, и не раскрыть её публично |
| Владелец/мейнтейнер (`jegius`) | Получать приватные репорты, координировать исправление и раскрытие |
| Читатель/оператор плагина | Оценить security-постуру перед установкой: плагин не заявляет о полной защите и не пугает нераскрытыми деталями |
| Автор release/docs (`release-and-docs-root`) | Перенести готовый текст, создать санитизированный issue, подставить реальный номер, проверить ссылки |
| GitHub | Хостит private vulnerability reporting и tracking issue; требует включённой настройки |

### Потоки

**F1. Приватный отчёт (основной).**
Триггер: пользователь нашёл suspected vulnerability → README `Security` / SECURITY.md → GitHub Security → «Report a vulnerability» → приватный advisory → владелец получает.
Состояния: канал доступен; канал недоступен (нет прав/кнопки) → минимальный публичный issue без деталей; репорт без деталей (недостаточно) — владелец запрашивает; репорт содержит секреты/PII — не пересылать их; успех — репорт acknowledged, исследование и coordinated disclosure.
Ошибки: пользователь открыл публичный issue с PoC — политика должна явно запрещать и не провоцировать; приватный канал не включён — ссылка ведёт в никуда (блокер публикации).

**F2. Оценка постуры (основной).**
README → Security → SECURITY.md → «SSRF hardening in progress» + ссылка на sanitized tracking issue. Успех: читатель понимает, что защита неполная по категории, но не получает рецепта обхода.

**F3. Публикация/поддержка (вспомогательный).**
release-задача создаёт SECURITY.md и README-секцию, создаёт/находит sanitized issue, подставляет номер, проверяет ссылки. После закрытия hardening: статус меняется, issue закрывается, публикуется advisory.

**F4. Чтение README из npm.**
README внутри пакета должен иметь работающую ссылку на SECURITY.md и issue (абсолютные URL), т.к. `.github/` и корневой `SECURITY.md` не входят в `files`.

**F5. Независимый security-контекст.**
Существующие docs (ADR/DESIGN/STATUS/M0-REVIEW) и tracking issue не должны противоречить новой границе; иначе единая политика недостоверна.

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
| Уже существующие публичные формулировки конкретных пробелов (README:362, STATUS и др.) | Требует решения | По умолчанию заменить на категорийную формулировку + ссылку на SECURITY.md; см. OQ-2 |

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
| R11 | MUST (гейт публикации) | До public visibility владелец/teamlead фиксирует решение о судьбе уже существующих документов с деталями (ADR §4.3/§7/§10, STATUS, DESIGN, M0-REVIEW, README-ограничения, план, этот анализ): санитизировать, исключить из публичного состава или явно принять риск. Без этого требование R-4/OQ-5 не считается согласованным. |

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

## 6. Точные формулировки (EN, готовы к копированию)

> Обозначение `<ISSUE>` — номер открытого sanitized issue, созданного в задаче `release-and-docs-root`. В публикуемом файле placeholder запрещён; без реального номера ссылку не публиковать (см. AC-5). Все URL — абсолютные (NFR8/R8).
>
> **Область grep-проверки.** Запретные термины (AC-3) и заявления о завершённости (AC-4) проверяются по трём **копируемым** блокам этого документа: §6.1 (fenced `markdown`), §6.2 (fenced `markdown`) и §6.3 (Title, Labels и fenced Body). Внутренние ремарки этого анализа (в т.ч. слово `DNS-pinning` в запрете под §6.3) в публикуемые блоки не входят и при проверке исключаются; иначе проверка ложно ловит сам анализ. После правки AC-4/текстов (attempt 7) по этим блокам: 0 совпадений по AC-3 и 0 заявлений о завершённости; токен `SSRF` в категорийной фразе разрешён. Проверка выполнена read-only командой `sed -n '123,237p' docs/analysis/ANALYSIS-security-disclosure.md | grep -inE '<список AC-3>'` — пусто (exit 1); аналогично по шаблонам AC-4 — пусто (exit 1).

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

**Labels:** `security` — **обязателен** (если label отсутствует, его создаёт `release-and-docs-root`/владелец до/при создании issue; при `gh` 401 это часть документированного блокера); `roadmap-P2` — опционально, только если label существует.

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
| Private vulnerability reporting выключен | Ссылка/кнопка недоступна; публиковать SECURITY.md с мёртвым каналом нельзя. Включить (owner/gh) или явно указать заблокированность; до этого public visibility — gate. |
| `gh` 401 / нет номера issue | Не публиковать `<ISSUE>`, не выдумывать номер, не заменять ссылку на несуществующий issue. SECURITY.md может быть создан без ссылки, но приёмка R4 остаётся невыполненной (блокер уровня run). |
| Репозиторий ещё private | Ссылки на PVR/issue не проверяются анонимно; до public visibility проверяет owner/gh с валидным токеном. |
| Пользователь не может воспользоваться PVR | Минимальный публичный issue — только запрос приватного канала, без деталей; после ответа — приватный канал. Это согласуется с основным правилом: детали suspected vulnerability не публикуются. |
| В отчёте секреты/PII | Политика запрещает их присылать; при получении — не копировать в public issue/комментарии. |
| Дубли/несколько репортов | Координировать в одном приватном advisory; не раскрывать до фикса. |
| Анонимность/credit | Кредит по умолчанию, анонимность по запросу. |
| Уязвимость в DSH/зависимости | Направить upstream, не открывать здесь публичный issue с деталями. |
| Hardening завершён после публикации | Обновить SECURITY.md/README (убрать «in progress»), закрыть issue, опубликовать advisory; ссылка на issue остаётся исторической. |
| Issue/PR с деталями уже существует | До public visibility удалить/отредактировать/сделать приватным; проверить все публичные поверхности. |
| Старые docs противоречат policy | Решение владельца до public visibility (R11/OQ-2); по умолчанию — санитизировать/исключить. |
| Ссылка в README на npm | Абсолютный URL; проверить отрендеренный README в npm-пакете (`.github`/корневой SECURITY.md не в `files`). |

## 8. Допущения

- A1. Канал — GitHub private vulnerability reporting; владелец согласен и включит его. Если нет — нужен реальный приватный канал от владельца; email не выдумывается.
- A2. Репозиторий: `github.com/jegius/dsh-orchestrator`, ветка по умолчанию `main` (сверено с remote/логом). Если ветка/владелец изменится — URL обновляются.
- A3. SECURITY.md размещается в корне (план run); ADR-вариант `.github/SECURITY.md` не создаётся дублем.
- A4. Security-фиксы — только для последнего релиза, без backport (pre-1.0). Требует подтверждения владельца.
- A5. Ответы — best-effort, без SLA; coordinated disclosure; credit по умолчанию, анонимность по запросу. Требует подтверждения владельца.
- A6. Отдельного security-email/PGP нет; канал только GitHub. Не изобретать.
- A7. Номер issue станет известен только после создания; до этого placeholder не публикуется.
- A8. Детали незакрытого hardening уже присутствуют в публикуемых docs; без решения владельца (R11) публичная политика не может считаться согласованной с R-4.
- A9. `lookup_info` — целевая фича run; текст использует родовое «outbound URL fetching», поэтому остаётся верным и до/после её реализации.
- A10. MIT-лицензия не требует упоминания security-политики; конфликтов нет.

## 9. Открытые вопросы и решения

| ID | Вопрос | Дефолт, если не решено |
|---|---|---|
| OQ-1 | Где канонический `SECURITY.md`: корень (план) или `.github/` (ADR §7)? | Корень; один файл; README-ссылка абсолютная. Архитектор/teamlead фиксируют отклонение от ADR. |
| OQ-2 | Что делать с существующими публичными docs, раскрывающими partial-hardening (ADR-publish-readiness §4.3/§7/§10, DESIGN, STATUS, M0-REVIEW, README-ограничения, план, этот анализ)? | **Дефолт жёсткий:** до public visibility внутренние docs с деталями (в первую очередь этот файл) исключаются из публичного дерева и npm-тарбола; санитизация — альтернатива только по явному решению владельца. Пока файл лежит в `docs/` и `docs` входит в `files`, критерий AC-12 не выполнен и visibility не переключается. Риск явно принять нельзя без владельца. |
| OQ-3 | Может ли публичный backlog-issue называть конкретный незакрытый класс (ADR §7 «DNS-pinning in guardedFetch»)? | Нет. Создаётся санитизированный umbrella-issue (§6.3); детали — в приватном advisory. Требуется согласие архитектора/teamlead на корректировку ADR §7. |
| OQ-4 | Кто включит GitHub private vulnerability reporting и будет его мониторить? | Владелец `jegius`; включить до public visibility; мониторинг — на владельце. |
| OQ-5 | Подтверждение response/credit политики (нет SLA, coordinated, credit/анонимность)? | Как в §6.1; владелец подтверждает или корректирует. |
| OQ-6 | Supported versions: только последний релиз? | Да, latest only, без backport; владелец подтверждает. |
| OQ-7 | Нужен ли отдельный security-email/PGP? | Нет; не изобретать. Если владелец даст — добавить как альтернативный канал. |
| OQ-8 | Кто и когда меняет visibility на public? | Только после OQ-2/OQ-3/OQ-4 и зелёной проверки ссылок; текущий `gh` 401 — документированный блокер. |

## 10. Риски

| ID | Риск | Влияние | Митигация |
|---|---|---|---|
| RK1 | ADR/DESIGN/STATUS/M0-REVIEW/план уже описывают незакрытый hardening, а repo станет public и `docs` входит в npm | Высокое: политика «не раскрывать» нарушена самим деревом; возможное использование partial-гардов | R11/OQ-2: решение владельца до public; санитизация/исключение; include этот файл в решение |
| RK2 | Публичный issue по ADR («DNS-pinning…») раскрывает незакрытый класс | Высокое | OQ-3: санитизированный umbrella-issue; детали — приватно; согласовать изменение ADR §7 |
| RK3 | Ссылка на PVR/issue мертва: настройка выключена, issue не создан, gh 401 | Высокое: SECURITY.md не выполняет функцию канала | AC-2/AC-5; не публиковать placeholder; gate public visibility; owner включает PVR |
| RK4 | README в npm со ссылкой на отсутствующий `.github/SECURITY.md` | Среднее: мёртвая ссылка для пользователей npm | Абсолютные URL; AC-6/AC-9 |
| RK5 | Недораскрытие («молчание») или, наоборот, overclaim («SSRF-safe») | Среднее: недоверие/ложное чувство защищённости | Обязательные формулировки §6.1/§6.2; AC-4; review |
| RK6 | В публичный issue/комментарий попадают детали репорта/PII | Среднее/высокое | Явные запреты в SECURITY.md и issue; не цитировать; удалять |
| RK7 | Обещания SLA/email без согласования владельца | Среднее: юридические/репутационные ожидания | R7; OQ-4/OQ-5/OQ-7; не выдумывать |
| RK8 | Этот анализ сам содержит security-sensitive сведения и будет опубликован | Высокое | Пометка вверху; OQ-2; исключить из public/npm до закрытия |
| RK9 | Старые формулировки README (line 362) остаются после переписывания README | Среднее | R11; pre-public grep; единый источник — SECURITY.md |
| RK10 | Issue закроют до релиза фикса | Низкое/среднее | AC-5/§7; закрывать только после hardened-релиза |

## 11. Приёмочные критерии (проверяемые)

| ID | Трасса | Критерий |
|---|---|---|
| AC-1 | R1 | `SECURITY.md` существует в одном каноническом месте; текст на английском; README содержит раздел `Security` со ссылкой. Дубля в двух местах нет. |
| AC-2 | R2 | В SECURITY.md есть URL GitHub private vulnerability reporting и явное правило не публиковать детали suspected vulnerability в issue/PR/discussion; fallback описан как минимальный публичный запрос приватного канала без деталей (не как отчёт) и не противоречит основному запрету. Документально подтверждено, что Private vulnerability reporting включён (GitHub Security UI/настройка), либо явно зафиксирован блокер. |
| AC-3 | R3 | Case-insensitive grep по SECURITY.md, README-секции `Security` и body issue не находит запрещённых деталей: **DNS, rebind, pinning, TOCTOU, denylist/deny-list, 169.254, metadata.google, localhost, loopback, redirect, private_target_blocked, scheme_not_allowed, userinfo_blocked, port_blocked, guardedFetch, `/api/`, `src/host/`**. При этом слово `SSRF` в категорийной фразе допустимо. |
| AC-4 | R3/R5 | Позитивно: в §6.1 и §6.2 присутствуют «hardening» + «in progress» (или эквивалент «actively hardening») и «not a security boundary». Негативно: нет **заявлений о завершённости/полной защите** — `hardening is complete`, `fully protected`, `SSRF-safe`, `protected against SSRF`, `security boundary complete`, `complete protection`, обещаний защиты или сроков. Отдельный литерал `complete` запретом **не** является: текст сконструирован без него («while this work is ongoing»), поэтому literal grep `-inE 'complete'` по §6.1–§6.3 даёт 0, а критерий проверяет смысл (список выше), а не слово. Токен `finished` в формулировке не используется. |
| AC-5 | R4 | Issue #N существует, публичен и открыт (`gh issue view N --json state,title,body,labels`), его title/body проходят AC-3, label `security` присутствует (создаётся `release-and-docs-root`/владельцем, если отсутствует); SECURITY.md и README ссылаются на один и тот же N. Placeholder `<ISSUE>` в публикуемых файлах отсутствует. Если gh 401 не позволил — критерий `not_met/blocked`, не «выполнено». |
| AC-6 | R5/R8 | README-ссылка на SECURITY.md абсолютная (github.com/jegius/dsh-orchestrator/blob/main/SECURITY.md) и резолвится; ссылка на issue абсолютная и резолвится. Относительных ссылок на `.github/SECURITY.md`/`SECURITY.md` в npm-README нет. |
| AC-7 | R6 | SECURITY.md содержит supported versions, in/out scope, что включить в отчёт, требование редакции секретов/PII. |
| AC-8 | R7/R9 | Присутствуют best-effort/no SLA, coordinated disclosure, credit/анонимность; нет выдуманного email/SLA; есть прямой запрет присылать секреты/PII. |
| AC-9 | R8 | `npm pack --dry-run` / просмотр состава: README в пакете содержит рабочие абсолютные Security-ссылки; `.github/` и корневой SECURITY.md не обязаны входить в пакет; `files` не изменён. |
| AC-10 | R10 | Текст содержит план обновления после фикса? (SHOULD; проверяется как наличие формулировки/процесса, не как обязательный блок). |
| AC-11 | R11 | Зафиксировано решение владельца/teamlead по OQ-2 и OQ-3 (документ/запись в run): судьба существующих docs с деталями и санитизация backlog-issue. Без решения public visibility не считается готовой; AC — `not_met`/blocked. |
| AC-12 | R11/AC-11 | **До public visibility** этот файл (`docs/analysis/ANALYSIS-security-disclosure.md`) и иные docs с деталями незакрытого hardening (список — R11/§1) отсутствуют в публичном git-дереве и в составе npm-тарбола. Проверка: `git ls-files` в публичной ветке + `npm pack --dry-run` не содержат этих путей. Пока файл остаётся в `docs/` (а `docs` входит в `files`), AC-12 = `not_met`; способ (перенос в приватный трекер/удаление из публичного дерева/иное) выбирает владелец, но результат обязателен и проверяется до переключения visibility. |

## 12. Трассировка к критериям задачи

- **«Формулировка SECURITY.md/README-абзаца с явной границей disclosure (что говорим/что нет) и каналом приватного отчёта»** → §3 (таблица границы), §6.1/§6.2 (точные тексты), R1–R5, AC-1…AC-4, AC-7.
- **«Формулировка согласована с risk R-4 ADR и не содержит рабочих деталей эксплойта»** → §1 п.2–3, §3 (запрет конкретного weakness class до фикса), R3/R4, AC-3/AC-4/AC-5; ссылка на issue только после санитизации (§6.3, OQ-3).
- **Дополнительно (app-level):** R11/OQ-2/RK1 — существующие публикуемые docs и этот анализ сами нарушают границу, если публикуются без решения; это блокирующий риск для критерия R-4, а не косметика.

## 13. Handoff

- **release-and-docs-root:** скопировать §6.1, §6.2 в `SECURITY.md`/README; создать/использовать sanitized issue по §6.3; создать label `security`, если его нет; подставить реальный номер; абсолютные ссылки; не публиковать placeholder; включить/зафиксировать PVR; **до public visibility исключить этот файл (AC-12) и согласованные OQ-2 docs из публичного дерева/npm-состава**; после этого передать на проверку AC.
- **solution-architect / teamlead:** решить OQ-1…OQ-3; при необходимости скорректировать ADR §7 (путь SECURITY.md, санитизация backlog-issue); зафиксировать R11-решение и проверить AC-12 до public visibility.
- **Владелец:** включить private vulnerability reporting; подтвердить канал, supported versions, response/credit policy; предоставить валидный gh-токен (сейчас 401); принять решение по OQ-2 (по умолчанию — исключение внутренних docs).
- **QA:** проверить AC-1…AC-12; особенно grep (AC-3), AC-4 по смыслу (не по слову `complete`), реальное существование/открытость issue и label `security` (AC-5), разрешение абсолютных ссылок (AC-6), npm-состав (AC-9), отсутствие внутренних docs в публичном дереве/npm (AC-12). До public visibility дополнительно проверить, что запрещённые детали не попали в публичные поверхности.
- **Не делать в этой задаче:** код, тесты, gh-операции, изменение ADR/README/SECURITY.md; всё перечисленное — handoff.

## 14. Правки по ревью (attempt 7)

Ревью предыдущей редакции выявило одно блокирующее замечание (несоответствие AC-4 рекомендованным текстам) и четыре мелочи; продуктовый анализ по двум критериям задачи был признан выполненным. Внесено:

| Находка ревью | Правка | Проверка |
|---|---|---|
| AC-4 запрещал литерал `complete`, который был в §6.1/§6.2 | Тексты §6.1/§6.2 переписаны без `complete` («while this work is ongoing»); AC-4 теперь запрещает **заявления о завершённости/полной защите** (список шаблонов), а не слово `complete` | grep `-inE 'complete'` по §6.1–§6.3 → пусто (exit 1); позитивные «hardening/in progress» и «not a security boundary» присутствуют |
| Label `security` условный в §6.3, безусловный в AC-5 | §6.3: `security` **обязателен**, создаёт `release-and-docs-root`/владелец, если label отсутствует; `roadmap-P2` — опционально | согласованы §6.3, AC-5, handoff, §14-правка |
| Текст SECURITY.md запрещал и предписывал публичный issue | Основное правило сужено до «не включайте детали в публичный issue/PR/discussion»; fallback явно назван «запросом приватного канала, не отчётом» и не содержит деталей | R2, AC-2, SECURITY.md §6.1, §7 — согласованы |
| Сам анализ с деталями попадает в публикуемое `docs`/npm | Добавлен AC-12 (файл и иные docs с деталями отсутствуют в публичном дереве и npm-составе до visibility); OQ-2 получил жёсткий дефолт «исключить»; handoff возложен на `release-and-docs-root` | AC-12 добавлен в QA-handoff; проверка — `git ls-files` + `npm pack --dry-run` (QA/release) |
| Утверждение «0 совпадений» было неточным из-за внутренней ремарки | Область grep явно ограничена копируемыми блоками §6.1–§6.3; внутренние ремарки исключены | повторный grep по диапазону строк копируемых блоков → 0 (exit 1) |

Приёмка после правок: AC-4 внутренне согласован с текстами; новых противоречий между R/AC/текстами не выявлено.

## 15. Результат

- Создан этот анализ; код, тесты, README/SECURITY.md, issues и настройки репозитория не изменялись.
- Сформулированы: граница disclosure (§3), точный `SECURITY.md` (§6.1), README-абзац (§6.2), санитизированный issue (§6.3), требования R1–R11, NFR, edge cases, допущения, OQ-1…OQ-8, риски и AC-1…AC-12.
- Главные выводы: (1) канал — GitHub private vulnerability reporting; email не выдумывать; (2) публично — только категорийное «SSRF hardening in progress» + sanitized issue, без деталей незакрытого класса; (3) README-ссылки должны быть абсолютными, т.к. SECURITY.md/`.github` не входят в npm `files`; (4) ADR §7 требует публичный backlog с названием незакрытого класса — это противоречит R-4/OQ-5 и требует решения; (5) существующие docs и этот анализ раскрывают детали при public visibility — блокирующий риск R11/OQ-2; (6) gh 401 не позволяет создать issue/включить PVR — это честный блокер, placeholder публиковать нельзя.
- Код, тесты, сборка и gh-операции не запускались (стадия analysis). Выполнена только read-only проверка текста этого документа grep'ом (AC-3/AC-4, exit 1 = пусто); эмпирическая валидация продукта (AC на реальных файлах, gh, npm pack) — за QA/release.
