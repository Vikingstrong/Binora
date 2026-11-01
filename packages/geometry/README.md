# @binora/geometry

Чистая проверка и расчёт стен из JSON v1. Единицы — метры; линия стены проходит посередине толщины. Общие углы задаются общими ID точек.

```ts
import { generateWallBoxes } from '@binora/geometry';

const boxes = generateWallBoxes(input);
// Для каждого box будущий адаптер создаёт BoxGeometry(...box.size),
// устанавливает position и rotation.y = box.rotationY.
```

API принимает объект после JSON.parse и выбрасывает GeometryValidationError с путём ошибочного поля. Результат — параметры блоков, не Mesh и не сохранённая планировка. Исходный объект не изменяется.

Пример — examples/room.json. Контракт и ограничения — ../../docs/specs/floor-plan-geometry.md.

Node 24: `node --test packages/geometry/test/*.test.mjs` из корня репозитория. С зависимостями: `pnpm --filter @binora/geometry test` и `pnpm --filter @binora/geometry typecheck`. Пакет использует исходный TypeScript; сборка в JavaScript для API будет определена при его подключении.

Проверено: 35 тестов геометрии, проверка типов пакета; общие lint/typecheck и 47 модульных тестов проекта прошли. `pnpm check` остановился на web build: окружение не смогло загрузить существующий Onest из Google Fonts. HTTP API и БД в этом этапе не меняются.

## Логика редактора

Импорт из `@binora/geometry/editor`: `GeometryEditor`, `applyCommands`, `snapPosition`. Операции и ограничения — [wall-editor-core](../../docs/specs/wall-editor-core.md). UI и хранение на backend не входят в модуль.
