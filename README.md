# DSH Orchestrator

> Плагин-оркестратор для DeepSeek Harness: динамические пайплайны, эксперты-субагенты, обязательный независимый ревьюер, Jev-роутинг, библиотека скилов и живая canvas-доска.

**Статус: M0 — scaffold + проверенный demo- и live-контур (quick_answer / review_only).** Плагин собирается, установлен в текущий `desktop`-профиль DSH и подхвачен HMR; открывается в реальном Web GUI, проводит demo-run через цикл «задача → ревью → доработка → pass → финальный гейт». Live-режим проверен реальными DSH-субагентами: `review_only` (reviewer → teamlead, `deepseek-account/deepseek-flash`) и `quick_answer` (system-analyst на `qwen-tailscale` → reviewer на `deepseek-account/deepseek-flash`), оба `completed` с независимым pass-ревью. Live-пайплайны coding/fullstack/bugfix с реальными моделями и реальный Jev **не проверялись** (см. [ограничения](#ограничения-и-что-дальше)).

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

Подробный разбор требований, корректировки и архитектура — в [docs/DESIGN.md](docs/DESIGN.md). Исследования: [DSH plugin contract](docs/research/dsh-plugin-contract.md), [Jev integration](docs/research/jev-integration.md).

---

## Что уже работает (M0)

- **7 playbook'ов:** `quick_answer`, `research`, `design`, `bugfix`, `coding`, `fullstack`, `review_only`; DAG задач с зависимостями и обязательным review-гейтом на каждой задаче.
- **Роли-архетипы:** `teamlead`, `solution-architect`, `system-analyst`, `researcher`, `frontend-dev`, `backend-dev`, `tester`, `reviewer`; модели и скилы редактируются в UI.
- **Self-validation:** структурированный вердикт (`verdict`, `findings`, `checks`, `criteria`, `confidence`), бюджеты ревизий (на задачу и run), эскалация при исчерпании. Каждый `passed`-check и каждый критерий `met`/`n/a` обязаны иметь непустое evidence; `required`-команды засчитываются только по `required`-проверкам; неизвестный вердикт не проходит. Ручное принятие — только явным действием с причиной и пометкой `source: manual`; оно **не считается независимым ревью**.
- **Финальный гейт:** для `design`/`bugfix`/`coding`/`fullstack`/`research` отдельный финальный ревьюер проверяет весь run: все задачи done, у каждой есть **независимый** pass-ревьюер (не `manual`), последние ревью без blocker/major, каждый критерий приёмки каждой задачи трассирован, проверки/evidence покрыты. `revise/reject` или непокрытый критерий → `needs_human`, не auto-pass. `quick_answer`/`review_only` не имеют отдельного финального гейта, но каждая их задача всё равно проходит независимое ревью; run с manual-only задачей не завершается.
- **Jev:** `systemone` (JevStyle/Kev), явный `openai` (AutoJev/LLM-router, помечается `source: llm-router`), `auto` (только System One), `heuristic`; fallback при недоступности/низкой уверенности/абстракции; ключ не уходит на авто-обнаруженный хост.
- **Скилы:** 15 встроенных курируемых `SKILL.md` (экспертные + ревью), библиотека в UI, создание/редактирование, импорт по URL **всегда в карантин** (флаг `activate` игнорируется; активация — только явным редактированием/сохранением), версия/hash.
- **Canvas:** 6 колонок (Backlog, In Progress, In Review, Changes Requested, Blocked, Done), pipeline strip, статистика, карточки, детали задачи (критерии, артефакт, evidence, findings, checks, история ревью), табы Team / Skills / Settings, New Run, RU/EN, светлая/тёмная тема, polling с last-good snapshot.
- **Host:** durable state (`$DSH_HOME/orchestrator`), atomic JSON + `events.ndjson`, восстановление прерванных run'ов в `needs_human`, owner-only HTTP-маршруты DSH (`/api/orchestrator/*`), tools `orchestrator_run/status/cancel`.
- **Demo-режим:** детерминированная симуляция без моделей; задачи реально двигаются по колонкам, ревью находит дефекты и возвращает на доработку. Проверено в реальном DSH.
- **Live-режим:** `DshSubagentAdapter` (anchor/live agent + `ctx.subagents.startActivation`, `outputSchema` для ревьюера) и `runVerification` (shell-команды + evidence) реализованы и **проверены** на реальных субагентах для `review_only` и `quick_answer` (см. [docs/verification.md](docs/verification.md)); coding/fullstack/bugfix live и реальный Jev — ещё нет.

Скриншоты (preview, мок-данные): [доска RU](docs/assets/canvas-preview-ru.png), [EN](docs/assets/canvas-preview.png), [dark](docs/assets/canvas-preview-dark.png), [детали задачи](docs/assets/canvas-preview-detail.png), [команда](docs/assets/canvas-preview-team.png), [скилы](docs/assets/canvas-preview-skills.png), [настройки](docs/assets/canvas-preview-settings.png), [пустое состояние](docs/assets/canvas-preview-empty.png), [mobile](docs/assets/canvas-preview-mobile.png). Реальный DSH: [dsh-real-canvas.png](docs/assets/dsh-real-canvas.png).

---

## Быстрый старт (разработка)

```bash
cd ~/IdeaProjects/dsh-orchestrator
pnpm install
pnpm build          # tsc host/core + esbuild browser bundle -> lib/index.js, lib/client.js
pnpm typecheck
pnpm test           # 33 теста: core (26) + host (7)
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

1. **Orchestrator → Новый запуск.** Опишите результат; выберите режим:
   - **Демо** — детерминированная симуляция (модели не вызываются, задачи двигаются по доске, ревью находит дефект и возвращает на доработку).
   - **Живой** — реальные DSH-субагенты; требует настроенных провайдеров/моделей и рабочей папки (опционально).
   Плейбук можно оставить «Авто» (Jev/heuristic) или выбрать вручную.
2. **Доска.** Наблюдайте задачи в колонках; клик по карточке открывает детали: критерии приёмки со статусами, артефакт и evidence, находки ревью с severity/evidence/requiredFix, проверки, историю раундов, кнопки Retry / Manual accept / Cancel run.
3. **Команда.** Редактор ролей: DSH-провайдер/модель или OpenAI-совместимый URL + имя env с ключом; набор скилов; системный промпт; предупреждение, если модель ревьюера совпадает с моделью автора.
4. **Скилы.** Библиотека, редактор `SKILL.md`, импорт по URL (попадает в карантин; в задачи не подключается, пока не подтверждён/отредактирован), теги/роли/версия.
5. **Настройки.** Jev (режим, URL, таймаут, порог, ключ-env), режим выполнения по умолчанию, конкурентность, лимиты ревью; кнопка **Test Jev**.
6. **В чате/headless.** Модель может вызвать tools: `orchestrator_run` (блокируется до завершения/эскалации), `orchestrator_status`, `orchestrator_cancel`. `orchestrator_run` в live-режиме использует вызывающего агента как parent для субагентов.

### Статусы и гейт

- Колонки: Backlog (`backlog`/`ready`) → In Progress → In Review → Changes Requested → Blocked → Done.
- Переход в `done` возможен только из `in_review` с валидным `pass`-ревью и выполненными правилами гейта.
- `revise` → `changes_requested`, задача возвращается тому же эксперту с feedback и прошлым артефактом; попытки ограничены (`maxRevisionsPerTask`, `maxRevisionsPerRun`).
- `reject` или исчерпание бюджета → `blocked` + run `needs_human`; ручное принятие возможно только явным действием с причиной и помечается `source: manual`. Повторная попытка (`retry_task`/`replan`/`unblock`) даёт ещё один проход эксперта, но не сбрасывает счётчик ревизий: при исчерпанном бюджете любой `revise` снова эскалирует; clean `pass` принимается. После manual-accept задача становится `done`, пайплайн может продолжить зависимые задачи, но финальный гейт (или no-final-gate ветка) не завершит run, пока у каждой задачи нет независимого pass-ревью: manual-only run остаётся `needs_human`.
- Ошибка/мусор в ответе ревьюера → один повтор, затем `blocked`/`needs_human`; **auto-pass невозможен**.

---

## Jev: что важно знать

На момент исследования **Jev на машине не запущен** (порты 8765/8009/9527 закрыты); плагин показывает `Jev fallback` и использует heuristic. Это не ошибка: fallback — штатный режим.

Что можно поднять локально (подробно — в [docs/research/jev-integration.md](docs/research/jev-integration.md)):

- **Kev** (MLX, :8009): `uv run --extra serve python -m kev.serve --run jaredpalmer/kev-0.8b --port 8009`.
- **JevStyle** (MLX, :8765): `jev-style serve --release 0.8b --backend mlx`.

Затем в **Настройки → Jev**: `mode: auto` или `systemone`, `baseUrl: http://127.0.0.1:8009` (или `:8765`), при необходимости `apiKeyEnv` — только **выделенная** переменная `JEV_*` / `JEVSTYLE_*` / `TYPESAFE_*` / `AUTOJEV_*` / `KEV_*` (не переиспользуйте ключи провайдеров моделей). **AutoJev (:9527) — это LLM-роутер, не System One**; для него выберите явный `mode: openai` и `baseUrl: http://127.0.0.1:9527/v1` (в аудите будет `source: llm-router`).

Роутер получает только краткое состояние запроса и каталог (playbook'и/роли/скилы), не код целиком и не секреты. Jev выбирает playbook/роли/скилы/глубину ревью; guardrails не дают убрать обязательного ревьюера, ужесточают ревью для кода и не дают Jev выбрать неизвестный playbook.

---

## Роли, модели, live-режим

По умолчанию (выбраны провайдеры, реально доступные в этом окружении на 2026-12-19): `teamlead` / `reviewer` / `solution-architect` → `deepseek-account / deepseek-flash`; `system-analyst`, `researcher`, `frontend-dev`, `backend-dev`, `tester` → `qwen-tailscale / Qwen3.8-Flash-Next-MLX-Serve-iQ-MLX-4.7bpw`. `alfagen` (DNS не резолвился из этой сети) и `qwen-station` (LAN-имя `my-local-ai.local` не резолвилось) остаются в профиле и доступны, когда есть VPN/LAN; их можно выбрать в **Команда**. Всё меняется в **Команда**:

- `dsh` route (провайдер + модель) — обязателен для live-задач с инструментами;
- `openai`-совместимый URL — для не-инструментальных ролей/внешних ревьюеров (в live-адаптере сейчас не поддерживается для tool-задач: будет понятная ошибка/эскалация);
- ключи — только через имя env-переменной; в JSON/логах/аудите ключей нет.

**Живой режим** требует настроенных провайдеров в DSH, рабочей папки и доступных моделей. `DshSubagentAdapter` создаёт anchor-агента (или использует вызывающего агента в tool-режиме) и запускает экспертов/ревьюеров через `ctx.subagents.startActivation`; ревьюер получает `outputSchema` и возвращает структурированный вердикт. Проверено на реальных субагентах: `review_only` и `quick_answer` (включая cross-model review `qwen-tailscale` → `deepseek-account`), см. verification. Первый live-прогон через `alfagen` упал на TRANSPORT (DNS/сеть), что подтвердило корректную обработку ошибки: задача → `blocked`, run → `needs_human`, без auto-pass; после смены дефолтов на доступные провайдеры live прошёл.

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
├── skills/                   # 15 встроенных SKILL.md + README
├── preview/                  # standalone preview + mock client + screenshot script
├── test/                     # core.test.ts, host.test.ts (node:test + tsx)
├── scripts/                  # build-client, build-preview, serve-preview, verify, install-desktop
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

## Ограничения и что дальше

**Не проверено / не реализовано в M0:**

- live-пайплайны coding/fullstack/bugfix/design/research с реальными моделями (проверены только live review_only и quick_answer);
- реальный Jev/Kev/JevStyle (не запущены); AutoJev — только явный openai LLM-router;
- перезапуск Desktop с новым профилем и реальный Electron shell (плагин установлен в `desktop`-профиль и подхвачен HMR в текущем процессе; после перезапуска не перепроверялось — HMR уже загрузил host и tools);
- онлайн-поиск скилов (SkillScout), LLM-планировщик тимлида (сейчас план по шаблону playbook'а; Jev выбирает playbook/роли/скилы), SSE, git worktree, удалённые воркеры;
- встроенные playbook'и не задают shell-команды верификации (`commands: []`); движок умеет их запускать, команды нужно добавить под конкретный репозиторий; ревьюер может запускать проверки инструментами;
- финальный гейт при `revise/reject` эскалирует человеку (не переоткрывает задачи автоматически); `quick_answer`/`review_only` не имеют отдельного финального гейта (но каждая задача независимо ревьюится); manual-only run не завершается;
- импорт скилов по URL не проверяет SSRF/redirect-цепочки (owner-only маршрут; лимит 250 КБ, content-length, NUL/HTML-проверки); write scopes — advisory, пересечения не блокируются;
- `needs_human`-run можно отменить; повторный cancel — no-op; ручное принятие доступно для `blocked`/`changes_requested`.

**Ближайшие шаги (M1):** живой golden-набор на 5–8 задачах для coding/fullstack/bugfix/design/research (review_only и quick_answer уже прошли live), замер first-pass rate / caught defects / escaped defects / cost; добавить verification-команды и auto-detection; LLM-план тимлида; Jev на Kev/JevStyle; отчёт по метрикам. Затем M2 (SkillScout, SSE, worktree, метрики) и M3 (multi-machine).

---

## Документация

- [docs/DESIGN.md](docs/DESIGN.md) — требования, 11 корректировок, архитектура, гейт, Jev, UI, API, multi-machine, roadmap, риски, ADR.
- [docs/verification.md](docs/verification.md) — артефакты, команды, реальные результаты M0 и что не проверено.
- [docs/research/dsh-plugin-contract.md](docs/research/dsh-plugin-contract.md) — точный контракт DSH 0.2.2-rc.3, проверенный spike.
- [docs/research/jev-integration.md](docs/research/jev-integration.md) — System One API, локальные Jev-варианты, пороги, безопасность, открытые вопросы.
- [docs/review/M0-REVIEW.md](docs/review/M0-REVIEW.md) — независимый аудит M0 (verdict: ship-ready-for-scaffold; R1/R2/R3 закрыты после отчёта — см. docs/verification.md).
- [preview/README.md](preview/README.md) — standalone preview.
- [skills/README.md](skills/README.md) — индекс и правила библиотеки скилов.

---

## Лицензия

`UNLICENSED` / private scaffold: выберите лицензию перед публикацией. Пакет помечен `private: true`; для npm-публикации снимите `private` и добавьте `publishConfig`/лицензию.
