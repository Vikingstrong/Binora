"use client";
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from "react";
import { useLengthUnit } from "./length-unit";
import type {
  DoorOpening,
  OpeningDimensions,
  WindowOpening,
  FloorPlanGeometry,
} from "@binora/geometry";
import { applyCommands, type EditorCommand } from "@binora/geometry/editor";
type Opening = OpeningDimensions & {
  type?: DoorOpening["type"] | WindowOpening["type"];
  hinge?: DoorOpening["hinge"];
  swing?: DoorOpening["swing"];
} & Partial<
    Pick<
      WindowOpening,
      "sill" | "frameWidth" | "frameDepth" | "framePosition" | "panels"
    >
  >;
type Point = { x: number; z: number };
type Candidate = {
  wallId: string;
  index?: number;
  door: Opening;
  valid: boolean;
  length: number;
};
function DoorShape({
  candidate: c,
  ghost = false,
  plan,
  scale,
  onBegin: begin,
  onChoose,
  kind = "door",
}: {
  kind?: "door" | "window";
  candidate: Candidate;
  ghost?: boolean;
  plan: FloorPlanGeometry;
  scale: number;
  onBegin: (
    e: PointerEvent<SVGGElement | SVGCircleElement>,
    wallId: string,
    index: number,
    kind: "move" | "start" | "end",
  ) => void;
  onChoose: (c: Candidate) => void;
}) {
  const { unit, factor } = useLengthUnit();
  const display = (value: number) =>
    (value * factor).toFixed(unit === "м" ? 2 : 0);
  const q = (() => {
      const w = plan.walls.find((w) => w.id === c.wallId)!,
        a = plan.points.find((p) => p.id === w.startPointId)!,
        b = plan.points.find((p) => p.id === w.endPointId)!,
        l = Math.hypot(b.x - a.x, b.z - a.z);
      return { a, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l };
    })(),
    x = q.a.x + q.dx * c.door.offset,
    z = q.a.z + q.dz * c.door.offset,
    ex = x + q.dx * c.door.width,
    ez = z + q.dz * c.door.width,
    color = c.valid
      ? kind === "window"
        ? "var(--window-marker)"
        : "var(--door-marker)"
      : "var(--destructive)";
  return (
    <g
      key={`${c.wallId}-${c.index ?? "new"}-${ghost}`}
      pointerEvents={ghost ? "none" : undefined}
      role={ghost ? undefined : "button"}
      tabIndex={ghost ? undefined : 0}
      aria-label={
        ghost
          ? undefined
          : `${kind === "window" ? "Оконный" : "Дверной"} проём ${(c.index ?? 0) + 1}`
      }
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onChoose(c);
        }
      }}
      onPointerDown={(e) => {
        if (!ghost) begin(e, c.wallId, c.index!, "move");
      }}
      className="cursor-move focus-visible:outline focus-visible:outline-2"
    >
      <line
        x1={x}
        y1={z}
        x2={ex}
        y2={ez}
        stroke="transparent"
        strokeWidth="28"
        vectorEffect="non-scaling-stroke"
      />
      <line
        x1={x}
        y1={z}
        x2={ex}
        y2={ez}
        stroke={color}
        strokeWidth="6"
        vectorEffect="non-scaling-stroke"
        strokeDasharray={ghost ? "8 4" : undefined}
      />
      {[
        [x, z],
        [ex, ez],
      ].map(([px, pz], i) => (
        <circle
          key={i}
          cx={px}
          cy={pz}
          r={scale / 95}
          fill={color}
          stroke="var(--card)"
          strokeWidth={scale / 500}
          className="cursor-ew-resize"
          onPointerDown={(e) => {
            if (!ghost) begin(e, c.wallId, c.index!, i === 0 ? "start" : "end");
          }}
        />
      ))}
      {ghost && (
        <>
          <text
            x={q.a.x}
            y={q.a.z - scale / 50}
            fill={color}
            fontSize={scale / 65}
          >
            A
          </text>
          <text
            x={q.a.x + q.dx * c.length}
            y={q.a.z + q.dz * c.length - scale / 50}
            fill={color}
            fontSize={scale / 65}
          >
            Б
          </text>
        </>
      )}
      {ghost && (
        <text
          x={(x + ex) / 2}
          y={(z + ez) / 2 - scale / 35}
          textAnchor="middle"
          fontSize={scale / 65}
          fill={color}
        >
          {display(c.door.width)} {unit} · до A {display(c.door.offset)} {unit}{" "}
          · до Б {display(c.length - c.door.offset - c.door.width)} {unit}
        </text>
      )}
    </g>
  );
}

