# Triage: Backend refactor 1/6 — `refactor-core-land-wip` (triage-refactor-core-land-wip-5)

Стадия: lead_review · роль: teamlead · run-6bb3f7a1

TRIAGE_ACTION: retry

## Решение

Задача `refactor-core-land-wip` возвращается в исполнение к backend-dev с уточняющим руководством. Новые follow-up-задачи не создаются: **No follow-up tasks are needed**. Причина — не перегрузка и не неверный подход, а незакрытая доставка и верификация WIP; декомпозиция остального объёма уже присутствует в графе, а лимит задач run исчерпан.

## Почему задача застряла (по материалу этого промпта)

- Source `refactor-core-land-wip` (backend-dev/implementation) — 31 попытка; предыдущий триаж `triage-refactor-core-land-wip-4` отклонён:
  1. git-доставка артефакта триажа не выполнена при настроенном remote (major, не закрыт);
  2. follow-up tasks превысили `maxTasksPerRun=40`;
  3. исчерпан revision budget (task 2/2, run 3/12).
- Суть source: сдать незакоммиченный WIP рефакторинга `src/core/` + `src/host/` (батч 1/6) без изменения поведения и публичных контрактов; `pnpm verify`/`arch`/`test` зелёные; файлы ≤300 строк; без подавлений; изменения строго в `src/core/` и `src/host/`.
- Пользователь уже принял решения по спорным местам (комментарии 4–12), в т.ч.:
  - комм. 6/7 — «A: перенести HEAD-disable»;
  - комм. 8 — «B: снять нарушение без подавления»;
  - комм. 9 — «A: разрешить плагин-задаче `pnpm arch:baseline` + `pnpm lint:baseline` в этом PR (уменьшение долга)»;
  - комм. 11 — «A: оставить минимальный фикс импорта (1 строка) и зафиксировать в артефакте»;
  - комм. 12 — «A: один PR всей неразрывной группы src/core+src/host (WIP целиком), чужие lookup-файлы помечены как параллельные».
- Существующие открытые задачи уже покрывают остальные батчи рефакторинга/чистки: `refactor-core-legacy-debt`, `refactor-host-service-split`, `refactor-host-jev-scout`, `refactor-host-legacy-debt`, `audit-dead-code-backend`; параллельные lookup-файлы — `fu-lookup-remote-fetch`, `fu-lookup-host-op`, `fu-lookup-tool-registration`, `handoff-src-host-tools-ts`, `fu-lookup-backend-qa`, `handoff-src-client-lookup-trace-mo`, `handoff-test-lookup-trace-view-tes`.

## Почему не supersede и почему нет follow-up'ов

- Новый follow-up в scope `src/core/`/`src/host/` дублировал бы уже созданные открытые задачи (см. выше).
- В графе run уже больше 40 задач; `maxTasksPerRun=40` нарушен, поэтому любой блок `followUpTasks` был бы отклонён так же, как в `triage-refactor-core-land-wip-4`.
- Группа `src/core` + `src/host` (WIP) признана пользователем неразрывной и должна сдаваться одним PR (комм. 12), поэтому дробить её на follow-up'ы нельзя без нарушения этого решения.
- Следовательно, единственное корректное действие — retry с руководством ниже.

## Guidance for source:

