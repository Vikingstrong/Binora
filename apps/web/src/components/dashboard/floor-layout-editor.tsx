"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  apartmentToFloor,
  snapApartmentToFacade,
  onFloorFacade,
  emptyFloorLayout,
  outlineCenter,
  parseFloorLayout,
  validateFloorLayout,
  type FloorLayout,
  type LayoutPlan,
} from "@binora/geometry";
import { continueContour } from "../geometry/contour-edit";
import { usePlanNavigation } from "../geometry/use-plan-navigation";
import type { PlanView, NavigationDevice } from "../geometry/plan-navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { importFloorLayoutJson } from "./floor-layout-json";
import { editorShortcut } from "./editor-shortcuts";
import { dashboardRequest } from "./request";
type Point = { x: number; z: number };
type Snapshot = {
  buildings?: { id: string; name: string; floorsCount: number }[];
  enabled: boolean;
  floorId: string;
  number: number;
  revision: number;
  layout: FloorLayout;
  drawing: { url: string; width: number; height: number } | null;
  apartments: {
    id: string;
    number: string;
    planId: string | null;
    plan: LayoutPlan | null;
  }[];
};
type Tool =
  | "select"
  | "pan"
  | "underlay"
  | "outline"
  | "corridor"
  | "stairs"
  | "lift"
  | "terrace"
  | "scale";
const names = {
  select: "Выбор",
  pan: "Сдвинуть вид",
  underlay: "Двигать подложку",
  outline: "Контур этажа",
  corridor: "Коридор",
  stairs: "Лестница",
  lift: "Лифт",
  terrace: "Терраса / балкон",
  scale: "Масштаб подложки",
};
const polygon = (ps: readonly Point[]) =>
  ps.map((p) => `${p.x},${p.z}`).join(" ");
