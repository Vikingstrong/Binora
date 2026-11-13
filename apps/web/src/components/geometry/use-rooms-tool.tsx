"use client";
import { useRef, useState, type RefObject, type PointerEvent } from "react";
import {
  ROOM_TYPES,
  roomArea,
  roomLabelPoint,
  snapRoomVertex,
  type FloorPlanGeometry,
  type PlanRoom,
  type RoomVertex,
  type RoomType,
} from "@binora/geometry";
import { applyCommands, type EditorCommand } from "@binora/geometry/editor";
import { continueContour } from "./contour-edit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { followRoomWallEdges } from "./room-wall-boundary";
import { moveRoomVertex } from "./room-vertex-edit";
import { RoomQuickPanel } from "./room-quick-panel";
import { roomDimensions } from "./room-dimensions";
import { useLengthUnit } from "./length-unit";
type Point = { x: number; z: number };
const roomError = (cause: unknown) =>
  cause instanceof Error
    ? cause.message.replace(/^\$[^:]*:\s*/, "")
    : "Проверьте контур комнаты";
export function useRoomsTool(
  plan: FloorPlanGeometry,
  active: boolean,
  visible: boolean,
  labels: boolean,
  width: number,
  board: RefObject<SVGSVGElement | null>,
  commit: (commands: EditorCommand[]) => boolean,
  quick: { selectable: boolean; select: () => void; scale: (factor: number) => boolean },
) {
  const { factor, unit } = useLengthUnit();
  const [quickOpen, setQuickOpen] = useState(false);
  const [dimensions, setDimensions] = useState(false);
  const [measuring, setMeasuring] = useState(false);
  const [measurement, setMeasurement] = useState<{roomId: string; at: Point; plan: FloorPlanGeometry} | null>(null);
  const [selected, setSelected] = useState<string | null>(null),
    [vertex, setVertex] = useState<number | null>(null),
    [draft, setDraft] = useState<RoomVertex[] | null>(null),
    [closed, setClosed] = useState(false),
    [cursor, setCursor] = useState<Point | null>(null),
    [editing, setEditing] = useState<string | null>(null),
    [preview, setPreview] = useState<RoomVertex[] | null>(null),
    [error, setError] = useState(""),
    [invalid, setInvalid] = useState(false);
  const [draftPast, setDraftPast] = useState<{ points: RoomVertex[]; closed: boolean }[]>([]);
  const [draftFuture, setDraftFuture] = useState<{ points: RoomVertex[]; closed: boolean }[]>([]);
  const cancelledPointer = useRef<number | null>(null);
  const id = useRef<string | null>(null);
  const drag = useRef<{
    pointer: number;
    index: number;
    grab: Point;
    original: readonly RoomVertex[];
    next: RoomVertex[];
    valid: boolean;
    closed: boolean;
    moved: boolean;
  } | null>(null);
  const rooms = plan.rooms ?? [],
    chosen = rooms.find((r) => r.id === selected),
    points = draft ?? chosen?.outline ?? [],
    shown = preview ?? points;
  function position(e: { clientX: number; clientY: number }) {
    const svg = board.current,
      m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const p = svg.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    const q = p.matrixTransform(m.inverse());
    return { x: q.x, z: q.y };
  }
  function snap(point: Point) {
    return snapRoomVertex(
      plan,
      point,
      tolerance(),
      editing ?? selected ?? undefined,
    );
  }
  function tolerance() {
    const m = board.current?.getScreenCTM();
    return m ? 10 / Math.hypot(m.a, m.b) : 0.1;
  }
  function changeDraft(next: RoomVertex[], nextClosed = closed && next.length >= 3) {
    if (draft === null) return;
    setDraftPast([...draftPast.slice(-99), { points: draft, closed }]);
    setDraftFuture([]);
    setDraft(next);
    setClosed(nextClosed);
    setError("");
    setInvalid(false);
  }
  function history(redo = false) {
    if (draft === null) return false;
    const source = redo ? draftFuture : draftPast;
    const next = source.at(-1);
    if (next) {
      if (redo) {
        setDraftFuture(source.slice(0, -1));
        setDraftPast([...draftPast.slice(-99), { points: draft, closed }]);
      } else {
        setDraftPast(source.slice(0, -1));
        setDraftFuture([...draftFuture, { points: draft, closed }]);
      }
      setDraft(next.points);
      setClosed(next.closed);
      setVertex(null);
      setError("");
      setInvalid(false);
    }
    return true;
  }
  function closeOutline() {
    if(draft===null||closed)return;
    if(draft.length<3){setError("Для замкнутого контура нужны минимум три точки");return;}
    const next = fittedOutline(draft);
    const issue = validate(next);
    if (issue) {
      setError(issue);
      setInvalid(true);
      return;
    }
    changeDraft(next, true);
    setCursor(null);
  }
  function deselect() {
    if (drag.current) cancelledPointer.current = drag.current.pointer;
    drag.current = null;
    setPreview(null);
    setVertex(null);
    setCursor(null);
    setQuickOpen(false);
    setMeasuring(false);
    setError("");
    setInvalid(false);
  }
  function cancel() {
    setDraftPast([]);
    setDraftFuture([]);
    setClosed(false);
    setCursor(null);
    drag.current = null;
    setPreview(null);
    setDraft(null);
    setEditing(null);
    setVertex(null);
    setError("");
    setInvalid(false);
  }
  function roomCommands(room: PlanRoom): EditorCommand[] {
    return [
      {
        type: "setRooms",
        rooms: rooms.some((r) => r.id === room.id)
          ? rooms.map((r) => (r.id === room.id ? room : r))
          : [...rooms, room],
      },
    ];
  }
  function candidate(outline: readonly RoomVertex[]): PlanRoom {
    const { review: _review, ...base } = chosen ?? {
      id: id.current ?? "draft",
      name: "Комната",
      type: "other" as const,
      outline: [],
    };
    void _review;
    return { ...base, outline };
  }
  function validate(next: readonly RoomVertex[]) {
    try {
      applyCommands(plan, roomCommands(candidate(next)));
      return null;
    } catch (cause) {
      return roomError(cause);
    }
  }
  function fittedOutline(outline: RoomVertex[]) {
    const issue = validate(outline);
    if (!issue?.includes("захватывает стену")) return outline;
    const fitted = followRoomWallEdges(plan, outline, 0.1);
    return fitted.length <= 128 && !validate(fitted) ? fitted : outline;
  }
  function saveOutline(next: RoomVertex[]) {
    if (draft !== null) {
      changeDraft(next);
      return true;
    }
    const issue = validate(next);
    if (issue) {
      setError(issue);
      return false;
    }
    return commit(roomCommands(candidate(next)));
  }
  function start(copy = false) {
    setDraftPast([]);
    setDraftFuture([]);
    setClosed(copy);
    setCursor(null);
    setError("");
    setVertex(null);
    setPreview(null);
    setInvalid(false);
    if (copy && chosen) {
      setEditing(chosen.id);
      setDraft(chosen.outline.map((p) => ({ ...p })));
    } else {
      setSelected(null);
      setEditing(null);
      id.current = crypto.randomUUID();
      setDraft([]);
    }
  }
  function click(p: Point) {
    if (!active) return false;
    if (draft !== null && !closed && draft.length < 128) {
      const q = snap(p);
      if (draft.length >= 3 && Math.hypot(p.x - draft[0]!.x, p.z - draft[0]!.z) <= tolerance()) {
        closeOutline();
        return true;
      }
      if (draft.some((v) => Math.hypot(v.x - q.x, v.z - q.z) < 1e-7)) return true;
      changeDraft([...draft, q], false);
      setVertex(draft.length);
      setError("");
      setInvalid(false);
    }
    return true;
  }
  function begin(e: PointerEvent<SVGElement>, index: number) {
    if (!active || !e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const grab = position(e);
    if (!grab) return;
    setVertex(index);
    setError("");
    drag.current = {
      pointer: e.pointerId,
      index,
      grab,
      original: points,
      next: [...points],
      valid: true,
      closed: draft === null || closed,
      moved: false,
    };
    board.current?.focus({ preventScroll: true });
    board.current?.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) {
      if (active && draft !== null && !closed) {
        const p = position(e);
        if (p) setCursor(snap(p));
      }
      return false;
    }
    const p = position(e);
    if (!p) return true;
    const origin = d.original[d.index]!,
      raw = { x: origin.x + p.x - d.grab.x, z: origin.z + p.z - d.grab.z },
      q = snap(raw),
      result = moveRoomVertex(d.original, d.index, q, tolerance(), draft === null || closed);
    const next = !result.error && result.closed ? fittedOutline(result.outline) : result.outline;
    d.next = next;
    d.closed = result.closed;
    d.moved = Math.hypot(raw.x - origin.x, raw.z - origin.z) > 1e-7;
    const issue = result.error ?? (draft === null || result.closed ? validate(next) : null);
    d.valid = !issue;
    setPreview(next);
    setInvalid(!!issue);
    setError(issue ?? "");
    return true;
  }
  function release(e: PointerEvent<SVGSVGElement>) {
    if (cancelledPointer.current === e.pointerId) {
      cancelledPointer.current = null;
      return true;
    }
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return false;
    drag.current = null;
    setPreview(null);
    setInvalid(false);
    if (d.moved && d.valid) {
      if (draft !== null) changeDraft(d.next, d.closed);
      else saveOutline(d.next);
      setVertex(null);
    }
    else if(!d.moved && (draft===null||closed)) {
      const resumed=continueContour(d.original,d.index);
      if(draft===null){setEditing(chosen?.id??null);setDraftPast([]);setDraftFuture([]);setDraft(resumed);setClosed(false);}
      else changeDraft(resumed,false);
      setVertex(resumed.length-1);setCursor(null);
    }
    else if (!d.moved && d.index === 0 && draft !== null && !closed) closeOutline();
    return true;
  }
  function deleteSelected() {
    if (vertex === null) return;
    if (draft === null && points.length <= 3) {
      setError("У комнаты должно остаться минимум три точки");
      return;
    }
    if (saveOutline(points.filter((_, i) => i !== vertex))) setVertex(null);
  }
  function submit(name: string, type: RoomType) {
    if (draft !== null) {
      const base = editing ? rooms.find((r) => r.id === editing) : undefined;
      const next: PlanRoom = {
        id: editing ?? id.current ?? crypto.randomUUID(),
        name,
        type,
        outline: fittedOutline(draft),
        ...(base?.material ? { material: base.material } : {}),
        ...(base?.referenceArea === undefined ? {} : { referenceArea: base.referenceArea }),
      };
      try {
        applyCommands(plan, roomCommands(next));
        if (commit(roomCommands(next))) {
          setSelected(next.id);
          setDraft(null);
          setEditing(null);
          setVertex(null);
          setError("");
        }
      } catch (cause) {
        setInvalid(true);
        setError(roomError(cause));
      }
    } else if (chosen) {
      if (commit(roomCommands({ ...chosen, name, type }))) setError("");
    }
  }
  const controls = active && (
    <section
      className="space-y-3 rounded-lg border bg-card p-4"
      aria-label="Комнаты планировки"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Комнаты · {rooms.length}</h2>
        <Button
          type="button"
          variant="outline"
          disabled={
            draft !== null ||
            rooms.length >= 64 ||
            (!plan.floor && !plan.walls.length)
          }
          onClick={() => start()}
        >
          Добавить комнату
        </Button>
      </div>
      {draft === null && (
        <label className="block text-sm">
          Выбранная комната
          <select
            className="mt-1 h-11 w-full rounded-lg border bg-field px-3 text-field-foreground"
            aria-label="Выбранная комната"
            value={selected ?? ""}
            onChange={(e) => {
              cancel();
              setSelected(e.target.value || null);
              setQuickOpen(true);
            }}
          >
            <option value="">Выберите комнату</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ·{" "}
                {r.review
                  ? "проверьте границы"
                  : `${roomArea(r.outline).toFixed(2)} м²`}
              </option>
            ))}
          </select>
        </label>
      )}
      {!chosen && draft === null && (
        <p className="text-sm text-muted-foreground">
          {!plan.floor && !plan.walls.length
            ? "Сначала создайте стены или контур общего пола. "
            : ""}
          Добавьте комнату и обведите её внутренние границы на плане. Угол
          привязывается к двум стенам; остальные точки — к грани стены. Через
          дверной проём продолжайте контур по выбранной границе порога.
        </p>
      )}
      {(chosen || draft !== null) && (
        <form
          key={`${selected ?? "new"}-${chosen?.name}-${chosen?.type}`}
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            submit(
              String(data.get("name")),
              String(data.get("type")) as RoomType,
            );
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm">
              Название комнаты
              <Input
                name="name"
                defaultValue={chosen?.name ?? `Комната ${rooms.length + 1}`}
                required
                maxLength={80}
              />
            </label>
            <label className="space-y-1 text-sm">
              Тип комнаты
              <select
                name="type"
                defaultValue={chosen?.type ?? "other"}
                className="h-11 w-full rounded-lg border bg-field px-3 text-field-foreground"
              >
                {ROOM_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-sm text-muted-foreground" role="status">
            {draft !== null
              ? `Точек: ${draft.length}. ${closed ? "Контур замкнут — сохраните комнату." : "Нажмите Esc, первый угол или «Замкнуть контур»."}`
              : chosen?.review
                ? "Проверьте границы. Прежняя разметка сохранена, покрытие этой комнаты временно не показывается в 3D."
                : `Площадь по модели: ${roomArea(chosen!.outline).toFixed(2)} м² · без толщины стен.`}
          </p>
          <div className="flex flex-wrap gap-2">
            {draft !== null && !closed && (
              <Button type="button" variant="outline" disabled={draft.length < 3} onClick={closeOutline}>
                Замкнуть контур
              </Button>
            )}
            <Button type="submit" disabled={draft !== null && draft.length < 3}>
              {draft !== null
                ? "Сохранить комнату"
                : "Сохранить название и тип"}
            </Button>
            {draft !== null ? (
              <Button type="button" variant="outline" onClick={cancel}>
                Отменить контур
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => start(true)}
                >
                  Изменить контур
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    if (
                      chosen &&
                      commit([
                        {
                          type: "setRooms",
                          rooms: rooms.filter((r) => r.id !== chosen.id),
                        },
                      ])
                    ) {
                      cancel();
                      setSelected(null);
                    }
                  }}
                >
                  Удалить комнату
                </Button>
              </>
            )}
          </div>
          {draft !== null && (
            <p className="text-sm text-muted-foreground">
              Отмечайте углы по порядку по внутренней стороне стен. Ctrl+Z отменяет точку, Ctrl+Shift+Z возвращает её. «Сохранить комнату» также замыкает контур. Escape замыкает контур; кнопка «Отменить контур» удаляет черновик. Площадь объявления не меняется.
            </p>
          )}
        </form>
      )}
    </section>
  );
  function downloadDraft() {
    const data = {
      format: "binora-room-diagnostic-v1",
      plan,
      draft: draft ?? chosen?.outline ?? [],
      editingRoomId: editing ?? selected,
      closed,
      error,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "binora-room-draft.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const feedback = active && error && (
    <div role="alert" className="space-y-2 rounded-lg border border-destructive bg-card p-3 text-sm">
      <p className="font-medium text-destructive">Комната не сохранена: {error}</p>
      <p className="text-muted-foreground">Точки остаются на плане. Можно исправить их или скачать контур для проверки.</p>
      <Button type="button" variant="outline" onClick={downloadDraft}>Скачать контур для проверки</Button>
    </div>
  );
  const properties = active && vertex !== null && points[vertex] && (
    <form
      key={`${selected}-${vertex}-${JSON.stringify(points[vertex])}`}
      className="space-y-3 rounded-lg border bg-card p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const point = {
          x: Number(data.get("x")) / factor,
          z: Number(data.get("z")) / factor,
        };
        saveOutline(points.map((p, i) => (i === vertex ? point : p)));
      }}
    >
      <h3 className="font-medium">Точка комнаты {vertex + 1}</h3>
      <p className="text-sm text-muted-foreground">
        {points[vertex]!.anchors?.length === 2
          ? "Привязана к углу двух стен"
          : points[vertex]!.anchors?.length
            ? "Привязана к грани стены"
            : "Свободная точка"}
        . Числовой ввод освобождает точку от привязки.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        {(["x", "z"] as const).map((key) => (
          <label key={key} className="text-sm">
            {key.toUpperCase()} вершины комнаты, {unit}
            <Input
              className="w-36"
              name={key}
              type="number"
              step="any"
              min={-10000 * factor}
              max={10000 * factor}
              defaultValue={Number(
                (points[vertex]![key] * factor).toPrecision(12),
              )}
              required
            />
          </label>
        ))}
        <Button type="submit" variant="outline">
          Изменить точку комнаты
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={points.length >= 128}
          onClick={() => {
            const a = points[vertex]!,
              b = points[(vertex + 1) % points.length]!,
              next = [...points];
            next.splice(
              vertex + 1,
              0,
              snap({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }),
            );
            if (saveOutline(next)) setVertex(vertex + 1);
          }}
        >
          Вставить точку после
        </Button>
        <Button type="button" variant="outline" onClick={deleteSelected}>
          Удалить точку комнаты
        </Button>
      </div>
    </form>
  );
  const overlay = visible && (
    <g>
      {rooms.map((room) => {
        const selectedHere = (active || quick.selectable) && selected === room.id,
          outline = selectedHere ? shown : room.outline,
          p = roomLabelPoint(room.outline);
        return (
          <g key={room.id}>
            <polygon
              points={outline.map((p) => `${p.x},${p.z}`).join(" ")}
              fill="var(--primary)"
              fillOpacity={selectedHere ? 0.12 : 0.04}
              stroke={
                room.review || (selectedHere && invalid)
                  ? "var(--destructive)"
                  : selectedHere
                    ? "var(--editor-selection)"
                    : "var(--muted-foreground)"
              }
              strokeWidth={width / 450}
              strokeDasharray={
                room.review ? `${width / 100} ${width / 160}` : undefined
              }
              pointerEvents={(active || quick.selectable) && draft === null ? "all" : "none"}
              onPointerDown={(e) => {
                if ((!active && !quick.selectable) || draft !== null || !e.isPrimary || e.button !== 0) return;
                e.stopPropagation();
                if (measuring && selected === room.id) {
                  const at = position(e);
                  if (at) setMeasurement({roomId: room.id, at, plan});
                  setMeasuring(false);
                  return;
                }
                quick.select();
                setQuickOpen(true);
                board.current?.focus({ preventScroll: true });
                setSelected(room.id);
                setVertex(null);
                setError("");
              }}
              onPointerUp={(e) => { if (active || quick.selectable) e.stopPropagation(); }}
              role={active || quick.selectable ? "button" : undefined}
              tabIndex={active || quick.selectable ? 0 : undefined}
              aria-label={`Комната ${room.name}`}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  cancel();
                  quick.select();
                  setQuickOpen(true);
                  setSelected(room.id);
                }
              }}
            />
            {labels && (
              <text
                x={p.x}
                y={p.z}
                textAnchor="middle"
                fontSize={width / 40}
                fill="var(--foreground)"
                stroke="var(--card)"
                strokeWidth={width / 250}
                paintOrder="stroke"
                pointerEvents="none"
              >
                <title>{room.name}</title>
                <tspan x={p.x}>
                  {room.name.length > 22
                    ? `${room.name.slice(0, 21)}…`
                    : room.name}
                </tspan>
                <tspan x={p.x} dy={width / 32}>
                  {room.review
                    ? "Проверьте границы"
                    : `${roomArea(room.outline).toFixed(2)} м²`}
                </tspan>
              </text>
            )}
          </g>
        );
      })}
      {active && draft !== null && (
        <polyline
          points={[
            ...shown,
            ...(closed && shown.length
              ? [shown[0]!]
              : cursor && shown.length ? [cursor] : []),
          ].map((p) => `${p.x},${p.z}`).join(" ")}
          fill={closed ? "var(--primary)" : "none"}
          fillOpacity={0.08}
          stroke={invalid ? "var(--destructive)" : "var(--editor-selection)"}
          strokeWidth={width / 300}
          pointerEvents="none"
        />
      )}
      {active && !measuring &&
        shown.map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.z}
            r={width / 100}
            fill={vertex === i ? "var(--editor-selection)" : "var(--card)"}
            stroke={invalid ? "var(--destructive)" : "var(--editor-selection)"}
            strokeWidth={width / 400}
            tabIndex={0}
            role="button"
            aria-label={`Точка комнаты ${i + 1}`}
            onPointerDown={(e) => begin(e, i)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                if (i === 0 && draft !== null && !closed) closeOutline();
                else if(draft===null||closed){const resumed=continueContour(points,i);if(draft===null){setEditing(chosen?.id??null);setDraftPast([]);setDraftFuture([]);setDraft(resumed);setClosed(false);}else changeDraft(resumed,false);setVertex(resumed.length-1);setCursor(null);}
                else setVertex(i);
              }
            }}
          />
        ))}
    </g>
  );
  const measured = chosen && dimensions && (active || quick.selectable) && draft === null
    ? roomDimensions(plan, chosen, measurement?.roomId === chosen.id && measurement.plan === plan ? measurement.at : undefined) : [];
  const dimensionOverlay = measured.length > 0 && <g pointerEvents="none" aria-label="Внутренние размеры комнаты">
    {measured.map((m,i)=><g key={i}>
      <line x1={m.start.x} y1={m.start.z} x2={m.end.x} y2={m.end.z} stroke="var(--editor-selection)" strokeWidth={width/350}/>
      {[m.start,m.end].map((p,j)=><circle key={j} cx={p.x} cy={p.z} r={width/250} fill="var(--editor-selection)"/>)}
      <text x={m.start.x*.2+m.end.x*.8} y={m.start.z*.2+m.end.z*.8-width/160} textAnchor="middle" fontSize={width/48} fill="var(--foreground)" stroke="var(--card)" strokeWidth={width/200} paintOrder="stroke">{(m.length*factor).toFixed(unit === "м" ? 2 : 0)} {unit}</text>
    </g>)}
  </g>;
  const quickPanel = chosen && quickOpen && (active || quick.selectable) && draft === null && <div>
    <RoomQuickPanel key={chosen.id} plan={plan} room={chosen}
      close={()=>{setQuickOpen(false);setMeasuring(false);}}
      saveArea={area=>{
        const {referenceArea: _old, ...rest}=chosen;
        void _old;
        return commit(roomCommands({...rest,...(area===undefined ? {} : {referenceArea:area})}));
      }} applyScale={quick.scale} dimensions={dimensions}
      toggleDimensions={()=>{setDimensions(!dimensions);setMeasuring(false);setMeasurement(null);}}
      measuring={measuring} measure={()=>{setMeasuring(!measuring);setDimensions(true);}}/>
    {dimensions && !chosen.review && measured.length===0 && <p role="status" className="mt-2 rounded-lg border bg-card p-2 text-sm lg:absolute lg:bottom-3 lg:left-3 lg:max-w-xs">В этом месте не найдены две поверхности стен внутри комнаты. Выберите другое место измерения.</p>}
  </div>;
  return {
    quickPanel,
    openCalibration: () => {
      const room = rooms.find(r=>r.id===selected) ?? rooms.find(r=>!r.review) ?? rooms[0];
      if (room) {setSelected(room.id);setQuickOpen(true);}
    },
    dimensionOverlay,
    controls,
    properties,
    feedback,
    overlay,
    click,
    move,
    release,
    cancel,
    finish: closeOutline,
    deselect,
    deleteSelected,
    history,
    canUndo: draft !== null && !!draftPast.length,
    canRedo: draft !== null && !!draftFuture.length,
    pending: () => draft !== null,
    dragging: () => !!drag.current,
  };
}