export function useDoorTool(
  plan: FloorPlanGeometry,
  active: boolean,
  visible: boolean,
  scale: number,
  board: RefObject<SVGSVGElement | null>,
  commit: (commands: EditorCommand[]) => boolean,
  activate: () => void,
  select: (id: string) => void,
  kind: "door" | "window" = "door",
  windowType: "standard" | "panoramic" = "standard",
  doorType: "passage" | "interior" | "entrance" | "double" = "interior",
) {
  const [chosen, setChosen] = useState<Candidate | null>(null);
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [pending, setPending] = useState(false);
  const drag = useRef<{
    pointer: number;
    kind: "move" | "start" | "end";
    original: Candidate;
    grab: number;
    moved: boolean;
  } | null>(null);
  const latest = useRef<Candidate | null>(null);
  useEffect(() => {
    const svg = board.current;
    if (!svg) return;
    const wheel = (e: WheelEvent) => {
      if (drag.current) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    svg.addEventListener("wheel", wheel, { capture: true, passive: false });
    return () => svg.removeEventListener("wheel", wheel, true);
  }, [board]);
  function point(e: { clientX: number; clientY: number }): Point | null {
    const svg = board.current,
      m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const p = svg.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    const v = p.matrixTransform(m.inverse());
    return { x: v.x, z: v.y };
  }
  function projection(id: string, p: Point) {
    const w = plan.walls.find((w) => w.id === id)!;
    const a = plan.points.find((v) => v.id === w.startPointId)!,
      b = plan.points.find((v) => v.id === w.endPointId)!;
    const length = Math.hypot(b.x - a.x, b.z - a.z),
      dx = (b.x - a.x) / length,
      dz = (b.z - a.z) / length;
    return { a, dx, dz, length, along: (p.x - a.x) * dx + (p.z - a.z) * dz };
  }
  function commands(c: Candidate): EditorCommand[] {
    const wall = plan.walls.find((w) => w.id === c.wallId)!;
    const items: readonly Opening[] =
      kind === "window" ? (wall.windows ?? []) : (wall.doors ?? []);
    const updated =
      c.index === undefined
        ? [...items, c.door]
        : items.map((d, i) => (i === c.index ? c.door : d));
    return kind === "window"
      ? [
          {
            type: "setWindows",
            id: c.wallId,
            windows: updated.map((d) => ({
              ...d,
              sill: d.sill ?? 0.9,
            })) as WindowOpening[],
          },
        ]
      : [{ type: "setDoors", id: c.wallId, doors: updated as DoorOpening[] }];
  }
  function check(c: Omit<Candidate, "valid">): Candidate {
    try {
      applyCommands(plan, commands({ ...c, valid: true }));
      return { ...c, valid: true };
    } catch {
      return { ...c, valid: false };
    }
  }
  function update(c: Candidate | null) {
    latest.current = c;
    setCandidate(c);
  }
  function nearest(p: Point) {
    let best: Candidate | null = null,
      distance = Infinity;
    const m = board.current?.getScreenCTM(),
      tolerance = m ? 18 / Math.hypot(m.a, m.b) : 0.15;
    for (const w of plan.walls) {
      const q = projection(w.id, p),
        along = Math.max(0, Math.min(q.length, q.along)),
        d = Math.hypot(p.x - q.a.x - q.dx * along, p.z - q.a.z - q.dz * along);
      if (d < distance && d <= tolerance) {
        distance = d;
        best = check({
          wallId: w.id,
          length: q.length,
          door:
            kind === "window"
              ? (() => {
                  const panoramic = windowType === "panoramic",
                    height = w.height ?? plan.defaults.height,
                    width = Math.min(q.length, panoramic ? 2.4 : 1.5),
                    sill = panoramic ? 0 : Math.min(0.9, height / 3);
                  return {
                    type: windowType,
                    offset: Math.max(
                      0,
                      Math.min(q.length - width, along - width / 2),
                    ),
                    width,
                    height: panoramic ? height : Math.min(1.4, height - sill),
                    sill,
                  };
                })()
              : {
                  type: doorType,
                  offset: along - (doorType === "double" ? 0.8 : 0.45),
                  width: doorType === "double" ? 1.6 : 0.9,
                  height: 2.1,
                  hinge: "start",
                  swing: "sideA",
                },
        });
      }
    }
    return best;
  }
  function cancel() {
    setChosen(null);
    drag.current = null;
    setPending(false);
    update(null);
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const p = point(e);
    if (!p) return false;
    const d = drag.current;
    if (d) {
      if (d.pointer !== e.pointerId) return true;
      d.moved = true;
      const along = projection(d.original.wallId, p).along,
        door = d.original.door,
        delta = along - d.grab;
      const next =
        d.kind === "move"
          ? { ...door, offset: door.offset + delta }
          : d.kind === "start"
            ? {
                ...door,
                offset: door.offset + delta,
                width: door.width - delta,
              }
            : { ...door, width: door.width + delta };
      update(check({ ...d.original, door: next }));
      return true;
    }
    if (active && !pending && e.pointerType !== "touch") update(nearest(p));
    return active;
  }
  function release(e: PointerEvent<SVGSVGElement>) {
    if (drag.current) {
      if (drag.current.pointer !== e.pointerId) return true;
      const d = drag.current,
        c = latest.current;
      drag.current = null;
      if (d.moved && c?.valid) {
        commit(commands(c));
        select(c.wallId);
      } else if (!d.moved) {
        select(d.original.wallId);
      }
      update(null);
      setChosen(d.moved && c?.valid ? c : d.original);
      return true;
    }
    if (!active) return false;
    const p = point(e),
      c = p ? nearest(p) : null;
    update(c);
    if (e.pointerType === "touch") {
      setPending(true);
      return true;
    }
    if (c?.valid) {
      commit(commands(c));
      select(c.wallId);
      update(null);
    }
    return true;
  }
  function begin(
    e: PointerEvent<SVGGElement | SVGCircleElement>,
    wallId: string,
    index: number,
    dragKind: "move" | "start" | "end",
  ) {
    if (!e.isPrimary || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const p = point(e);
    if (!p) return;
    activate();
    select(wallId);
    const q = projection(wallId, p),
      door = (
        kind === "window"
          ? plan.walls.find((w) => w.id === wallId)!.windows!
          : plan.walls.find((w) => w.id === wallId)!.doors!
      )[index];
    const c = { wallId, index, door, length: q.length, valid: true };
    drag.current = {
      pointer: e.pointerId,
      kind: dragKind,
      original: c,
      grab: q.along,
      moved: false,
    };
    setPending(false);
    update(c);
    board.current?.focus({ preventScroll: true });
    board.current?.setPointerCapture(e.pointerId);
  }
  const overlay = visible ? (
    <>
      {plan.walls.flatMap((w) =>
        ((kind === "window" ? w.windows : w.doors) ?? []).map((door, index) => (
          <DoorShape
            key={`${w.id}-${index}`}
            kind={kind}
            candidate={{
              wallId: w.id,
              index,
              door,
              length: projection(w.id, { x: 0, z: 0 }).length,
              valid: true,
            }}
            plan={plan}
            scale={scale}
            onBegin={begin}
            onChoose={(c) => {
              activate();
              select(c.wallId);
              setChosen(c);
              update(c);
            }}
          />
        )),
      )}
      {candidate && (
        <DoorShape
          kind={kind}
          candidate={candidate}
          ghost
          plan={plan}
          scale={scale}
          onBegin={begin}
          onChoose={() => {}}
        />
      )}
    </>
  ) : null;
  return {
    overlay,
    move,
    release,
    cancel,
    leave: () => {
      if (!drag.current && !pending) update(null);
    },
    dragging: () => Boolean(drag.current),
    pending,
    candidate,
    chosen,
    confirm: () => {
      if (candidate?.valid) {
        commit(commands(candidate));
        select(candidate.wallId);
        cancel();
      }
    },
    active,
  };
}
