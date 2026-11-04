"use client";
import { useEffect, useId, useRef, useState } from "react";
import {
  MATERIAL_CATALOG,
  materialDefinition,
  type FloorPlanGeometry,
  type SurfaceMaterial,
} from "@binora/geometry";
import { applyCommands, type EditorCommand } from "@binora/geometry/editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  materialCommands,
  targetMaterial,
  type MaterialTarget,
} from "./material-target";
import { materialCanvas } from "./surface-materials";

function Sample({
  id,
  compact,
}: {
  id: SurfaceMaterial["id"];
  compact?: boolean;
}) {
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const canvas = materialCanvas(id);
    canvas.className = "h-full w-full object-cover";
    host.current?.appendChild(canvas);
    return () => canvas.remove();
  }, [id]);
  return (
    <span
      ref={host}
      aria-hidden="true"
      className={`block ${compact ? "h-6" : "h-12"} w-full overflow-hidden rounded-sm border`}
    />
  );
}
export type MaterialPreview = {
  source: FloorPlanGeometry;
  geometry: FloorPlanGeometry;
} | null;
export function MaterialPanel({
  geometry,
  wallId,
  commit,
  onPreview,
}: {
  geometry: FloorPlanGeometry;
  wallId?: string;
  commit: (commands: EditorCommand[]) => boolean;
  onPreview: (preview: MaterialPreview) => void;
}) {
  const [choice, setChoice] = useState("default-wall");
  const [open, setOpen] = useState(false);
  const wall = geometry.walls.find((w) => w.id === wallId);
  const roomOptions = (geometry.rooms ?? [])
    .filter((r) => !r.review)
    .map((r) => ({
      key: `room-${r.id}`,
      label: `${r.name} · пол`,
      target: { kind: "room" as const, roomId: r.id },
    }));
  const options: { key: string; label: string; target: MaterialTarget }[] = [
    ...(
      [
        ["wall", "Все стены"],
        ["floor", "Весь пол"],
        ["doorLeaf", "Все дверные полотна"],
        ["doorFrame", "Все дверные рамы"],
        ["windowFrame", "Все оконные профили"],
      ] as const
    ).map(([slot, label]) => ({
      key: `default-${slot}`,
      label,
      target: { kind: "default" as const, slot },
    })),
    ...(wall
      ? [
          ...(
            [
              ["both", "Обе стороны стены"],
              ["sideB", "Сторона 1 стены"],
              ["sideA", "Сторона 2 стены"],
            ] as const
          ).map(([side, label]) => ({
            key: `wall-${side}`,
            label,
            target: { kind: "wall" as const, wallId: wall.id, side },
          })),
          ...(wall.doors ?? []).flatMap((d, index) =>
            !d.type || d.type === "passage"
              ? []
              : (["leaf", "frame"] as const).map((slot) => ({
                  key: `door-${index}-${slot}`,
                  label: `Дверь ${index + 1} · ${slot === "leaf" ? "полотно" : "рама"}`,
                  target: {
                    kind: "door" as const,
                    wallId: wall.id,
                    index,
                    slot,
                  },
                })),
          ),
          ...(wall.windows ?? []).map((_, index) => ({
            key: `window-${index}`,
            label: `Окно ${index + 1} · профиль`,
            target: { kind: "window" as const, wallId: wall.id, index },
          })),
        ]
      : []),
    ...roomOptions,
  ];
  const option = options.find((o) => o.key === choice) ?? options[0]!;
  const targetKey = JSON.stringify(option.target);
  return (
    <details
      className="rounded-lg border bg-card p-4"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer font-semibold">
        Материалы{" "}
        <span className="font-normal text-muted-foreground">
          · стены, пол, двери и окна
        </span>
      </summary>
      {open && (
        <div className="mt-4 space-y-4">
          <p className="text-sm text-muted-foreground">
            Задайте общий материал или отделку выбранного объекта. Выбор образца
            виден в 3D ниже. После применения сохраните проект или скачайте
            JSON.
          </p>
          <label className="block space-y-2 text-sm">
            Что изменить
            <select
              className="h-11 w-full rounded-lg border bg-field px-3 text-field-foreground"
              value={option.key}
              onChange={(e) => setChoice(e.target.value)}
            >
              <optgroup label="Общие материалы">
                {options.slice(0, 5).map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </optgroup>
              {wall && (
                <optgroup
                  label={`Выбранная стена ${geometry.walls.indexOf(wall) + 1}`}
                >
                  {options
                    .slice(5, options.length - roomOptions.length)
                    .map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                </optgroup>
              )}
              {!!roomOptions.length && (
                <optgroup label="Пол комнат">
                  {roomOptions.map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.label}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
          {!wall && (
            <p className="text-sm text-muted-foreground">
              Для отдельной поверхности выберите стену на плане. Пол комнаты
              можно выбрать в этом списке или прямо в 3D.
            </p>
          )}
          <MaterialForm
            key={`${wallId}-${option.key}-${JSON.stringify(geometry)}`}
            geometry={geometry}
            targetKey={targetKey}
            commit={commit}
            onPreview={onPreview}
          />
        </div>
      )}
    </details>
  );
}
export function MaterialForm({
  geometry,
  targetKey,
  compact = false,
  commit,
  onPreview,
}: {
  geometry: FloorPlanGeometry;
  targetKey: string;
  compact?: boolean;
  commit: (commands: EditorCommand[]) => boolean;
  onPreview: (preview: MaterialPreview) => void;
}) {
  const target = JSON.parse(targetKey) as MaterialTarget;
  const current = targetMaterial(geometry, target);
  const [value, setValue] = useState<SurfaceMaterial>(
    current.own ?? current.inherited ?? { id: "white" },
  );
  const [dirty, setDirty] = useState(false);
  const errorId = useId();
  const [dimensions, setDimensions] = useState({
    width: String((value.width ?? materialDefinition(value.id).width) * 100),
    height: String((value.height ?? materialDefinition(value.id).height) * 100),
  });
  useEffect(() => {
    if (dirty)
      onPreview({
        source: geometry,
        geometry: applyCommands(
          geometry,
          materialCommands(
            geometry,
            JSON.parse(targetKey) as MaterialTarget,
            value,
          ),
        ),
      });
    return () => onPreview(null);
  }, [geometry, targetKey, value, dirty, onPreview]);
  const def = materialDefinition(value.id);
  const error =
    def.pattern !== "solid" &&
    Object.values(dimensions).some(
      (v) =>
        !v || !Number.isFinite(Number(v)) || Number(v) < 1 || Number(v) > 10000,
    )
      ? "Размер повтора — от 1 до 10 000 см."
      : "";
  function change(next: SurfaceMaterial) {
    setValue(next);
    setDirty(true);
  }
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (commit(materialCommands(geometry, target, value))) {
          setDirty(false);
          onPreview(null);
        }
      }}
    >
      <p className="text-sm text-muted-foreground" role="status">
        {current.mixed
          ? "На сторонах разные материалы. Применение заменит оба."
          : current.own
            ? `Задан: ${materialDefinition(current.own.id).name}`
            : current.inherited
              ? `Общий материал: ${materialDefinition(current.inherited.id).name}`
              : "Исходный материал модели"}
      </p>
      <div
        role="group"
        aria-label="Каталог материалов"
        className={
          compact
            ? "grid grid-cols-4 gap-1"
            : "grid grid-cols-2 gap-2 sm:grid-cols-4"
        }
      >
        {MATERIAL_CATALOG.map((m) => (
          <Button
            type="button"
            key={m.id}
            variant="outline"
            className="h-auto min-w-0 flex-col gap-2 whitespace-normal p-2 text-center aria-pressed:border-primary aria-pressed:outline-solid aria-pressed:outline-2 aria-pressed:outline-primary"
            aria-pressed={
              value.id === m.id &&
              (dirty ||
                (!current.mixed && (!!current.own || !!current.inherited)))
            }
            onClick={() => {
              change({ id: m.id });
              setDimensions({
                width: String(m.width * 100),
                height: String(m.height * 100),
              });
            }}
          >
            <Sample id={m.id} compact={compact} />
            <span className={compact ? "text-xs" : "text-sm"}>{m.name}</span>
          </Button>
        ))}
      </div>
      {def.pattern !== "solid" && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">
            Масштаб и направление · {dimensions.width} × {dimensions.height} см
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {(["width", "height"] as const).map((key) => (
              <label key={key} className="space-y-2 text-sm">
                {key === "width" ? "Ширина повтора, см" : "Длина повтора, см"}
                <Input
                  type="number"
                  min="1"
                  max="10000"
                  step="any"
                  required
                  value={dimensions[key]}
                  aria-invalid={!!error}
                  aria-describedby={error ? errorId : undefined}
                  onChange={(e) => {
                    const next = { ...dimensions, [key]: e.target.value };
                    setDimensions(next);
                    if (
                      Object.values(next).every(
                        (v) =>
                          v &&
                          Number.isFinite(Number(v)) &&
                          Number(v) >= 1 &&
                          Number(v) <= 10000,
                      )
                    )
                      change({
                        ...value,
                        width: Number(next.width) / 100,
                        height: Number(next.height) / 100,
                      });
                  }}
                />
              </label>
            ))}
            <label className="space-y-2 text-sm">
              Поворот
              <select
                className="h-11 w-full rounded-lg border bg-field px-3"
                value={value.rotation ?? 0}
                onChange={(e) =>
                  change({ ...value, rotation: Number(e.target.value) })
                }
              >
                {[0, 90, 180, 270].map((n) => (
                  <option key={n} value={n}>
                    {n}°
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Это размер одного повторяемого фрагмента. Изменение стены не
            растягивает рисунок.
          </p>
        </details>
      )}
      {dirty && (
        <p className="text-sm text-muted-foreground">
          {compact
            ? "Предпросмотр · нажмите «Применить материал»."
            : "Предпросмотр · ещё не применено. При смене поверхности или закрытии панели выбор отменяется."}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div
        className={
          compact
            ? "sticky bottom-0 flex flex-wrap gap-2 border-t bg-card pt-2"
            : "flex flex-wrap gap-2"
        }
      >
        <Button type="submit" disabled={!dirty || !!error}>
          Применить материал
        </Button>
        {dirty && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setValue(current.own ?? current.inherited ?? { id: "white" });
              setDirty(false);
              const m = current.own ??
                current.inherited ?? { id: "white" as const };
              setDimensions({
                width: String(
                  (m.width ?? materialDefinition(m.id).width) * 100,
                ),
                height: String(
                  (m.height ?? materialDefinition(m.id).height) * 100,
                ),
              });
              onPreview(null);
            }}
          >
            Отменить выбор
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          disabled={!current.own && !current.mixed}
          onClick={() => {
            if (commit(materialCommands(geometry, target, null))) {
              onPreview(null);
              setDirty(false);
            }
          }}
        >
          {target.kind === "default"
            ? "Вернуть исходный"
            : "Использовать общий"}
        </Button>
      </div>
    </form>
  );
}
