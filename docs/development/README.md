# Локальная разработка

## Окружение

Проверенная версия Node.js — 24.19.0 (также указана в .node-version), pnpm — 12.15.0 из корневого package.json. Для базы нужны Docker и Docker Compose. Все команды ниже выполняются из корня Binora.

## Первый запуск

```bash
pnpm install --frozen-lockfile
cp .env.example .env
pnpm db:up
pnpm dev
```

.env читает Docker Compose. В нём только локальные параметры PostgreSQL. Пока приложения не требуют .env: API читает PORT из окружения процесса; БД и авторизация к API ещё не подключены. Не предполагаем автоматическую загрузку .env самим NestJS.

Web доступен на http://localhost:3000, API — http://localhost:4000. Сейчас главная web пустая, а GET / API возвращает Hello World! — это стартовое поведение, не готовые функции продукта. Остановка dev — Ctrl+C; база останавливается отдельно через pnpm db:stop.

При первой сборке Onest загружается через next/font/google: требуется доступ к Google Fonts. Зависимости ставятся только из корня, не создаём вложенных workspace и lockfile.

## Команды

| Команда | Назначение |
| --- | --- |
| pnpm dev | Web и API в watch-режиме |
| pnpm dev:web / pnpm dev:api | Одно приложение |
| pnpm build | Production-сборки обоих приложений |
| pnpm lint | ESLint web и Oxlint API |
| pnpm typecheck | Генерация типов маршрутов Next.js и проверка TypeScript обоих приложений |
| pnpm test | Существующие unit-тесты; пока только стартовый тест API |
| pnpm test:e2e | Существующий HTTP e2e-тест API |
| pnpm check | Последовательно lint, typecheck, unit-тесты и сборки |
| pnpm db:up | Запустить PostgreSQL в фоне |
| pnpm db:stop | Остановить PostgreSQL с сохранением данных |
| pnpm db:logs | Смотреть логи PostgreSQL |

Пример запуска API на другом порту: PORT=4001 pnpm dev:api. Production: после сборки pnpm --filter web start и pnpm --filter api start:prod в отдельных терминалах.

Turbo пропускает пакеты без соответствующего script: у web пока нет test и test:e2e. Успешный pnpm test не означает, что frontend протестирован. Проверка типов не кешируется, чтобы Next.js обновлял генерируемые типы маршрутов даже после очистки .next. pnpm check выполняет шаги последовательно, чтобы typegen и build не писали одновременно в .next/types.

## База и окружение

PostgreSQL 18 слушает 127.0.0.1:5432. Данные лежат в Docker volume postgres_data; SQL-миграций и ORM пока нет. Настройки .env.example предназначены для локальной разработки. Новые POSTGRES_* применяются к инициализации пустой базы: изменение .env не меняет автоматически пользователя и пароль уже существующей базы.

В allowBuilds сохранены запреты install scripts для sharp и unrs-resolver. Менять их нужно по конкретной необходимости, проверив соответствующий пакет.

## Изменения и коммиты

Перед работой читаем [AGENTS.md](../../AGENTS.md), [PRD](../prd/PRD.MD) и документы затронутой части. Перед коммитом — pnpm check, для HTTP API также pnpm test:e2e. Проверяем diff, включаем исходники, конфигурации, шаблоны окружения и корневой lockfile. Секреты, runtime-данные и сборки исключены .gitignore.

Текущий фундамент готовится в main. Для дальнейших задач можно использовать небольшие отдельные коммиты; push выполняет владелец репозитория. [Задачи](tasks.md), [план](../roadmap/roadmap.md), [история](changelog.md).
