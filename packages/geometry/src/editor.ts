import { parseGeometry, MIN_WALL_LENGTH, reconcileRooms, reconcileFurniture } from "./index.ts";
import type {
  FloorPlanGeometry,
  PlanPoint,
  PlanWall,
  ViewerSettings,
  DoorOpening,
  WindowOpening,
} from "./index.ts";

type Position = Pick<PlanPoint, "x" | "z">;
export type EditorCommand =
  | { type: "setFurniture"; furniture: FloorPlanGeometry["furniture"] | null }
  | { type: "setRooms"; rooms: FloorPlanGeometry["rooms"] | null }
  | { type: "setMaterials"; materials: FloorPlanGeometry["materials"] | null }
  | {
      type: "setWallMaterials";
      id: string;
      materials: PlanWall["materials"] | null;
    }
  | { type: "setFloor"; floor: FloorPlanGeometry["floor"] | null }
  | { type: "mergePoints"; source: string; target: string }
  | { type: "setViewer"; viewer: ViewerSettings }
  | { type: "setWindows"; id: string; windows: readonly WindowOpening[] }
  | { type: "setDoors"; id: string; doors: readonly DoorOpening[] }
  | { type: "addPoint"; point: PlanPoint }
  | { type: "addWall"; wall: PlanWall }
  | { type: "movePoint"; id: string; position: Position }
  | { type: "removePoint"; id: string }
  | { type: "removeWall"; id: string }
  | { type: "setDefaults"; height: number; thickness: number }
  | {
      type: "setWallDimensions";
      id: string;
      height?: number | null;
      thickness?: number | null;
    }
  | { type: "setWallLength"; id: string; length: number };

export class EditorCommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EditorCommandError";
  }
}
function pointById(plan: FloorPlanGeometry, id: string): PlanPoint {
  const point = plan.points.find((point) => point.id === id);
  if (!point) throw new EditorCommandError(`Точка ${id} не существует`);
  return point;
}
function wallById(plan: FloorPlanGeometry, id: string): PlanWall {
  const wall = plan.walls.find((wall) => wall.id === id);
  if (!wall) throw new EditorCommandError(`Стена ${id} не существует`);
  return wall;
}

