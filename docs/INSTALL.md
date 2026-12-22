# Установка dsh-orchestrator

Плагин-оркестратор для DeepSeek Harness (DSH Desktop): динамические playbook'и, эксперты-субагенты, обязательный независимый ревьюер, Jev-роутинг, библиотека скилов и canvas-доска.

Документ описывает установку из релизного архива (GitVerse/GitHub Releases) и из исходников, включение плагина, первый запуск, настройку моделей, обновление, удаление и диагностику. Обзор возможностей — в [README](../README.md).

## Требования

| Компонент | Требование |
|---|---|
| DeepSeek Harness Desktop | **0.2.2-rc.3 или новее** в ветке 0.2.x. Плагин объявляет `engines.dsh: ">=0.2.2-rc.3 <0.3.0-0"`; несовместимую версию DSH отклонит при установке/запуске. |
| Node.js | **22.19+** или **24+** (проверено на 22.21.1). |
| pnpm | **10.x** (проверено на 10.33.2). Нужен для установки зависимостей профиля. |
| Утилиты | `bash`, `tar`, `curl` (для установки по URL), `sha256sum` (Linux) или `shasum` (macOS) — для проверки контрольной суммы. |
| Для установки из исходников | `git`, а также devDependencies репозитория (`pnpm install`). |

Плагин не устанавливается глобально через npm: это **bundle** DSH, который подключается к профилю `~/.dsh/profiles/desktop` (или к профилю, указанному через `--profile`/`DSH_PROFILE_DIR`). Состояние (запуски, доска, чат, настройки, пользовательские скилы) хранится отдельно — по умолчанию в `~/.dsh/orchestrator` (`$DSH_HOME/orchestrator`), а не в каталоге плагина.

Перед установкой, обновлением или удалением **полностью закройте DeepSeek Harness**: приложение держит профиль открытым и может перезаписать `package.json`, пока установщик его меняет. Если DSH Desktop ещё ни разу не запускался, запустите его один раз и закройте — профиль `desktop` должен существовать.

## Установка из релиза (GitVerse / GitHub)

Релиз публикуется по тегу `v<версия>` (например, `v0.1.0`). К релизу прикладываются:

- `dsh-orchestrator-<версия>.tgz` — архив плагина (`lib/`, `skills/`, `locale/`, `cordis.patch.yml`, `scripts/install-release.sh`, `README.md`, `LICENSE`, `docs/INSTALL.md`, `package.json`);
- `SHA256SUMS` — контрольная сумма архива в формате `<sha256>  <имя файла>`;
- `install-release.sh` — установщик (тот же файл лежит в репозитории как `scripts/install-release.sh`).

Страницы релизов (замените `<owner>` на владельца репозитория):

- GitVerse: `https://gitverse.ru/<owner>/dsh-orchestrator/releases`
- GitHub: `https://github.com/<owner>/dsh-orchestrator/releases`

### Шаг 1. Скачайте и проверьте архив

Скачайте со страницы релиза `dsh-orchestrator-<версия>.tgz`, `SHA256SUMS` и `install-release.sh` в один каталог (например, `~/Downloads/dsh-orchestrator`) и проверьте сумму:

```bash
cd ~/Downloads/dsh-orchestrator
# macOS:
shasum -a 256 -c SHA256SUMS
# Linux:
sha256sum -c SHA256SUMS
# ожидаемо: dsh-orchestrator-0.1.0.tgz: OK
```

Пример для GitHub напрямую (GitVerse-ассеты скачивайте по ссылке со страницы релиза):

```bash
curl -fsSLO https://github.com/<owner>/dsh-orchestrator/releases/download/v0.1.0/dsh-orchestrator-0.1.0.tgz
curl -fsSLO https://github.com/<owner>/dsh-orchestrator/releases/download/v0.1.0/SHA256SUMS
curl -fsSLO https://github.com/<owner>/dsh-orchestrator/releases/download/v0.1.0/install-release.sh
```

### Шаг 2. Запустите установщик

```bash
bash install-release.sh ./dsh-orchestrator-0.1.0.tgz
```

Если рядом с архивом есть `SHA256SUMS` или `<архив>.sha256`, установщик проверит сумму автоматически и остановится при несовпадении. Можно передать ожидаемый хеш явно или запретить установку без проверки:

