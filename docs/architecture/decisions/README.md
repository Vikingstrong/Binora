# Architecture Decision Records

- [0001 — Monorepo и отдельное API](0001-monorepo-and-api.md): accepted.

- [0002 — Prisma и публичные данные](0002-prisma-and-public-data.md): accepted.

- [0003 — Аккаунты и серверные сессии](0003-auth-sessions.md): implemented in feat/auth.

Новые документы называются 0004-short-title.md и далее. В решении указываются дата, статус (proposed / accepted / superseded), контекст, решение, альтернативы и последствия. При замене сохраняется ссылка на новое решение.


- [0010 — Единицы измерения геометрии](0010-geometry-units.md): accepted.
- [0011 — Общие точки и отдельный расчёт стен](0011-wall-geometry.md): accepted.

- [0012 — Ревизии и калибровка редактора](0012-plan-editor-persistence.md): accepted; сохранение и миграции проверены на отдельном PostgreSQL.

- [0014 — Клиентский 3D и доступы](0014-client-3d-access.md): accepted (DEV-033).
- [0013 — Автоматический пол по габаритам стен](0013-automatic-floor.md): accepted; Y=0, производный прямоугольник без изменения JSON/БД.
- [0015 — Дверные проёмы и вход клиента](0015-editor-doors-and-entry.md): accepted; необязательные поля JSON, day/night, zoom под курсором.
- [0016 — Оконные проёмы](0016-window-openings.md): accepted; windows в JSON, отдельный инструмент/слой, стена под подоконником.
