# Contributing

Перед любым изменением прочитайте **AGENTS.md**, **docs/ARCHITECTURE.md**, **docs/DEVELOPMENT_RULES.md**, **docs/TDD.md**, **docs/PERFORMANCE.md**.

## Быстрый цикл

    pnpm install
    pnpm test:watch        # Red → Green → Refactor
    pnpm typecheck
    pnpm lint              # strict + burn-down baseline; новые находки = fail
    pnpm arch              # 300 строк, слои, запреты подавлений
    pnpm test
    pnpm build
    pnpm verify            # полный gate перед PR/сдачей
    pnpm bench             # замеры горячих путей core при риске регрессии

## Что проверяется автоматически

- **TypeScript:** корневой `tsconfig.json` (IDE/all, strictest) + `tsconfig.build.json` (host, без DOM) + `tsconfig.client.json` (client, без Node). Ошибок — 0.
- **ESLint:** strictTypeChecked + stylisticTypeChecked + unicorn + react/hooks/a11y + complexity/perf/import boundaries. Инлайн-подавления запрещены. Legacy-долг — в `docs/architecture/lint-baseline.json`; новые находки валят `pnpm lint`.
- **Архитектура:** `pnpm arch` — новые файлы ≤300 строк, legacy-файлы только уменьшаются, слои/импорты, запрет подавлений, обязательные файлы правил.
- **Тесты:** `pnpm test` (node:test + tsx); TDD-правила и coverage-цели — `docs/TDD.md`.
- **Сборка/артефакты:** `pnpm build`, `node scripts/verify.mjs`.

## PR checklist

- [ ] Тест(ы) red→green; багфикс — с regression-тестом.
- [ ] `pnpm verify` зелёный; `pnpm bench` до/после при риске для hot path.
- [ ] Файлы ≤300 строк; новые/изменённые — чистые по `pnpm lint:strict`; baseline не вырос.
- [ ] Слои/импорты соблюдены; новые зависимости — ADR.
- [ ] Безопасность/валидация/лимиты/отмена; секретов нет.
- [ ] UI: состояния/доступность/RU+EN/скриншоты; либо API: контракт/ошибки/идемпотентность.
- [ ] Документация обновлена (README/ARCHITECTURE/DESIGN/verification/ADR); скилы — при изменении правил.

## Legacy-долг

Baseline (`docs/architecture/file-size-baseline.json`, `docs/architecture/lint-baseline.json`) — только для унаследованного кода; он не может расти. Декомпозиция/исправление долга приветствуются: обновляйте baseline командами `pnpm arch:baseline` / `pnpm lint:baseline` **только в сторону уменьшения** в том же PR. Инлайн-подавления и ручное редактирование baseline запрещены.

## IDE

Откройте корень репозитория. Корневой `tsconfig.json` покрывает `src`, `preview`, `test` (DOM + JSX + strictest) — IDE должна показывать 0 ошибок TS. Если видны устаревшие ошибки — перезапустите TypeScript service (IntelliJ: Restart TypeScript Service / Invalidate caches; VS Code: TypeScript: Restart TS Server). Не подавляйте ошибки и не исключайте файлы из проверки.