/** A batch is one atomic edit; incomplete drafts are never committed. */
export function applyCommands(
  input: unknown,
  commands: readonly EditorCommand[],
): FloorPlanGeometry {
  let plan = parseGeometry(input);
  for (const command of commands) {
    switch (command.type) {
      case "setFurniture": {
        const { furniture: _furniture, ...rest } = plan;
        void _furniture;
        plan = command.furniture ? { ...rest, furniture: command.furniture } : rest;
        break;
      }
      case "setRooms": {
        const { rooms: _rooms, ...rest } = plan;
        void _rooms;
        plan = command.rooms ? { ...rest, rooms: command.rooms } : rest;
        break;
      }
      case "setMaterials": {
        const { materials: _materials, ...rest } = plan;
        void _materials;
        plan = command.materials
          ? { ...rest, materials: command.materials }
          : rest;
        break;
      }
      case "setWallMaterials": {
        const { materials: _materials, ...rest } = wallById(plan, command.id);
        void _materials;
        const wall = command.materials
          ? { ...rest, materials: command.materials }
          : rest;
        plan = {
          ...plan,
          walls: plan.walls.map((w) => (w.id === command.id ? wall : w)),
        };
        break;
      }
      case "setFloor": {
        const { floor: _floor, ...rest } = plan;
        void _floor;
        plan = command.floor ? { ...rest, floor: command.floor } : rest;
        break;
      }
      case "mergePoints": {
        const a = pointById(plan, command.source),
          b = pointById(plan, command.target);
        if (a.id === b.id)
          throw new EditorCommandError("Выберите две разные точки");
        plan = {
          ...plan,
          points: plan.points.filter((p) => p.id !== a.id),
          walls: plan.walls.map((w) => ({
            ...w,
            startPointId: w.startPointId === a.id ? b.id : w.startPointId,
            endPointId: w.endPointId === a.id ? b.id : w.endPointId,
          })),
        };
        break;
      }
      case "setViewer":
        plan = { ...plan, viewer: command.viewer };
        break;
      case "setWindows":
        wallById(plan, command.id);
        plan = {
          ...plan,
          walls: plan.walls.map((w) =>
            w.id === command.id ? { ...w, windows: command.windows } : w,
          ),
        };
        break;
      case "setDoors":
        wallById(plan, command.id);
        plan = {
          ...plan,
          walls: plan.walls.map((w) =>
            w.id === command.id ? { ...w, doors: command.doors } : w,
          ),
        };
        break;
      case "addPoint":
        plan = { ...plan, points: [...plan.points, { ...command.point }] };
        break;
      case "addWall":
        plan = { ...plan, walls: [...plan.walls, { ...command.wall }] };
        break;
      case "movePoint":
        pointById(plan, command.id);
        plan = {
          ...plan,
          points: plan.points.map((point) =>
            point.id === command.id
              ? { ...point, x: command.position.x, z: command.position.z }
              : point,
          ),
        };
        break;
      case "removePoint":
        pointById(plan, command.id);
        if (
          plan.walls.some(
            (wall) =>
              wall.startPointId === command.id ||
              wall.endPointId === command.id,
          )
        ) {
          throw new EditorCommandError("Сначала удалите связанные стены");
        }
        plan = {
          ...plan,
          points: plan.points.filter((point) => point.id !== command.id),
        };
        break;
      case "removeWall":
        wallById(plan, command.id);
        plan = {
          ...plan,
          walls: plan.walls.filter((wall) => wall.id !== command.id),
        };
        break;
      case "setDefaults":
        plan = {
          ...plan,
          defaults: { height: command.height, thickness: command.thickness },
        };
        break;
      case "setWallDimensions": {
        const wall = { ...wallById(plan, command.id) };
        for (const key of ["height", "thickness"] as const) {
          const value = command[key];
          if (value === null) delete wall[key];
          else if (value !== undefined) wall[key] = value;
        }
        plan = {
          ...plan,
          walls: plan.walls.map((value) =>
            value.id === wall.id ? wall : value,
          ),
        };
        break;
      }
      case "setWallLength": {
        if (
          !Number.isFinite(command.length) ||
          command.length <= MIN_WALL_LENGTH
        ) {
          throw new EditorCommandError(
            "Длина должна быть конечной и больше 0.000001 м",
          );
        }
        const wall = wallById(plan, command.id);
        const start = pointById(plan, wall.startPointId);
        const end = pointById(plan, wall.endPointId);
        const dx = end.x - start.x;
        const dz = end.z - start.z;
        const length = Math.hypot(dx, dz);
        const position = {
          x: start.x + (dx / length) * command.length,
          z: start.z + (dz / length) * command.length,
        };
        plan = {
          ...plan,
          points: plan.points.map((point) =>
            point.id === end.id ? { ...point, ...position } : point,
          ),
        };
        break;
      }
      default: {
        const exhaustive: never = command;
        throw new EditorCommandError(
          `Неизвестная команда: ${String(exhaustive)}`,
        );
      }
    }
  }
  if (
    plan.rooms?.length &&
    commands.some((c) =>
      [
        "movePoint",
        "mergePoints",
        "removeWall",
        "addWall",
        "setWallLength",
        "setWallDimensions",
        "setDefaults",
        "setFloor",
        "setDoors",
        "setWindows",
      ].includes(c.type),
    )
  ) {
    const core = parseGeometry({ ...plan, rooms: undefined, furniture: undefined });
    plan = { ...reconcileRooms({ ...core, rooms: plan.rooms }), ...(plan.furniture ? {furniture:plan.furniture} : {}) };
  }
  if (plan.furniture?.length) plan = { ...plan, furniture: reconcileFurniture(plan) };
  return parseGeometry(plan);
}

