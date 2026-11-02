"use client";
import { useState } from "react";
import {
  windowProfile,
  type PlanWall,
  type WindowOpening,
} from "@binora/geometry";
import type { EditorCommand } from "@binora/geometry/editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WINDOW_SIDES, windowSideNumber } from "./window-side";
import { useLengthUnit } from "./length-unit";
type Dimensions =
  "offset" | "width" | "height" | "sill" | "frameWidth" | "frameDepth";
function WindowForm({
  window: w,
  index,
  wallHeight,
  wallThickness,
  onSave,
  onDelete,
}: {
  window?: WindowOpening;
  index?: number;
  wallHeight: number;
  wallThickness: number;
  onSave: (w: WindowOpening) => boolean;
  onDelete?: () => void;
}) {
  const { unit, factor } = useLengthUnit(),
    initial = w ?? {
      offset: 0.5,
      width: 1.5,
      height: Math.min(1.4, (wallHeight * 2) / 3),
      sill: Math.min(0.9, wallHeight / 3),
    };
  const profile = windowProfile(initial, wallThickness);
  const [type, setType] = useState<"standard" | "panoramic">(
      w?.type ?? "standard",
    ),
    [panels, setPanels] = useState(profile.panels),
    [error, setError] = useState("");
  const [fields, setFields] = useState<Record<Dimensions, string>>(
    () =>
      Object.fromEntries(
        Object.entries({ ...initial, ...profile })
          .filter(([k]) =>
            [
              "offset",
              "width",
              "height",
              "sill",
              "frameWidth",
              "frameDepth",
            ].includes(k),
          )
          .map(([k, v]) => [
            k,
            String(Number((Number(v) * factor).toPrecision(12))),
          ]),
      ) as Record<Dimensions, string>,
  );
  const [framePosition, setFramePosition] = useState<
    NonNullable<WindowOpening["framePosition"]>
  >(w?.framePosition ?? "center");
  const n = (key: Dimensions) => Number(fields[key]) / factor;
  function changeType(next: "standard" | "panoramic") {
    setType(next);
    setPanels(next === "panoramic" ? 3 : 2);
    setFields((old) => ({
      ...old,
      sill: String(
        next === "panoramic" ? 0 : Math.min(0.9, wallHeight / 3) * factor,
      ),
      height: String(
        (next === "panoramic"
          ? wallHeight
          : Math.min(1.4, wallHeight - Math.min(0.9, wallHeight / 3))) * factor,
      ),
      ...(!w
        ? { width: String((next === "panoramic" ? 2.4 : 1.5) * factor) }
        : {}),
    }));
  }
  const title = index === undefined ? "Новое окно" : `Окно ${index + 1}`;
  const dims: [Dimensions, string][] = [
    ["offset", "Отступ от начала стены"],
    ["width", "Ширина окна"],
    ["height", "Высота окна"],
    ["sill", "Высота от пола"],
    ["frameWidth", "Ширина профиля"],
    ["frameDepth", "Глубина рамы"],
  ];
  return (
    <form
      className="space-y-4 rounded-lg border bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const value: WindowOpening = {
          type,
          panels,
          framePosition,
          offset: n("offset"),
          width: n("width"),
          height: n("height"),
          sill: type === "panoramic" ? 0 : n("sill"),
          frameWidth: n("frameWidth"),
          frameDepth: n("frameDepth"),
        };
        if (onSave(value)) setError("");
        else
          setError(
            "Не удалось применить: проверьте границы стены и пересечения с другими проёмами.",
          );
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h4 className="font-semibold">
            {w ? `Редактирование окна ${index! + 1}` : "Создание нового окна"}
          </h4>
          <p className="text-sm text-muted-foreground">
            {type === "panoramic"
              ? "Панорамное остекление от пола"
              : "Обычное окно с подоконником"}{" "}
            · белая рама, светло-голубое стекло
          </p>
        </div>
        <svg
          viewBox="0 0 160 100"
          className="h-20 w-32 shrink-0"
          role="img"
          aria-label={`Предпросмотр: ${type === "panoramic" ? "панорамное" : "обычное"} окно`}
        >
          <rect
            x="5"
            y="5"
            width="150"
            height={type === "panoramic" ? 90 : 65}
            fill="var(--window-glass)"
            stroke="var(--window-frame)"
            strokeWidth="7"
          />
          {Array.from({ length: panels - 1 }, (_, i) => (
            <line
              key={i}
              x1={5 + (150 * (i + 1)) / panels}
              y1="5"
              x2={5 + (150 * (i + 1)) / panels}
              y2={type === "panoramic" ? 95 : 70}
              stroke="var(--window-frame)"
              strokeWidth="5"
            />
          ))}
        </svg>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-2 text-sm">
          Тип окна
          <select
            aria-label={`Тип: ${title}`}
            className="h-10 w-full rounded-lg border bg-field px-3"
            value={type}
            onChange={(e) => changeType(e.target.value as typeof type)}
          >
            <option value="standard">Обычное</option>
            <option value="panoramic">Панорамное</option>
          </select>
        </label>
        <label className="space-y-2 text-sm">
          Количество секций
          <select
            aria-label={`Секции: ${title}`}
            className="h-10 w-full rounded-lg border bg-field px-3"
            value={panels}
            onChange={(e) => setPanels(Number(e.target.value))}
          >
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {dims.slice(0, 4).map(([key, label]) => (
          <label key={key} className="space-y-2 text-sm">
            {label}, {unit}
            <Input
              aria-label={`${label}: ${title}, ${unit}`}
              type="number"
              step="any"
              min={
                key === "offset" || (key === "sill" && type === "panoramic")
                  ? 0
                  : 0.001 * factor
              }
              max={
                key === "frameDepth"
                  ? wallThickness * factor
                  : key === "frameWidth"
                    ? Math.max(
                        0,
                        (Math.min(n("width") / (panels + 1), n("height") / 2) -
                          0.000001) *
                          factor,
                      )
                    : undefined
              }
              value={fields[key]}
              disabled={key === "sill" && type === "panoramic"}
              onChange={(e) =>
                setFields((old) => ({ ...old, [key]: e.target.value }))
              }
              required
            />
          </label>
        ))}
      </div>
      <details className="space-y-3 rounded-lg border p-3">
        <summary className="cursor-pointer font-medium">
          Рама и положение в стене
        </summary>{" "}
        <div className="flex flex-wrap items-center gap-4 rounded-lg border p-3">
          <label className="min-w-48 flex-1 space-y-2 text-sm">
            Расположение рамы в толще стены
            <select
              aria-label={`Расположение рамы: ${title}`}
              className="h-10 w-full rounded-lg border bg-field px-3"
              value={framePosition}
              onChange={(e) =>
                setFramePosition(e.target.value as typeof framePosition)
              }
            >
              {WINDOW_SIDES.map((side) => (
                <option key={side.value} value={side.value}>
                  {side.label}
                </option>
              ))}
            </select>
            <span className="block text-sm text-muted-foreground">
              Номера совпадают с отметками на плане. Рама устанавливается
              вровень с выбранной гранью стены.
            </span>
          </label>
          <svg
            viewBox="0 0 200 100"
            className="h-24 w-48"
            role="img"
            aria-label={`Положение рамы в стене: ${windowSideNumber(framePosition) === null ? "центр" : `сторона ${windowSideNumber(framePosition)}`}`}
          >
            <text
              x="100"
              y="10"
              textAnchor="middle"
              fill="var(--foreground)"
              fontSize="10"
            >
              Сторона 2
            </text>
            <rect
              x="20"
              y="18"
              width="160"
              height="60"
              fill="var(--muted)"
              stroke="var(--border)"
            />
            {(() => {
              const depth = Math.max(
                  1,
                  Math.min(60, (n("frameDepth") / wallThickness) * 60 || 1),
                ),
                y =
                  18 +
                  (framePosition === "sideA"
                    ? 0
                    : framePosition === "sideB"
                      ? 60 - depth
                      : (60 - depth) / 2);
              return (
                <rect
                  x="60"
                  y={y}
                  width="80"
                  height={depth}
                  fill="var(--window-glass)"
                  stroke="var(--window-frame)"
                  strokeWidth="2"
                />
              );
            })()}
            <text
              x="100"
              y="94"
              textAnchor="middle"
              fill="var(--foreground)"
              fontSize="10"
            >
              Сторона 1
            </text>
          </svg>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {dims.slice(4).map(([key, label]) => (
            <label key={key} className="space-y-2 text-sm">
              {label}, {unit}
              <Input
                aria-label={`${label}: ${title}, ${unit}`}
                type="number"
                step="any"
                min={
                  key === "offset" || (key === "sill" && type === "panoramic")
                    ? 0
                    : 0.001 * factor
                }
                max={
                  key === "frameDepth"
                    ? wallThickness * factor
                    : key === "frameWidth"
                      ? Math.max(
                          0,
                          (Math.min(
                            n("width") / (panels + 1),
                            n("height") / 2,
                          ) -
                            0.000001) *
                            factor,
                        )
                      : undefined
                }
                value={fields[key]}
                disabled={key === "sill" && type === "panoramic"}
                onChange={(e) =>
                  setFields((old) => ({ ...old, [key]: e.target.value }))
                }
                required
              />
            </label>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          Ширина профиля — видимая белая полоса. Глубина рамы — её толщина
          поперёк стены (не больше толщины стены). Через стекло нельзя пройти.
        </p>
      </details>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button>
          {w ? `Сохранить изменения окна ${index! + 1}` : "Создать новое окно"}
        </Button>
        {onDelete && (
          <Button type="button" variant="outline" onClick={onDelete}>
            Удалить окно {index! + 1}
          </Button>
        )}
      </div>
    </form>
  );
}
export function WindowFields({
  wall,
  wallHeight = 2.8,
  wallThickness = 0.2,
  initialIndex,
  commit,
}: {
  wall: PlanWall;
  wallHeight?: number;
  wallThickness?: number;
  initialIndex?: number;
  commit: (commands: EditorCommand[]) => boolean;
}) {
  const { unit, factor } = useLengthUnit(),
    windows = wall.windows ?? [],
    height = wall.height ?? wallHeight,
    thickness = wall.thickness ?? wallThickness;
  const [mode, setMode] = useState<number | "new" | null>(
    initialIndex ?? (windows.length === 1 ? 0 : null),
  );
  const [previousExternal, setPreviousExternal] = useState(initialIndex);
  if (previousExternal !== initialIndex) {
    setPreviousExternal(initialIndex);
    if (initialIndex !== undefined) setMode(initialIndex);
  }
  const index = typeof mode === "number" && windows[mode] ? mode : null;
  return (
    <section className="space-y-4 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Окна стены · {windows.length}</h3>
        {mode !== null && (
          <Button type="button" variant="outline" onClick={() => setMode(null)}>
            К списку окон
          </Button>
        )}
      </div>
      {mode === null && (
        <>
          <p className="text-sm text-muted-foreground">
            Выберите существующее окно для изменения. Создание открывается
            отдельно.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {windows.map((w, i) => (
              <Button
                key={i}
                type="button"
                variant="outline"
                className="h-auto justify-start whitespace-normal p-3 text-left"
                onClick={() => setMode(i)}
              >
                Окно {i + 1} ·{" "}
                {w.type === "panoramic" ? "Панорамное" : "Обычное"} ·{" "}
                {(w.width * factor).toFixed(unit === "м" ? 2 : 0)} ×{" "}
                {(w.height * factor).toFixed(unit === "м" ? 2 : 0)} {unit}
              </Button>
            ))}
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => setMode("new")}
          >
            Создать новое окно…
          </Button>
        </>
      )}
      {index !== null && (
        <WindowForm
          key={`${unit}-${index}-${JSON.stringify(windows[index])}`}
          window={windows[index]}
          index={index}
          wallHeight={height}
          wallThickness={thickness}
          onSave={(value) =>
            commit([
              {
                type: "setWindows",
                id: wall.id,
                windows: windows.map((w, i) => (i === index ? value : w)),
              },
            ])
          }
          onDelete={() => {
            if (
              commit([
                {
                  type: "setWindows",
                  id: wall.id,
                  windows: windows.filter((_, i) => i !== index),
                },
              ])
            )
              setMode(null);
          }}
        />
      )}
      {mode === "new" && (
        <WindowForm
          key={`new-${wall.id}-${unit}`}
          wallHeight={height}
          wallThickness={thickness}
          onSave={(value) => {
            if (
              commit([
                {
                  type: "setWindows",
                  id: wall.id,
                  windows: [...windows, value],
                },
              ])
            ) {
              setMode(windows.length);
              return true;
            }
            return false;
          }}
        />
      )}
    </section>
  );
}
