# Матрица готовности DSH Orchestrator

Обновлено: 2026-12-20 (после коммита `b411461`). Источники: `README.md`, `docs/DESIGN.md`, `docs/verification.md`, `docs/review/M0-REVIEW.md`.

**Легенда:** ✅ — готово и проверено; 🟡 — реализовано, но проверено частично / есть известные ограничения; ❌ — не реализовано или не проверялось.

## 1. Матрица по блокам

| Блок | Статус | Что готово | Что осталось / ограничения | Доказательства |
|---|---|---|---|---|
| **Ядро:** playbooks, DAG, review-gate, final gate, ревизии, recovery | ✅ | 10 playbook'ов; DAG; движок применяет вердикт; бюджеты ревизий; финальный гейт; ручное принятие с причиной; retry/replan/unblock; восстановление после рестарта | — (покрыто тестами и demo/HTTP) | `test/core.test.ts` (27), `test/host.test.ts` (9), verification §3.1–3.2 |
| **Роутинг Jev / эвристика** | ✅ | JEV-9B Core ML (`:8011`) live; heuristic fallback; bounded questions; confidence policy; `systemone`/`openai`/`auto` режимы | Kev/JevStyle/AutoJev/TypeSafe hosted не проверялись; нужен ли Kev — открытый вопрос | verification §3.4, §5 |
| **Demo-режим и demo-чат** | ✅ | Детерминированная симуляция; доска двигается; ревью находит дефекты; чат создаёт run; история | — | verification §3.5–3.9, §4 |
| **Live-исполнение (DshSubagentAdapter)** | 🟡 | Реальные субагенты, outputSchema, fallback primary→degraded, evidence, usage/loop guard, отмена по дедлайну; live `quick_answer`/`review_only`; **фикс наследования инструментов**: parent регистрируется, anchor получает пресет по умолчанию; **live bugfix `run-3a00488b`**: эксперт реально создал RED-тест и отчёт через `run_code`/`read` (21–37 вызовов, 78 шагов, 74 запроса) | Ревьюер не уложился в 180 с (Alfagen failover + deepseek) → фикс 360 с; **третий live-прогон после фикса ещё не выполнен**; live fullstack/coding/design/research не проверены; primary Alfagen (VPN) не проверен | verification §3.17–3.18, `test/live-parent` (2), run `b949b107`, run `3a00488b`, RED-тест `test/nested-orchestrator-run-repro.test.ts` |
| **Ревью задач и финальный гейт** | ✅ / 🟡 | Независимый ревьюер; evidence-требования; трассировка критериев; финальный гейт; аудит M1–M5; live-ревью quick_answer | Финальный гейт live в полном coding/bugfix-пайплайне не проверен; при revise/reject финальный гейт эскалирует человеку | test/core, verification §3.1–3.4, M0-REVIEW |
| **Токены/активность модели и loop guard** | 🟡 | Панель TaskDetail: вход/выход/рассуждения/кэш/всего/запросы/шаги/инструменты/модели/лимиты/итог run; live-обновление; loop guard (80 шагов / 160 инструментов / 8 одинаковых / 5 подряд / 80 одного); отмена активации; дедлайн реально dispose'ит subagent; частичный usage сохраняется | `reasoningTokens` только если провайдер отдал (DeepSeek flash не отдаёт → «—»); текст рассуждений не показывается; лимиты loop guard — константы, не в Settings; loop-предупреждение в UI не проверено E2E с реальным циклом; live coding с guard не проверен | `test/model-usage` (3), `test/loop-guard` (4), `test/child-observer` (3), `test/subagent-child` (4), verification §3.16, скриншоты `dsh-task-tokens*.png` |
| **Скилы: библиотека, импорт, Skill Scout** | 🟡 | 15 встроенных SKILL.md; библиотека; создание/редактирование; импорт по URL всегда в карантин; Skill Scout (GitHub SKILL.md + эвристика/LLM) live; версия/hash | Только GitHub; анонимные лимиты; других источников (SearXNG/docs) нет; авто-активации нет; SSRF/redirect hardening неполный | verification §3.11, README, `test/scout` (2) |
| **Анализ скила тимлидом (`skill_review`)** | 🟡 | Playbook; approve/revise/reject; вердикт/рекомендации; approve/delete в UI; TDD, preview E2E, HTTP | Live-завершение в temp не подтверждено (analyze >120 с); встроенные скилы не анализируются/не удаляются; Jev не выбирает автоматически | verification §3.11, addendum 7 |
| **Команда и роли** | 🟡 | 8 архетипов + свои участники; ручная форма; `role_design`; компетенции; модели/fallback из каталога DSH; редактирование; модель тимлида на run | Live `role_design` не завершён; **удаления пользовательских ролей в UI нет**; компетенции — метаданные, отдельного гейта нет; пресет без DSH-скилов/office | verification §3.12, addendum 8, `test/role-design*` (14) |
| **Модель тимлида на запуск / локальные модели** | ✅ / 🟡 | `overrides.leadModel`; селектор из каталога DSH; локальные провайдеры помечены; fallback; резолверы/HTTP/demo | Live с выбранной локальной моделью не проверялся; отдельного OpenAI-совместимого runner'а нет (только провайдеры DSH) | addendum 9, `test/lead-model` (4) |
| **Tool PR и community tools** | 🟡 | Playbook `tool_pr`; human gate; PR создаётся, не мержится; PR #1 OPEN; community-tools loader; owner retry | Live `tool_pr` не завершён; **GitVerse не опубликован** (placeholder-токен, 401); инструмент активируется только после merge+rebuild; PR требует env | addendum 9, README, verification §3.13 |
| **Чат с тимлидом** | 🟡 | Вкладка «Чат» по умолчанию; run на сообщение; прогресс/итог; «Открыть процесс»/«Итоговый артефакт»; доработка из чата; история; live/demo переключатель; disabled-кнопка + лоадер генерации | Live-чат отдельно не E2E-проверялся (использует тот же createRun); в Desktop после HMR клик не перепроверялся | verification §3.7–3.9, §3.15, addendum 11 |
| **Итоговый артефакт: просмотр/редактор/комментарии/доработки** | 🟡 | Просмотр с нумерацией строк; открытие в VS Code/IDEA; комментарии; revision-run с ревью и финальным гейтом | Реальная запись изменений в файлы репозитория (diff/commit) — **M1**; реальный запуск редактора только dryRun; revision-run создаёт новый текстовый артефакт | verification §3.6, README |
| **Интеграция в обычную DSH-сессию** | ✅ | Tools `orchestrator_run/status/cancel`; prompt-секция; preset; `cwd`/`leadProvider`/`leadModel`; **live-вызов из этой сессии проверен** (`run-b949b107`, `run-3a00488b`: parent=root, preset ptc, эксперты с инструментами); **технический guard вложенных запусков** (`delegationDepth > 0` → reject до createRun); RED-тест оркестратора → GREEN | Live fullstack/coding/design/research не проверены; пресет без DSH-скилов/office; полный перезапуск Desktop не проверялся | verification §3.14, §3.17–3.18, `test/session-integration` (4), `test/nested-orchestrator-run-repro` (4), `test/live-parent` (2) |
| **Публикация, релиз, установка, CI** | 🟡 | GitHub-репозиторий; release v0.1.0; tgz + SHA256SUMS + install-release.sh; CI/Release workflows зелёные; установка из исходников/релиза; `verify:release` | **npm не опубликован**; **GitVerse не опубликован**; Windows/Linux не проверялись; перезапуск Desktop/Electron shell не проверялся; авто-обновления/подписи нет | README, docs/INSTALL.md, verification §1–2, addendum 9 |
| **Инженерное качество** | ✅ / 🟡 | Strict TS; ESLint strict; 0 новых lint/arch; ratchet baselines; TDD; 101 тест; bench; verify (10 проверок); CI | Legacy-долг: **26 файлов >300 строк** и **694 lint-находки** в baseline; полная декомпозиция — M1 | `pnpm verify` PASS; verification §1, §3.10 |
| **Наблюдаемость и аудит** | 🟡 | События run/задач/ревью; доска; task detail с findings/evidence/историей/токенами; docs/verification/M0-REVIEW; usage по task/review/run | Нет cost/latency-метрик (first-pass rate, escaped defects, cost/run), бюджета стоимости run, reasoning-trace; события не ротируются | verification §3.16, M0-REVIEW |
| **Безопасность и hardening** | 🟡 | Owner-only routes; human gate для tool PR; карантин скилов; apiKeyEnv только выделенные env; проверка опасных паттернов tool PR; path checks; exact routes | SSRF/redirect-проверки URL-импорта неполные; вложенный run — только prompt; write-scope — advisory; нет multi-user/TLS/rate-limit; доверие к содержимому скилов; shell-верификация выполняется по конфигу | DESIGN §17, C.3, M0-REVIEW |
| **M1+: распределённые воркеры, worktree, SSE, LLM-план, онлайн-поиск, стоимость** | ❌ | — | Lease/remote workers; worktree; SSE; LLM-планировщик тимлида для playbook-плана (сейчас шаблон); источники скилов кроме GitHub; verification-команды в встроенных playbook'ах; метрики стоимости/качества; Electron-упаковка | DESIGN §18, C.3 |