export interface SnapOptions {
  /** Distance in metres, converted from a screen tolerance by the future UI. */
  readonly tolerance: number;
  readonly origin?: Position;
  readonly axis?: boolean;
  readonly excludePointIds?: readonly string[];
}
export interface SnapResult extends Position {
  readonly kind: "point" | "axis-x" | "axis-z" | "none";
  readonly pointId?: string;
}
/** Existing points have priority, then an axis relative to the segment start. */
export function snapPosition(
  input: unknown,
  position: Position,
  options: SnapOptions,
): SnapResult {
  const plan = parseGeometry(input);
  if (
    ![position.x, position.z, options.tolerance].every(Number.isFinite) ||
    options.tolerance < 0
  ) {
    throw new EditorCommandError(
      "Координаты и допуск привязки должны быть конечными; допуск неотрицательный",
    );
  }
  if (
    options.origin &&
    ![options.origin.x, options.origin.z].every(Number.isFinite)
  ) {
    throw new EditorCommandError(
      "Начало привязки должно иметь конечные координаты",
    );
  }
  const excluded = new Set(options.excludePointIds ?? []);
  let nearest: PlanPoint | undefined;
  let distance = Infinity;
  for (const point of plan.points) {
    if (excluded.has(point.id)) continue;
    const candidate = Math.hypot(point.x - position.x, point.z - position.z);
    if (
      candidate <= options.tolerance &&
      (candidate < distance ||
        (candidate === distance &&
          nearest !== undefined &&
          point.id < nearest.id))
    ) {
      nearest = point;
      distance = candidate;
    }
  }
  if (nearest)
    return { x: nearest.x, z: nearest.z, pointId: nearest.id, kind: "point" };
  if (options.axis && options.origin) {
    const dx = Math.abs(position.x - options.origin.x);
    const dz = Math.abs(position.z - options.origin.z);
    if (Math.min(dx, dz) <= options.tolerance) {
      return dz <= dx
        ? { x: position.x, z: options.origin.z, kind: "axis-x" }
        : { x: options.origin.x, z: position.z, kind: "axis-z" };
    }
  }
  return { ...position, kind: "none" };
}

/** Validated snapshots; one execute(batch) = one undo step. */
export class GeometryEditor {
  #present: FloorPlanGeometry;
  #past: FloorPlanGeometry[] = [];
  #future: FloorPlanGeometry[] = [];
  #historyLimit: number;
  constructor(input: unknown, historyLimit = 100) {
    if (
      !Number.isInteger(historyLimit) ||
      historyLimit < 1 ||
      historyLimit > 1000
    ) {
      throw new EditorCommandError("Лимит истории — целое число от 1 до 1000");
    }
    this.#present = parseGeometry(input);
    this.#historyLimit = historyLimit;
  }
  get geometry(): FloorPlanGeometry {
    return parseGeometry(this.#present);
  }
  get canUndo(): boolean {
    return this.#past.length > 0;
  }
  get canRedo(): boolean {
    return this.#future.length > 0;
  }
  execute(commands: readonly EditorCommand[]): FloorPlanGeometry {
    const next = applyCommands(this.#present, commands);
    if (JSON.stringify(next) === JSON.stringify(this.#present))
      return this.geometry;
    this.#past.push(this.#present);
    if (this.#past.length > this.#historyLimit) this.#past.shift();
    this.#present = next;
    this.#future = [];
    return this.geometry;
  }
  undo(): FloorPlanGeometry {
    const previous = this.#past.pop();
    if (previous) {
      this.#future.push(this.#present);
      this.#present = previous;
    }
    return this.geometry;
  }
  redo(): FloorPlanGeometry {
    const next = this.#future.pop();
    if (next) {
      this.#past.push(this.#present);
      this.#present = next;
    }
    return this.geometry;
  }
  exportJSON(): string {
    return JSON.stringify(this.#present, null, 2);
  }
}

/** Linear calibration of an undistorted image from a known segment. */
export function imageMetresPerPixel(
  start: Position,
  end: Position,
  lengthMetres: number,
): number {
  if (
    ![start.x, start.z, end.x, end.z, lengthMetres].every(Number.isFinite) ||
    lengthMetres <= MIN_WALL_LENGTH
  ) {
    throw new EditorCommandError(
      "Укажите конечные координаты и положительную известную длину",
    );
  }
  const pixels = Math.hypot(end.x - start.x, end.z - start.z);
  const scale = lengthMetres / pixels;
  if (
    !Number.isFinite(pixels) ||
    pixels < 1 ||
    !Number.isFinite(scale) ||
    scale <= 0
  ) {
    throw new EditorCommandError(
      "Отметьте два разных конца отрезка длиной хотя бы один пиксель",
    );
  }
  return scale;
}