```bash
bash install-release.sh --checksum <64-символьный-sha256> ./dsh-orchestrator-0.1.0.tgz
bash install-release.sh --require-checksum ./dsh-orchestrator-0.1.0.tgz
```

Установка по URL (установщик скачает архив и попробует `<url>.sha256` и `SHA256SUMS` из того же каталога):

```bash
bash install-release.sh 'https://<хост>/<путь>/dsh-orchestrator-0.1.0.tgz'
```

Если URL ведёт на GitHub Release, используйте ссылку вида `https://github.com/<owner>/dsh-orchestrator/releases/download/v0.1.0/dsh-orchestrator-0.1.0.tgz` — рядом с ней нет `SHA256SUMS`, поэтому надёжнее скачать файлы и запустить установщик локально либо передать `--checksum`.

Что делает установщик (та же схема, что у `scripts/install-desktop.sh`):

1. проверяет SHA-256 и безопасность путей в архиве (отклоняет абсолютные пути и `..`);
2. распаковывает архив в стабильный каталог плагина `~/.dsh/plugins/dsh-orchestrator` (старая версия при обновлении переносится в `dsh-orchestrator.bak-<timestamp>`);
3. делает резервную копию `<профиль>/package.json` → `package.json.bak-orchestrator-<timestamp>`;
4. прописывает `dependencies["dsh-orchestrator"] = "link:<каталог плагина>"` и добавляет `dsh-orchestrator` в `dsh.profile.bundles`;
5. выполняет `pnpm install --ignore-scripts --config.confirmModulesPurge=false` в профиле (скрипты сборки не запускаются);
6. проверяет, что установленная версия совпадает с версией из архива, и печатает дальнейшие шаги.

Полезные режимы:

```bash
bash install-release.sh --dry-run ./dsh-orchestrator-0.1.0.tgz   # проверить архив и показать план, ничего не меняя
bash install-release.sh --profile /path/to/profile ./dsh-orchestrator-0.1.0.tgz
bash install-release.sh --plugin-dir /path/to/plugin ./dsh-orchestrator-0.1.0.tgz
bash install-release.sh --restore --profile /path/to/profile      # откатить package.json к последнему бэкапу
bash install-release.sh --uninstall --profile /path/to/profile    # убрать плагин из профиля
```

Пути по умолчанию: профиль `$DSH_PROFILE_DIR` или `$DSH_HOME/profiles/desktop` (`~/.dsh/profiles/desktop`), каталог плагина `$DSH_PLUGIN_DIR` или `$DSH_HOME/plugins/dsh-orchestrator`. Переменные `DSH_HOME`, `DSH_PROFILE_DIR`, `DSH_PLUGIN_DIR` учитываются.

### Шаг 3. Перезапустите DSH и включите плагин