## 2. Что проверено и чем

- **Автотесты:** 107/107 (`pnpm test`), 0 новых lint/arch, `pnpm verify` PASS, бандл 714.4 KB (бюджет 750 KB).
- **Preview E2E:** чат/артефакт (disabled → generating → ready → viewer), токены/активность (live → done), доска/команда/скилы/настройки.
- **Реальный DSH:** demo-run `run-b5491ed0`; live quick_answer/review_only; реплей реальных событий сессии (1174 usage events, суммы совпали); live quick_answer `6b33434e` (автор qwen → ревьюер fallback deepseek → revise; прерван HMR).
- **Публикация:** GitHub release v0.1.0, CI/Release зелёные; PR #1 OPEN (human gate).

## 3. Следующие итерации (приоритеты)

| Приоритет | Задача | Почему сейчас | Playbook |
|---|---|---|---|
| **P0** | **Технический guard вложенных `orchestrator_run`** из субагентов (`delegationDepth > 0`) + TDD/docs | Закрывает явный gap безопасности: сейчас запрет только в prompt; малый bounded diff | `bugfix` |
| **P0** | **Live-прогон coding/bugfix на реальной задаче** в репозитории + разбор результата (файлы, тесты, usage, ревью) | Главный непроверенный риск: live-пайплайны кроме quick_answer/review_only; заодно проверка loop guard/usage на реальных моделях | `bugfix`/`coding` |
| **P0** | **Loop guard в Settings** (лимиты из `review.loopGuard`) + предупреждение в UI | Сейчас константы; пользователь не может настроить защиту под задачу | `coding` |
| **P1** | SSRF/redirect hardening импорта скилов по URL | Известный долг безопасности; owner-only снижает риск, но не устраняет | `bugfix` |
| **P1** | Reasoning trace: показывать текст/фрагменты рассуждений или явно фиксировать «не отдаётся провайдером» | DeepSeek не отдаёт reasoningTokens; пользователь просил «прочитать, что происходит с моделью» | `design` → `coding` |
| **P1** | Live `skill_review` / `role_design` / `tool_pr`; удаление пользовательских ролей; verification-команды в playbook'ах | Довести заявленные сценарии до live-подтверждения | `bugfix`/`coding` |
| **P1** | Полный перезапуск Desktop с новым профилем; GitVerse/npm; артефакт → реальные файлы/diff/commit | Выход из стадии «плагин в текущем процессе» | инфраструктура |
| **P2** | Декомпозиция legacy (26 файлов / 694 находки), M1: remote workers, worktree, SSE, LLM-план, метрики стоимости | Технический долг и масштабирование | M1 |

## 4. Как продолжить с оркестратором

1. Выбрать задачу из §3 и сформулировать acceptance criteria + `cwd` репозитория.
2. Запустить `orchestrator_run` с явным playbook (`bugfix`/`coding`), `mode: live`; для скорости можно закрепить `leadProvider`/`leadModel`.
3. После завершения: проверить `git diff`, прогнать `pnpm verify`, просмотреть ревью/usage на доске; при needs_human — разобрать причину и повторить/доработать.
4. Зафиксировать результат в `docs/verification.md` и обновить эту матрицу.