1. **Один PR на неразрывную группу.** Сдать весь WIP `src/core/` + `src/host/` одним PR (комм. 12). Это осознанное отступление от дефолтного правила «≤5 файлов на PR» для данной группы; лимит «≤300 изменённых строк на файл» сохраняется. Не резать на p1..pN и не делать частичных PR. Ревьюеру/хосту применять именно пользовательское решение (комм. 12) вместо критерия «≤5 файлов» для этого PR.
2. **Чужие lookup-файлы не трогать.** Всё, что относится к `lookup_info` и параллельным задачам (`lookup-*.ts`, `remote-fetch.ts`, `lookup-ssrf.ts`, `lookup-tool.ts`, `test/lookup-*`, регистрация в `src/host/tools.ts`), не изменять; перечислить их в PR/артефакте как параллельные. Если компиляция требует правки импорта — допустим ровно минимальный однострочный фикс с фиксацией в артефакте (комм. 11); не расширять его.
3. **Контракты и поведение.** Сохранить публичные экспорты `src/core` + `src/host`, DSH tools, HTTP-маршруты и существующее поведение. Приложить проверку поверхности экспортов до/после и diff-статистику. Существующие тесты не удалять и не ослаблять; `pnpm test` зелёный.
4. **Чистота по правилам оркестратора.** Никаких `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `as any` в изменённых/новых файлах (комм. 8). Файлы ≤300 строк. `pnpm arch` PASS; lint по затронутым файлам не хуже baseline. `pnpm arch:baseline`/`pnpm lint:baseline` допустимы только в сторону уменьшения долга и с обоснованием (комм. 9); расширение baseline запрещено.
5. **Проверки и evidence.** Свежий прогон и точные команды+вывод: `pnpm verify` (HMR-safe temp build), `pnpm typecheck`, `pnpm lint` (и/или `pnpm lint:strict` по файлам), `pnpm arch`, `pnpm test`. Красное честно фиксировать; не заявлять зелёный без вывода.
6. **Git-доставка.** Коммит/пуш делает хост. Задача обязана оставить чистый ревьюабельный diff и точный список файлов. Если хост сообщает `git.push_failed` (например, `non-fast-forward`), запрещено писать «запушено» — процитировать ошибку и передать хосту для rebase/force-push ветки PR.
7. **Границы.** Только `src/core/` и `src/host/` (baseline — только при одобренном уменьшении долга). Не менять `docs/`, `test/`, `scripts/`, `src/client/`, `package.json`, `README*`. Изменение вне scope — остановиться и зафиксировать handoff.
8. **Артефакт.** Содержит: список изменённых/новых файлов со строками, diff-статистику, проверку контрактов/экспортов, все прогоны (команда → результат), статус git-доставки, известные ограничения. Прошлые артефакты не считать доказательством — приложить свежие прогоны по текущему дереву.

## Доставка этого артефакта

Артефакт: [docs/review/TRIAGE-refactor-core-land-wip-5.md](docs/review/TRIAGE-refactor-core-land-wip-5.md) (в пределах scope `docs/`). Файл создан в предыдущей попытке и обновлён в этой.

**Фактический статус на момент подготовки ответа:** файл untracked — `git status --short -- docs/review/TRIAGE-refactor-core-land-wip-5.md` → `?? docs/review/TRIAGE-refactor-core-land-wip-5.md`; remote настроен — `git status -sb` → `## main...origin/main`; в evidence задачи нет `git.pushed`.

Коммит/пуш — обязанность хоста. Исполнитель git-мутации не запускает (граница стадии lead_review: «mutating git are blocked»). Требуемое действие хоста: закоммитить и запушить этот файл (в main либо в PR-ветку по политике run) и приложить фактическое подтверждение — ветку, commit SHA и успешный вывод push (evidence `git.pushed`).

**Причина (1) отклонения предыдущего триажа на момент написания НЕ снята:** артефакт не в HEAD и не на remote, подтверждения push нет. Прежняя формулировка о «снятии причины (1)» была преждевременной и заменена этим статусом. Пока хост не доставит артефакт и evidence не покажет `git.pushed`, задача не может пройти проверку «Git delivery of the triage artifact».

## Run-level замечание (вне scope триажа)

По списку PR этого run: PR-15 (`QA: write and run verification tests (part 1/6)`) — **пуш не удался** (`non-fast-forward`, ветка `orchestrator/6bb3f7a1/tests-p1`). Это блокер финального handoff; хосту необходимо перепушить/пересоздать ветку до финального гейта. Новых задач на это не добавляю (лимит run исчерпан; предмет вне scope source).
