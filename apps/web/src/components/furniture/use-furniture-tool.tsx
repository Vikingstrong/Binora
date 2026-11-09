"use client";
import { useMemo, useRef, useState } from "react";
import {
  FURNITURE_CATALOG,
  furnitureDefinition,
  furnitureFootprint,
  furniturePlacementCheck,
  snapFurniture,
  type PlanFurniture,
  type FloorPlanGeometry,
  type FurnitureModel,
} from "@binora/geometry";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FurnitureInteraction } from "./scene-furniture";
const normalize = (n: number) =>
  ((((n + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
export function useFurnitureTool(
  plan: FloorPlanGeometry,
  active: boolean,
  commit: (items: readonly PlanFurniture[]) => boolean,
  visible = true,
  compact = false,
) {
  const drag2d = useRef<{ x: number; z: number } | null>(null);
  const focusScene = useRef<(() => void) | null>(null);
  const [properties, setProperties] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<PlanFurniture | null>(null);
  const [placed, setPlaced] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [snap, setSnap] = useState(true);
  const [catalog, setCatalog] = useState(true);
  const [error, setError] = useState("");
  const items = plan.furniture ?? [];
  const chosen = items.find((f) => f.id === selected);
  const check = useMemo(() => furniturePlacementCheck(plan), [plan]);
  const inspect = (f: PlanFurniture) => {
    if (f.width < 0.1 || f.length < 0.1 || f.width > 20 || f.length > 20)
      return { error: "Размеры должны быть от 10 до 2000 см", warnings: [] };
    try {
      return check(f, items);
    } catch {
      return {
        error:
          "Не удалось проверить пересечения с планировкой. Попробуйте другое положение предмета.",
        warnings: [],
      };
    }
  };
  const validation = draft && placed ? inspect(draft) : null;
  function cancel() {
    drag2d.current = null;
    setDraft(null);
    setPlaced(false);
    setDragging(false);
    setError("");
  }
  function select(id: string | null) {
    if (draft) return;
    setSelected(id);
    setCatalog(false);
    setError("");
  }
  function start(model: FurnitureModel) {
    const m = furnitureDefinition(model);
    setDraft({
      id: crypto.randomUUID(),
      model,
      x: 0,
      z: 0,
      width: m.width,
      length: m.length,
      yaw: 0,
    });
    setPlaced(false);
    setSelected(null);
    setCatalog(false);
    setProperties(false);
    setError("");
    focusScene.current?.();
  }
  function edit(showProperties = false) {
    setProperties(showProperties);
    if (!showProperties) focusScene.current?.();
    if (chosen) {
      const { review: _review, ...rest } = chosen;
      void _review;
      setDraft(rest);
      setPlaced(true);
      setError("");
    }
  }
  function position(p: { x: number; z: number }) {
    if (!draft) return;
    const next = { ...draft, ...p };
    setDraft(snap ? snapFurniture(plan, next) : next);
    setPlaced(true);
    setError("");
  }
  function apply() {
    if (!draft || !placed) return;
    if (validation?.error) {
      setError(validation.error);
      return;
    }
    const next = items.some((f) => f.id === draft.id)
      ? items.map((f) => (f.id === draft.id ? draft : f))
      : [...items, draft];
    if (commit(next)) {
      setSelected(draft.id);
      cancel();
    } else setError("Предмет не сохранён. Проверьте сообщение редактора.");
  }
  const interaction: FurnitureInteraction = {
    enabled: active,
    selectedId: selected,
    draft: placed ? draft : null,
    placing: !!draft,
    onPick: select,
    onPosition: position,
    onDragging: setDragging,
    onCancel: cancel,
    onFocusReady: (focus) => {
      focusScene.current = focus;
    },
    invalid: !!validation?.error,
  };
  const inspector = active && (
    <section
      aria-label="Расстановка мебели"
      className={
        compact && !catalog && !chosen && !draft
          ? "text-right"
          : `${compact ? "space-y-1" : "space-y-3"} rounded-lg border bg-card/95 p-3 text-card-foreground`
      }
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          cancel();
        }
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3
          className={
            compact && !catalog && !chosen && !draft
              ? "hidden"
              : "font-semibold"
          }
        >
          {draft
            ? furnitureDefinition(draft.model).name
            : chosen
              ? furnitureDefinition(chosen.model).name
              : "Мебель"}
        </h3>
        {!draft && (catalog || chosen) && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Скрыть панель мебели"
            onClick={() => {
              setSelected(null);
              setCatalog(false);
            }}
          >
            <X aria-hidden="true" />
          </Button>
        )}
        {!draft && (!compact || (!catalog && !chosen)) && (
          <Button
            type="button"
            variant="outline"
            className="ml-auto"
            onClick={() => {
              setCatalog(!catalog);
              setSelected(null);
            }}
          >
            Добавить предмет
          </Button>
        )}
      </div>
      {dragging ? (
        <p role="status" className="text-sm">
          Предмет движется по полу. Отпустите палец, затем подтвердите
          положение.
        </p>
      ) : (
        <>
          {!draft && (catalog || (!compact && !chosen)) && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {FURNITURE_CATALOG.map((m) => (
                <Button
                  type="button"
                  key={m.id}
                  className="h-auto min-h-11 whitespace-normal p-2"
                  variant="outline"
                  disabled={items.length >= 128}
                  onClick={() => start(m.id)}
                >
                  {m.name}
                </Button>
              ))}
            </div>
          )}
          {!draft && !!items.length && (!compact || catalog) && (
            <label className="block text-sm">
              Выбранный предмет
              <select
                aria-label="Выбранный предмет мебели"
                value={selected ?? ""}
                onChange={(e) => select(e.target.value || null)}
                className="mt-1 h-11 w-full rounded-lg border bg-field px-2 text-field-foreground"
              >
                <option value="">Выберите на плане или из списка</option>
                {items.map((f, i) => (
                  <option key={f.id} value={f.id}>
                    {furnitureDefinition(f.model).name} · {i + 1}
                    {f.review ? " · проверьте положение" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          {chosen && !draft && (
            <>
              <p className="text-sm">
                {Math.round(chosen.width * 100)} ×{" "}
                {Math.round(chosen.length * 100)} см
                {chosen.review
                  ? " · Проверьте положение после изменения планировки"
                  : ""}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" onClick={() => edit(false)}>
                  Передвинуть
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => edit(true)}
                >
                  Размеры и поворот
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    if (commit(items.filter((f) => f.id !== chosen.id)))
                      setSelected(null);
                  }}
                >
                  Удалить
                </Button>
              </div>
            </>
          )}
          {draft && (
            <>
              {!compact && (
                <p className="text-sm">
                  {placed
                    ? "Потяните предмет пальцем или нажмите на другое место пола."
                    : "Нажмите на пол, куда поставить предмет."}{" "}
                  Камера: два пальца на телефоне; ПКМ — вращение, средняя кнопка
                  — перенос, колесо — масштаб, WASD — движение на ПК.
                </p>
              )}
              {!compact && (
                <p className="text-sm">
                  {Math.round(draft.width * 100)} ×{" "}
                  {Math.round(draft.length * 100)} см
                </p>
              )}
              <details
                open={properties}
                onToggle={(e) => setProperties(e.currentTarget.open)}
              >
                <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">
                  {compact
                    ? `${Math.round(draft.width * 100)} × ${Math.round(draft.length * 100)} см · Размеры`
                    : "Размеры и поворот"}
                </summary>
                <div className="grid grid-cols-2 gap-2">
                  {(["width", "length"] as const).map((k) => (
                    <label className="text-sm" key={k}>
                      {k === "width" ? "Ширина" : "Длина"}, см
                      <Input
                        key={`${draft.id}-${k}`}
                        type="number"
                        inputMode="decimal"
                        min="10"
                        max="2000"
                        step="1"
                        value={Number((draft[k] * 100).toFixed(3))}
                        onChange={(e) => {
                          const value = e.target.valueAsNumber;
                          if (Number.isFinite(value))
                            setDraft({ ...draft, [k]: value / 100 });
                        }}
                      />
                    </label>
                  ))}
                  <label className="text-sm">
                    Поворот, °
                    <Input
                      type="number"
                      inputMode="decimal"
                      step="1"
                      value={Number(((draft.yaw * 180) / Math.PI).toFixed(2))}
                      onChange={(e) => {
                        if (Number.isFinite(e.target.valueAsNumber))
                          setDraft({
                            ...draft,
                            yaw: normalize(
                              (e.target.valueAsNumber * Math.PI) / 180,
                            ),
                          });
                      }}
                    />
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        yaw: normalize(draft.yaw + Math.PI / 2),
                      })
                    }
                  >
                    Повернуть на 90°
                  </Button>
                </div>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={snap}
                    onChange={(e) => setSnap(e.target.checked)}
                  />
                  Привязка к стенам
                </label>
                <details>
                  <summary className="cursor-pointer text-sm">
                    Точное положение без перетаскивания
                  </summary>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {(["x", "z"] as const).map((k) => (
                      <label className="text-sm" key={k}>
                        {k.toUpperCase()}, м
                        <Input
                          type="number"
                          step=".01"
                          value={draft[k]}
                          onChange={(e) => {
                            if (Number.isFinite(e.target.valueAsNumber)) {
                              setDraft({
                                ...draft,
                                [k]: e.target.valueAsNumber,
                              });
                              setPlaced(true);
                            }
                          }}
                        />
                      </label>
                    ))}
                  </div>
                </details>
              </details>
              {!placed && (
                <p role="status" className="text-sm">
                  Нажмите на пол, чтобы выбрать место.
                </p>
              )}
              {validation?.error && (
                <p role="alert" className="text-sm text-destructive">
                  {validation.error}
                </p>
              )}
              {validation?.warnings.map((w) => (
                <p role="status" className="text-sm" key={w}>
                  {w}. Проверьте расстановку.
                </p>
              ))}
              <div className="sticky bottom-0 flex flex-wrap gap-2 bg-card py-2">
                {compact && (
                  <Button
                    type="button"
                    variant="outline"
                    aria-label="Повернуть на 90°"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        yaw: normalize(draft.yaw + Math.PI / 2),
                      })
                    }
                  >
                    90°
                  </Button>
                )}
                <Button
                  type="button"
                  disabled={
                    !placed ||
                    !!validation?.error ||
                    draft.width < 0.1 ||
                    draft.length < 0.1 ||
                    draft.width > 20 ||
                    draft.length > 20
                  }
                  onClick={apply}
                >
                  {items.some((f) => f.id === draft.id)
                    ? "Применить"
                    : "Поставить"}
                </Button>
                <Button type="button" variant="outline" onClick={cancel}>
                  Отмена
                </Button>
              </div>
            </>
          )}
          {!draft && !compact && (
            <p className="text-xs text-muted-foreground">
              Выберите предмет нажатием. Мебель стоит на полу; ковёр можно
              разместить под ней.
            </p>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
  const shown =
    placed && draft
      ? [...items.filter((f) => f.id !== draft.id), draft]
      : items;
  const overlay = (active || visible) && (
    <g>
      {shown.map((f) => {
        const bad = f.review || inspect(f).error;
        return (
          <g
            key={f.id}
            role={active ? "button" : undefined}
            tabIndex={active ? 0 : undefined}
            pointerEvents={active ? "all" : "none"}
            aria-label={`Мебель: ${furnitureDefinition(f.model).name}`}
            onPointerDown={(e) => {
              if (!active || !e.isPrimary || e.button !== 0) return;
              e.stopPropagation();
              if (draft) {
                const matrix = e.currentTarget.ownerSVGElement?.getScreenCTM();
                if (matrix) {
                  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
                    matrix.inverse(),
                  );
                  drag2d.current = { x: f.x - p.x, z: f.z - p.y };
                }
                e.currentTarget.setPointerCapture(e.pointerId);
                position({ x: f.x, z: f.z });
              } else select(f.id);
            }}
            onPointerUp={(e) => {
              drag2d.current = null;
              e.stopPropagation();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                select(f.id);
              }
            }}
          >
            <polygon
              points={furnitureFootprint(f)
                .map((p) => `${p.x},${p.z}`)
                .join(" ")}
              fill={bad ? "var(--destructive)" : "var(--primary)"}
              fillOpacity={f.model === "rug" ? 0.12 : 0.3}
              stroke={bad ? "var(--destructive)" : "var(--editor-selection)"}
              strokeWidth=".02"
              strokeDasharray={draft?.id === f.id ? ".08 .04" : undefined}
            />
            <text
              x={f.x}
              y={f.z}
              textAnchor="middle"
              fontSize=".13"
              fill="var(--foreground)"
              stroke="var(--card)"
              strokeWidth=".025"
              paintOrder="stroke"
              pointerEvents="none"
            >
              {furnitureDefinition(f.model).category}
            </text>
          </g>
        );
      })}
    </g>
  );
  return {
    panel: inspector,
    interaction,
    overlay,
    position,
    move2d: (p: { x: number; z: number }) =>
      position({
        x: p.x + (drag2d.current?.x ?? 0),
        z: p.z + (drag2d.current?.z ?? 0),
      }),
    cancel,
    select,
    pending: !!draft,
  };
}