1. Полностью закройте DeepSeek Harness (не просто окно) и запустите снова.
2. В левом сайдбаре появится пункт **Orchestrator**. Если его нет — обновите окно (Cmd/Ctrl+R); если не помогло, см. [Диагностика](#диагностика).
3. Проверить подключение можно в профиле: `dependencies["dsh-orchestrator"]` и `dsh.profile.bundles` должны содержать плагин, а `node_modules/dsh-orchestrator` — ссылаться на каталог плагина. DSH также показывает установленные bundle'ы на странице **Plugins**.

## Установка из исходников

Для разработки и проверки незакоммиченных изменений удобнее связать сам checkout (каталог репозитория) с профилем:

```bash
git clone <url-репозитория> dsh-orchestrator
cd dsh-orchestrator
pnpm install --frozen-lockfile
pnpm verify                 # build + typecheck + lint + arch + test + verify.mjs
# или минимум: pnpm install --frozen-lockfile && pnpm build
bash scripts/install-desktop.sh
```

`scripts/install-desktop.sh`:

- делает бэкап `~/.dsh/profiles/desktop/package.json`;
- добавляет `dependencies["dsh-orchestrator"] = "link:<путь-к-checkout>"` и bundle `dsh-orchestrator`;
- запускает `pnpm install` в профиле (нужен `node_modules` в checkout — установщик это проверяет);
- откат: `bash scripts/install-desktop.sh restore` (возвращает последний `package.json.bak-orchestrator-*`).

После установки из исходников перезапустите DeepSeek Harness. При изменении кода пересоберите (`pnpm build`) и перезапустите приложение; для изменений только клиентского бандла может хватить обновления окна.

Отличие от релизной установки: `install-desktop.sh` ссылается на checkout (нужны `node_modules` и собранный `lib/`), а `install-release.sh` распаковывает готовый архив в `~/.dsh/plugins/dsh-orchestrator` — исходники и devDependencies для работы не нужны.

## Первый запуск

1. Откройте **Orchestrator** в сайдбаре. Вкладка **Чат** открывается по умолчанию и связана с тимлидом; остальные вкладки — **Доска**, **Команда**, **Скилы**, **Настройки**.
2. Начните с **демо-режима**: «Новый запуск» → опишите результат → режим **Демо** → выберите playbook (или «Авто») → запустите. Модели не вызываются: задачи проходят по доске, ревью находит дефект и возвращает на доработку; так проверяется установка.
3. Либо напишите задачу в чат тимлиду — сообщение запускает обычный оркестрируемый run; переключатель «Живой/Демо» находится в композере. В демо-режиме чат тоже работает без моделей.
4. Для **живого** режима нужны настроенные провайдеры/модели DSH (см. ниже) и, желательно, рабочая папка. Jev не обязателен: при недоступности/низкой уверенности используется эвристический роутинг.

Состояние и артефакты: `~/.dsh/orchestrator/` — `state.json`, `settings.json`, `chat.json`, `runs/<runId>/` (артефакты, evidence, события), `events.ndjson`. Встроенные 15 скилов читаются из `skills/` установленного плагина; пользовательские/импортированные скилы хранятся в состоянии. Каталог состояния можно переопределить в `cordis.patch.yml` (`config.stateDir`) или в UI настроек.

## Настройка моделей

### Провайдеры DSH

Плагин не хранит ключи и не вызывает модели напрямую: он читает каталог провайдеров/моделей DSH (`ctx.llm.listProviders()` / `listModels()`). Поэтому сначала настройте провайдеров в самом DSH Desktop (**Settings → Models / Providers**): DeepSeek Account, корпоративный шлюз, локальный OpenAI-совместимый сервер и т. п. После этого в Orchestrator → **Команда** нажмите **«Обновить модели»** — селекторы «Провайдер»/«Модель» покажут доступные варианты. Если каталог недоступен, остаются ручные поля.

Ключи API задаются в DSH или через **имя env-переменной** (для `openai`-совместимых ролей и Jev), а не в файлах плагина и не в `package.json`.

### Модели по умолчанию и fallback

Встроенные архетипы не привязаны к конкретным провайдерам/моделям: плагин выбирает их из моделей, зарегистрированных в DSH.

- **Авто-выбор:** при загрузке/обновлении каталога DSH роли без явной модели получают primary из зарегистрированных моделей (распределяются по авто-ролям round-robin) и fallback — другую зарегистрированную модель (приоритетно другого провайдера). При одной модели в каталоге fallback не назначается.
- **Fallback из DSH:** если у роли задана явная primary-модель, но нет явного fallback, fallback автоматически выбирается из зарегистрированных в DSH моделей (fallbackAuto); явно сохранённые primary/fallback не перезаписываются.
- **Где менять:** «Команда» → селекторы «Провайдер»/«Модель» (каталог DSH) → «Обновить модели» перечитывает каталог и пересчитывает авто-роли/авто-fallback. Сохранение роли фиксирует выбранные модели. Если каталог недоступен, остаются ручные поля.
- При недоступности primary адаптер автоматически уходит на fallback и пишет события task.model_fallback / run.model_fallback + evidence; если недоступны обе модели — задача блокируется, run эскалируется.
- **Ревьюер должен быть независим от автора**: в «Команда» есть предупреждение при совпадении модели ревьюера с моделью автора/тимлида; по возможности используйте разные модели/провайдеры (авто-распределение помогает, но выбор можно зафиксировать явно).
- Для live-задач с инструментами нужен маршрут dsh (провайдер + модель). openai-совместимый URL предназначен для не-инструментальных ролей/внешних ревьюеров.

### Локальный провайдер (пример)

Если вы хотите оркестрировать на локальной модели, поднимите OpenAI-совместимый сервер (MLX Serve / vLLM / llama.cpp / Ollama и т. п.) и зарегистрируйте его в DSH (Settings → Models / Providers) как провайдера с вашими base URL и моделью.

1. Убедитесь, что сервер доступен с машины с DSH.
2. Добавьте провайдера и модель в DSH; при необходимости нажмите «Обновить модели» в «Команда».
3. Выберите провайдера/модель для нужных ролей в «Команда» (или оставьте авто-выбор — он подхватит зарегистрированные модели) и сохраните роль.
4. Проверьте живой запуск: роли используют выбранные/авто-выбранные зарегистрированные модели; fallback выбирается из зарегистрированных в DSH. Ограничения live-режима описаны в README.

### Jev (необязательно)

Jev — быстрый bounded-роутер (playbook/роли/скилы/глубина ревью), а не источник кода. В **Orchestrator → Настройки** доступны:

- режим: `auto` (по умолчанию; определение протокола по `/health`), `decide` (JEV-9B `/decide`), `systemone` (JevStyle/Kev/TypeSafe), `openai` (AutoJev/LLM-router), `heuristic` (без Jev);
- `baseUrl` (дефолт `http://100.69.142.107:8011`), таймаут, порог уверенности `0.70`, имя env-переменной с ключом (`apiKeyEnv`);
- кнопка **Test Jev**.

JEV-9B открыт в LAN/Tailscale и ключа не требует; для внешних сервисов ключ передаётся только через имя env-переменной. Если Jev недоступен, вернул низкую уверенность или ошибку — используется эвристика (в событиях виден `source`/fallback). Для полностью автономной работы выберите `heuristic` или не настраивайте Jev. Подробности и протокол — в `docs/research/jev-integration.md` репозитория.

## Обновление

1. Скачайте новый релизный архив и `SHA256SUMS` (см. раздел «Установка из релиза»).
2. Полностью закройте DeepSeek Harness.
3. Запустите установщик с новым архивом:

   ```bash
   bash install-release.sh ./dsh-orchestrator-<новая-версия>.tgz
   ```

   Он проверит сумму, сохранит текущий `package.json` в `package.json.bak-orchestrator-<timestamp>`, перенесёт текущий каталог плагина в `dsh-orchestrator.bak-<timestamp>`, распакует новую версию, обновит ссылку и выполнит `pnpm install --ignore-scripts`. Состояние в `~/.dsh/orchestrator` не затрагивается.
4. Запустите DSH и проверьте вкладку Orchestrator и «Команда» (каталог моделей).

Откат:

- `bash install-release.sh --restore --profile ~/.dsh/profiles/desktop` вернёт `package.json` (и список bundle'ов) к состоянию до последней установки/обновления; затем `pnpm install --ignore-scripts`. Если до обновления плагин уже был установлен, `--restore` вернёт предыдущую версию в профиле, но **файлы плагина останутся новыми** — для полного отката установите старый архив заново или верните каталог из `dsh-orchestrator.bak-<timestamp>`.
- `bash install-release.sh --uninstall` убирает плагин из профиля (см. ниже).

Перед крупным обновлением сделайте копию `~/.dsh/orchestrator` (состояние, чат, пользовательские скилы). Для исходников: `git pull`, `pnpm install --frozen-lockfile`, `pnpm verify`, перезапуск DSH; при изменении структуры профиля — повторно `bash scripts/install-desktop.sh`.

Несовместимость версий: если новая версия плагина требует другой DSH, обновите DSH Desktop до `>=0.2.2-rc.3` (в пределах 0.2.x) или поставьте релиз, совместимый с вашей версией. Проверить диапазон можно в `package.json` архива (`engines.dsh`).

## Удаление

Релизная установка:

```bash
# 1. Полностью закройте DeepSeek Harness.
bash install-release.sh --uninstall --profile ~/.dsh/profiles/desktop
# 2. При необходимости удалите файлы плагина и состояние (сначала сделайте бэкап состояния!):
rm -rf ~/.dsh/plugins/dsh-orchestrator ~/.dsh/plugins/dsh-orchestrator.bak-*
# состояние: ~/.dsh/orchestrator (или stateDir из конфига)
# 3. Запустите DSH.
```

`--uninstall` делает бэкап `package.json`, удаляет зависимость `dsh-orchestrator` и bundle из `dsh.profile.bundles`, выполняет `pnpm install --ignore-scripts`. Каталог плагина и состояние он **не удаляет** — это отдельный явный шаг, чтобы не потерять историю запусков и пользовательские скилы. Резервные копии `package.json.bak-orchestrator-*` и `dsh-orchestrator.bak-*` можно удалить вручную, когда убедитесь, что всё работает.

Установка из исходников:

```bash
bash scripts/install-desktop.sh restore   # вернуть package.json из бэкапа
# затем при необходимости: (cd ~/.dsh/profiles/desktop && pnpm install)
# и удалить/переместить сам checkout
```

После удаления перезапустите DSH — пункт Orchestrator и tools `orchestrator_*` исчезнут. Профиль и остальные плагины при этом не затрагиваются.

## Диагностика

| Симптом | Что проверить и сделать |
|---|---|
| `SHA-256 mismatch` | Архив повреждён или скачан не тот файл. Скачайте `dsh-orchestrator-<версия>.tgz` и `SHA256SUMS` заново с той же страницы релиза; проверьте `shasum -a 256 -c SHA256SUMS`/`sha256sum -c SHA256SUMS`. Не используйте `--skip-verify` без крайней необходимости; можно передать ожидаемый хеш через `--checksum`. |
| `warning: no .sha256/SHA256SUMS found` | Рядом с архивом нет файла суммы (например, при установке по прямой ссылке на GitHub asset). Скачайте `SHA256SUMS` рядом с архивом, передайте `--checksum <hex>` или `--require-checksum` для строгой проверки. |
| `pnpm: command not found` или `pnpm install` падает | Установите pnpm 10: `npm install -g pnpm@10.33.2` (или `corepack enable && corepack prepare pnpm@10.33.2 --activate`), проверьте `pnpm -v`. Node должен быть 22.19+/24+. |
| `DSH Desktop profile not found` | Запустите DSH Desktop один раз, чтобы он создал `~/.dsh/profiles/desktop`, затем закройте его. Если профиль в другом месте — укажите `--profile /path/to/profile` или `DSH_PROFILE_DIR`. |
| `archive package is ...` / `incomplete archive` | Скачан не тот файл (не релизный `.tgz`) или архив повреждён. Проверьте имя и SHA-256; архив должен содержать `lib/`, `skills/`, `cordis.patch.yml`, `scripts/install-release.sh` и `package.json` в корне (либо в `package/`). |
| Плагина нет в сайдбаре после установки | 1) Полностью перезапустите DSH (не только окно). 2) Обновите окно (Cmd/Ctrl+R). 3) Проверьте `~/.dsh/profiles/desktop/package.json`: в `dependencies` есть `"dsh-orchestrator": "link:..."`, в `dsh.profile.bundles` — `dsh-orchestrator`. 4) Проверьте, что `node_modules/dsh-orchestrator/package.json` существует и версия совпадает. 5) Откатитесь: `bash install-release.sh --restore` и повторите установку. |
| Плагин не загружается / DSH пишет о несовместимости | Убедитесь, что DSH Desktop `>=0.2.2-rc.3 <0.3.0` и что `engines.dsh` архива совместим. Обновите DSH или установите подходящий релиз плагина. Проверьте логи DSH и `--dump-config` (в профиле должна быть строка `# == dsh-orchestrator` и запись `orchestrator`). |
| Live-режим: «нет моделей»/ошибки провайдера | Настройте провайдеров в DSH, нажмите «Обновить модели» в «Команда», выберите модель/fallback для ролей (или оставьте авто-выбор из зарегистрированных в DSH). Проверьте, что выбранный провайдер доступен с машины. События task.model_fallback/run.model_fallback показывают, куда ушёл вызов. |
| Jev не отвечает / низкая уверенность | Это не блокирует работу: происходит fallback на эвристику. В «Настройки → Jev» нажмите «Test Jev», проверьте `baseUrl`, доступность `/health` и `/decide`, таймаут и порог; для автономного режима выберите `heuristic`. |
| Ревьюер и автор на одной модели | Предупреждение в «Команда» advisory; назначьте ревьюеру другого провайдера/модель (см. «Модели по умолчанию»). |
| Сломано состояние/доска пустая | Сделайте копию `~/.dsh/orchestrator`, затем проверьте `state.json`/`runs/`. Повреждённые run'ы пропускаются при загрузке; для сброса переименуйте каталог состояния (он создастся заново). |
| Ошибка при установке/обновлении | Установщик печатает путь к бэкапу `package.json`; выполните `bash install-release.sh --restore --profile <профиль>` и при необходимости `pnpm install --ignore-scripts` в профиле. Старый каталог плагина лежит в `dsh-orchestrator.bak-<timestamp>`. |

