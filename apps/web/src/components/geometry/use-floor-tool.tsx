"use client";
import { useRef, useState, type RefObject, type PointerEvent } from "react";
import {
  generateFloorOutline,
  validOutline,
  type FloorPlanGeometry,
} from "@binora/geometry";
import type { EditorCommand } from "@binora/geometry/editor";
import { continueContour } from "./contour-edit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLengthUnit } from "./length-unit";
import {
  notchFloor,
  cutFloorCorner,
  floorProjection,
  type FloorPoint as Point,
} from "./floor-edit";
type Drag = {
  pointer: number;
  index: number;
  kind: "vertex" | "notch";
  grab: Point;
  original: Point[];
  next: Point[];
  draft: boolean;
  moved: boolean;
  valid: boolean;
};
export function useFloorTool(
  plan: FloorPlanGeometry,
  active: boolean,
  visible: boolean,
  width: number,
  board: RefObject<SVGSVGElement | null>,
  commit: (commands: EditorCommand[]) => boolean,
) {
  const { unit, factor } = useLengthUnit();
  const [draft, setDraft] = useState<Point[] | null>(null),
    [preview, setPreview] = useState<Point[] | null>(null),
    [selected, setSelected] = useState<number | null>(null),
    [edge, setEdge] = useState<number | null>(null),
    [mode, setMode] = useState<"edit" | "notch">("edit"),
    [error, setError] = useState(""),
    [invalid, setInvalid] = useState(false);
  const draftPast = useRef<(Point[] | null)[]>([]),
    draftFuture = useRef<(Point[] | null)[]>([]);
  function recordDraft(next: Point[]) {
    draftPast.current.push(draft);
    draftPast.current = draftPast.current.slice(-100);
    draftFuture.current = [];
    setDraft(next);
  }
  function history(redo = false) {
    if (!active) return false;
    const stack = redo ? draftFuture.current : draftPast.current;
    if (!stack.length) return draft !== null;
    const next = stack.pop()!;
    (redo ? draftPast : draftFuture).current.push(draft);
    setDraft(next);
    setPreview(null);
    setError("");
    setSelected(null);
    return true;
  }
  const drag = useRef<Drag | null>(null);
  const points = draft ?? plan.floor?.outline ?? [];
  const shown = preview ?? points;
  function position(e: { clientX: number; clientY: number }) {
    const svg = board.current,
      m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const p = svg.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    const v = p.matrixTransform(m.inverse());
    return { x: v.x, z: v.y };
  }
  function cancel() {
    drag.current = null;
    draftPast.current = [];
    draftFuture.current = [];
    setPreview(null);
    setDraft(null);
    setError("");
    setInvalid(false);
    setSelected(null);
    setEdge(null);
  }
  function apply(next: Point[]) {
    if (next.length > 256) {
      setError("Допускается до 256 вершин");
      return false;
    }
    if (draft !== null) {
      recordDraft(next);
      setError("");
      return true;
    }
    if (!validOutline(next)) {
      setError(
        "Контур пересекается или вырожден. Измените положение точек либо размер выреза.",
      );
      return false;
    }
    return commit([{ type: "setFloor", floor: { outline: next } }]);
  }
  function finish() {
    if (draft && validOutline(draft)) {
      if (commit([{ type: "setFloor", floor: { outline: draft } }])) {
        setDraft(null);
        draftPast.current = [];
        draftFuture.current = [];
        setSelected(null);
      }
    } else setError("Нужны хотя бы 3 разные точки и контур без пересечений");
  }
  function click(p: Point) {
    if (!active) return false;
    if (draft !== null) {
      if (draft.length < 256) {
        recordDraft([...draft, p]);
        setSelected(draft.length);
      }
      return true;
    }
    if (!plan.floor) {
      recordDraft([p]);
      setSelected(0);
    }
    return true;
  }
  function begin(
    e: PointerEvent<SVGElement>,
    index: number,
    kind: "vertex" | "notch",
  ) {
    if (!e.isPrimary || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const grab = position(e);
    if (!grab) return;
    setError("");
    if (kind === "vertex") {
      setSelected(index);
      setEdge(null);
    } else {
      setEdge(index);
      setSelected(null);
      if (mode !== "notch") return;
    }
    const original = points.map((p) => ({ ...p }));
    drag.current = {
      pointer: e.pointerId,
      index,
      kind,
      grab,
      original,
      next: original,
      draft: draft !== null,
      moved: false,
      valid: true,
    };
    board.current?.focus({ preventScroll: true });
    board.current?.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return false;
    const p = position(e);
    if (!p) return true;
    d.moved ||= Math.hypot(p.x - d.grab.x, p.z - d.grab.z) > 1e-5;
    try {
      if (d.kind === "vertex") {
        const v = d.original[d.index]!;
        d.next = d.original.map((v0, i) =>
          i === d.index
            ? { x: v.x + p.x - d.grab.x, z: v.z + p.z - d.grab.z }
            : v0,
        );
      } else {
        const from = floorProjection(d.original, d.index, d.grab),
          to = floorProjection(d.original, d.index, p);
        d.next = notchFloor(
          d.original,
          d.index,
          from.along,
          to.along,
          to.depth,
        );
      }
      d.valid = d.next.length <= 256 && (d.draft || validOutline(d.next));
      setPreview(d.next);
      setInvalid(!d.valid);
    } catch {
      d.valid = false;
      setInvalid(true);
    }
    return true;
  }
  function release(e: PointerEvent<SVGSVGElement>) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return false;
    drag.current = null;
    setPreview(null);
    setInvalid(false);
    if (!d.moved && d.kind === "vertex" && !d.draft) {
      recordDraft(continueContour(d.original, d.index));
      setSelected(d.original.length - 1);
      return true;
    }
    if (d.moved) {
      if (d.valid) {
        if (d.draft) recordDraft(d.next);
        else apply(d.next);
      } else
        setError(
          "Такой вырез или перенос пересекает контур. Попробуйте меньший размер.",
        );
    }
    return true;
  }
  function insert(i: number, p?: Point) {
    const a = points[i]!,
      b = points[(i + 1) % points.length]!;
    const next = [...points];
    next.splice(i + 1, 0, p ?? { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
    if (apply(next)) setSelected(i + 1);
  }
  function deleteSelected() {
    if (!active || selected === null || !points[selected]) return false;
    if (draft === null && points.length <= 3) {
      setError("Нельзя оставить меньше трёх вершин замкнутого пола.");
      return true;
    }
    if (apply(points.filter((_, i) => i !== selected))) setSelected(null);
    return true;
  }
  const vertex = selected === null ? null : points[selected];
  const controls = active ? (
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <h2 className="font-semibold">Редактор пола</h2>
      <p className="text-sm text-muted-foreground">
        Тяните круглые точки, чтобы менять форму. Нажмите «+» на ребре для новой
        точки. Уже поставленные точки можно двигать и во время рисования. Вырез
        на ребре: зажмите ребро и протяните прямоугольник внутрь пола; внешний
        прямой угол можно вырезать через панель выбранной точки.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          aria-pressed={mode === "edit"}
          variant={mode === "edit" ? "default" : "outline"}
          onClick={() => setMode("edit")}
        >
          Править точки
        </Button>
        <Button
          aria-pressed={mode === "notch"}
          disabled={draft !== null || !plan.floor}
          variant={mode === "notch" ? "default" : "outline"}
          onClick={() => {
            setMode("notch");
            setSelected(null);
          }}
        >
          Вырез на ребре
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            setDraft([]);
            setMode("edit");
            setSelected(null);
            setError("");
          }}
        >
          Нарисовать заново
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            const o = generateFloorOutline(plan);
            if (o) {
              setMode("edit");
              commit([{ type: "setFloor", floor: { outline: o } }]);
            }
          }}
        >
          Взять текущий пол за основу
        </Button>
        <Button
          variant="outline"
          disabled={!plan.floor}
          onClick={() => commit([{ type: "setFloor", floor: null }])}
        >
          Вернуть автоматический пол
        </Button>
      </div>
      {draft !== null && (
        <div className="flex flex-wrap gap-2">
          <Button disabled={draft.length < 3} onClick={finish}>
            Замкнуть контур ({draft.length})
          </Button>
          <Button
            variant="outline"
            disabled={!draft.length}
            onClick={() => {
              recordDraft(draft.slice(0, -1));
              setSelected(null);
            }}
          >
            Убрать последнюю точку
          </Button>
          <Button variant="outline" onClick={cancel}>
            Отменить рисование
          </Button>
        </div>
      )}
    </section>
  ) : null;
  const properties = active ? (
    <section className="space-y-3 rounded-lg border bg-card p-4">
      {" "}
      {vertex && selected !== null && (
        <div className="space-y-3 border-t pt-3">
          <form
            key={`${unit}-${selected}-${vertex.x}-${vertex.z}`}
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              apply(
                points.map((p, i) =>
                  i === selected
                    ? {
                        x: Number(f.get("x")) / factor,
                        z: Number(f.get("z")) / factor,
                      }
                    : p,
                ),
              );
            }}
          >
            <span>Точка пола {selected + 1}</span>
            <label>
              X, {unit}
              <Input
                name="x"
                type="number"
                step="any"
                className="w-28"
                defaultValue={vertex.x * factor}
                required
              />
            </label>
            <label>
              Z, {unit}
              <Input
                name="z"
                type="number"
                step="any"
                className="w-28"
                defaultValue={vertex.z * factor}
                required
              />
            </label>
            <Button>Применить координаты</Button>
            <Button
              type="button"
              variant="outline"
              disabled={draft === null && points.length <= 3}
              onClick={deleteSelected}
            >
              Удалить точку пола
            </Button>
          </form>
          {draft === null && (
            <form
              key={`corner-${unit}-${selected}`}
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                try {
                  if (
                    apply(
                      cutFloorCorner(
                        points,
                        selected,
                        Number(f.get("w")) / factor,
                        Number(f.get("d")) / factor,
                      ),
                    )
                  )
                    setSelected(null);
                } catch (err) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : "Невозможно вырезать угол",
                  );
                }
              }}
            >
              <label>
                Вдоль предыдущего ребра, {unit}
                <Input
                  name="w"
                  type="number"
                  min="0.001"
                  step="any"
                  defaultValue={factor}
                  required
                  className="w-36"
                />
              </label>
              <label>
                Вдоль следующего ребра, {unit}
                <Input
                  name="d"
                  type="number"
                  min="0.001"
                  step="any"
                  defaultValue={factor}
                  required
                  className="w-36"
                />
              </label>
              <Button>Вырезать угол</Button>
            </form>
          )}
        </div>
      )}
      {edge !== null && (
        <div className="flex flex-wrap items-center gap-2">
          <span>Ребро пола {edge + 1}</span>
          <Button variant="outline" onClick={() => insert(edge)}>
            Добавить точку на ребро
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        Delete удаляет выбранную точку. Фиолетовый — пол, красный — недопустимое
        изменение. Esc отменяет действие. Подтверждённые изменения: Ctrl+Z /
        Ctrl+Shift+Z. Высота пола — 0 м.
      </p>
    </section>
  ) : null;
  const color = invalid ? "var(--destructive)" : "var(--editor-floor)";
  const overlay =
    visible && shown.length ? (
      <g>
        <polygon
          points={shown.map((p) => `${p.x},${p.z}`).join(" ")}
          fill={color}
          fillOpacity="0.12"
          stroke={color}
          strokeWidth={width / 350}
          pointerEvents="none"
          strokeDasharray={
            draft !== null ? `${width / 100} ${width / 150}` : undefined
          }
        />
        {active &&
          shown.map((a, i) => {
            const b = shown[(i + 1) % shown.length]!;
            if (shown.length < 2 || (draft !== null && i === shown.length - 1))
              return null;
            return (
              <g key={`edge-${i}`}>
                <line
                  x1={a.x}
                  y1={a.z}
                  x2={b.x}
                  y2={b.z}
                  stroke="transparent"
                  strokeWidth="18"
                  vectorEffect="non-scaling-stroke"
                  onPointerDown={(e) => begin(e, i, "notch")}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    const p = position(e);
                    if (p) insert(i, p);
                  }}
                />
                {mode === "edit" && (
                  <g
                    role="button"
                    tabIndex={0}
                    aria-label={`Добавить точку на ребро ${i + 1}`}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      insert(i);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        insert(i);
                      }
                    }}
                  >
                    <circle
                      cx={(a.x + b.x) / 2}
                      cy={(a.z + b.z) / 2}
                      r={width / 105}
                      fill="var(--card)"
                      stroke={color}
                      strokeWidth={width / 400}
                    />
                    <text
                      x={(a.x + b.x) / 2}
                      y={(a.z + b.z) / 2}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={width / 55}
                      fill={color}
                      pointerEvents="none"
                    >
                      +
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        {active &&
          shown.map((p, i) => (
            <circle
              key={`vertex-${i}`}
              role="button"
              tabIndex={0}
              aria-label={`Точка пола ${i + 1}`}
              cx={p.x}
              cy={p.z}
              r={width / (i === selected ? 65 : 85)}
              fill={color}
              stroke={i === selected ? "var(--foreground)" : "var(--card)"}
              strokeWidth={width / 350}
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => begin(e, i, "vertex")}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (draft !== null && i === 0 && draft.length >= 3) finish();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  if (draft === null) {
                    recordDraft(continueContour(points, i));
                    setSelected(points.length - 1);
                  } else setSelected(i);
                  setEdge(null);
                }
              }}
            />
          ))}
      </g>
    ) : null;
  return {
    controls,
    properties,
    overlay,
    click,
    move,
    release,
    cancel,
    finish,
    history,
    dragging: () => !!drag.current,
    pending: () => draft !== null,
    deleteSelected,
  };
}
