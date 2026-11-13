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

- [0017 — контур пола и общие вершины стен](0017-floor-contour-wall-junctions.md).

- [0018 — обычные и панорамные окна с остеклением](0018-window-glazing.md).

- [0019 — входные и межкомнатные двери, интерактивность](0019-interactive-doors.md).

- [0020 — материалы поверхностей и физический масштаб](0020-surface-materials.md).

- [0021 — редактирование материалов внутри живой 3D-сцены](0021-in-place-material-editing.md).

- [0022 — ручные комнаты и внутренние границы](0022-rooms.md).

- [0023 — общий масштаб по площадям комнат и внутренние размеры](0023-room-area-calibration.md).

- [0024 — исходная и личная мебель, мобильное управление](0024-furniture-layouts.md).

- [ADR-0028 — общий snapshot окружения ЖК](0028-shared-project-environment.md).


[ADR-0029: размещение квартир на схеме этажа](0029-floor-layout-assembly.md).


[ADR-0030: общий контракт редакторов](0030-editor-interaction-contract.md).
