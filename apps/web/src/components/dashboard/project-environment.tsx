"use client";
import { useEffect, useRef, useState } from "react";
import {
  placementBounds,
  type BuildingPlacement,
  type ProjectEnvironment,
} from "@binora/geometry";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dashboardRequest } from "./request";
import { editorShortcut } from "./editor-shortcuts";
import { moveEnvironmentBuilding } from "./environment-placement";
type DraftBuilding = { id: string } & Record<
  Exclude<keyof BuildingPlacement, "id">,
  string
>;
const formBuildings = (bs: BuildingPlacement[]): DraftBuilding[] =>
  bs.map(
    (b) =>
      Object.fromEntries(
        Object.entries(b).map(([k, v]) => [k, String(v)]),
      ) as DraftBuilding,
  );
const numericBuildings = (bs: DraftBuilding[]): BuildingPlacement[] =>
  bs.map((b) => {
    const next = Object.fromEntries(
      Object.entries(b).map(([k, v]) => [
        k,
        k === "id" ? v : v.trim() ? Number(v.replace(",", ".")) : NaN,
      ]),
    ) as BuildingPlacement;
    if (
      Object.entries(next).some(([k, v]) => k !== "id" && !Number.isFinite(v))
    )
      throw Error(
        "Заполните числовые поля корпусов. Допустимы точка и запятая.",
      );
    return next;
  });