Для диагностики без изменений используйте `bash install-release.sh --dry-run <архив>`: он проверяет сумму, распаковывает архив во временный каталог, валидирует метаданные и печатает план действий.

## Релизы, CI и контрольные суммы (для мейнтейнеров)

### Артефакты

`node scripts/package-release.mjs` (или `pnpm package:release`) собирает из уже собранного `lib/`:

- `dist/dsh-orchestrator-<версия>.tgz` — архив с `lib/`, `skills/`, `locale/`, `cordis.patch.yml`, `scripts/install-release.sh`, `docs/INSTALL.md`, `README.md`, `LICENSE` и переписанным `package.json`;
- `dist/SHA256SUMS` — `<sha256>  dsh-orchestrator-<версия>.tgz`.

В архиве `package.json` очищен для локальной установки: удалены `devDependencies`, npm-скрипты сборки и неиспользуемые runtime-зависимости (`@deepseek-ai/schemastery` не импортируется собранным `lib/`, поэтому вырезается; если появится импорт — сборщик сохранит зависимость и проверит, что она объявлена). `exports`, `dsh`, `engines`, `peerDependencies` сохраняются; DSH-пакеты (`@deepseek-ai/cordis`, `@deepseek-ai/dsh-tools` и др.) разрешаются из runtime-окружения DSH как peer'ы. Версия берётся из `package.json`, тег релиза должен ей соответствовать (`v<версия>`).

