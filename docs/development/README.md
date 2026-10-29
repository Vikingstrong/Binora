# Локальная разработка

## Окружение

Проверенная версия Node.js — 24.19.0 (также указана в .node-version), pnpm — 12.15.0 из корневого package.json. В текущем окружении PostgreSQL установлен в системе. Docker и Compose — необязательный альтернативный способ запустить локальную базу. Все команды ниже выполняются из корня Binora.

## Первый запуск с установленным PostgreSQL

Укажите существующие локальные параметры подключения в apps/api/.env по образцу apps/api/.env.example. Если файл уже настроен, не заменяйте его шаблоном. Для web используется apps/web/.env.local по образцу apps/web/.env.example.

```bash
pnpm install --frozen-lockfile
pnpm db:migrate
ALLOW_DEMO_SEED=true pnpm db:seed
pnpm dev
```

PostgreSQL должен быть запущен системной службой. Docker для этого варианта не нужен. VS Code и терминал запускаются от обычного пользователя. Для работы только над frontend достаточно pnpm dev:web.

### Альтернатива: PostgreSQL в Docker

Если системный PostgreSQL уже занимает 5432, не запускайте второй экземпляр на том же порту. Для отдельного Docker-окружения используются корневой .env.example и команда pnpm db:up. На Linux с ограниченным доступом к Docker можно выполнять отдельную команду sudo docker compose up -d postgres в обычном терминале: sudo запросит пароль в этом терминале. Запуск всего VS Code от root не требуется.

Все примеры credentials относятся только к локальному Compose. Настройки подключения API должны совпадать с POSTGRES_* вашей локальной базы. db:migrate применяет сохранённые миграции через migrate deploy без автоматического сброса данных. Seed содержит только синтетические записи, требует явного ALLOW_DEMO_SEED=true, запрещён при NODE_ENV=production и не перезаписывает существующие записи.

Web — http://localhost:3000, API — http://127.0.0.1:4000. Демонстрационная квартира: http://localhost:3000/apartments/66666666-6666-4666-8666-666666666666. Главная — frontend-макет с демонстрационными карточками; API для его отображения не требуется. Остановка dev — Ctrl+C; база останавливается через pnpm db:stop.

Корневой .env читает Compose. apps/api/.env читают Nest ConfigModule и Prisma CLI. apps/web/.env.local содержит только серверный origin API_INTERNAL_URL. DATABASE_URL и пароли не помещаются в NEXT_PUBLIC_* и не передаются web. Генерация клиента и сборка не требуют работающей базы; запуск API требует валидного DATABASE_URL и доступной PostgreSQL.

При первой сборке Onest загружается через next/font/google: требуется доступ к Google Fonts. Все зависимости ставятся из корня; lockfile один.

## Команды

| Команда | Назначение |
| --- | --- |
| pnpm dev | Web и API в watch-режиме |
| pnpm dev:web / pnpm dev:api | Одно приложение |
| pnpm build | Production-сборки обоих приложений |
| pnpm lint | ESLint web и Oxlint API |
| pnpm typecheck | Генерация типов маршрутов Next.js и проверка TypeScript обоих приложений |
| pnpm test | Существующие unit-тесты; пока только стартовый тест API |
| pnpm test:e2e | HTTP e2e-тесты публичного API, без настоящей БД |
| pnpm check | Последовательно lint, typecheck, unit-тесты и сборки |
| pnpm db:generate | Перегенерировать Prisma Client |
| pnpm db:migrate | Применить сохранённые SQL-миграции |
| pnpm db:seed | Добавить синтетические данные с явным opt-in |
| pnpm test:integration | Проверить БД и API на изолированной тестовой базе |
| pnpm db:up | Запустить PostgreSQL в фоне |
| pnpm db:stop | Остановить PostgreSQL с сохранением данных |
| pnpm db:logs | Смотреть логи PostgreSQL |

Пример запуска API на другом порту: PORT=4001 pnpm dev:api. Production: после сборки pnpm --filter web start и pnpm --filter api start:prod в отдельных терминалах.

Turbo пропускает пакеты без соответствующего script: у web пока нет test и test:e2e. Успешный pnpm test не означает, что frontend протестирован. Проверка типов не кешируется, чтобы Next.js обновлял генерируемые типы маршрутов даже после очистки .next. pnpm check выполняет шаги последовательно, чтобы typegen и build не писали одновременно в .next/types.

## База и окружение

Системный PostgreSQL используется через DATABASE_URL. Альтернативный Compose запускает PostgreSQL 18 на 127.0.0.1:5432 и хранит данные в volume postgres_data. ORM — Prisma 7; миграции находятся в apps/api/prisma/migrations. Настройки .env.example предназначены для локальной разработки. Новые POSTGRES_* применяются к инициализации пустой базы: изменение .env не меняет автоматически пользователя и пароль уже существующей базы.

В allowBuilds сохранены запреты install scripts для sharp и unrs-resolver. Для Prisma и seed точечно разрешены install scripts prisma, @prisma/engines и esbuild. Остальные пакеты не получают общего разрешения.

## Изменения и коммиты

Перед работой читаем [AGENTS.md](../../AGENTS.md), [PRD](../prd/PRD.MD) и документы затронутой части. Перед коммитом — pnpm check, для HTTP API также pnpm test:e2e. Проверяем diff, включаем исходники, конфигурации, шаблоны окружения и корневой lockfile. Секреты, runtime-данные и сборки исключены .gitignore.

Фундамент зафиксирован в main. Новые задачи выполняются в отдельных feature-ветках; frontend-макет главной ведётся в feat/home-page-layout. Коммиты выполняются по запросу; push выполняет владелец репозитория. [Задачи](tasks.md), [план](../roadmap/roadmap.md), [история](changelog.md).

## Интеграционные тесты

Создайте отдельную пустую локальную БД с именем, оканчивающимся на _test. Примените к ней миграции, задав DATABASE_URL, затем передайте её URL как TEST_DATABASE_URL в pnpm test:integration. Секрет задаётся локально через окружение, а не коммитится в файл теста. Suite отказывается запускаться без отдельного TEST_DATABASE_URL или при NODE_ENV=production. Создаются и удаляются только случайные ID тестовых записей; reset/truncate не используются.

HTTP e2e-тесты проверяют UUID, скрытие черновиков, allowlist полей и безопасные ошибки. Integration suite дополнительно проверяет настоящие связи, CHECK-ограничения, приватность геометрии и публикацию на трёх уровнях. Тесты web ещё не настроены; страница проверена вручную через production-сборку.

## Перед production

Миграции выполняются отдельной DB-ролью. У runtime-роли API — минимальные необходимые права; для текущего read-only endpoint достаточно SELECT на таблицах недвижимости. Локальный пользователь Compose не является production-настройкой. Для удалённой БД нужны защищённое соединение с проверкой сертификата и закрытый сетевой доступ. API по умолчанию слушает 127.0.0.1; HOST задаётся явно при развёртывании. CORS для браузерной авторизации будет настроен отдельно, wildcard сейчас не включён.

## Swagger API

После запуска API откройте http://127.0.0.1:4000/docs. JSON-схема — /docs/openapi.json. Правила включения и содержание описаны в [контракте API](../specs/public-apartment-api.md#swagger--openapi). В production документация по умолчанию отсутствует. Флаг SWAGGER_ENABLED можно задать в apps/api/.env или окружении процесса.

### Публичный frontend-макет

Маршруты `/`, `/catalog`, `/map` работают без API. Навигация Header/Footer ведёт между страницами; демо квартиры требует ранее настроенного API. Desktop Header — фиксированный островок, на телефоне используется Sheet.
