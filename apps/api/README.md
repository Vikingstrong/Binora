# Binora API

NestJS API с Prisma 7 и PostgreSQL. GET /apartments/:id возвращает опубликованную квартиру по явному списку полей. В feat/auth реализованы аккаунты, серверные сессии и права ролей. Запись недвижимости и приватный 3D-доступ ещё не реализованы.

Запуск из корня: pnpm dev:api. Адрес по умолчанию — http://127.0.0.1:4000. Скопируйте .env.example в .env внутри apps/api, укажите локальный DATABASE_URL и примените миграции. См. [инструкцию](../../docs/development/README.md).

[Контракт публичного API](../../docs/specs/public-apartment-api.md) · [Модель данных](../../docs/specs/data-model.md) · [Архитектура](../../docs/architecture/README.md).

Swagger после запуска API: http://127.0.0.1:4000/docs. JSON — /docs/openapi.json. В production выключен по умолчанию; SWAGGER_ENABLED=false отключает явно.

Авторизация: `/auth/register`, `/auth/login`, `/auth/logout`, `/auth/me`, Owner `/auth/admins/:userId`, scoped `/auth/company/:developerId`. Контракт — docs/specs/auth-api.md. `WEB_ORIGIN` должен совпадать с `APP_ORIGIN` web. Перед использованием новой авторизации явно примените миграцию; агент не применяет её к рабочей БД.