function LayoutNumberInput({
  value,
  onCommit,
}: {
  value: number;
  onCommit: (value: number) => void;
}) {
  const [error, setError] = useState("");
  return (
    <>
      <Input
        key={value}
        type="text"
        inputMode="decimal"
        defaultValue={String(value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        onBlur={(e) => {
          const text = e.currentTarget.value.trim(),
            next = Number(text.replace(",", "."));
          if (!text || !Number.isFinite(next)) {
            setError("Введите число");
            return;
          }
          setError("");
          if (next !== value) onCommit(next);
        }}
      />
      {error && (
        <span role="alert" className="text-sm text-destructive">
          {error}
        </span>
      )}
    </>
  );
}
export function FloorLayoutEditor({
  buildingId,
  floor,
  floorsCount,
  onDirtyChange,
}: {
  buildingId: string;
  floor: number;
  floorsCount: number;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [editingContour, setEditingContour] = useState<string | null>(null);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [snapEdges, setSnapEdges] = useState<{ a: Point; b: Point }[]>([]);
  const [importMode, setImportMode] = useState<"outline" | "all">("outline");
  const [ranges, setRanges] = useState<
    Record<string, { enabled: boolean; from: string; to: string }>
  >({});
  const [rangePreview, setRangePreview] = useState<{
    stamp: string;
    count: number;
    floors: { name: string; number: number; existing: boolean }[];
  } | null>(null);
  const endpoint = `admin/buildings/${buildingId}/floors/${floor}/layout`;
  const [saved, setSaved] = useState<Snapshot | null>(null),
    [draft, setDraft] = useState<FloorLayout>(emptyFloorLayout),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [tool, setTool] = useState<Tool>("select"),
    [points, setPoints] = useState<Point[]>([]),
    [pointFuture, setPointFuture] = useState<Point[]>([]),
    [selected, setSelected] = useState(""),
    [history, setHistory] = useState<FloorLayout[]>([]),
    [future, setFuture] = useState<FloorLayout[]>([]);
  const [view, setView] = useState({ x: -35, z: -35, width: 70 }),
    [distance, setDistance] = useState(""),
    [targetNumber, setTargetNumber] = useState(""),
    [target, setTarget] = useState<Snapshot | null>(null),
    [mapping, setMapping] = useState<Record<string, string>>({});
  const svg = useRef<SVGSVGElement>(null),
    drag = useRef<{
      id: string;
      pointer: number;
      x: number;
      z: number;
      initial: FloorLayout;
      view: typeof view;
      clientX: number;
      clientY: number;
    } | null>(null);
  const setNavigationView = useCallback(
    (update: PlanView | ((old: PlanView) => PlanView)) => {
      setView((old) => {
        const full = { ...old, height: old.width };
        const next = typeof update === "function" ? update(full) : update;
        return { x: next.x, z: next.z, width: next.width };
      });
    },
    [],
  );
  const navigationBusy = useCallback(
    () => busy || !saved?.enabled || !!drag.current,
    [busy, saved?.enabled],
  );
  const navigation = usePlanNavigation(
    svg,
    { ...view, height: view.width },
    setNavigationView,
    navigationBusy,
  );
  const dirty =
    !!saved && JSON.stringify(saved.layout) !== JSON.stringify(draft);
  useEffect(() => {
    onDirtyChange?.(dirty || busy || points.length > 0);
    return () => onDirtyChange?.(false);
  }, [dirty, busy, points.length, onDirtyChange]);
  function accept(s: Snapshot) {
    setEditingContour(null);
    setRangePreview(null);
    setSaved(s);
    setDraft(s.layout);
    setHistory([]);
    setFuture([]);
    setPoints([]);
    setPointFuture([]);
    setSelected("");
    setTarget(null);
  }
  useEffect(() => {
    let alive = true;
    dashboardRequest(endpoint)
      .then((s: Snapshot) => {
        if (alive) accept(s);
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [endpoint]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty || busy || points.length > 0) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy, points.length]);
  function edit(next: FloorLayout) {
    setRangePreview(null);
    setHistory((h) => [...h.slice(-49), draft]);
    setFuture([]);
    setDraft(next);
    setError("");
    setMessage("");
    setTarget(null);
  }
  function position(clientX: number, clientY: number) {
    const m = svg.current?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return { x: Math.round(p.x * 10) / 10, z: Math.round(p.y * 10) / 10 };
  }
  async function action(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await work();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Не удалось выполнить действие",
      );
    } finally {
      setBusy(false);
    }
  }
  function undo() {
    if (busy || drag.current || navigation.panning) return;
    if (points.length) {
      setPointFuture((f) => [points.at(-1)!, ...f]);
      setPoints((p) => p.slice(0, -1));
      return;
    }
    if (pointFuture.length || !history.length) return;
    setFuture((f) => [draft, ...f]);
    setDraft(history.at(-1)!);
    setHistory((h) => h.slice(0, -1));
    setTarget(null);
    setError("");
    setMessage("");
  }
  function redo() {
    if (busy || drag.current || navigation.panning) return;
    if (pointFuture.length) {
      setPoints((p) => [...p, pointFuture[0]!]);
      setPointFuture((f) => f.slice(1));
      return;
    }
    if (points.length || !future.length) return;
    setHistory((h) => [...h, draft]);
    setDraft(future[0]!);
    setFuture((f) => f.slice(1));
    setTarget(null);
    setError("");
    setMessage("");
  }
  function uploadDrawing(file: File) {
    if (busy || !saved?.enabled) return;
    if (dirty || points.length) {
      setError(
        "Перед заменой подложки сохраните или отмените изменения схемы.",
      );
      return;
    }
    if (
      file.size > 5 * 1024 * 1024 ||
      !["image/png", "image/jpeg", "image/webp"].includes(file.type)
    ) {
      setError("Выберите JPEG, PNG или WebP до 5 МБ.");
      return;
    }
    void action(async () => {
      const body = new FormData();
      body.append("file", file);
      body.append("revision", String(saved.revision));
      const r = await fetch(`/api/${endpoint}/drawing`, {
        method: "POST",
        headers: { "X-Binora-Request": "1" },
        body,
        credentials: "same-origin",
        signal: AbortSignal.timeout(16000),
      });
      const result = await r.json();
      if (!r.ok)
        throw Error(result?.error?.message ?? "Не удалось загрузить подложку");
      accept(result);
      setMessage("Подложка сохранена. Задайте её масштаб.");
    });
  }
  function complete() {
    try {
      if (tool === "scale") {
        if (points.length !== 2 || !saved?.drawing)
          throw Error("Выберите две точки на подложке");
        const metres = Number(distance.replace(",", ".")),
          length = Math.hypot(
            points[1]!.x - points[0]!.x,
            points[1]!.z - points[0]!.z,
          );
        if (!Number.isFinite(metres) || metres <= 0 || length < 0.1)
          throw Error("Укажите известное расстояние в метрах");
        const width = (draft.underlay.width * metres) / length;
        if (width < 0.1 || width > 400)
          throw Error("Ширина подложки должна быть 0,1–400 м");
        edit({ ...draft, underlay: { ...draft.underlay, width } });
      } else {
        if (points.length < 3) throw Error("Отметьте минимум три точки");
        const next =
          tool === "outline"
            ? { ...draft, outline: points }
            : {
                ...draft,
                spaces: [
                  ...draft.spaces.filter((s) => s.id !== editingContour),
                  {
                    id: editingContour ?? crypto.randomUUID(),
                    kind: tool as "corridor" | "stairs" | "lift" | "terrace",
                    outline: points,
                  },
                ],
              };
        parseFloorLayout(next);
        edit(next);
      }
      setPoints([]);
      setPointFuture([]);
      setTool("select");
      setEditingContour(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Проверьте контур");
    }
  }
  const plans =
    saved?.apartments.flatMap((a) => (a.plan ? [a.plan] : [])) ?? [];
  const chosen = draft.apartments.find((a) => a.apartmentId === selected);
  const selectedSpace = draft.spaces.find((s) => s.id === selected);
  const facadeWarnings = draft.apartments.filter((a) => {
    const plan = plans.find((p) => p.id === a.planId);
    if (!plan || draft.outline.length < 3) return false;
    const placed = plan.outline.map((p) =>
      apartmentToFloor(p, a, outlineCenter(plan.outline)),
    );
    return !placed.some((p, i) =>
      onFloorFacade(p, placed[(i + 1) % placed.length]!, draft.outline, 0.05),
    );
  });
  function moveSelected(dx: number, dz: number) {
    if (chosen)
      edit({
        ...draft,
        apartments: draft.apartments.map((a) =>
          a === chosen
            ? {
                ...a,
                x: Math.round((a.x + dx) * 10) / 10,
                z: Math.round((a.z + dz) * 10) / 10,
              }
            : a,
        ),
      });
    else if (selectedSpace)
      edit({
        ...draft,
        spaces: draft.spaces.map((s) =>
          s === selectedSpace
            ? {
                ...s,
                outline: s.outline.map((p) => ({ x: p.x + dx, z: p.z + dz })),
              }
            : s,
        ),
      });
  }
  return (
    <section
      tabIndex={0}
      aria-label={`Схема этажа ${floor}`}
      className="space-y-4 rounded-xl border bg-card p-4 focus-visible:outline-2 focus-visible:outline-ring"
      onKeyDown={(e) => {
        const editable =
          (e.target as Element).closest(
            'input,textarea,select,[contenteditable="true"]',
          ) !== null;
        const command = editorShortcut(e, editable);
        if (command && saved?.enabled) {
          e.preventDefault();
          e.stopPropagation();
          if (command === "undo") undo();
          else redo();
        }
      }}
      onPaste={(e) => {
        if (
          (e.target as Element).closest(
            'input,textarea,select,[contenteditable="true"]',
          )
        )
          return;
        const file = Array.from(e.clipboardData.files).find((f) =>
          f.type.startsWith("image/"),
        );
        if (!file) return;
        e.preventDefault();
        uploadDrawing(file);
      }}
    >
      <h3>Схема этажа {floor}</h3>
      <p className="text-sm text-muted-foreground">
        Сначала загрузите подложку и задайте масштаб, затем обведите этаж и
        разместите квартиры. Размеры квартир сохраняются. Лифты и лестницы
        обозначаются областями. Террасу отметьте поверх её площади: в 3D она
        получит низкое ограждение вместо наружной стены.
      </p>
      {!saved && !error && <p role="status">Загружаем схему…</p>}
      {saved && !saved.enabled && (
        <p role="status">
          Редактор подготовлен. Для сохранения требуется применение миграции
          схем этажей владельцем платформы.
        </p>
      )}
      {saved && (
        <fieldset
          disabled={busy || !saved.enabled}
          className="space-y-4 min-w-0"
        >
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={points.length > 0}
              onClick={() =>
                void action(async () => {
                  validateFloorLayout(parseFloorLayout(draft), plans);
                  accept(
                    await dashboardRequest(endpoint, "PUT", {
                      revision: saved.revision,
                      layout: draft,
                    }),
                  );
                  setMessage(
                    "Схема этажа сохранена. Открытый 3D обновится после повторного открытия.",
                  );
                })
              }
            >
              Сохранить схему
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (
                  (!dirty && !points.length) ||
                  window.confirm(
                    "Загрузить сохранённую схему вместо локальных изменений?",
                  )
                )
                  void action(async () =>
                    accept(await dashboardRequest(endpoint)),
                  );
              }}
            >
              Загрузить сохранённую
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!history.length && !points.length}
              onClick={undo}
            >
              Отменить
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!future.length && !pointFuture.length}
              onClick={redo}
            >
              Повторить
            </Button>
          </div>
          <details className="rounded-lg border p-3">
            <summary className="cursor-pointer">Импорт и экспорт JSON</summary>
            <div className="mt-3 space-y-3">
              <p className="text-sm text-muted-foreground">
                Импорт создаёт локальный черновик. Проверьте схему и нажмите
                «Сохранить схему». Изображение подложки в JSON не входит. Импорт
                можно отменить через Ctrl+Z.
              </p>
              <label className="block text-sm">
                Что импортировать
                <select
                  className="mt-1 w-full rounded-md border bg-background p-2"
                  value={importMode}
                  onChange={(e) =>
                    setImportMode(e.target.value as "outline" | "all")
                  }
                >
                  <option value="outline">
                    Контур и положение подложки — сохранить квартиры и области
                  </option>
                  <option value="all">
                    Всю схему — заменить квартиры и области из JSON
                  </option>
                </select>
              </label>
              <label className="block text-sm">
                Импорт JSON (до 512 КиБ)
                <Input
                  type="file"
                  accept=".json,application/json"
                  disabled={points.length > 0}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    void action(async () => {
                      if (file.size > 512 * 1024)
                        throw Error("JSON слишком большой: максимум 512 КиБ.");
                      let next: FloorLayout;
                      try {
                        next = importFloorLayoutJson(
                          await file.text(),
                          importMode,
                          draft,
                          saved.apartments,
                        );
                      } catch (e) {
                        throw Error(
                          e instanceof SyntaxError
                            ? "Файл содержит некорректный JSON."
                            : e instanceof Error
                              ? e.message
                              : "Не удалось прочитать схему.",
                        );
                      }
                      edit(next);
                      setSelected("");
                      setPoints([]);
                      setPointFuture([]);
                      setTool("select");
                      const xs = next.outline.map((p) => p.x),
                        zs = next.outline.map((p) => p.z);
                      const width =
                        Math.max(
                          Math.max(...xs) - Math.min(...xs),
                          Math.max(...zs) - Math.min(...zs),
                          10,
                        ) + 6;
                      setView({
                        x: (Math.min(...xs) + Math.max(...xs) - width) / 2,
                        z: (Math.min(...zs) + Math.max(...zs) - width) / 2,
                        width,
                      });
                      setMessage(
                        "JSON импортирован в черновик. Проверьте контур и сохраните схему.",
                      );
                    });
                  }}
                />
              </label>
              <Button
                type="button"
                variant="outline"
                disabled={points.length > 0}
                onClick={() => {
                  try {
                    const data = parseFloorLayout(draft),
                      url = URL.createObjectURL(
                        new Blob([JSON.stringify(data, null, 2) + "\n"], {
                          type: "application/json",
                        }),
                      );
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `floor-${floor}-layout.json`;
                    document.body.append(a);
                    a.click();
                    a.remove();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  } catch (e) {
                    setError(
                      e instanceof Error
                        ? e.message
                        : "Не удалось экспортировать схему",
                    );
                  }
                }}
              >
                Скачать JSON схемы
              </Button>
            </div>
          </details>
          <p className="text-sm text-muted-foreground">
            Ctrl+Z — отменить, Ctrl+Shift+Z / Ctrl+Y — повторить. Ctrl+V —
            вставить изображение из буфера, когда фокус в редакторе. На Mac
            используйте Cmd.
          </p>
          {saved.drawing && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                edit({ ...draft, underlay: emptyFloorLayout().underlay });
                setPoints([]);
                setPointFuture([]);
                setTool("underlay");
              }}
            >
              Сбросить положение и масштаб подложки
            </Button>
          )}
          <label className="block text-sm">
            Подложка этажа (JPEG, PNG, WebP, до 5 МБ). Перед заменой сохраните
            схему.
            <Input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={dirty || points.length > 0}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                uploadDrawing(file);
                e.target.value = "";
              }}
            />
          </label>
          <div className="flex flex-wrap gap-2" aria-label="Инструменты схемы">
            {(Object.keys(names) as Tool[]).map((t) => (
              <Button
                key={t}
                type="button"
                variant={tool === t ? "default" : "outline"}
                onClick={() => {
                  setEditingContour(null);
                  setTool(t);
                  setPoints([]);
                  setPointFuture([]);
                  setError("");
                }}
              >
                {names[t]}
              </Button>
            ))}
          </div>
          {tool !== "select" && tool !== "pan" && tool !== "underlay" && (
            <div className="flex flex-wrap items-end gap-2">
              <p className="text-sm">
                {tool === "scale"
                  ? "Укажите две точки с известным расстоянием."
                  : "Нажимайте по углам. Esc или «Завершить» замыкает контур."}
              </p>
              {tool === "scale" && (
                <label>
                  Расстояние, м
                  <Input
                    value={distance}
                    inputMode="decimal"
                    onChange={(e) => setDistance(e.target.value)}
                  />
                </label>
              )}
              <Button type="button" onClick={complete}>
                Завершить
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setPoints([]);
                  setPointFuture([]);
                  setTool("select");
                }}
              >
                Отмена
              </Button>
            </div>
          )}
          <label className="block max-w-xs text-sm">
            Устройство управления
            <select
              className="mt-1 w-full rounded-md border bg-background p-2"
              value={navigation.device}
              onChange={(e) =>
                navigation.setDevice(e.target.value as NavigationDevice)
              }
            >
              <option value="auto">Авто</option>
              <option value="mouse">Мышь</option>
              <option value="trackpad">Тачпад</option>
            </select>
          </label>
          <p className="text-sm text-muted-foreground">
            Мышь: средняя кнопка или Пробел + перетаскивание — перенос, колесо —
            масштаб. Тачпад: два пальца — перенос, щипок — масштаб.
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setView((v) => ({
                  ...v,
                  x: v.x + v.width / 8,
                  z: v.z + v.width / 8,
                  width: v.width * 0.75,
                }))
              }
            >
              Приблизить
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setView((v) => ({
                  ...v,
                  x: v.x - v.width / 6,
                  z: v.z - v.width / 6,
                  width: Math.min(800, (v.width * 4) / 3),
                }))
              }
            >
              Отдалить
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setView({ x: -35, z: -35, width: 70 })}
            >
              Сбросить вид
            </Button>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={snapEnabled}
              onChange={(e) => setSnapEnabled(e.target.checked)}
            />
            Привязка квартир к стенам этажа{" "}
            <span className="text-muted-foreground">
              (Alt — временно отключить)
            </span>
          </label>
          <svg
            ref={svg}
            viewBox={`${view.x} ${view.z} ${view.width} ${view.width}`}
            role="group"
            aria-label={`Редактор схемы этажа ${floor}`}
            tabIndex={0}
            className="h-[min(65vh,650px)] w-full touch-none rounded-lg border bg-background focus-visible:outline-2 focus-visible:outline-ring"
            style={{
              cursor: navigation.panning
                ? "grabbing"
                : tool === "pan"
                  ? "grab"
                  : undefined,
            }}
            onAuxClick={(e) => {
              if (e.button === 1) e.preventDefault();
            }}
            onKeyDown={(e) => {
              navigation.key(e);
              if (navigation.panning) return;
              const step = e.shiftKey ? 0.1 : 1;
              if (
                ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(
                  e.key,
                )
              ) {
                e.preventDefault();
                moveSelected(
                  e.key === "ArrowRight"
                    ? step
                    : e.key === "ArrowLeft"
                      ? -step
                      : 0,
                  e.key === "ArrowDown"
                    ? step
                    : e.key === "ArrowUp"
                      ? -step
                      : 0,
                );
              }
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                if (
                  points.length &&
                  !["select", "pan", "underlay", "scale"].includes(tool)
                ) {
                  complete();
                  return;
                }
                setTool("select");
                setPoints([]);
                setPointFuture([]);
                setEditingContour(null);
              }
            }}
            onPointerDown={(e) => {
              navigation.down(e);
              if (e.isPropagationStopped()) return;
              if (busy || !saved.enabled || e.button !== 0 || drag.current)
                return;
              const p = position(e.clientX, e.clientY);
              if (!p) return;
              if (tool === "select" || tool === "pan" || tool === "underlay") {
                const element = (e.target as Element).closest(
                  "[data-layout-id]",
                );
                const id =
                  tool === "underlay"
                    ? saved.drawing
                      ? "underlay"
                      : null
                    : tool === "pan"
                      ? "pan"
                      : element?.getAttribute("data-layout-id");
                if (!id) {
                  setSelected("");
                  return;
                }
                if (id !== "pan" && id !== "underlay") setSelected(id);
                drag.current = {
                  id,
                  pointer: e.pointerId,
                  x: p.x,
                  z: p.z,
                  initial: draft,
                  view,
                  clientX: e.clientX,
                  clientY: e.clientY,
                };
                e.currentTarget.setPointerCapture(e.pointerId);
                e.currentTarget.focus();
                if (id !== "pan") {
                  setHistory((h) => [...h.slice(-49), draft]);
                  setFuture([]);
                  setTarget(null);
                }
              } else if (points.length < (tool === "scale" ? 2 : 128)) {
                setPointFuture([]);
                setPoints([...points, p]);
              }
            }}
            onPointerMove={(e) => {
              navigation.move(e);
              if (e.isPropagationStopped()) return;
              const d = drag.current;
              if (!d || d.pointer !== e.pointerId) return;
              if (d.id === "pan") {
                const m = svg.current?.getScreenCTM();
                if (!m) return;
                const dx = (e.clientX - d.clientX) / m.a,
                  dz = (e.clientY - d.clientY) / m.d;
                setView({ ...d.view, x: d.view.x - dx, z: d.view.z - dz });
                return;
              }
              const p = position(e.clientX, e.clientY);
              if (!p) return;
              const dx = p.x - d.x,
                dz = p.z - d.z;
              const original = d.initial.apartments.find(
                (a) => a.apartmentId === d.id,
              );
              let placement = original
                ? {
                    ...original,
                    x: Math.round((original.x + dx) * 10) / 10,
                    z: Math.round((original.z + dz) * 10) / 10,
                  }
                : undefined;
              let edges: { a: Point; b: Point }[] = [];
              if (placement && snapEnabled && !e.altKey) {
                const scale = svg.current?.getScreenCTM()?.a ?? 1;
                const snap = snapApartmentToFacade(
                  d.initial,
                  plans,
                  placement,
                  Math.min(0.5, 12 / Math.max(scale, 0.001)),
                );
                placement = snap.placement;
                edges = snap.edges;
              }
              setSnapEdges(edges);
              setDraft({
                ...d.initial,
                underlay:
                  d.id === "underlay"
                    ? {
                        ...d.initial.underlay,
                        x: Math.round((d.initial.underlay.x + dx) * 10) / 10,
                        z: Math.round((d.initial.underlay.z + dz) * 10) / 10,
                      }
                    : d.initial.underlay,
                apartments: d.initial.apartments.map((a) =>
                  a.apartmentId === d.id ? (placement ?? a) : a,
                ),
                spaces: d.initial.spaces.map((s) =>
                  s.id === d.id
                    ? {
                        ...s,
                        outline: s.outline.map((p) => ({
                          x: p.x + dx,
                          z: p.z + dz,
                        })),
                      }
                    : s,
                ),
              });
              setMessage(
                edges.length ? "Квартира привязана к стене этажа." : "",
              );
            }}
            onPointerUp={(e) => {
              setSnapEdges([]);
              navigation.up(e);
              if (e.isPropagationStopped()) return;
              if (drag.current?.pointer === e.pointerId) drag.current = null;
            }}
            onPointerCancel={(e) => {
              setSnapEdges([]);
              navigation.cancel();
              if (drag.current?.pointer === e.pointerId) {
                setDraft(drag.current.initial);
                drag.current = null;
              }
            }}
          >
            {saved.drawing && (
              <image
                href={saved.drawing.url}
                x={draft.underlay.x}
                y={draft.underlay.z}
                width={draft.underlay.width}
                height={
                  (draft.underlay.width * saved.drawing.height) /
                  saved.drawing.width
                }
                opacity={draft.underlay.opacity}
                preserveAspectRatio="none"
                pointerEvents="none"
              />
            )}
            {draft.outline.length > 2 && (
              <polygon
                points={polygon(draft.outline)}
                fill="none"
                stroke="var(--foreground)"
                strokeWidth={0.2}
              />
            )}
            {snapEdges.map((edge, i) => (
              <line
                key={`snap-${i}`}
                x1={edge.a.x}
                y1={edge.a.z}
                x2={edge.b.x}
                y2={edge.b.z}
                stroke="var(--primary)"
                strokeWidth={0.35}
                strokeDasharray="0.5 0.25"
                pointerEvents="none"
              />
            ))}
            {draft.spaces.map((s) => (
              <polygon
                key={s.id}
                data-layout-id={s.id}
                points={polygon(s.outline)}
                fill={`var(--${s.kind === "lift" ? "chart-3" : s.kind === "stairs" ? "chart-2" : "muted"})`}
                fillOpacity={0.6}
                stroke={
                  selected === s.id
                    ? "var(--foreground)"
                    : "var(--muted-foreground)"
                }
                strokeWidth={0.15}
              >
                <title>
                  {s.kind === "lift"
                    ? "Лифт"
                    : s.kind === "stairs"
                      ? "Лестница"
                      : s.kind === "terrace"
                        ? "Терраса / балкон"
                        : "Коридор"}
                </title>
              </polygon>
            ))}
            {draft.facadeWindows?.map((w, i) => (
              <line
                key={`template-${i}`}
                x1={w.a.x}
                y1={w.a.z}
                x2={w.b.x}
                y2={w.b.z}
                stroke="var(--chart-2)"
                strokeWidth={0.35}
              >
                <title>Окно шаблона этажа</title>
              </line>
            ))}
            {draft.apartments.map((a) => {
              const plan = plans.find((p) => p.id === a.planId);
              if (!plan) return null;
              const outline = plan.outline.map((p) =>
                apartmentToFloor(p, a, outlineCenter(plan.outline)),
              );
              return (
                <g
                  key={a.apartmentId}
                  data-layout-id={a.apartmentId}
                  className="cursor-grab"
                >
                  <polygon
                    points={polygon(outline)}
                    fill="var(--primary)"
                    fillOpacity={0.25}
                    stroke={
                      a.apartmentId === selected
                        ? "var(--foreground)"
                        : "var(--primary)"
                    }
                    strokeWidth={0.2}
                  />
                  <text
                    x={a.x}
                    y={a.z}
                    fontSize={1.2}
                    textAnchor="middle"
                    fill="var(--foreground)"
                  >
                    №{" "}
                    {
                      saved.apartments.find((v) => v.id === a.apartmentId)
                        ?.number
                    }
                  </text>
                  {plan.windows.map((w, i) => {
                    const start = apartmentToFloor(
                        w.a,
                        a,
                        outlineCenter(plan.outline),
                      ),
                      end = apartmentToFloor(
                        w.b,
                        a,
                        outlineCenter(plan.outline),
                      );
                    return (
                      <line
                        key={i}
                        x1={start.x}
                        y1={start.z}
                        x2={end.x}
                        y2={end.z}
                        stroke="var(--chart-2)"
                        strokeWidth={0.35}
                      />
                    );
                  })}
                </g>
              );
            })}
            {tool === "select" &&
              [
                { id: "__outline", kind: "outline", outline: draft.outline },
                ...draft.spaces.filter((s) => s.id === selected),
              ].flatMap((c) =>
                c.outline.map((p, i) => (
                  <circle
                    key={`resume-${c.id}-${i}`}
                    cx={p.x}
                    cy={p.z}
                    r={view.width / 180}
                    fill="var(--card)"
                    stroke="var(--primary)"
                    strokeWidth={view.width / 650}
                    role="button"
                    tabIndex={0}
                    aria-label={`Продолжить контур «${names[c.kind as Tool]}» с точки ${i + 1}`}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (busy) return;
                      setEditingContour(c.id === "__outline" ? null : c.id);
                      setTool(c.kind as Tool);
                      setPoints(continueContour(c.outline, i));
                      setPointFuture([]);
                      svg.current?.focus({ preventScroll: true });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        e.stopPropagation();
                        setEditingContour(c.id === "__outline" ? null : c.id);
                        setTool(c.kind as Tool);
                        setPoints(continueContour(c.outline, i));
                        setPointFuture([]);
                        svg.current?.focus({ preventScroll: true });
                      }
                    }}
                  />
                )),
              )}
            {!!points.length && (
              <polyline
                points={polygon(points)}
                fill="none"
                stroke="var(--primary)"
                strokeWidth={0.2}
              />
            )}
            {points.map((p, i) => (
              <circle
                key={i}
                cx={p.x}
                cy={p.z}
                r={0.25}
                fill="var(--primary)"
              />
            ))}
          </svg>
          <p className="text-sm text-muted-foreground">
            Выбор: перетаскивание мышью/пальцем, стрелки — 1 м, Shift + стрелки
            — 0,1 м. Расположение предварительное до сохранения. Для изменения
            внешнего контура обведите его заново.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              Добавить квартиру
              <select
                className="w-full rounded-md border bg-background p-2"
                value=""
                onChange={(e) => {
                  const a = saved.apartments.find(
                    (a) => a.id === e.target.value,
                  );
                  if (!a?.plan) return;
                  edit({
                    ...draft,
                    apartments: [
                      ...draft.apartments,
                      {
                        apartmentId: a.id,
                        planId: a.plan.id,
                        revision: a.plan.revision,
                        x: 0,
                        z: 0,
                        yaw: 0,
                      },
                    ],
                  });
                  setSelected(a.id);
                  setTool("select");
                }}
              >
                <option value="">Выберите квартиру этажа</option>
                {saved.apartments
                  .filter(
                    (a) =>
                      !draft.apartments.some((p) => p.apartmentId === a.id),
                  )
                  .map((a) => (
                    <option key={a.id} value={a.id} disabled={!a.plan}>
                      № {a.number}
                      {!a.plan ? " — сначала подготовьте геометрию" : ""}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Выбранный объект
              <select
                className="w-full rounded-md border bg-background p-2"
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
              >
                <option value="">Не выбран</option>
                {draft.apartments.map((a) => (
                  <option key={a.apartmentId} value={a.apartmentId}>
                    Квартира №{" "}
                    {
                      saved.apartments.find((v) => v.id === a.apartmentId)
                        ?.number
                    }
                  </option>
                ))}
                {draft.spaces.map((s, i) => (
                  <option key={s.id} value={s.id}>
                    {s.kind === "lift"
                      ? "Лифт"
                      : s.kind === "stairs"
                        ? "Лестница"
                        : s.kind === "terrace"
                          ? "Терраса / балкон"
                          : "Коридор"}{" "}
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {chosen && (
            <div className="grid grid-cols-3 gap-3">
              {(["x", "z", "yaw"] as const).map((k) => (
                <label key={k}>
                  {k === "yaw" ? "Поворот, °" : `${k.toUpperCase()}, м`}
                  <LayoutNumberInput
                    value={chosen[k]}
                    onCommit={(value) =>
                      edit({
                        ...draft,
                        apartments: draft.apartments.map((a) =>
                          a === chosen ? { ...a, [k]: value } : a,
                        ),
                      })
                    }
                  />
                </label>
              ))}
              {(saved.apartments.find((a) => a.id === chosen.apartmentId)?.plan
                ?.id !== chosen.planId ||
                saved.apartments.find((a) => a.id === chosen.apartmentId)?.plan
                  ?.revision !== chosen.revision) && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const p = saved.apartments.find(
                      (a) => a.id === chosen.apartmentId,
                    )?.plan;
                    if (p)
                      edit({
                        ...draft,
                        apartments: draft.apartments.map((a) =>
                          a === chosen
                            ? { ...a, planId: p.id, revision: p.revision }
                            : a,
                        ),
                      });
                  }}
                >
                  Обновить привязку к планировке
                </Button>
              )}
            </div>
          )}
          {(chosen || selectedSpace) && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                edit({
                  ...draft,
                  apartments: draft.apartments.filter(
                    (a) => a.apartmentId !== selected,
                  ),
                  spaces: draft.spaces.filter((s) => s.id !== selected),
                });
                setSelected("");
              }}
            >
              Убрать со схемы
            </Button>
          )}
          <details className="rounded-lg border p-3">
            <summary className="cursor-pointer">
              Положение и прозрачность подложки
            </summary>
            <div className="grid grid-cols-2 gap-3 mt-3">
              {(["x", "z", "width", "opacity"] as const).map((k) => (
                <label key={k}>
                  {
                    {
                      x: "X, м",
                      z: "Z, м",
                      width: "Ширина, м",
                      opacity: "Прозрачность (0–1)",
                    }[k]
                  }
                  <LayoutNumberInput
                    value={draft.underlay[k]}
                    onCommit={(value) =>
                      edit({
                        ...draft,
                        underlay: { ...draft.underlay, [k]: value },
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </details>
          <details className="rounded-lg border p-3">
            <summary className="cursor-pointer">
              Одна схема для диапазона этажей и других корпусов
            </summary>
            <p className="my-3 text-sm text-muted-foreground">
              Сначала сохраните схему. На выбранные этажи перенесутся контур,
              общие пространства, террасы и подложка. Привязки квартир каждого
              этажа сохранятся. При изменении исходной схемы примените её к
              диапазону заново.
            </p>
            <div className="space-y-3">
              {(
                saved.buildings ?? [
                  { id: buildingId, name: "Текущий корпус", floorsCount },
                ]
              ).map((b) => {
                const r = ranges[b.id] ?? {
                  enabled: b.id === buildingId,
                  from: "1",
                  to: String(b.floorsCount),
                };
                const update = (next: typeof r) => {
                  setRanges({ ...ranges, [b.id]: next });
                  setRangePreview(null);
                };
                return (
                  <div
                    key={b.id}
                    className="grid grid-cols-2 items-end gap-3 rounded-lg border p-3 sm:grid-cols-3"
                  >
                    <label className="flex gap-2 items-center col-span-2 sm:col-span-1">
                      <input
                        type="checkbox"
                        checked={r.enabled}
                        onChange={(e) =>
                          update({ ...r, enabled: e.target.checked })
                        }
                      />
                      {b.name}
                    </label>
                    <label className="text-sm">
                      С этажа
                      {b.floorsCount <= 200 ? (
                        <select
                          className="mt-1 w-full rounded-md border bg-background p-2"
                          value={r.from}
                          onChange={(e) =>
                            update({ ...r, from: e.target.value })
                          }
                        >
                          {Array.from({ length: b.floorsCount }, (_, i) => (
                            <option key={i + 1} value={i + 1}>
                              {i + 1}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Input
                          type="number"
                          min={1}
                          max={b.floorsCount}
                          value={r.from}
                          onChange={(e) =>
                            update({ ...r, from: e.target.value })
                          }
                        />
                      )}
                    </label>
                    <label className="text-sm">
                      По этаж
                      {b.floorsCount <= 200 ? (
                        <select
                          className="mt-1 w-full rounded-md border bg-background p-2"
                          value={r.to}
                          onChange={(e) => update({ ...r, to: e.target.value })}
                        >
                          {Array.from({ length: b.floorsCount }, (_, i) => (
                            <option key={i + 1} value={i + 1}>
                              {i + 1}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Input
                          type="number"
                          min={1}
                          max={b.floorsCount}
                          value={r.to}
                          onChange={(e) => update({ ...r, to: e.target.value })}
                        />
                      )}
                    </label>
                  </div>
                );
              })}
            </div>
            <div className="my-3 flex gap-2 flex-wrap">
              <Button
                type="button"
                variant="outline"
                disabled={dirty || points.length > 0 || saved.revision === 0}
                onClick={() =>
                  void action(async () => {
                    setRangePreview(null);
                    const targets = (
                      saved.buildings ?? [
                        { id: buildingId, name: "Текущий корпус", floorsCount },
                      ]
                    ).flatMap((b) => {
                      const r = ranges[b.id] ?? {
                        enabled: b.id === buildingId,
                        from: "1",
                        to: String(b.floorsCount),
                      };
                      if (!r.enabled) return [];
                      const from = Number(r.from),
                        to = Number(r.to);
                      if (
                        !Number.isInteger(from) ||
                        !Number.isInteger(to) ||
                        from < 1 ||
                        to < from ||
                        to > b.floorsCount
                      )
                        throw Error(`Проверьте диапазон для ${b.name}`);
                      return [{ buildingId: b.id, from, to }];
                    });
                    if (!targets.length)
                      throw Error("Выберите хотя бы один корпус.");
                    const result = await dashboardRequest(
                      `${endpoint}/range-preview`,
                      "POST",
                      { revision: saved.revision, targets },
                    );
                    setRangePreview(result);
                  })
                }
              >
                Предпросмотр применения
              </Button>
              {rangePreview && (
                <Button
                  type="button"
                  disabled={dirty || points.length > 0}
                  onClick={() =>
                    void action(async () => {
                      const targets = (
                        saved.buildings ?? [
                          {
                            id: buildingId,
                            name: "Текущий корпус",
                            floorsCount,
                          },
                        ]
                      ).flatMap((b) => {
                        const r = ranges[b.id] ?? {
                          enabled: b.id === buildingId,
                          from: "1",
                          to: String(b.floorsCount),
                        };
                        return r.enabled
                          ? [
                              {
                                buildingId: b.id,
                                from: Number(r.from),
                                to: Number(r.to),
                              },
                            ]
                          : [];
                      });
                      const result = await dashboardRequest(
                        `${endpoint}/range-apply`,
                        "POST",
                        {
                          revision: saved.revision,
                          targets,
                          stamp: rangePreview.stamp,
                        },
                      );
                      accept(await dashboardRequest(endpoint));
                      setMessage(
                        `Схема применена: ${result.count} этажей. Откройте 3D заново, чтобы увидеть форму здания.`,
                      );
                    })
                  }
                >
                  Применить к {rangePreview.count} этажам
                </Button>
              )}
            </div>
            {rangePreview && (
              <div role="status" className="text-sm">
                <p>
                  Будет обновлено этажей: {rangePreview.count}. Существующие
                  схемы выбранных этажей будут заменены.
                </p>
                <details>
                  <summary className="cursor-pointer">Показать этажи</summary>
                  {rangePreview.floors.map((f) => (
                    <p key={`${f.name}-${f.number}`}>
                      {f.name}: этаж {f.number}
                      {f.existing ? " — замена схемы" : " — новая схема"}
                    </p>
                  ))}
                </details>
              </div>
            )}
          </details>
          <details className="rounded-lg border p-3">
            <summary className="cursor-pointer">
              Копирование с привязкой квартир на отдельный этаж
            </summary>
            <p className="text-sm my-3">
              Сначала сохраните схему. Выберите соответствие квартир вручную.
              Существующая схема целевого этажа будет заменена после
              подтверждения.
            </p>
            <label>
              Целевой этаж
              <Input
                type="number"
                min={1}
                max={floorsCount}
                value={targetNumber}
                onChange={(e) => {
                  setTargetNumber(e.target.value);
                  setTarget(null);
                }}
              />
            </label>
            <Button
              className="my-3"
              type="button"
              variant="outline"
              disabled={
                dirty ||
                Number(targetNumber) === floor ||
                !Number.isInteger(Number(targetNumber)) ||
                Number(targetNumber) < 1 ||
                Number(targetNumber) > floorsCount
              }
              onClick={() =>
                void action(async () => {
                  setTarget(
                    await dashboardRequest(
                      `admin/buildings/${buildingId}/floors/${Number(targetNumber)}/layout`,
                    ),
                  );
                  setMapping({});
                })
              }
            >
              Выбрать квартиры целевого этажа
            </Button>
            {target && (
              <div className="space-y-3">
                {draft.apartments.map((a) => (
                  <label className="block" key={a.apartmentId}>
                    Квартира №{" "}
                    {
                      saved.apartments.find((v) => v.id === a.apartmentId)
                        ?.number
                    }{" "}
                    →
                    <select
                      className="ml-2 rounded-md border bg-background p-2"
                      value={mapping[a.apartmentId] ?? ""}
                      onChange={(e) =>
                        setMapping({
                          ...mapping,
                          [a.apartmentId]: e.target.value,
                        })
                      }
                    >
                      <option value="">Выберите соответствие</option>
                      {target.apartments
                        .filter(
                          (t) =>
                            t.plan?.id === a.planId &&
                            t.plan.revision === a.revision,
                        )
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            № {t.number}
                          </option>
                        ))}
                    </select>
                  </label>
                ))}
                <Button
                  type="button"
                  disabled={
                    dirty ||
                    draft.apartments.some((a) => !mapping[a.apartmentId])
                  }
                  onClick={() => {
                    if (
                      window.confirm(
                        `Заменить схему этажа ${target.number}? Квартиры и их размеры не изменятся.`,
                      )
                    )
                      void action(async () => {
                        await dashboardRequest(`${endpoint}/copy`, "POST", {
                          targetFloor: target.number,
                          sourceRevision: saved.revision,
                          targetRevision: target.revision,
                          mapping: Object.entries(mapping).map(
                            ([source, target]) => ({ source, target }),
                          ),
                        });
                        setTarget(null);
                        setMessage(
                          `Схема скопирована на этаж ${target.number}.`,
                        );
                      });
                  }}
                >
                  Применить к этажу {target.number}
                </Button>
              </div>
            )}
          </details>
          {!!facadeWarnings.length && (
            <p role="status" className="text-sm text-muted-foreground">
              Квартиры{" "}
              {facadeWarnings
                .map(
                  (p) =>
                    saved.apartments.find((a) => a.id === p.apartmentId)
                      ?.number,
                )
                .join(", ")}{" "}
              не совмещены с наружным контуром этажа. Проверьте положение: в
              осмотре дома их наружная часть пока не выделится.
            </p>
          )}
          <p role="status" className="text-sm">
            Ревизия {saved.revision}
            {dirty ? " · Есть несохранённые изменения" : ""}
          </p>
        </fieldset>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
