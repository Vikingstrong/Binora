"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import {
  generateFloorRectangle,
  pointInOutline,
  generateWallJunctions,
  generateWallSegments,
  generateDoorModels,
  doorLeafBoxes,
  generateWindowParts,
  parseGeometry,
  type FloorPlanGeometry,
} from "@binora/geometry";
import {
  GeometryEditor,
  applyCommands,
  snapPosition,
  imageMetresPerPixel,
  type EditorCommand,
} from "@binora/geometry/editor";
import { calibrationMarkers, planScaleCommands } from "./plan-scale";
import { LengthUnitProvider, useLengthUnit } from "./length-unit";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  blocked,
  findWalkStart,
  viewForward,
} from "@/components/viewer/movement";
import { DimensionsNotice } from "@/components/viewer/dimensions-notice";
import { ApartmentScene } from "@/components/viewer/apartment-scene";
import { usePlanNavigation } from "./use-plan-navigation";
import { useDoorTool } from "./door-tool";
import { useFurnitureTool } from "@/components/furniture/use-furniture-tool";
import { useRoomsTool } from "./use-rooms-tool";
import { useFloorTool } from "./use-floor-tool";
import { WindowFields } from "./window-fields";
import { DoorFields } from "./door-fields";
import { pointDeletion } from "./delete-point";
import { saveEditor } from "./save-editor";
import { ViewerFrame } from "@/components/viewer/viewer-frame";
import { surfaceGeometryKey } from "./surface-materials";
import { MaterialInspector } from "./material-inspector";
import type { MaterialTarget } from "./material-target";
import { MaterialPanel, type MaterialPreview } from "./material-panel";

type XY = { x: number; z: number };
type Tool =
  | "furniture"
  | "room"
  | "floor"
  | "draw"
  | "select"
  | "underlay"
  | "scale"
  | "spawn"
  | "door"
  | "window";
type Underlay = {
  src: string;
  width: number;
  height: number;
  scale: number;
  x: number;
  z: number;
  calibrated: boolean;
};
const empty: FloorPlanGeometry = {
  version: 1,
  units: "m",
  defaults: { height: 2.8, thickness: 0.2 },
  points: [],
  walls: [],
};
const keepEditor = () => {};
const initialView = { x: -1, z: -1, width: 12, height: 10 };