Локальная проверка перед публикацией:

```bash
pnpm verify:release          # pnpm verify + package-release + bash -n install-release.sh
node scripts/package-release.mjs
(cd dist && shasum -a 256 -c SHA256SUMS)   # или sha256sum -c SHA256SUMS
bash scripts/install-release.sh --dry-run --profile ~/.dsh/profiles/desktop dist/dsh-orchestrator-0.1.0.tgz
```

### Workflow

| Файл | Платформа | Триггер | Что делает |
|---|---|---|---|
| `.gitverse/workflows/ci.yml` | GitVerse | push в `main`/`master`, pull_request, ручной запуск | Node 22, pnpm 10.33.2, `pnpm install --frozen-lockfile`, `pnpm verify`, smoke-сборка архива, `bash -n scripts/install-release.sh`, информационный `pnpm bench` (`continue-on-error`) |
| `.gitverse/workflows/release.yml` | GitVerse | push тега; job выполняется для `refs/tags/v*` | проверка соответствия тега и `package.json`, `pnpm verify:release`, проверка SHA-256, загрузка workflow-артефакта и создание релиза с ассетами (архив, `SHA256SUMS`, `install-release.sh`) |
| `.github/workflows/ci.yml` | GitHub Actions | push в `main`/`master`, pull_request, ручной запуск | то же для GitHub (кэш pnpm через `actions/setup-node`) |
| `.github/workflows/release.yml` | GitHub Actions | push тега `v*` | `pnpm verify:release`, workflow-артефакт, релиз через `softprops/action-gh-release@v2` с `GITHUB_TOKEN` |