type Snapshot = {
  revision: number;
  environment: ProjectEnvironment;
  buildings: { id: string; name: string; floorsCount: number }[];
};
export function ProjectEnvironmentEditor({ projectId }: { projectId: string }) {
  const [saved, setSaved] = useState<Snapshot | null>(null),
    [draft, setDraft] = useState<DraftBuilding[]>([]),
    [preview, setPreview] = useState<Snapshot | null>(null);
  const [seed, setSeed] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const drag = useRef<{
    id: string;
    pointer: number;
    x: number;
    z: number;
    startX: number;
    startZ: number;
    moved: boolean;
    recorded?: boolean;
  } | null>(null);
  const [dragView, setDragView] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  type EditSnapshot = { draft: DraftBuilding[]; seed: number };
  const [history, setHistory] = useState<EditSnapshot[]>([]),
    [future, setFuture] = useState<EditSnapshot[]>([]);
  function remember() {
    setHistory((h) => [...h.slice(-49), { draft, seed }]);
    setFuture([]);
  }
  function changeDraft(next: DraftBuilding[]) {
    remember();
    setDraft(next);
    setPreview(null);
    setMessage("");
  }
  function restore(redo: boolean) {
    if (busy || drag.current) return;
    const stack = redo ? future : history;
    if (!stack.length) return;
    const value = redo ? stack[0]! : stack.at(-1)!;
    if (redo) {
      setHistory((h) => [...h, { draft, seed }]);
      setFuture((f) => f.slice(1));
    } else {
      setFuture((f) => [{ draft, seed }, ...f]);
      setHistory((h) => h.slice(0, -1));
    }
    setDraft(value.draft);
    setSeed(value.seed);
    setPreview(null);
    setError("");
    setMessage("");
  }
  const endpoint = `admin/projects/${projectId}/environment`;
  useEffect(() => {
    let alive = true;
    dashboardRequest(endpoint)
      .then((s: Snapshot) => {
        if (alive) {
          setHistory([]);
          setFuture([]);
          setSaved(s);
          setDraft(formBuildings(s.environment.buildings));
          setSeed(s.environment.seed);
        }
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [endpoint]);
  const dirty =
    !!saved &&
    (JSON.stringify(draft) !==
      JSON.stringify(formBuildings(saved.environment.buildings)) ||
      seed !== saved.environment.seed);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty || busy) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy]);
  async function load() {
    if (
      dirty &&
      !window.confirm(
        "Загрузить сохранённый двор? Локальные настройки будут заменены.",
      )
    )
      return;
    setBusy(true);
    try {
      const s: Snapshot = await dashboardRequest(endpoint);
      setHistory([]);
      setFuture([]);
      setSaved(s);
      setDraft(formBuildings(s.environment.buildings));
      setSeed(s.environment.seed);
      setPreview(null);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setBusy(false);
    }
  }
  async function makePreview(random: boolean) {
    if (!saved || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    const nextSeed = random
      ? crypto.getRandomValues(new Uint32Array(1))[0]!
      : seed;
    try {
      const next: Snapshot = await dashboardRequest(
        `${endpoint}/preview`,
        "POST",
        { seed: nextSeed, buildings: numericBuildings(draft) },
      );
      if (next.revision !== saved.revision)
        throw Error(
          "Сохранённый двор или состав корпусов изменён. Загрузите сохранённую версию.",
        );
      if (nextSeed !== seed) remember();
      setSeed(nextSeed);
      setPreview(next);
    } catch (e) {
      setPreview(null);
      setError(e instanceof Error ? e.message : "Не удалось создать вариант");
    } finally {
      setBusy(false);
    }
  }
  async function apply() {
    if (!preview || !saved || busy) return;
    setBusy(true);
    setError("");
    try {
      const next: Snapshot = await dashboardRequest(endpoint, "PUT", {
        revision: saved.revision,
        environment: preview.environment,
      });
      setHistory([]);
      setFuture([]);
      setSaved(next);
      setDraft(formBuildings(next.environment.buildings));
      setSeed(next.environment.seed);
      setPreview(null);
      setMessage(
        "Двор сохранён для всех квартир ЖК. Открытый 3D обновится после повторного открытия.",
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Не удалось сохранить. Локальные настройки сохранены.",
      );
    } finally {
      setBusy(false);
    }
  }
  function changePosition(id: string, x: number, z: number) {
    try {
      const buildings = moveEnvironmentBuilding(
        numericBuildings(draft),
        id,
        x,
        z,
      );
      if (!drag.current?.recorded) {
        remember();
        if (drag.current) drag.current.recorded = true;
      }
      setDraft(formBuildings(buildings));
      setPreview(null);
      setError("");
      setMessage("");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Недопустимое положение корпуса",
      );
    }
  }
  function mapPoint(clientX: number, clientY: number) {
    const svg = svgRef.current,
      matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return null;
    return new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
  }
  let mapBuildings =
    preview?.environment.buildings ?? saved?.environment.buildings ?? [];
  try {
    mapBuildings = numericBuildings(draft);
  } catch {
    /* retain the last valid drawing while a number is incomplete */
  }
  const shown = preview?.environment ?? saved?.environment;
  const areas = shown
    ? [
        ...shown.buildings.map(placementBounds),
        ...shown.objects.map((o) => ({
          minX: o.x - o.width / 2,
          maxX: o.x + o.width / 2,
          minZ: o.z - o.length / 2,
          maxZ: o.z + o.length / 2,
        })),
      ]
    : [];
  const minX = Math.min(0, ...areas.map((b) => b.minX)) - 8,
    maxX = Math.max(0, ...areas.map((b) => b.maxX)) + 8;
  const minZ = Math.min(0, ...areas.map((b) => b.minZ)) - 8,
    maxZ = Math.max(0, ...areas.map((b) => b.maxZ)) + 8;

  const color = {
    road: "var(--muted-foreground)",
    path: "var(--muted)",
    tree: "var(--primary)",
    bench: "var(--secondary-foreground)",
    building: "var(--secondary)",
    shop: "var(--accent-foreground)",
  };
  return (
    <details
      className="rounded-xl border bg-card p-4"
      onKeyDown={(e) => {
        const command = editorShortcut(
          e,
          (e.target as Element).closest(
            'input,textarea,select,[contenteditable="true"]',
          ) !== null,
        );
        if (command) {
          e.preventDefault();
          e.stopPropagation();
          restore(command === "redo");
        }
      }}
    >
      <summary className="cursor-pointer py-2 font-semibold">
        Двор ЖК и расположение корпусов
      </summary>
      <div className="mt-4 space-y-4">
        <p className="text-sm text-muted-foreground">
          Общий условный двор для всех корпусов. Настройки не подтверждают
          реальный вид из окон. Корпуса обозначены прямоугольниками; положение
          квартиры внутри этажа пока условное.
        </p>
        {!saved && !error && <p role="status">Загружаем двор…</p>}
        {!saved && error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => void load()}
        >
          Загрузить сохранённую версию
        </Button>
        {saved && (
          <>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy || !history.length}
                onClick={() => restore(false)}
              >
                Отменить
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy || !future.length}
                onClick={() => restore(true)}
              >
                Повторить
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Ctrl+Z — отменить, Ctrl+Shift+Z / Ctrl+Y — повторить.
              Перетаскивание корпуса отменяется одним действием.
            </p>
            {shown && (
              <div className="space-y-2">
                <p className="text-sm font-medium">
                  {preview
                    ? "Предпросмотр · ещё не применён"
                    : dirty
                      ? "Расположение изменено · обновите предпросмотр двора"
                      : "Сохранённый двор"}{" "}
                  · ревизия {saved.revision}
                </p>
                <p className="text-sm text-muted-foreground">
                  Выберите корпус и перетащите его мышью или пальцем. Стрелки
                  перемещают выбранный корпус на 1 м, Shift + стрелки — на 0,1
                  м. Между корпусами сохраняется зазор 3 м.
                </p>
                <svg
                  ref={svgRef}
                  onPointerMove={(e) => {
                    const d = drag.current;
                    if (!d || d.pointer !== e.pointerId) return;
                    const point = mapPoint(e.clientX, e.clientY);
                    if (!point) return;
                    const dx = point.x - d.startX,
                      dz = point.y - d.startZ;
                    if (Math.hypot(dx, dz) < 0.1 && !d.moved) return;
                    d.moved = true;
                    changePosition(d.id, d.x + dx, d.z + dz);
                  }}
                  onPointerUp={(e) => {
                    if (drag.current?.pointer === e.pointerId) {
                      drag.current = null;
                      setDragView(null);
                    }
                  }}
                  onPointerCancel={() => {
                    drag.current = null;
                    setDragView(null);
                  }}
                  viewBox={
                    dragView ?? `${minX} ${minZ} ${maxX - minX} ${maxZ - minZ}`
                  }
                  role="group"
                  aria-label="План двора ЖК сверху"
                  className="h-96 w-full touch-none rounded-lg border bg-background"
                >
                  {shown.objects.map((o, i) =>
                    o.kind === "tree" ? (
                      <circle
                        key={i}
                        cx={o.x}
                        cy={o.z}
                        r={2}
                        fill={color[o.kind]}
                      />
                    ) : (
                      <rect
                        key={i}
                        x={o.x - o.width / 2}
                        y={o.z - o.length / 2}
                        width={o.width}
                        height={o.length}
                        fill={color[o.kind]}
                      />
                    ),
                  )}
                  {mapBuildings.map((b) => (
                    <g
                      key={b.id}
                      role="button"
                      tabIndex={busy ? -1 : 0}
                      aria-label={`${saved.buildings.find((v) => v.id === b.id)?.name ?? "Корпус"}. Перемещение стрелками`}
                      aria-pressed={selected === b.id}
                      className="cursor-grab outline-none focus:stroke-foreground"
                      onFocus={() => setSelected(b.id)}
                      onKeyDown={(e) => {
                        if (
                          busy ||
                          ![
                            "ArrowLeft",
                            "ArrowRight",
                            "ArrowUp",
                            "ArrowDown",
                          ].includes(e.key)
                        )
                          return;
                        e.preventDefault();
                        const step = e.shiftKey ? 0.1 : 1;
                        changePosition(
                          b.id,
                          b.x +
                            (e.key === "ArrowRight"
                              ? step
                              : e.key === "ArrowLeft"
                                ? -step
                                : 0),
                          b.z +
                            (e.key === "ArrowDown"
                              ? step
                              : e.key === "ArrowUp"
                                ? -step
                                : 0),
                        );
                      }}
                      onPointerDown={(e) => {
                        if (busy || e.button !== 0) return;
                        e.preventDefault();
                        const point = mapPoint(e.clientX, e.clientY);
                        if (!point) return;
                        setDragView(
                          svgRef.current?.getAttribute("viewBox") ?? null,
                        );
                        setSelected(b.id);
                        e.currentTarget.focus();
                        svgRef.current?.setPointerCapture(e.pointerId);
                        drag.current = {
                          id: b.id,
                          pointer: e.pointerId,
                          x: b.x,
                          z: b.z,
                          startX: point.x,
                          startZ: point.y,
                          moved: false,
                        };
                      }}
                      transform={`translate(${b.x} ${b.z}) rotate(${-b.yaw})`}
                    >
                      <rect
                        x={-b.width / 2}
                        y={-b.length / 2}
                        width={b.width}
                        height={b.length}
                        fill="var(--primary)"
                        stroke={
                          selected === b.id
                            ? "var(--foreground)"
                            : "currentColor"
                        }
                        strokeWidth={selected === b.id ? 1 : 0.2}
                      />
                      <text
                        textAnchor="middle"
                        y={2}
                        fill="var(--primary-foreground)"
                        fontSize={5}
                      >
                        {saved.buildings.find((v) => v.id === b.id)?.name}
                      </text>
                    </g>
                  ))}
                </svg>
                {error && (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                )}
                <div className="text-sm text-muted-foreground">
                  {shown.buildings.map((b) => (
                    <p key={b.id}>
                      {saved.buildings.find((v) => v.id === b.id)?.name}: первый
                      этаж {b.groundHeight.toFixed(1)} м, второй{" "}
                      {(b.groundHeight + b.floorHeight).toFixed(1)} м, двадцатый{" "}
                      {(b.groundHeight + 19 * b.floorHeight).toFixed(1)} м над
                      землёй (условные отметки).
                    </p>
                  ))}
                </div>
              </div>
            )}
            <fieldset disabled={busy} className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Размер основания общий для всех корпусов. Этажность задаётся в
                карточке корпуса.
              </p>
              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    ["width", "Ширина всех корпусов, м"],
                    ["length", "Длина всех корпусов, м"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="text-sm">
                    {label}
                    <Input
                      inputMode="decimal"
                      value={draft[0]?.[key] ?? ""}
                      onChange={(e) => {
                        changeDraft(
                          draft.map((b) => ({ ...b, [key]: e.target.value })),
                        );
                        setPreview(null);
                      }}
                    />
                  </label>
                ))}
              </div>
              {draft.some(
                (b) =>
                  b.width !== draft[0]?.width || b.length !== draft[0]?.length,
              ) && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    changeDraft(
                      draft.map((b) => ({
                        ...b,
                        width: draft[0]!.width,
                        length: draft[0]!.length,
                      })),
                    );
                    setPreview(null);
                  }}
                >
                  Сделать все корпуса размером с первый
                </Button>
              )}
              {draft.map((b) => (
                <details
                  key={b.id}
                  className={`rounded-lg border p-3 ${selected === b.id ? "border-primary" : ""}`}
                >
                  <summary className="cursor-pointer py-2">
                    {saved.buildings.find((v) => v.id === b.id)?.name ?? b.id}
                  </summary>
                  <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-4">
                    {(
                      [
                        ["x", "X, м", -200, 200],
                        ["z", "Z, м", -200, 200],
                        ["yaw", "Поворот, °", -180, 180],
                        ["floorHeight", "Высота этажа, м", 2.4, 6],
                        [
                          "groundHeight",
                          "Пол первого этажа над землёй, м",
                          0,
                          10,
                        ],
                      ] as const
                    ).map(([k, label, min, max]) => (
                      <label key={k} className="text-sm">
                        {label}
                        <Input
                          type="text"
                          inputMode="decimal"
                          title={`От ${min} до ${max}`}
                          value={b[k]}
                          onChange={(e) => {
                            changeDraft(
                              draft.map((v) =>
                                v.id === b.id
                                  ? { ...v, [k]: e.target.value }
                                  : v,
                              ),
                            );
                            setPreview(null);
                          }}
                        />
                      </label>
                    ))}
                  </div>
                </details>
              ))}
              {!draft.length && (
                <p>Добавьте корпус, затем загрузите настройки заново.</p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void makePreview(false)}
                >
                  Предпросмотр настроек
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void makePreview(true)}
                >
                  Новый вариант двора
                </Button>
              </div>
            </fieldset>
            {preview && (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => void apply()}
                >
                  Применить двор для ЖК
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setPreview(null);
                    changeDraft(formBuildings(saved.environment.buildings));
                    setSeed(saved.environment.seed);
                  }}
                >
                  Отмена
                </Button>
              </div>
            )}
            {dirty && !preview && (
              <p role="status" className="text-sm">
                Есть изменения. Создайте предпросмотр перед применением.
              </p>
            )}
            {message && <p role="status">{message}</p>}
          </>
        )}
      </div>
    </details>
  );
}
