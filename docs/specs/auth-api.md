> Обновление 2026-11-10: продуктовые лимиты 3D отменены. После входа опубликованная квартира с корректной геометрией открывается без баланса, списаний и срока доступа. Личная мебель остаётся привязана к аккаунту. Прежние описания трёх просмотров, 168 часов, пополнения и монетизации просмотров ниже являются историческими и не действуют.

# Авторизация — первый контракт

Реализовано: регистрация, вход, выход, текущий аккаунт и назначение Admin. Источник правил — PRD; политика сессии — ADR-0003. Все ответы ниже no-store; пароль, passwordHash, cookie-token и session digest не входят в JSON ответа.

Браузер использует `/api/auth/...` на web. NestJS слушает `/auth/...`. Изменяющие запросы: Origin строго равен WEB_ORIGIN, Content-Type application/json, X-Binora-Request: 1. POST/PUT/DELETE без них — 403. Для вызовов через Swagger откройте `/docs` на web (например localhost:3000), сначала войдите на сайте и выберите сервер `/api`. UI добавляет custom header, cookie передаётся браузером; права проверяет API. Прямой API Swagger на порту 4000 остаётся пригоден для чтения схемы и публичных GET.

| Метод и путь API | Вход | Успех | Доступ |
| --- | --- | --- | --- |
| POST /auth/register | Только email и password | 201, CurrentUser, cookie | Гость/пользователь; новая учётная запись MEMBER |
| POST /auth/login | Только email и password | 200, CurrentUser, новая cookie | Корректные credentials активного аккаунта |
| DELETE /auth/account | Только password | 204, очистка cookie, удаление User/Session | Текущий пользователь; Owner сначала передаёт роль |
| POST /auth/owner/transfer | `{userId,password}` | 204, обе роли обновлены, сессии обоих отозваны | Действующий OWNER и его текущий пароль |
| GET /auth/me | Session cookie | 200, CurrentUser | Активная неистёкшая сессия |
| POST /auth/logout | JSON `{}` и необязательная cookie | 204, очистка cookie | Идемпотентно, в том числе гость |
| PUT /auth/admins/:userId | `{ "developerId": "UUID" }` или null | 200, CurrentUser назначенного пользователя | Только OWNER; цель не OWNER; существующие сессии сохраняются; права меняются со следующего запроса |
| GET /auth/company/:developerId | Session cookie | 200, `{id,name}` | OWNER либо ADMIN именно этой компании |

CurrentUser: id UUID, email, role MEMBER/ADMIN/OWNER, developerId UUID|null, viewBalance целое ≥ 0. Форма Owner пока принимает UUID; это не готовый кабинет управления компаниями.

Email нормализуется trim/lowercase, допустим ASCII-адрес до 254 символов. Пароль 9–128 символов, не меняется сервером. Дополнительные поля, в том числе role/developerId/viewBalance при регистрации, — 400. Новая регистрация выдаёт три просмотра ровно один раз через создание User; существующий аккаунт не получает повторный бонус.

Ошибки: `{ "error": { "code": "...", "message": "..." } }`. 400 INVALID_REQUEST, 401 UNAUTHENTICATED (одинаковый для неизвестного аккаунта/неверного пароля/неактивного аккаунта), 403 FORBIDDEN, 404 NOT_FOUND, 409 ACCOUNT_UNAVAILABLE или OWNER_TRANSFER_REQUIRED, 429 TOO_MANY_ATTEMPTS с Retry-After: 900, 500 INTERNAL_ERROR, 503 UNAVAILABLE. Существование email может быть выведено из отказа регистрации 409; подтверждение email и anti-enumeration registration flow пока не реализованы. Внутренние ошибки, SQL и значения credentials не возвращаются.

Cookie в development: binora_session; в production: __Host-binora_session (обязательны HTTPS и Secure). Браузер не получает token в JSON. TTL 7 суток и idle timeout 24 часа проверяются БД; чтение me продлевает только idle, а не абсолютный TTL.

Проверки: HTTP boundary, crypto/validation unit, интеграция на отдельной PostgreSQL с применением обеих миграций. Проверены перезапуск API, отзыв и replay сессии, разные компании, запрет второго Owner, конкурентные лимиты и отсутствие повторного бонуса. Полный путь через web проверяется отдельно в браузере.

Удаление не принимает userId/role: дополнительное поле отклоняется. Пароль неверен — 401, sole Owner — 409 OWNER_TRANSFER_REQUIRED. Компании/объекты недвижимости не удаляются. Передача Owner самому себе запрещена, отсутствующая или неактивная цель — 404; первый Owner по-прежнему только локальной командой. Роль хранится в User.role, назначение компании — User.developerId, отдельной таблицы ролей нет.

Swagger на web также проксирует публичные GET `/api` и `/api/apartments/:id`; произвольного прокси к внутреннему API нет. Проверены HTTP-ресурсы UI, схема, cookie forwarding, передача Owner и удаление через web-префикс. Визуальная проверка обновлённого профиля остаётся ограничением текущей среды.
