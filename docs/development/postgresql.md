# Локальный PostgreSQL без Docker

`pnpm db:migrate` не запускает PostgreSQL и не создаёт роль подключения: команда Prisma подключается к БД из DATABASE_URL и применяет SQL-миграции. `P1000` означает, что сервер отказал в аутентификации. Причиной может быть неверный пароль, неверная роль или подключение к другому экземпляру сервера.

## Проверка

```bash
pg_isready -h 127.0.0.1 -p 5432
psql -d postgres -c 'SELECT current_user;'
```

Первая команда показывает доступность сервера, но не подтверждает пароль пользователя приложения. Вторая проверяет локальный вход через UNIX socket. Если сервер уже принимает подключения, повторно запускать Docker или PostgreSQL не нужно.

В API DATABASE_URL читается из окружения процесса, затем apps/api/.env. Переменная, экспортированная в терминале, имеет приоритет. Корневой .env не заменяет apps/api/.env при запуске Prisma из apps/api. Не выводите URL с паролем в публичный лог.

## Создать отдельные роль и базу

Если локальный административный вход через `psql -d postgres` работает и роль/база binora ещё не существуют:

```bash
createuser --login --pwprompt binora
createdb --owner=binora binora
```

createuser интерактивно попросит новый пароль для роли приложения. Пароль не попадает в текст команды. Запускайте приложение от отдельной binora, а не от PostgreSQL superuser. Если на вашей системе администратор доступен только через postgres, используйте `sudo -u postgres createuser --login --pwprompt binora` и `sudo -u postgres createdb --owner=binora binora`; запускать весь VS Code от root не требуется.

Если роль уже существует, не создавайте её повторно и не меняйте чужие пароли. Для собственного локального проекта пароль можно задать интерактивно из административной psql-сессии командой `\password binora`. Существующую БД не удаляйте и не пересоздавайте ради ошибки подключения.

В apps/api/.env укажите этот же пароль:

```dotenv
DATABASE_URL="postgresql://binora:YOUR_URL_ENCODED_PASSWORD@127.0.0.1:5432/binora"
```

Замените placeholder своим локальным паролем. Символы, имеющие значение в URI, должны быть percent-encoded; например `@` → `%40`, `#` → `%23`, `%` → `%25`. Не коммитьте настоящий .env.

Проверьте TCP-подключение с запросом пароля, затем миграции:

```bash
psql -h 127.0.0.1 -p 5432 -U binora -d binora -W -c 'SELECT 1;'
pnpm --filter api db:migrate
pnpm dev
```

Если psql подключается, а Prisma нет, проверьте пароль/URI-encoding в apps/api/.env и отсутствие старого exported DATABASE_URL. Для локальной роли, которой принадлежит БД, migrations deploy может создавать таблицы. В production runtime и migration DB-роли разделяются.

[Документация psql](https://www.postgresql.org/docs/current/app-psql.html) · [строки подключения](https://www.postgresql.org/docs/current/libpq-connect.html).