GitVerse:

- workflow лежат в `.gitverse/workflows/`; по документации GitVerse дополнительно обрабатывает `.yaml`-файлы в `.github/workflows/` (GitHub не читает `.gitverse/`). Наши GitHub-workflow имеют расширение `.yml`; если ваш GitVerse-раннер всё же подхватывает `.github/workflows/*.yml`, отключите дублирование в настройках CI или удалите `.github`-workflow в GitVerse-зеркале.
- используется официальный GitVerse Release Action `actions/create-release@v1` с входом `api_key`; секрет — `GITVERSE_API_KEY` (документация: <https://gitverse.ru/docs/cicd/manuals/release-action>). В workflow также поддержан fallback-секрет `GITVERSE_TOKEN` (если задан только он, используется он). Нужен API-ключ с правом **Репозитории → Запись**. В документации по секретам (<https://gitverse.ru/docs/cicd/docs/secrets-and-variables>) указан запрет префикса `GITVERSE_`, однако официальный release-action и starter-workflows используют именно `GITVERSE_API_KEY`; если платформа не позволит сохранить секрет с таким именем, используйте `GITVERSE_TOKEN` или REST API.
- артефакты: `actions/upload-artifact@v4` / `actions/download-artifact@v4`; контекст — `gitverse.*` (`github.*` — совместимый алиас). Облачные раннеры: `ubuntu-latest`, окружение ubuntu-24.04, максимум 30 минут на job, кэш на облачных раннерах не поддерживается — поэтому pnpm ставится через `npm install --global pnpm@10.33.2` (fallback: `corepack enable && corepack prepare`), а кэш не используется.
- фильтр тегов: в документации GitVerse встречаются и wildcard (`tags: ['*']` в release-action), и regex-подобные шаблоны (`v[0-9]+.[0-9]+.[0-9]+` в triggers/starter-workflows), поэтому release-workflow запускается на push любого тега, а job гейтится условием `startsWith(gitverse.ref, 'refs/tags/v')`; затем шаг проверки требует, чтобы тег совпадал с `v<версия из package.json>`. При первом теговом запуске стоит убедиться, что job стартует; если платформа трактует `tags` иначе — замените фильтр на документированный regex `v[0-9]+.[0-9]+.[0-9]+` (и добавьте шаблон для prerelease-тегов).
- если секрет релиза не задан, release-workflow **не падает**: шаг создания релиза пропускается с предупреждением, workflow-артефакт при этом загружается. Это позволяет проверять сборку без публикации.
- запасной вариант публикации — Public API GitVerse: `POST https://api.gitverse.ru/repos/{owner}/{repo}/releases` с `Authorization: Bearer <token>` (документация: <https://gitverse.ru/docs/developers/public-api/releases/api-post-releases>); в workflow он не используется, т.к. официальный action покрывает создание релиза и загрузку файлов.

GitHub:

- `softprops/action-gh-release@v2` с `permissions: contents: write` и `secrets.GITHUB_TOKEN`; если токен недоступен (например, workflow запущен из fork/ограниченных прав), шаг создания релиза пропускается, workflow-артефакт остаётся доступен.
- pnpm ставится `pnpm/action-setup@v4` + `actions/setup-node@v4` с кэшем pnpm.

Источники по синтаксису GitVerse (проверено при подготовке workflow):

- <https://gitverse.ru/docs/cicd/quick-start.md> — workflow в `.gitverse/workflows/`, `actions/checkout@v4`, `runs-on: ubuntu-latest`;
- <https://gitverse.ru/docs/cicd/docs/workflow.md> — триггеры `push.tags`, `workflow_dispatch`, `needs`, `jobs.<id>.if`, `continue-on-error`, `GITVERSE_OUTPUT`, `gitverse.*`;
- <https://gitverse.ru/docs/cicd/docs/triggers.md> — примеры `tags: [v[0-9]+.[0-9]+.[0-9]+]` для `push`/`create`;
- <https://gitverse.ru/docs/cicd/docs/runners/cloud-hosted.md> — облачный раннер ubuntu-24.04, лимит 30 минут, кэш не поддерживается, `actions/upload-artifact@v4` / `actions/download-artifact@v4`;
- <https://gitverse.ru/docs/cicd/docs/context.md> — контекст `gitverse`/`github`, `gitverse.ref_name`, `secrets`;
- <https://gitverse.ru/docs/cicd/docs/secrets-and-variables.md> — секреты и ограничения имён;
- <https://gitverse.ru/docs/cicd/manuals/release-action> — `actions/create-release@v1`, `api_key`, `title`, `body`, `files`, `draft`, `pre_release`, секрет `GITVERSE_API_KEY`;
- <https://gitverse.ru/actions/starter-workflows> — примеры `.gitverse/workflows/base_workflows/` (`artifact-upload.yaml`, `release-create.yaml`, `using-action.yaml`, `timeout-job.yaml`) и триггеры `.gitverse/workflows/workflow_triggers/`.

Ограничения: release-workflow GitVerse проверен локально по YAML и логике, но не запускался на реальном GitVerse-раннере (нет репозитория/токена в этом окружении); фактическое поведение `actions/create-release@v1` и облачного раннера следует подтвердить первым теговым запуском. Публикация в npm не предусмотрена — распространяется только `.tgz`-артефакт.