export type SavedEditorProject = {
  id: string;
  name: string;
  drawingUrl: string | null;
  revision: number;
  geometry: FloorPlanGeometry | null;
  calibration: {
    width: number;
    height: number;
    scale: number;
    x?: number;
    z?: number;
  } | null;
};
function projectSnapshot(
  geometry: FloorPlanGeometry | null,
  calibration: SavedEditorProject["calibration"],
) {
  return JSON.stringify(
    {
      geometry: geometry ?? empty,
      calibration: calibration
        ? {
            width: calibration.width,
            height: calibration.height,
            scale: calibration.scale,
            x: calibration.x ?? 0,
            z: calibration.z ?? 0,
          }
        : null,
    },
    (_key, value: unknown) =>
      value && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(
            Object.entries(value).sort(([a], [b]) => a.localeCompare(b)),
          )
        : value,
  );
}
export function WallEditor({
  saved,
  endpoint,
  onReload,
}: {
  saved?: SavedEditorProject;
  endpoint?: string;
  onReload?: (project: SavedEditorProject) => void;
}) {
  return (
    <LengthUnitProvider>
      <EditorContent saved={saved} endpoint={endpoint} onReload={onReload} />
    </LengthUnitProvider>
  );
}
function EditorContent({
  saved,
  endpoint,
  onReload,
}: {
  saved?: SavedEditorProject;
  endpoint?: string;
  onReload?: (project: SavedEditorProject) => void;
}) {
  const { unit, factor, setUnit } = useLengthUnit();
  const [editor, setEditor] = useState(
    () => new GeometryEditor(saved?.geometry ?? empty),
  );
  const [geometry, setGeometry] = useState<FloorPlanGeometry>(
    saved?.geometry ?? empty,
  );
  const editorScope = useRef<HTMLDivElement>(null);
  const [revision, setRevision] = useState(saved?.revision ?? 0);
  const [saving, setSaving] = useState(false);
  const saveInFlight = useRef(false);
  const [conflict, setConflict] = useState<SavedEditorProject | null>(null);
  const [underlayLoading, setUnderlayLoading] = useState(
    Boolean(saved?.drawingUrl),
  );
  const [savedSnapshot, setSavedSnapshot] = useState(() =>
    projectSnapshot(saved?.geometry ?? null, saved?.calibration ?? null),
  );
  const [savedMessage, setSavedMessage] = useState("");
  const [draft, setDraft] = useState<FloorPlanGeometry | null>(null);
  const [tool, setTool] = useState<Tool>("draw");
  const [doorType, setDoorType] = useState<
    "passage" | "interior" | "entrance" | "double"
  >("interior");
  const [windowType, setWindowType] = useState<"standard" | "panoramic">(
    "standard",
  );
  const [pointMovement, setPointMovement] = useState<"free" | "axis">("free");
  const [start, setStart] = useState<(XY & { pointId?: string }) | null>(null);
  const [joinTarget, setJoinTarget] = useState<string | null>(null);
  const [hoverPoint, setHoverPoint] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [underlay, setUnderlay] = useState<Underlay | null>(null);
  const [calibration, setCalibration] = useState<XY[]>([]);
  const [view, setView] = useState(initialView);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [materialEditing, setMaterialEditing] = useState(false);
  const [pickedSurface, setPickedSurface] = useState<{
    key: string;
    target: MaterialTarget;
  } | null>(null);
  const structureKey = surfaceGeometryKey(geometry);
  const pickedTarget =
    pickedSurface?.key === structureKey ? pickedSurface.target : null;
  const [materialPreview, setMaterialPreview] = useState<MaterialPreview>(null);
  const displayGeometry =
    materialPreview?.source === geometry ? materialPreview.geometry : geometry;
  const [layers, setLayers] = useState({
    image: true,
    walls: true,
    doors: true,
    windows: true,
    floor: true,
    furniture: true,
    rooms: true,
    roomLabels: true,
  });
  const drag = useRef<{
    id: string;
    pointer: number;
    position: XY;
    origin: XY;
    grab: XY;
    moved: boolean;
  } | null>(null);
  const underlayDrag = useRef<{
    pointer: number;
    kind: "move" | "resize";
    point: XY;
    original: Underlay;
    view: typeof initialView;
    screen: XY;
  } | null>(null);
  const past = useRef<
    {
      geometry: FloorPlanGeometry;
      underlay: Underlay | null;
      view: typeof initialView;
    }[]
  >([]);
  const future = useRef<
    {
      geometry: FloorPlanGeometry;
      underlay: Underlay | null;
      view: typeof initialView;
    }[]
  >([]);
  const [, updateHistory] = useState(0);
  function remember(snapshot = { geometry, underlay, view }) {
    past.current.push(snapshot);
    if (past.current.length > 100) past.current.shift();
    future.current = [];
    updateHistory((v) => v + 1);
  }
  const imageRequest = useRef(0);
  const board = useRef<SVGSVGElement>(null);
  const doorTool = useDoorTool(
    geometry,
    tool === "door",
    layers.doors,
    view.width,
    board,
    commit,
    () => {
      if (tool !== "select") changeTool("door");
      setLayers((old) => ({ ...old, doors: true }));
    },
    setSelected,
    "door",
    "standard",
    doorType,
  );
  const windowTool = useDoorTool(
    geometry,
    tool === "window",
    layers.windows,
    view.width,
    board,
    commit,
    () => {
      if (tool !== "select") changeTool("window");
      setLayers((old) => ({ ...old, windows: true }));
    },
    setSelected,
    "window",
    windowType,
  );
  const floorTool = useFloorTool(
    geometry,
    tool === "floor",
    layers.floor,
    view.width,
    board,
    commit,
  );
  const roomsTool = useRoomsTool(
    draft ?? geometry,
    tool === "room",
    layers.rooms,
    layers.roomLabels,
    view.width,
    board,
    (commands) => commit(commands, true),
    {
      selectable: tool === "select",
      select: () => setSelected(null),
      scale: applyRoomScale,
    },
  );
  const furnitureTool = useFurnitureTool(
    geometry,
    tool === "furniture",
    (items) => commit([{ type: "setFurniture", furniture: items }], true),
    layers.furniture,
    preview,
  );
  const current = draft ?? geometry;
  const floor = useMemo(() => generateFloorRectangle(geometry), [geometry]);
  const wallSolids = useMemo(
    () => [
      ...generateWallSegments(geometry),
      ...generateWindowParts(geometry).glass,
      ...generateDoorModels(geometry).flatMap((d) => doorLeafBoxes(d, 0)),
    ],
    [geometry],
  );
  const wallJoints = useMemo(() => generateWallJunctions(geometry), [geometry]);
  const facing = viewForward(geometry.viewer?.spawn?.yaw ?? 0);
  const spawn = floor
    ? findWalkStart(
        wallSolids,
        geometry.viewer?.spawn ?? {
          x: floor.position[0],
          z: floor.position[2],
        },
        Math.max(...floor.size, 2),
        geometry.floor?.outline,
        wallJoints,
      )
    : null;
  const navigation = usePlanNavigation(board, view, setView, () =>
    Boolean(
      drag.current ||
      underlayDrag.current ||
      doorTool.dragging() ||
      windowTool.dragging() ||
      floorTool.dragging() ||
      roomsTool.dragging(),
    ),
  );
  const selectedPoint = current.points.find((point) => point.id === selected);
  const selectedWall = geometry.walls.find((wall) => wall.id === selected);
  const canDraw = !underlay || underlay.calibrated;
  const currentCalibration = underlay?.calibrated
    ? {
        width: underlay.width,
        height: underlay.height,
        scale: underlay.scale,
        x: underlay.x,
        z: underlay.z,
      }
    : underlay
      ? null
      : (saved?.calibration ?? null);
  const dirty =
    !underlayLoading &&
    projectSnapshot(geometry, currentCalibration) !== savedSnapshot;
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    if (endpoint ? dirty : geometry.points.length || geometry.floor || underlay)
      window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, endpoint, geometry.points.length, geometry.floor, underlay]);

  useEffect(() => {
    if (!saved?.drawingUrl) return;
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (cancelled) return;
      const c = saved.calibration;
      const next = {
        src: saved.drawingUrl!,
        width: image.naturalWidth,
        height: image.naturalHeight,
        scale: c?.scale ?? 0.01,
        x: c?.x ?? 0,
        z: c?.z ?? 0,
        calibrated: Boolean(
          c &&
          c.width === image.naturalWidth &&
          c.height === image.naturalHeight,
        ),
      };
      setUnderlay(next);
      setUnderlayLoading(false);
      fit(saved.geometry ?? empty, next);
    };
    image.onerror = () => {
      if (!cancelled) {
        setUnderlayLoading(false);
        setError(
          "Не удалось загрузить сохранённый чертёж. Проверьте вход и обновите страницу.",
        );
      }
    };
    image.src = saved.drawingUrl;
    return () => {
      cancelled = true;
    };
    // The project is fixed for this editor instance; route keys remount it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved]);
  useEffect(() => {
    const clear = (event: KeyboardEvent) => {
      if (event.key === "Delete") {
        if (
          event.defaultPrevented ||
          event.repeat ||
          event.ctrlKey ||
          event.metaKey ||
          event.altKey ||
          event.shiftKey
        )
          return;
        const target = event.target;
        if (
          !(target instanceof Element) ||
          !editorScope.current?.contains(target) ||
          target.closest(
            'input,textarea,select,[contenteditable]:not([contenteditable="false"])',
          )
        )
          return;
        if (
          drag.current ||
          underlayDrag.current ||
          doorTool.dragging() ||
          windowTool.dragging() ||
          floorTool.dragging() ||
          roomsTool.dragging()
        )
          return;
        event.preventDefault();
        if (tool === "furniture") return;
        if (tool === "room") {
          roomsTool.deleteSelected();
          return;
        }
        if (tool === "floor") {
          floorTool.deleteSelected();
          return;
        }
        if (tool === "scale") {
          setCalibration((points) => points.slice(0, -1));
          return;
        }
        if (tool === "spawn") {
          commit([
            {
              type: "setViewer",
              viewer: { lighting: geometry.viewer?.lighting ?? "day" },
            },
          ]);
          return;
        }
        if (tool === "draw" && start) {
          setStart(null);
          setDraft(null);
          return;
        }
        if (selectedPoint) {
          if (commit(pointDeletion(geometry, selectedPoint.id))) {
            setSelected(null);
            setJoinTarget(null);
            setHoverPoint(null);
          }
          return;
        }
        for (const [hook, kind] of [
          [doorTool, "door"],
          [windowTool, "window"],
        ] as const) {
          const c = hook.chosen;
          if (c?.index === undefined || c.wallId !== selected) continue;
          const wall = geometry.walls.find((w) => w.id === c.wallId);
          if (!wall) continue;
          if (kind === "door")
            commit([
              {
                type: "setDoors",
                id: wall.id,
                doors: (wall.doors ?? []).filter((_, i) => i !== c.index),
              },
            ]);
          else
            commit([
              {
                type: "setWindows",
                id: wall.id,
                windows: (wall.windows ?? []).filter((_, i) => i !== c.index),
              },
            ]);
          return;
        }
        if (tool === "draw" && start) {
          setStart(null);
          setDraft(null);
        }
        return;
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        (event.code === "KeyZ" || event.key.toLowerCase() === "z")
      ) {
        if (
          event.target instanceof Element &&
          event.target.closest('input,textarea,select,[contenteditable="true"]')
        )
          return;
        event.preventDefault();
        if (
          !drag.current &&
          !underlayDrag.current &&
          !doorTool.dragging() &&
          !windowTool.dragging() &&
          !floorTool.dragging() &&
          !roomsTool.dragging()
        )
          history(event.shiftKey);
        return;
      }
      if(event.key==='Escape' && tool==='floor' && floorTool.pending() && event.target instanceof Element && editorScope.current?.contains(event.target) && !event.target.closest('input,textarea,select')){event.preventDefault();floorTool.finish();return;}
      if (
        event.key === "Escape" &&
        tool === "room" &&
        event.target instanceof Element &&
        editorScope.current?.contains(event.target) &&
        !event.target.closest("input,textarea,select")
      ) {
        if(roomsTool.pending())roomsTool.finish();else roomsTool.deselect();
        return;
      }
      if (
        event.key !== "Escape" ||
        (event.target instanceof Element &&
          event.target.closest("input,textarea,select"))
      )
        return;
      if (
        !drag.current &&
        !underlayDrag.current &&
        !doorTool.dragging() &&
        !windowTool.dragging() &&
        !floorTool.dragging() &&
        !roomsTool.dragging()
      ) {
        setSelected(null);
        roomsTool.deselect();
      }
    };
    window.addEventListener("keydown", clear);
    return () => window.removeEventListener("keydown", clear);
  });
  async function saveProject(expectedRevision = revision) {
    if (
      !endpoint ||
      saveInFlight.current ||
      !dirty ||
      underlayLoading ||
      draft ||
      underlayDrag.current ||
      floorTool.dragging() ||
      floorTool.pending() ||
      roomsTool.pending() ||
      furnitureTool.pending ||
      doorTool.dragging() ||
      windowTool.dragging()
    )
      return;
    saveInFlight.current = true;
    setSaving(true);
    setSavedMessage("");
    setError(null);
    try {
      const result = await saveEditor(endpoint, {
        revision: expectedRevision,
        geometry: editor.geometry,
        calibration: currentCalibration,
      });
      if (result.kind === "conflict") {
        setConflict(result.project);
        setError(null);
        return;
      }
      setRevision(result.project.revision);
      setSavedSnapshot(
        projectSnapshot(result.project.geometry, result.project.calibration),
      );
      setConflict(null);
      setSavedMessage(`Сохранено. Ревизия ${result.project.revision}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ошибка сохранения");
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }
  function checkDisplayBounds(plan: FloorPlanGeometry) {
    if (
      plan.points.length > 1000 ||
      plan.walls.length > 1000 ||
      plan.points.some((p) => Math.abs(p.x) > 10000 || Math.abs(p.z) > 10000) ||
      plan.defaults.height > 1000 ||
      plan.defaults.thickness > 1000 ||
      plan.walls.some(
        (w) => (w.height ?? 0) > 1000 || (w.thickness ?? 0) > 1000,
      )
    ) {
      throw Error(
        "Для этого редактора допустимы до 1000 точек/стен, координаты в пределах 10 км и размеры стен до 1000 м",
      );
    }
  }
  function commit(commands: EditorCommand[], roomAction = false) {
    if (
      furnitureTool.pending &&
      !commands.every((c) => c.type === "setFurniture")
    ) {
      setError("Сначала подтвердите или отмените размещение мебели.");
      return false;
    }
    if (roomsTool.pending() && !roomAction) {
      setError("Сначала сохраните или отмените контур комнаты.");
      return false;
    }
    try {
      const before = editor.geometry;
      const next = applyCommands(before, commands);
      checkDisplayBounds(next);
      if (JSON.stringify(before) === JSON.stringify(next)) {
        setError(null);
        return true;
      }
      remember();
      setGeometry(editor.execute(commands));
      doorTool.cancel();
      windowTool.cancel();
      floorTool.cancel();
      roomsTool.cancel();
      imageRequest.current++;
      setStart(null);
      setDraft(null);
      setError(null);
      return true;
    } catch (cause) {
      setDraft(null);
      setError(
        cause instanceof Error
          ? cause.message
          : "Не удалось изменить планировку",
      );
      return false;
    }
  }
  function fit(plan = geometry, image = underlay) {
    const floorPoints = plan.floor?.outline ?? [];
    const xs = [...plan.points, ...floorPoints].map((point) => point.x),
      zs = [...plan.points, ...floorPoints].map((point) => point.z);
    if (image) {
      xs.push(image.x, image.x + image.width * image.scale);
      zs.push(image.z, image.z + image.height * image.scale);
    }
    if (!xs.length) {
      setView(initialView);
      return;
    }
    const x = Math.min(...xs),
      z = Math.min(...zs);
    setView({
      x: x - 1,
      z: z - 1,
      width: Math.max(2, Math.max(...xs) - x) + 2,
      height: Math.max(2, Math.max(...zs) - z) + 2,
    });
  }
  function position(event: { clientX: number; clientY: number }): XY | null {
    const svg = board.current,
      matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return null;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const result = point.matrixTransform(matrix.inverse());
    return { x: result.x, z: result.y };
  }
  function tolerance() {
    const m = board.current?.getScreenCTM();
    return m ? 12 / Math.hypot(m.a, m.b) : 0.1;
  }
  function changeTool(next: Tool) {
    furnitureTool.cancel();
    doorTool.cancel();
    windowTool.cancel();
    floorTool.cancel();
    roomsTool.cancel();
    setHoverPoint(null);
    setJoinTarget(null);
    setTool(next);
    setStart(null);
    setDraft(null);
  }
  function applyRoomScale(ratio: number) {
    try {
      if (roomsTool.pending() || floorTool.pending() || roomsTool.dragging())
        throw Error("Сначала завершите редактирование контура.");
      if (Math.abs(ratio - 1) < 1e-12) return true;
      const origin = underlay ?? { x: 0, z: 0 };
      const commands = planScaleCommands(editor.geometry, ratio, origin);
      const plan = applyCommands(editor.geometry, commands);
      checkDisplayBounds(plan);
      const next = underlay
        ? { ...underlay, scale: underlay.scale * ratio }
        : null;
      if (
        next &&
        (next.width * next.scale > 10000 || next.height * next.scale > 10000)
      )
        throw Error(
          "Размер подложки после масштабирования должен быть не больше 10 км",
        );
      remember();
      setGeometry(editor.execute(commands));
      setUnderlay(next);
      if (underlay && next)
        setCalibration(
          calibrationMarkers(
            calibration.map((p) => ({
              x: (p.x - underlay.x) / underlay.scale,
              z: (p.z - underlay.z) / underlay.scale,
            })),
            next,
          ),
        );
      fit(plan, next);
      setError(null);
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ошибка масштаба");
      return false;
    }
  }
  function zoom(factor: number) {
    setView((old) => {
      const width = Math.max(0.5, Math.min(100000, old.width * factor));
      const height = (old.height * width) / old.width;
      return {
        x: old.x + (old.width - width) / 2,
        z: old.z + (old.height - height) / 2,
        width,
        height,
      };
    });
  }
  function clickPlan(point: XY) {
    if (tool === "furniture") {
      furnitureTool.position(point);
      return;
    }
    if (tool === "room") {
      roomsTool.click(point);
      return;
    }
    if (tool === "floor") {
      const snap = snapPosition(geometry, point, {
        tolerance: tolerance(),
        axis: false,
      });
      floorTool.click({ x: snap.x, z: snap.z });
      return;
    }
    if (tool === "spawn") {
      if (
        !floor ||
        Math.abs(point.x - floor.position[0]) > floor.size[0] / 2 ||
        Math.abs(point.z - floor.position[2]) > floor.size[1] / 2 ||
        (geometry.floor && !pointInOutline(point, geometry.floor.outline)) ||
        blocked(point, wallSolids, 0.18, wallJoints)
      ) {
        setError("Выберите свободное место внутри габаритов пола.");
        return;
      }
      commit([
        {
          type: "setViewer",
          viewer: {
            lighting: geometry.viewer?.lighting ?? "day",
            spawn: { ...point, yaw: geometry.viewer?.spawn?.yaw ?? 0 },
          },
        },
      ]);
      return;
    }
    if (tool === "scale") {
      if (
        !underlay ||
        point.x < underlay.x ||
        point.z < underlay.z ||
        point.x > underlay.x + underlay.width * underlay.scale ||
        point.z > underlay.z + underlay.height * underlay.scale
      ) {
        setError("Отметьте отрезок внутри изображения");
        return;
      }
      setCalibration((old) => (old.length >= 2 ? [point] : [...old, point]));
      return;
    }
    if (tool !== "draw" || !canDraw) return;
    const snapped = snapPosition(geometry, point, {
      tolerance: tolerance(),
      origin: start ?? undefined,
      axis: true,
    });
    if (!start) {
      setStart(snapped);
      return;
    }
    const commands: EditorCommand[] = [];
    const from = start.pointId ?? crypto.randomUUID();
    const to = snapped.pointId ?? crypto.randomUUID();
    if (!start.pointId)
      commands.push({
        type: "addPoint",
        point: { id: from, x: start.x, z: start.z },
      });
    if (!snapped.pointId)
      commands.push({
        type: "addPoint",
        point: { id: to, x: snapped.x, z: snapped.z },
      });
    const wallId = crypto.randomUUID();
    commands.push({
      type: "addWall",
      wall: { id: wallId, startPointId: from, endPointId: to },
    });
    if (commit(commands)) {
      setStart({ x: snapped.x, z: snapped.z, pointId: to });
      setSelected(wallId);
    }
  }
  function cancelUnderlay() {
    if (underlayDrag.current) {
      setUnderlay(underlayDrag.current.original);
      setView(underlayDrag.current.view);
    }
    underlayDrag.current = null;
  }
  function moveUnderlay(event: PointerEvent<SVGSVGElement>) {
    const active = underlayDrag.current;
    if (!active || active.pointer !== event.pointerId) return false;
    const point = position(event);
    if (!point) return true;
    const original = active.original;
    if (active.kind === "move") {
      const matrix = board.current?.getScreenCTM();
      if (!matrix) return true;
      const scale = Math.hypot(matrix.a, matrix.b);
      setView({
        ...active.view,
        x: active.view.x - (event.clientX - active.screen.x) / scale,
        z: active.view.z - (event.clientY - active.screen.z) / scale,
      });
    } else {
      const w = original.width * original.scale,
        h = original.height * original.scale;
      const factor =
        1 +
        ((point.x - active.point.x) * w + (point.z - active.point.z) * h) /
          (w * w + h * h);
      const scale = Math.max(
        0.1 / Math.max(original.width, original.height),
        Math.min(
          10000 / Math.max(original.width, original.height),
          original.scale * factor,
        ),
      );
      setUnderlay({ ...original, scale });
    }
    setCalibration([]);
    setSavedMessage("");
    return true;
  }
  function move(event: PointerEvent<SVGSVGElement>) {
    if (tool === "furniture" && furnitureTool.pending && event.buttons === 1) {
      const p = position(event);
      if (p) furnitureTool.move2d(p);
      return;
    }
    if (roomsTool.move(event)) return;
    if (floorTool.move(event)) return;
    if ((tool === "draw" || tool === "floor") && !drag.current) {
      const p = position(event);
      if (p) {
        const snap = snapPosition(geometry, p, {
          tolerance: tolerance(),
          axis: false,
        });
        setHoverPoint(snap.pointId ?? null);
      }
    }

    if (doorTool.move(event) || windowTool.move(event)) return;
    if (moveUnderlay(event)) return;
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    const point = position(event);
    if (!point) return;
    // Preserve the grab offset so picking the edge of a handle does not move its centre.
    const target = {
      x: active.origin.x + point.x - active.grab.x,
      z: active.origin.z + point.z - active.grab.z,
    };
    const near = snapPosition(geometry, target, {
      tolerance: tolerance(),
      excludePointIds: [active.id],
      axis: false,
    });
    setHoverPoint(near.pointId ?? null);
    setJoinTarget(near.pointId ?? null);
    // Point merging is always explicit; axis snapping is optional.
    const snapped =
      pointMovement === "axis"
        ? snapPosition(geometry, target, {
            tolerance: tolerance(),
            origin: active.origin,
            axis: true,
            excludePointIds: geometry.points.map((p) => p.id),
          })
        : target;
    try {
      const next = applyCommands(geometry, [
        { type: "movePoint", id: active.id, position: snapped },
      ]);
      checkDisplayBounds(next);
      active.position = snapped;
      active.moved = true;
      setDraft(next);
      setError(null);
    } catch (cause) {
      // Keep the last valid preview rather than jumping back to the drag origin.
      setError(cause instanceof Error ? cause.message : "Недопустимая точка");
    }
  }
  function release(event: PointerEvent<SVGSVGElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    if (roomsTool.release(event)) {
      if (event.currentTarget.hasPointerCapture(event.pointerId))
        event.currentTarget.releasePointerCapture(event.pointerId);
      return;
    }
    if (floorTool.release(event)) {
      if (event.currentTarget.hasPointerCapture(event.pointerId))
        event.currentTarget.releasePointerCapture(event.pointerId);
      return;
    }
    if (doorTool.release(event) || windowTool.release(event)) {
      if (event.currentTarget.hasPointerCapture(event.pointerId))
        event.currentTarget.releasePointerCapture(event.pointerId);
      return;
    }
    if (underlayDrag.current?.pointer === event.pointerId) {
      const original = underlayDrag.current;
      if (
        original.original.scale !== underlay?.scale ||
        original.view.x !== view.x ||
        original.view.z !== view.z
      ) {
        remember({
          geometry,
          underlay: original.original,
          view: original.view,
        });
      }
      underlayDrag.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId))
        event.currentTarget.releasePointerCapture(event.pointerId);
      return;
    }
    const active = drag.current;
    if (active) {
      if (active.pointer !== event.pointerId) return;
      drag.current = null;
      if (active.moved)
        commit([
          { type: "movePoint", id: active.id, position: active.position },
        ]);
      setDraft(null);
    } else {
      const point = position(event);
      if (point) clickPlan(point);
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }
  async function loadImage(file: File) {
    const request = ++imageRequest.current;
    try {
      if (geometry.points.length || geometry.floor)
        throw Error(
          "Подложку нужно загрузить до рисования стен. Сначала экспортируйте текущую работу.",
        );
      if (
        !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
        file.size > 8 * 1024 * 1024
      )
        throw Error("Нужен PNG, JPEG или WebP до 8 МиБ");
      const src = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () =>
          reject(Error("Не удалось прочитать изображение"));
        reader.readAsDataURL(file);
      });
      const image = new Image();
      image.src = src;
      await image.decode();
      if (
        !image.width ||
        !image.height ||
        image.width * image.height > 40_000_000
      )
        throw Error("Изображение слишком большое: максимум 40 млн пикселей");
      if (request !== imageRequest.current) return;
      const next = {
        src,
        width: image.naturalWidth,
        height: image.naturalHeight,
        scale: 0.01,
        x: 0,
        z: 0,
        calibrated: false,
      };
      setEditor(new GeometryEditor(empty));
      setGeometry(empty);
      setUnderlay(next);
      fit(empty, next);
      changeTool("scale");
      setError(null);
    } catch (cause) {
      if (request === imageRequest.current)
        setError(cause instanceof Error ? cause.message : "Ошибка изображения");
    }
  }
  async function importJSON(file: File) {
    const request = ++imageRequest.current;
    try {
      if (file.size > 2 * 1024 * 1024)
        throw Error("JSON должен быть не больше 2 МиБ");
      const next = parseGeometry(JSON.parse(await file.text()));
      if (request !== imageRequest.current) return;
      checkDisplayBounds(next);
      if (
        (editor.geometry.points.length || geometry.floor || underlay) &&
        !window.confirm(
          "Заменить текущую работу импортированной планировкой? Подложка и история будут сброшены.",
        )
      )
        return;
      imageRequest.current++;
      past.current = [];
      future.current = [];
      setEditor(new GeometryEditor(next));
      setGeometry(next);
      if (!endpoint) setUnderlay(null);
      setSelected(null);
      changeTool("select");
      fit(next, null);
      setError(null);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Не удалось импортировать JSON",
      );
    }
  }
  function download() {
    if (roomsTool.pending()) {
      setError("Сохраните или отмените контур комнаты перед экспортом JSON.");
      return;
    }
    const url = URL.createObjectURL(
      new Blob([editor.exportJSON()], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "binora-floor-plan.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function history(redo = false) {
    if (furnitureTool.pending) {
      furnitureTool.cancel();
      return;
    }
    if (roomsTool.history(redo)) return;
    if (floorTool.history(redo)) return;
    const source = redo ? future : past,
      destination = redo ? past : future,
      next = source.current.pop();
    if (!next) return;
    destination.current.push({ geometry, underlay, view });
    doorTool.cancel();
    windowTool.cancel();
    floorTool.cancel();
    roomsTool.cancel();
    setHoverPoint(null);
    setJoinTarget(null);
    imageRequest.current++;
    setEditor(new GeometryEditor(next.geometry));
    setGeometry(next.geometry);
    setUnderlay(next.underlay);
    setView(next.view);
    setStart(null);
    setDraft(null);
    setSelected(null);
    setCalibration(
      underlay && next.underlay && underlay.src === next.underlay.src
        ? calibrationMarkers(
            calibration.map((p) => ({
              x: (p.x - underlay.x) / underlay.scale,
              z: (p.z - underlay.z) / underlay.scale,
            })),
            next.underlay,
          )
        : [],
    );
    setError(null);
  }

  const surfaceInteraction = {
    enabled: materialEditing,
    target: pickedTarget,
    onPick: (target: MaterialTarget | null) =>
      setPickedSurface(target ? { key: structureKey, target } : null),
  };
  const surfaceInspector = materialEditing && (
    <MaterialInspector
      geometry={geometry}
      target={pickedTarget}
      onClear={() => setPickedSurface(null)}
      commit={commit}
      onPreview={setMaterialPreview}
    />
  );
  const surfaceToolbar = (
    <Button
      variant={materialEditing ? "default" : "outline"}
      aria-pressed={materialEditing}
      onClick={() => {
        if (!materialEditing && tool === "furniture") changeTool("select");
        setMaterialEditing((value) => !value);
        setPickedSurface(null);
        setMaterialPreview(null);
      }}
    >
      {materialEditing ? "Завершить отделку" : "Материалы в 3D"}
    </Button>
  );
  const conflictPanel = conflict && (
    <section
      role="alert"
      className="space-y-3 rounded-lg border border-destructive bg-card p-4"
    >
      <h2 className="font-semibold">На сервере другая версия планировки</h2>
      <p>
        Локальные изменения не потеряны. Ваша ревизия {revision}, серверная —{" "}
        {conflict.revision}. На сервере стен:{" "}
        {conflict.geometry?.walls.length ?? 0}; вершин пола:{" "}
        {conflict.geometry?.floor?.outline.length ?? 0}.
      </p>
      <p className="text-sm text-muted-foreground">
        Сначала скачайте свой JSON. Замена применит текущую локальную геометрию
        и калибровку вместо серверных. Если кто-то снова сохранит проект, замена
        будет заблокирована.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={download}>
          Скачать мой JSON
        </Button>
        <Button
          disabled={saving || floorTool.pending() || roomsTool.pending()}
          onClick={() => {
            if (
              window.confirm(
                `Заменить серверную ревизию ${conflict.revision} текущей локальной геометрией и калибровкой? Чужие изменения этой версии будут перезаписаны.`,
              )
            )
              void saveProject(conflict.revision);
          }}
        >
          Заменить серверную версию моей
        </Button>
        {onReload && (
          <Button
            variant="outline"
            disabled={saving}
            onClick={() => {
              if (
                window.confirm(
                  "Открыть серверную версию? Локальные изменения будут заменены. Сначала скачайте свой JSON.",
                )
              )
                onReload(conflict);
            }}
          >
            Открыть серверную версию
          </Button>
        )}
      </div>
    </section>
  );
  return (
    <>
      <DimensionsNotice />
      <ViewerFrame label="Редактор планировки" onDisplayChange={keepEditor}>
        <div ref={editorScope} className="space-y-5" key={unit}>
          <label className="block text-sm">
            Единицы размеров
            <select
              aria-label="Единицы размеров"
              className="ml-2 h-10 rounded-lg border bg-field px-3"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
            >
              <option value="м">Метры</option>
              <option value="см">Сантиметры</option>
            </select>
          </label>
          <p className="rounded-lg border bg-muted p-4 text-sm">
            {endpoint
              ? "Проект связан с типовой планировкой. Сохраняйте изменения кнопкой «Сохранить на сервере». JSON остаётся отдельной резервной копией геометрии."
              : "Работа хранится только на этой странице. Перед закрытием скачайте JSON. Изображение и его масштаб в JSON не входят."}{" "}
            Для рисования по подложке сначала задайте масштаб.
          </p>
          {endpoint && (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                disabled={
                  saving ||
                  !dirty ||
                  underlayLoading ||
                  Boolean(draft) ||
                  floorTool.pending() ||
                  roomsTool.pending() ||
                  furnitureTool.pending ||
                  Boolean(conflict)
                }
                onClick={() => void saveProject()}
              >
                {saving ? "Сохраняем…" : "Сохранить на сервере"}
              </Button>
              <p role="status" className="text-sm">
                {floorTool.pending() || roomsTool.pending()
                  ? "Завершите или отмените контур пола/комнаты перед сохранением."
                  : underlayLoading
                    ? "Загрузка подложки…"
                    : dirty
                      ? "Есть несохранённые изменения."
                      : savedMessage || "Нет несохранённых изменений."}
              </p>
            </div>
          )}
          {conflictPanel}
          <section className="space-y-3 rounded-xl border bg-card p-4">
            <h2 className="font-semibold">Первый вход клиента в 3D</h2>
            <label className="block text-sm">
              Освещение по умолчанию
              <select
                className="ml-3 h-11 rounded-lg border bg-field px-3 text-field-foreground"
                value={geometry.viewer?.lighting ?? "day"}
                onChange={(e) =>
                  commit([
                    {
                      type: "setViewer",
                      viewer: {
                        ...geometry.viewer,
                        lighting: e.target.value as "day" | "night",
                      },
                    },
                  ])
                }
              >
                <option value="day">Дневное</option>
                <option value="night">Ночное без дневного света</option>
              </select>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button
                aria-pressed={tool === "spawn"}
                variant={tool === "spawn" ? "default" : "outline"}
                disabled={!floor}
                onClick={() => changeTool("spawn")}
              >
                Указать точку появления на плане
              </Button>
              <Button
                variant="outline"
                onClick={() =>
                  commit([
                    {
                      type: "setViewer",
                      viewer: { lighting: geometry.viewer?.lighting ?? "day" },
                    },
                  ])
                }
              >
                Вернуть появление в центре
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              {geometry.viewer?.spawn
                ? "Точка появления задана администратором."
                : "По умолчанию — центр габаритов квартиры; если там стена, выбирается ближайшее свободное место."}{" "}
              Маркер «Старт» показывает место входа. Высота глаз —{" "}
              {1.65 * factor} {unit}.
            </p>
            {geometry.viewer?.spawn && (
              <form
                className="flex flex-wrap items-end gap-3"
                key={JSON.stringify(geometry.viewer.spawn)}
                onSubmit={(e) => {
                  e.preventDefault();
                  const angle =
                    (Number(new FormData(e.currentTarget).get("yaw")) *
                      Math.PI) /
                    180;
                  commit([
                    {
                      type: "setViewer",
                      viewer: {
                        lighting: geometry.viewer?.lighting ?? "day",
                        spawn: { ...geometry.viewer!.spawn!, yaw: angle },
                      },
                    },
                  ]);
                }}
              >
                <label className="text-sm">
                  Направление взгляда, градусы
                  <Input
                    name="yaw"
                    type="number"
                    min="-360"
                    max="360"
                    step="any"
                    defaultValue={(geometry.viewer.spawn.yaw * 180) / Math.PI}
                    required
                  />
                </label>
                <Button type="submit" variant="outline">
                  Применить направление
                </Button>
              </form>
            )}
          </section>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-2 text-sm">
              Подложка PNG / JPEG / WebP, до 8 МиБ
              <Input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={
                  Boolean(endpoint) ||
                  geometry.points.length > 0 ||
                  Boolean(geometry.floor)
                }
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void loadImage(file);
                  e.target.value = "";
                }}
              />
            </label>
            <label className="space-y-2 text-sm">
              Импорт планировки JSON
              <Input
                type="file"
                accept=".json,application/json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void importJSON(file);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Инструменты редактора"
          >
            <Button
              variant={tool === "draw" ? "default" : "outline"}
              disabled={!canDraw}
              onClick={() => changeTool("draw")}
            >
              Рисовать стены
            </Button>
            <Button
              variant={tool === "select" ? "default" : "outline"}
              onClick={() => changeTool("select")}
            >
              Выбирать и двигать
            </Button>
            <Button
              aria-pressed={tool === "door"}
              variant={tool === "door" ? "default" : "outline"}
              onClick={() => {
                changeTool("door");
                setLayers((old) => ({ ...old, walls: true, doors: true }));
              }}
            >
              Дверной проём
            </Button>
            <Button
              aria-pressed={tool === "window"}
              variant={tool === "window" ? "default" : "outline"}
              onClick={() => {
                changeTool("window");
                setLayers((old) => ({ ...old, walls: true, windows: true }));
              }}
            >
              Оконный проём
            </Button>
            <Button
              variant={tool === "furniture" ? "default" : "outline"}
              aria-pressed={tool === "furniture"}
              onClick={() => {
                changeTool("furniture");
                setMaterialEditing(false);
                setSelected(null);
              }}
            >
              Мебель
            </Button>
            <Button
              aria-pressed={tool === "room"}
              variant={tool === "room" ? "default" : "outline"}
              onClick={() => {
                changeTool("room");
                setSelected(null);
                setLayers((old) => ({ ...old, rooms: true }));
              }}
            >
              Комнаты
            </Button>
            <Button
              aria-pressed={tool === "underlay"}
              variant={tool === "underlay" ? "default" : "outline"}
              disabled={!underlay}
              onClick={() => changeTool("underlay")}
            >
              Двигать план и подложку
            </Button>
            <Button
              variant={tool === "scale" ? "default" : "outline"}
              disabled={!underlay}
              onClick={() => changeTool("scale")}
            >
              Масштаб подложки
            </Button>
            <Button
              variant="outline"
              disabled={
                roomsTool.pending() ? !roomsTool.canUndo : !past.current.length
              }
              title="Отменить — Ctrl+Z"
              onClick={() => history()}
            >
              Отменить
            </Button>
            <Button
              variant="outline"
              disabled={
                roomsTool.pending()
                  ? !roomsTool.canRedo
                  : !future.current.length
              }
              title="Повторить — Ctrl+Shift+Z"
              onClick={() => history(true)}
            >
              Повторить
            </Button>
            <Button variant="outline" onClick={download}>
              Скачать JSON
            </Button>
          </div>
          <Button
            aria-pressed={tool === "floor"}
            variant={tool === "floor" ? "default" : "outline"}
            onClick={() => {
              changeTool("floor");
              setLayers((old) => ({ ...old, floor: true }));
            }}
          >
            Контур пола
          </Button>
          {floorTool.controls}
          {tool === "select" && (
            <div className="space-y-2 rounded-xl border bg-card p-4">
              <div
                className="flex flex-wrap items-center gap-2"
                role="group"
                aria-label="Перемещение точек"
              >
                <span className="mr-2 text-sm font-medium">
                  Перемещение точек
                </span>
                <Button
                  aria-pressed={pointMovement === "free"}
                  variant={pointMovement === "free" ? "default" : "outline"}
                  onClick={() => setPointMovement("free")}
                >
                  Свободно
                </Button>
                <Button
                  aria-pressed={pointMovement === "axis"}
                  variant={pointMovement === "axis" ? "default" : "outline"}
                  onClick={() => setPointMovement("axis")}
                >
                  С привязкой к осям
                </Button>
              </div>
              <p className="text-sm text-muted-foreground">
                {pointMovement === "free"
                  ? "Точка следует за мышью без привязки."
                  : "Рядом с горизонталью или вертикалью исходной точки движение выравнивается по оси."}{" "}
                Общие точки двигают связанные стены. При недопустимом положении
                остаётся последняя допустимая позиция. Esc отменяет
                перетаскивание.
              </p>
            </div>
          )}
          {tool === "draw" && (
            <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary bg-primary-muted p-4 lg:top-24">
              <p className="text-sm font-medium text-primary-muted-foreground">
                {start
                  ? "Линия продолжается — следующий щелчок добавит стену."
                  : "Нажмите на план, чтобы начать линию."}
              </p>
              <Button
                disabled={!start}
                onClick={() => {
                  setStart(null);
                  setDraft(null);
                }}
              >
                Завершить линию · Esc
              </Button>
            </div>
          )}
          {tool === "underlay" && underlay && (
            <form
              className="space-y-3 rounded-xl border bg-card p-4"
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                const x = Number(data.get("x")) / factor,
                  z = Number(data.get("z")) / factor,
                  width = Number(data.get("width")) / factor;
                const scale = width / underlay.width;
                if (
                  ![x, z, scale].every(Number.isFinite) ||
                  Math.abs(x) > 10000 ||
                  Math.abs(z) > 10000 ||
                  scale <= 0 ||
                  Math.max(underlay.width, underlay.height) * scale > 10000
                ) {
                  setError(
                    "Проверьте положение и размер подложки: предел 10 км.",
                  );
                  return;
                }
                remember();
                setUnderlay({ ...underlay, x, z, scale });
                setCalibration([]);
                setError(null);
                setSavedMessage("");
              }}
            >
              <p className="text-sm text-muted-foreground">
                Потяните холст: фото, точки и стены перемещаются вместе, размеры
                и координаты плана сохраняются. Квадрат в правом нижнем углу
                меняет только размер подложки с сохранением пропорций. Поля ниже
                позволяют отдельно подогнать изображение под стены. После
                изменения размера проверьте масштаб по известной длине. Esc
                отменяет текущее перетаскивание.
              </p>
              <fieldset
                key={`${underlay.x}:${underlay.z}:${underlay.scale}`}
                className="grid gap-3 sm:grid-cols-3"
              >
                <label className="text-sm">
                  Подложка X, {unit}
                  <Input
                    name="x"
                    type="number"
                    step="any"
                    defaultValue={underlay.x * factor}
                    required
                  />
                </label>
                <label className="text-sm">
                  Подложка Z, {unit}
                  <Input
                    name="z"
                    type="number"
                    step="any"
                    defaultValue={underlay.z * factor}
                    required
                  />
                </label>
                <label className="text-sm">
                  Ширина подложки, {unit}
                  <Input
                    name="width"
                    type="number"
                    min="0.01"
                    step="any"
                    defaultValue={underlay.width * underlay.scale * factor}
                    required
                  />
                </label>
              </fieldset>
              <Button type="submit" variant="outline">
                Применить положение и размер
              </Button>
            </form>
          )}
          {tool === "scale" && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
              <p className="text-sm">
                Есть площади комнат на чертеже? Можно подобрать общий масштаб по
                ним.
              </p>
              <Button
                variant="outline"
                disabled={!geometry.rooms?.length}
                onClick={() => {
                  changeTool("room");
                  setLayers((old) => ({ ...old, rooms: true }));
                  roomsTool.openCalibration();
                }}
              >
                По площадям комнат
              </Button>
            </div>
          )}
          {tool === "scale" && (
            <form
              className="flex flex-wrap items-end gap-3 rounded-lg border p-4"
              onSubmit={(e) => {
                e.preventDefault();
                try {
                  if (!underlay) throw Error("Сначала загрузите изображение");
                  const data = new FormData(e.currentTarget);
                  const pixels = [
                    { x: Number(data.get("px1")), z: Number(data.get("py1")) },
                    { x: Number(data.get("px2")), z: Number(data.get("py2")) },
                  ];
                  const scale = imageMetresPerPixel(
                    pixels[0],
                    pixels[1],
                    Number(data.get("length")) / factor,
                  );
                  if (
                    underlay.width * scale > 10000 ||
                    underlay.height * scale > 10000
                  )
                    throw Error(
                      "Размер подложки после масштабирования должен быть не больше 10 км",
                    );
                  const next = { ...underlay, scale, calibrated: true };
                  const ratio = scale / underlay.scale;
                  const rescale =
                    data.get("scope") === "plan" &&
                    (geometry.points.length > 0 || Boolean(geometry.floor));
                  if (
                    !window.confirm(
                      `Новый масштаб: ${scale.toFixed(6)} м/пиксель. Коэффициент ${ratio.toFixed(4)}. ${rescale ? "Изменятся горизонтальные размеры плана и проёмов. Толщина стен изменится вместе с планом, высоты сохранятся." : "Изменится только подложка, стены сохранят размеры."} Продолжить?`,
                    )
                  )
                    return;
                  const commands = rescale
                    ? planScaleCommands(editor.geometry, ratio, underlay)
                    : [];
                  const plan = applyCommands(editor.geometry, commands);
                  checkDisplayBounds(plan);
                  remember();
                  setGeometry(editor.execute(commands));
                  setUnderlay(next);
                  fit(plan, next);
                  setCalibration(calibrationMarkers(pixels, next));
                  setError(null);
                } catch (cause) {
                  setError(
                    cause instanceof Error ? cause.message : "Ошибка масштаба",
                  );
                }
              }}
            >
              <p className="w-full text-sm">
                Нажмите на два конца отрезка с известной длиной (
                {calibration.length}/2). Можно повторно исправить масштаб без
                удаления стен. После применения обе точки сохраняются: меняйте
                известную длину и применяйте масштаб повторно. Изображение
                должно быть без перспективных искажений. Можно ввести пиксельные
                координаты вручную. Изменение можно отменить кнопкой «Отменить».
              </p>
              <fieldset
                key={JSON.stringify(calibration)}
                className="grid w-full gap-2 sm:grid-cols-4"
              >
                <legend className="text-sm">
                  Координаты от верхнего левого угла изображения, пиксели
                </legend>
                {(["px1", "py1", "px2", "py2"] as const).map((name, index) => (
                  <label className="text-sm" key={name}>
                    {["Начало X", "Начало Y", "Конец X", "Конец Y"][index]}
                    <Input
                      name={name}
                      type="number"
                      min="0"
                      max={index % 2 === 0 ? underlay?.width : underlay?.height}
                      step="any"
                      required
                      defaultValue={
                        calibration[Math.floor(index / 2)] && underlay
                          ? (index % 2 === 0
                              ? calibration[Math.floor(index / 2)].x -
                                underlay.x
                              : calibration[Math.floor(index / 2)].z -
                                underlay.z) / underlay.scale
                          : ""
                      }
                    />
                  </label>
                ))}
              </fieldset>
              <label className="space-y-2 text-sm">
                Известная длина, {unit}
                <Input
                  name="length"
                  type="number"
                  min="0.01"
                  step="any"
                  required
                />
              </label>
              <label className="space-y-2 text-sm">
                Область изменения
                <select
                  name="scope"
                  defaultValue="plan"
                  className="h-10 rounded-lg border bg-field px-3"
                >
                  <option value="image">Подогнать только подложку</option>
                  <option value="plan">
                    Исправить горизонтальный масштаб плана и подложки
                  </option>
                </select>
              </label>
              <Button type="submit">Применить масштаб</Button>
            </form>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => zoom(0.75)}>
              Увеличить план
            </Button>
            <Button variant="outline" onClick={() => zoom(1.333)}>
              Уменьшить план
            </Button>
            <Button variant="outline" onClick={() => fit()}>
              Показать целиком
            </Button>
            {(
              [
                [-0.25, 0, "Левее"],
                [0.25, 0, "Правее"],
                [0, -0.25, "Выше"],
                [0, 0.25, "Ниже"],
              ] as const
            ).map(([x, z, label]) => (
              <Button
                variant="outline"
                key={label}
                onClick={() =>
                  setView((v) => ({
                    ...v,
                    x: v.x + v.width * x,
                    z: v.z + v.height * z,
                  }))
                }
              >
                {label}
              </Button>
            ))}
          </div>
          {tool === "window" && (
            <div className="space-y-2 rounded-lg border border-primary bg-card p-3">
              <label className="block text-sm">
                Тип нового окна
                <select
                  aria-label="Тип нового окна"
                  value={windowType}
                  onChange={(e) =>
                    setWindowType(e.target.value as typeof windowType)
                  }
                  className="ml-2 h-10 rounded-lg border bg-field px-3"
                >
                  <option value="standard">Обычное</option>
                  <option value="panoramic">Панорамное от пола</option>
                </select>
              </label>
              <p className="text-sm">
                Нажмите на стену, чтобы поставить{" "}
                {windowType === "panoramic"
                  ? "панорамное окно от пола"
                  : "обычное окно с подоконником"}
                . Середина перемещает окно, края меняют ширину. Параметры рамы и
                секций находятся в панели выбранной стены.
              </p>
              {windowTool.pending && (
                <Button
                  disabled={!windowTool.candidate?.valid}
                  onClick={windowTool.confirm}
                >
                  Добавить окно здесь
                </Button>
              )}
            </div>
          )}
          {tool === "door" && (
            <div className="space-y-2 rounded-lg border border-primary bg-card p-3">
              <label className="block text-sm">
                Тип новой двери
                <select
                  aria-label="Тип новой двери"
                  value={doorType}
                  onChange={(e) =>
                    setDoorType(e.target.value as typeof doorType)
                  }
                  className="ml-2 h-10 rounded-lg border bg-field px-3"
                >
                  <option value="interior">Межкомнатная</option>
                  <option value="entrance">Входная · закрыта</option>
                  <option value="double">Двустворчатая</option>
                  <option value="passage">Открытый проём</option>
                </select>
              </label>
              <p className="text-sm">
                Нажмите на стену для размещения. Середина перемещает дверь, края
                меняют ширину. Тип, петли и сторона открывания задаются в панели
                выбранной стены.
              </p>
              {doorTool.pending && (
                <Button
                  disabled={!doorTool.candidate?.valid}
                  onClick={doorTool.confirm}
                >
                  Добавить проём здесь
                </Button>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label>
              Устройство управления
              <select
                aria-label="Устройство управления планом"
                className="ml-2 h-10 rounded-lg border bg-field px-3 text-field-foreground"
                value={navigation.device}
                onChange={(e) =>
                  navigation.setDevice(
                    e.target.value as "auto" | "mouse" | "trackpad",
                  )
                }
              >
                <option value="auto">Авто</option>
                <option value="mouse">Мышь</option>
                <option value="trackpad">Тачпад</option>
              </select>
            </label>
            <p className="text-muted-foreground">
              Мышь: колесо — масштаб, средняя кнопка или Пробел + перетаскивание
              — перенос. Тачпад: два пальца — перенос, щипок — масштаб.
            </p>
          </div>
          <fieldset className="flex flex-wrap items-center gap-4 rounded-lg border p-3">
            <legend className="px-1 text-sm font-semibold">Слои плана</legend>
            {(
              [
                ["image", "Подложка"],
                ["walls", "Стены"],
                ["doors", "Дверные проёмы"],
                ["windows", "Оконные проёмы"],
                ["floor", "Пол"],
                ["rooms", "Комнаты"],
                ["roomLabels", "Названия и площади"],
                ["furniture", "Мебель"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={layers[key]}
                  disabled={
                    (key === "rooms" && tool === "room") ||
                    (key === "furniture" && tool === "furniture")
                  }
                  onChange={(e) =>
                    setLayers((old) => ({ ...old, [key]: e.target.checked }))
                  }
                />
                {label}
              </label>
            ))}
          </fieldset>
          {tool !== "room" && (
            <p className="text-sm text-muted-foreground">
              Окна — синие линии и точки; инструмент «Оконный проём» добавляет
              их на стену. Дверные проёмы обозначены коричневой линией с точками
              по краям. Нажмите проём для его параметров. Для добавления
              включите инструмент «Дверной проём» и нажмите на стену.
            </p>
          )}
          {(
            [
              { hook: doorTool, kind: "door" },
              { hook: windowTool, kind: "window" },
            ] as const
          ).map(({ hook, kind }) => {
            const c = hook.chosen;
            if (
              c?.index === undefined ||
              c.wallId !== selected ||
              hook.dragging()
            )
              return null;
            const wall = geometry.walls.find((w) => w.id === c.wallId);
            if (!wall) return null;
            return (
              <div
                key={kind}
                className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3"
              >
                <span>
                  {kind === "door"
                    ? "Выбран дверной проём"
                    : "Выбран оконный проём"}{" "}
                  {c.index + 1}
                </span>
                <Button
                  variant="outline"
                  onClick={() => {
                    if (kind === "door")
                      commit([
                        {
                          type: "setDoors",
                          id: wall.id,
                          doors: (wall.doors ?? []).filter(
                            (_, i) => i !== c.index,
                          ),
                        },
                      ]);
                    else
                      commit([
                        {
                          type: "setWindows",
                          id: wall.id,
                          windows: (wall.windows ?? []).filter(
                            (_, i) => i !== c.index,
                          ),
                        },
                      ]);
                  }}
                >
                  {kind === "door"
                    ? "Удалить выбранную дверь"
                    : "Удалить выбранное окно"}
                </Button>
              </div>
            );
          })}
          <div className="relative space-y-2">
            <svg
              ref={board}
              viewBox={`${view.x} ${view.z} ${view.width} ${view.height}`}
              onPointerDownCapture={navigation.down}
              onPointerMoveCapture={navigation.move}
              onPointerUpCapture={navigation.up}
              onAuxClick={(e) => {
                if (e.button === 1) e.preventDefault();
              }}
              className={`h-[55vh] min-h-80 w-full touch-none rounded-xl border bg-card ${navigation.panning ? "cursor-grabbing" : tool === "underlay" ? "cursor-move" : ""}`}
              aria-label="План: выберите инструмент и отметьте точки. Размеры доступны также в формах ниже."
              role="application"
              tabIndex={0}
              onKeyDown={(e) => {
                navigation.key(e);
                if(navigation.panning){e.stopPropagation();return;}
                if (e.key === "Escape") {
                  if (tool === "furniture") furnitureTool.cancel();
                  e.stopPropagation();
                  if (tool === "select") roomsTool.deselect();
                  if (tool === "room") {
                    if(roomsTool.pending())roomsTool.finish();else roomsTool.deselect();
                    return;
                  }
                  if(tool === "floor" && floorTool.pending()){floorTool.finish();return;}
                  if (
                    !drag.current &&
                    !underlayDrag.current &&
                    !doorTool.dragging() &&
                    !windowTool.dragging() &&
                    !floorTool.dragging() &&
                    !roomsTool.dragging()
                  )
                    setSelected(null);
                  doorTool.cancel();
                  windowTool.cancel();
                  floorTool.cancel();
                  roomsTool.cancel();
                  cancelUnderlay();
                  drag.current = null;
                  setDraft(null);
                  setError(null);
                  setStart(null);
                  setCalibration([]);
                }
              }}
              onPointerDown={(e) => {
                if (!e.isPrimary || e.button !== 0) return;
                e.currentTarget.focus({ preventScroll: true });
                e.currentTarget.setPointerCapture(e.pointerId);
                if (tool === "underlay" && underlay) {
                  const point = position(e);
                  if (!point) return;
                  const resize = (e.target as Element).hasAttribute(
                    "data-underlay-resize",
                  );
                  underlayDrag.current = {
                    pointer: e.pointerId,
                    kind: resize ? "resize" : "move",
                    point,
                    original: underlay,
                    view,
                    screen: { x: e.clientX, z: e.clientY },
                  };
                }
              }}
              onPointerMove={move}
              onPointerLeave={() => {
                doorTool.leave();
                windowTool.leave();
              }}
              onPointerUp={release}
              onPointerCancel={() => {
                if (tool === "furniture") furnitureTool.cancel();
                navigation.cancel();
                doorTool.cancel();
                windowTool.cancel();
                floorTool.cancel();
                roomsTool.cancel();
                cancelUnderlay();
                drag.current = null;
                setDraft(null);
              }}
              onLostPointerCapture={(e) => {
                if (e.target !== e.currentTarget) return;
                navigation.cancel();
                if (doorTool.dragging()) doorTool.cancel();
                if (windowTool.dragging()) windowTool.cancel();
                if (floorTool.dragging()) floorTool.cancel();
                if (roomsTool.dragging()) roomsTool.cancel();
                cancelUnderlay();
                drag.current = null;
                setDraft(null);
              }}
            >
              {layers.image && underlay && (
                <image
                  href={underlay.src}
                  x={underlay.x}
                  y={underlay.z}
                  width={underlay.width * underlay.scale}
                  height={underlay.height * underlay.scale}
                  opacity="0.55"
                  pointerEvents="none"
                />
              )}
              {tool !== "floor" && floorTool.overlay}
              {tool !== "room" && roomsTool.overlay}
              {layers.walls &&
                current.walls.map((wall) => {
                  const a = current.points.find(
                      (p) => p.id === wall.startPointId,
                    )!,
                    b = current.points.find((p) => p.id === wall.endPointId)!;
                  const length = Math.hypot(b.x - a.x, b.z - a.z);
                  const nx = (b.z - a.z) / length,
                    nz = -(b.x - a.x) / length;
                  const label = `${(length * factor).toFixed(unit === "м" ? 2 : 0)} ${unit}`;
                  const font = view.width / 40;
                  const gap =
                    (wall.thickness ?? current.defaults.thickness) / 2 +
                    Math.abs(nx) * label.length * font * 0.36 +
                    Math.abs(nz) * font * 0.8 +
                    view.width / 150;
                  return (
                    <g key={wall.id}>
                      <line
                        x1={a.x}
                        y1={a.z}
                        x2={b.x}
                        y2={b.z}
                        stroke={
                          selected === wall.id ||
                          (tool === "door" &&
                            doorTool.candidate?.wallId === wall.id) ||
                          (tool === "window" &&
                            windowTool.candidate?.wallId === wall.id)
                            ? "var(--editor-selection)"
                            : "var(--foreground)"
                        }
                        strokeWidth={
                          wall.thickness ?? current.defaults.thickness
                        }
                        strokeDasharray={
                          wall.doors?.length || wall.windows?.length
                            ? (() => {
                                let cursor = 0;
                                const parts: number[] = [];
                                for (const d of [
                                  ...(wall.doors ?? []),
                                  ...(wall.windows ?? []),
                                ].sort((a, b) => a.offset - b.offset)) {
                                  parts.push(d.offset - cursor, d.width);
                                  cursor = d.offset + d.width;
                                }
                                parts.push(
                                  Math.hypot(b.x - a.x, b.z - a.z) - cursor,
                                );
                                return parts.join(" ");
                              })()
                            : undefined
                        }
                        pointerEvents="none"
                      />
                      <line
                        x1={a.x}
                        y1={a.z}
                        x2={b.x}
                        y2={b.z}
                        stroke="transparent"
                        strokeWidth="24"
                        vectorEffect="non-scaling-stroke"
                        onPointerDown={(e) => {
                          if (tool === "select") {
                            e.stopPropagation();
                            setSelected(wall.id);
                          }
                        }}
                        onPointerUp={(e) => {
                          if (tool === "select") e.stopPropagation();
                        }}
                      />
                      <text
                        x={(a.x + b.x) / 2 + nx * gap}
                        y={(a.z + b.z) / 2 + nz * gap}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        stroke="var(--card)"
                        strokeWidth={view.width / 220}
                        paintOrder="stroke"
                        strokeLinejoin="round"
                        fontSize={view.width / 40}
                        fill="var(--foreground)"
                        pointerEvents="none"
                      >
                        {label}
                      </text>
                    </g>
                  );
                })}
              {layers.walls &&
                current.points.map((point) => (
                  <circle
                    key={point.id}
                    cx={point.x}
                    cy={point.z}
                    r={view.width / 90}
                    fill={
                      selected === point.id ? "var(--primary)" : "var(--card)"
                    }
                    stroke={
                      selected === point.id
                        ? "var(--foreground)"
                        : "var(--primary)"
                    }
                    strokeWidth={
                      selected === point.id
                        ? view.width / 220
                        : view.width / 450
                    }
                    onPointerDown={(e) => {
                      if (tool !== "select" || !e.isPrimary || e.button !== 0)
                        return;
                      const grab = board.current && position(e);
                      if (!grab) return;
                      e.stopPropagation();
                      e.preventDefault();
                      board.current?.focus({ preventScroll: true });
                      board.current?.setPointerCapture(e.pointerId);
                      setSelected(point.id);
                      setJoinTarget(null);
                      drag.current = {
                        id: point.id,
                        pointer: e.pointerId,
                        position: point,
                        origin: point,
                        grab,
                        moved: false,
                      };
                    }}
                  />
                ))}
              {tool === "floor" && floorTool.overlay}
              {tool === "room" && roomsTool.overlay}
              {hoverPoint &&
                current.points.find((p) => p.id === hoverPoint) && (
                  <circle
                    cx={current.points.find((p) => p.id === hoverPoint)!.x}
                    cy={current.points.find((p) => p.id === hoverPoint)!.z}
                    r={view.width / 55}
                    fill="none"
                    stroke="var(--editor-selection)"
                    strokeWidth={view.width / 250}
                    pointerEvents="none"
                  />
                )}
              {selectedPoint &&
                joinTarget &&
                geometry.points.find((p) => p.id === joinTarget) && (
                  <line
                    x1={selectedPoint.x}
                    y1={selectedPoint.z}
                    x2={geometry.points.find((p) => p.id === joinTarget)!.x}
                    y2={geometry.points.find((p) => p.id === joinTarget)!.z}
                    stroke="var(--editor-selection)"
                    strokeWidth={view.width / 300}
                    strokeDasharray={`${view.width / 100} ${view.width / 150}`}
                    pointerEvents="none"
                  />
                )}
              <g
                pointerEvents={
                  tool === "floor" || tool === "room" || tool === "furniture"
                    ? "none"
                    : undefined
                }
              >
                {doorTool.overlay}
                {windowTool.overlay}
              </g>
              {selectedWall &&
                (() => {
                  const a = geometry.points.find(
                      (p) => p.id === selectedWall.startPointId,
                    )!,
                    b = geometry.points.find(
                      (p) => p.id === selectedWall.endPointId,
                    )!,
                    length = Math.hypot(b.x - a.x, b.z - a.z),
                    nx = -(b.z - a.z) / length,
                    nz = (b.x - a.x) / length,
                    offset =
                      (selectedWall.thickness ?? geometry.defaults.thickness) /
                        2 +
                      view.width / 20;
                  return (
                    <g pointerEvents="none">
                      {[1, -1].map((sign, i) => (
                        <g key={i}>
                          <circle
                            cx={(a.x + b.x) / 2 + nx * offset * sign}
                            cy={(a.z + b.z) / 2 + nz * offset * sign}
                            r={view.width / 65}
                            fill="var(--card)"
                            stroke="var(--window-marker)"
                            strokeWidth={view.width / 400}
                          />
                          <text
                            x={(a.x + b.x) / 2 + nx * offset * sign}
                            y={(a.z + b.z) / 2 + nz * offset * sign}
                            dominantBaseline="central"
                            textAnchor="middle"
                            fontSize={view.width / 50}
                            fill="var(--window-marker)"
                          >
                            {i + 1}
                          </text>
                        </g>
                      ))}
                    </g>
                  );
                })()}
              {spawn && (
                <g pointerEvents="none">
                  <circle
                    cx={spawn.x}
                    cy={spawn.z}
                    r={view.width / 100}
                    fill="var(--primary)"
                    stroke="var(--card)"
                    strokeWidth={view.width / 400}
                  />
                  <line
                    x1={spawn.x}
                    y1={spawn.z}
                    x2={spawn.x + (facing.x * view.width) / 28}
                    y2={spawn.z + (facing.z * view.width) / 28}
                    stroke="var(--primary)"
                    strokeWidth={view.width / 300}
                  />
                  <polygon
                    fill="var(--primary)"
                    points={`${spawn.x + (facing.x * view.width) / 28},${spawn.z + (facing.z * view.width) / 28} ${spawn.x + (facing.x * view.width) / 48 - (facing.z * view.width) / 110},${spawn.z + (facing.z * view.width) / 48 + (facing.x * view.width) / 110} ${spawn.x + (facing.x * view.width) / 48 + (facing.z * view.width) / 110},${spawn.z + (facing.z * view.width) / 48 - (facing.x * view.width) / 110}`}
                  />
                  <text
                    x={spawn.x + view.width / 65}
                    y={spawn.z}
                    fill="var(--primary)"
                    fontSize={view.width / 65}
                  >
                    Старт
                  </text>
                </g>
              )}
              {tool === "underlay" && underlay && (
                <g>
                  <rect
                    x={underlay.x}
                    y={underlay.z}
                    width={underlay.width * underlay.scale}
                    height={underlay.height * underlay.scale}
                    fill="none"
                    stroke="var(--primary)"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                    pointerEvents="none"
                  />
                  <rect
                    data-underlay-resize="true"
                    x={
                      underlay.x +
                      underlay.width * underlay.scale -
                      view.width / 65
                    }
                    y={
                      underlay.z +
                      underlay.height * underlay.scale -
                      view.width / 65
                    }
                    width={view.width / 32.5}
                    height={view.width / 32.5}
                    fill="var(--primary)"
                    stroke="var(--card)"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                    className="cursor-nwse-resize"
                    aria-label="Изменить размер подложки"
                  />
                </g>
              )}
              {start && (
                <circle
                  cx={start.x}
                  cy={start.z}
                  r={view.width / 70}
                  fill="none"
                  stroke="var(--primary)"
                  strokeWidth={view.width / 300}
                  pointerEvents="none"
                />
              )}
              {tool === "scale" &&
                calibration.map((point, index) => (
                  <circle
                    key={index}
                    cx={point.x}
                    cy={point.z}
                    r={view.width / 70}
                    fill="var(--primary)"
                    pointerEvents="none"
                  />
                ))}
              {tool === "scale" && calibration.length === 2 && (
                <line
                  x1={calibration[0].x}
                  y1={calibration[0].z}
                  x2={calibration[1].x}
                  y2={calibration[1].z}
                  stroke="var(--primary)"
                  strokeWidth={view.width / 250}
                  pointerEvents="none"
                />
              )}
              {roomsTool.dimensionOverlay}
              {furnitureTool.overlay}
            </svg>
            {roomsTool.quickPanel}
          </div>
          {tool === "furniture" && !preview && furnitureTool.panel}
          {roomsTool.controls}
          {roomsTool.feedback}
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-destructive p-3 text-sm text-destructive"
            >
              {error}
            </p>
          )}
          {floorTool.properties}
          {roomsTool.properties}
          <p className="text-sm text-muted-foreground">
            {tool === "room"
              ? "Обведите внутренние границы комнаты. Нажмите вершину для точного ввода; Escape замыкает контур. Нажмите вершину замкнутого контура, чтобы продолжить с неё."
              : tool === "furniture"
                ? "Выберите предмет, укажите место на полу и подтвердите. Размеры мебели задаются в сантиметрах."
                : tool === "draw"
                  ? "Первое нажатие начинает стену, следующее завершает и продолжает цепочку. Обводите середину толщины стены. Escape или «Завершить линию» заканчивает цепочку."
                  : tool === "select"
                    ? "Выберите стену или потяните её точку. Общие точки двигают все связанные стены."
                    : tool === "underlay"
                      ? "Перемещайте план вместе с подложкой мышью. Нижний правый угол меняет только размер изображения."
                      : tool === "spawn"
                        ? "Нажмите свободное место внутри квартиры, чтобы задать вход клиента."
                        : tool === "window"
                          ? "Нажмите на стену для добавления окна; тяните середину или края, подоконник задаётся в панели."
                          : tool === "door"
                            ? "Нажмите на линию стены для добавления двери. Тяните проём за середину, ширину — за края. A и Б — концы стены."
                            : tool === "floor"
                              ? "Обведите внешний периметр пола и замкните контур. Его вершины можно перемещать и редактировать в панели."
                              : "Отметьте два конца известного отрезка."}{" "}
            Все подписи длин — по средней линии.
          </p>
          {selectedPoint && (
            <form
              key={`${unit}-${JSON.stringify(selectedPoint)}`}
              className="space-y-3 rounded-lg border border-primary bg-card p-4"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                commit([
                  {
                    type: "movePoint",
                    id: selectedPoint.id,
                    position: {
                      x: Number(f.get("x")) / factor,
                      z: Number(f.get("z")) / factor,
                    },
                  },
                ]);
              }}
            >
              <h2 className="font-semibold">
                Выбранная точка{" "}
                {geometry.points.findIndex((p) => p.id === selectedPoint.id) +
                  1}
              </h2>
              <p className="text-sm">
                Изменение общей точки перемещает все связанные стены. Delete
                удаляет точку вместе с её стенами и проёмами; Ctrl+Z
                восстанавливает их.
              </p>
              <label className="block text-sm">
                X, {unit}
                <Input
                  name="x"
                  type="number"
                  step="any"
                  required
                  defaultValue={selectedPoint.x * factor}
                />
              </label>
              <label className="block text-sm">
                Z, {unit}
                <Input
                  name="z"
                  type="number"
                  step="any"
                  required
                  defaultValue={selectedPoint.z * factor}
                />
              </label>
              <Button>Изменить точку</Button>
              <label className="block text-sm">
                Объединить с точкой
                <select
                  aria-label="Объединить с точкой"
                  value={joinTarget ?? ""}
                  onChange={(e) => setJoinTarget(e.target.value || null)}
                  className="ml-2 h-10 rounded-lg border bg-field px-3"
                >
                  <option value="">Выберите точку</option>
                  {geometry.points
                    .filter((p) => p.id !== selectedPoint.id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        Точка{" "}
                        {geometry.points.findIndex((q) => q.id === p.id) + 1} ·{" "}
                        {(
                          Math.hypot(
                            p.x - selectedPoint.x,
                            p.z - selectedPoint.z,
                          ) * factor
                        ).toFixed(2)}{" "}
                        {unit}
                      </option>
                    ))}
                </select>
              </label>
              <p className="text-sm text-muted-foreground">
                Пунктир показывает соединение. Выбранная точка переместится к
                целевой; их стены получат общую вершину. Дубли и схлопнувшиеся
                стены блокируются.
              </p>
              <Button
                type="button"
                disabled={!joinTarget}
                onClick={() => {
                  if (!joinTarget) return;
                  try {
                    applyCommands(geometry, [
                      {
                        type: "mergePoints",
                        source: selectedPoint.id,
                        target: joinTarget,
                      },
                    ]);
                    if (
                      window.confirm(
                        "Объединить точки и соединить все связанные стены?",
                      )
                    ) {
                      const target = joinTarget;
                      if (
                        commit([
                          {
                            type: "mergePoints",
                            source: selectedPoint.id,
                            target,
                          },
                        ])
                      ) {
                        setSelected(target);
                        setJoinTarget(null);
                        setHoverPoint(null);
                      }
                    }
                  } catch (e) {
                    setError(
                      e instanceof Error
                        ? e.message
                        : "Не удалось соединить точки",
                    );
                  }
                }}
              >
                Объединить точки
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setSelected(null)}
              >
                Снять выделение
              </Button>
            </form>
          )}
          {tool !== "room" && (
            <>
              <details className="rounded-lg border bg-card p-4">
                <summary className="cursor-pointer font-medium">
                  Общие параметры всех стен
                </summary>{" "}
                <form
                  className="space-y-3 rounded-lg border p-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const data = new FormData(e.currentTarget);
                    commit([
                      {
                        type: "setDefaults",
                        height: Number(data.get("height")) / factor,
                        thickness: Number(data.get("thickness")) / factor,
                      },
                    ]);
                  }}
                  key={`${geometry.defaults.height}-${geometry.defaults.thickness}`}
                >
                  <h2 className="font-semibold">Общие параметры</h2>
                  <label className="block text-sm">
                    Высота стен, {unit}
                    <Input
                      type="number"
                      name="height"
                      step="any"
                      min="0.01"
                      defaultValue={geometry.defaults.height * factor}
                      required
                    />
                  </label>
                  <label className="block text-sm">
                    Толщина стен, {unit}
                    <Input
                      type="number"
                      name="thickness"
                      step="any"
                      min="0.01"
                      defaultValue={geometry.defaults.thickness * factor}
                      required
                    />
                  </label>
                  <Button type="submit">Применить параметры</Button>
                </form>
              </details>
              <div className="space-y-4">
                <div className="space-y-3 rounded-lg border p-4">
                  <h2 className="font-semibold">Выбранная стена</h2>
                  <select
                    className="h-11 w-full rounded-lg border bg-field px-3 text-field-foreground"
                    aria-label="Выбрать стену"
                    value={selectedWall?.id ?? ""}
                    onChange={(e) => {
                      setSelected(e.target.value || null);
                      setStart(null);
                    }}
                  >
                    <option value="">Выберите стену</option>
                    {geometry.walls.map((wall, index) => (
                      <option key={wall.id} value={wall.id}>
                        Стена {index + 1}
                      </option>
                    ))}
                  </select>
                  {selectedWall && (
                    <WallFields
                      key={`${selectedWall.id}-${JSON.stringify(geometry)}`}
                      geometry={geometry}
                      wallId={selectedWall.id}
                      commit={commit}
                    />
                  )}
                  {selectedWall && (
                    <details
                      className="rounded-lg border p-3"
                      open={
                        tool === "door" ||
                        doorTool.chosen?.wallId === selectedWall.id
                      }
                    >
                      <summary className="cursor-pointer font-medium">
                        Двери · {selectedWall.doors?.length ?? 0}
                      </summary>
                      <DoorFields wall={selectedWall} commit={commit} />
                    </details>
                  )}
                  {selectedWall && (
                    <WindowFields
                      key={selectedWall.id}
                      initialIndex={
                        windowTool.chosen?.wallId === selectedWall.id
                          ? windowTool.chosen.index
                          : undefined
                      }
                      wall={selectedWall}
                      wallHeight={geometry.defaults.height}
                      wallThickness={geometry.defaults.thickness}
                      commit={commit}
                    />
                  )}
                </div>
              </div>
            </>
          )}
          {tool !== "room" && (
            <details className="rounded-lg border p-4">
              <summary className="cursor-pointer font-semibold">
                Точный ввод точек без рисования
              </summary>
              <p className="my-3 text-sm text-muted-foreground">
                Можно создать стену с клавиатуры: добавьте точки, затем
                соедините их. Координаты вводятся в выбранных единицах.
              </p>
              <form
                className="grid gap-2 sm:grid-cols-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  if (
                    commit([
                      {
                        type: "addPoint",
                        point: {
                          id: crypto.randomUUID(),
                          x: Number(data.get("x")) / factor,
                          z: Number(data.get("z")) / factor,
                        },
                      },
                    ])
                  )
                    e.currentTarget.reset();
                }}
              >
                <label className="text-sm">
                  X, {unit}
                  <Input name="x" type="number" step="any" required />
                </label>
                <label className="text-sm">
                  Z, {unit}
                  <Input name="z" type="number" step="any" required />
                </label>
                <Button type="submit" disabled={!canDraw}>
                  Добавить точку
                </Button>
              </form>
              <form
                className="mt-3 flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  commit([
                    {
                      type: "addWall",
                      wall: {
                        id: crypto.randomUUID(),
                        startPointId: String(data.get("from")),
                        endPointId: String(data.get("to")),
                      },
                    },
                  ]);
                }}
              >
                {(["from", "to"] as const).map((name) => (
                  <label key={name} className="text-sm">
                    {name === "from" ? "Начало" : "Конец"}
                    <select
                      name={name}
                      className="mx-2 h-11 rounded-lg border bg-field text-field-foreground"
                      required
                    >
                      {geometry.points.map((p, i) => (
                        <option key={p.id} value={p.id}>
                          Точка {i + 1}: {(p.x * factor).toFixed(1)},{" "}
                          {(p.z * factor).toFixed(1)} {unit}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                <Button
                  type="submit"
                  disabled={!canDraw || geometry.points.length < 2}
                >
                  Соединить точки
                </Button>
              </form>
              <div className="mt-3 space-y-2">
                {geometry.points.map((point, index) => (
                  <form
                    key={`${point.id}-${point.x}-${point.z}`}
                    className="flex flex-wrap items-end gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const data = new FormData(e.currentTarget);
                      commit([
                        {
                          type: "movePoint",
                          id: point.id,
                          position: {
                            x: Number(data.get("x")) / factor,
                            z: Number(data.get("z")) / factor,
                          },
                        },
                      ]);
                    }}
                  >
                    <span className="text-sm">Точка {index + 1}</span>
                    <label className="text-sm">
                      X, {unit}
                      <Input
                        name="x"
                        className="w-32"
                        type="number"
                        step="any"
                        defaultValue={point.x * factor}
                        required
                      />
                    </label>
                    <label className="text-sm">
                      Z, {unit}
                      <Input
                        name="z"
                        className="w-32"
                        type="number"
                        step="any"
                        defaultValue={point.z * factor}
                        required
                      />
                    </label>
                    <Button type="submit" variant="outline">
                      Переместить
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => commit(pointDeletion(geometry, point.id))}
                    >
                      Удалить точку {index + 1}
                    </Button>
                  </form>
                ))}
              </div>
            </details>
          )}
          {floor && (
            <p className="rounded-lg border bg-muted p-3 text-sm">
              Габариты плана с толщиной стен:{" "}
              {(floor.size[0] * factor).toFixed(2)} ×{" "}
              {(floor.size[1] * factor).toFixed(2)} {unit}. Высота стен по
              умолчанию: {(geometry.defaults.height * factor).toFixed(2)} {unit}
              . Если длины не совпадают с чертежом, исправьте калибровку перед
              просмотром 3D.
            </p>
          )}
        </div>
      </ViewerFrame>
      <div className="space-y-3">
        {!materialEditing && (
          <MaterialPanel
            geometry={geometry}
            wallId={selectedWall?.id}
            commit={commit}
            onPreview={setMaterialPreview}
          />
        )}
        {materialPreview?.source === geometry && !preview && (
          <p className="text-sm text-muted-foreground">
            Откройте «Показать 3D», чтобы увидеть выбранный материал.
          </p>
        )}
        <Button variant="outline" onClick={() => setPreview((value) => !value)}>
          {preview ? "Скрыть 3D" : "Показать 3D"}
        </Button>
        {preview && (
          <ApartmentScene
            geometry={displayGeometry}
            startExpanded
            initialWalking={false}
            onClose={() => setPreview(false)}
            onLeaveFurniture={() => {
              if (
                furnitureTool.pending &&
                !window.confirm(
                  "Отменить незавершённую установку и перейти к прогулке?",
                )
              )
                return false;
              changeTool("select");
              setMaterialEditing(false);
              return true;
            }}
            furnitureInteraction={furnitureTool.interaction}
            furniturePanel={tool === "furniture" && furnitureTool.panel}
            furnitureToolbar={
              <Button
                variant={tool === "furniture" ? "default" : "outline"}
                onClick={() => {
                  if (
                    furnitureTool.pending &&
                    !window.confirm("Отменить незавершённую установку?")
                  )
                    return;
                  changeTool(tool === "furniture" ? "select" : "furniture");
                  setMaterialEditing(false);
                }}
              >
                Мебель
              </Button>
            }
            workspaceToolbar={
              <>
                <Button
                  variant="outline"
                  disabled={!past.current.length && !furnitureTool.pending}
                  onClick={() => history(false)}
                >
                  Отменить
                </Button>
                <Button
                  variant="outline"
                  disabled={!future.current.length || furnitureTool.pending}
                  onClick={() => history(true)}
                >
                  Повторить
                </Button>
                {endpoint ? (
                  <Button
                    disabled={
                      saving ||
                      !dirty ||
                      furnitureTool.pending ||
                      Boolean(conflict)
                    }
                    onClick={() => void saveProject()}
                  >
                    {saving ? "Сохраняем…" : "Сохранить"}
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    disabled={furnitureTool.pending}
                    onClick={download}
                  >
                    Скачать JSON
                  </Button>
                )}
              </>
            }
            quickSave={
              endpoint && (
                <Button
                  className="pointer-events-auto"
                  size="icon"
                  variant="outline"
                  aria-label={
                    saving
                      ? "Сохраняем…"
                      : dirty
                        ? "Сохранить изменения"
                        : "Сохранено"
                  }
                  title={dirty ? "Сохранить изменения" : "Сохранено"}
                  disabled={
                    saving ||
                    !dirty ||
                    furnitureTool.pending ||
                    Boolean(conflict)
                  }
                  onClick={() => void saveProject()}
                >
                  <Save aria-hidden="true" />
                </Button>
              )
            }
            workspaceAlert={Boolean(error || conflict)}
            saveState={
              saving
                ? "Сохраняем…"
                : dirty
                  ? "Есть изменения"
                  : endpoint
                    ? "Сохранено"
                    : "Локальный план"
            }
            workspaceStatus={
              <>
                {error && (
                  <p role="alert" className="text-destructive">
                    {error}
                  </p>
                )}
                {conflictPanel}
                <p role="status">
                  {dirty ? "Есть несохранённые изменения." : savedMessage}
                </p>
                <p className="text-xs text-muted-foreground">
                  Размеры приблизительные. Перед покупкой мебели нужны замеры на
                  месте.
                </p>
              </>
            }
            materialInteraction={surfaceInteraction}
            materialPanel={surfaceInspector}
            materialToolbar={surfaceToolbar}
          />
        )}
      </div>
    </>
  );
}

function WallFields({
  geometry,
  wallId,
  commit,
}: {
  geometry: FloorPlanGeometry;
  wallId: string;
  commit: (commands: EditorCommand[]) => boolean;
}) {
  const { unit, factor } = useLengthUnit();
  const wall = geometry.walls.find((value) => value.id === wallId)!;
  const a = geometry.points.find((p) => p.id === wall.startPointId)!,
    b = geometry.points.find((p) => p.id === wall.endPointId)!;
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        commit([
          {
            type: "setWallLength",
            id: wall.id,
            length: Number(data.get("length")) / factor,
          },
          {
            type: "setWallDimensions",
            id: wall.id,
            height:
              data.get("height") === ""
                ? null
                : Number(data.get("height")) / factor,
            thickness:
              data.get("thickness") === ""
                ? null
                : Number(data.get("thickness")) / factor,
          },
        ]);
      }}
    >
      <label className="block text-sm">
        Длина по средней линии, {unit}
        <Input
          name="length"
          type="number"
          step="any"
          min="0.01"
          defaultValue={Math.hypot(b.x - a.x, b.z - a.z) * factor}
          required
        />
      </label>
      <p className="text-sm text-muted-foreground">
        Изменение длины двигает конец стены и связанные с ним стены. Пустая
        высота или толщина использует общие параметры.
      </p>
      <label className="block text-sm">
        Высота, {unit}
        <Input
          name="height"
          type="number"
          step="any"
          min="0.01"
          defaultValue={wall.height === undefined ? "" : wall.height * factor}
        />
      </label>
      <label className="block text-sm">
        Толщина, {unit}
        <Input
          name="thickness"
          type="number"
          step="any"
          min="0.01"
          defaultValue={
            wall.thickness === undefined ? "" : wall.thickness * factor
          }
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit">Изменить стену</Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => commit([{ type: "removeWall", id: wall.id }])}
        >
          Удалить стену
        </Button>
      </div>
    </form>
  );
}
