import {
  parseFurniture,
  furniturePlacementCheck,
  type PlanFurniture,
} from "./furniture.ts";
export * from "./furniture.ts";
import { parseRooms, type PlanRoom } from "./rooms.ts";
export * from "./rooms.ts";
import {
  MATERIAL_CATALOG,
  type SurfaceMaterial,
  type PlanMaterials,
  type WallMaterials,
  type DoorMaterials,
} from "./materials.ts";
export * from "./materials.ts";
import { validOutline, convexHull, type XZ } from "./polygon.ts";
export { pointInOutline, validOutline } from "./polygon.ts";
/** Geometry v1: metres, Y up, wall segments follow their centre lines. */
export interface PlanPoint {
  readonly id: string;
  readonly x: number;
  readonly z: number;
}
export interface OpeningDimensions {
  readonly offset: number;
  readonly width: number;
  readonly height: number;
}
export interface DoorOpening extends OpeningDimensions {
  readonly materials?: DoorMaterials;
  readonly type?: "passage" | "interior" | "entrance" | "double";
  readonly hinge?: "start" | "end";
  readonly swing?: "sideA" | "sideB";
}
export interface WindowOpening extends OpeningDimensions {
  readonly material?: SurfaceMaterial;
  readonly sill: number;
  readonly type?: "standard" | "panoramic";
  readonly frameWidth?: number;
  readonly frameDepth?: number;
  readonly framePosition?: "center" | "sideA" | "sideB";
  readonly panels?: number;
}
export interface ViewerSettings {
  readonly lighting: "day" | "night";
  readonly spawn?: {
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
  };
}
export interface PlanWall {
  readonly materials?: WallMaterials;
  readonly id: string;
  readonly startPointId: string;
  readonly endPointId: string;
  readonly doors?: readonly DoorOpening[];
  readonly windows?: readonly WindowOpening[];
  readonly height?: number;
  readonly thickness?: number;
}
export interface FloorPlanGeometry {
  readonly rooms?: readonly PlanRoom[];
  readonly furniture?: readonly PlanFurniture[];
  readonly materials?: PlanMaterials;
  readonly version: 1;
  readonly units: "m";
  readonly defaults: { readonly height: number; readonly thickness: number };
  readonly points: readonly PlanPoint[];
  readonly walls: readonly PlanWall[];
  readonly viewer?: ViewerSettings;
  readonly floor?: { readonly outline: readonly XZ[] };
}
export interface WallBox {
  readonly wallId?: string;
  readonly id: string;
  /** BoxGeometry args: local X length, Y height, Z thickness. */
  readonly size: readonly [number, number, number];
  readonly position: readonly [number, number, number];
  /** Three.js right-handed rotation about +Y, in radians. */
  readonly rotationY: number;
}
export const MAX_ITEMS = 10_000;
export const MIN_WALL_LENGTH = 0.000001;
export class GeometryValidationError extends Error {
  readonly path: string;
  constructor(path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = "GeometryValidationError";
    this.path = path;
  }
}
function fail(path: string, message: string): never {
  throw new GeometryValidationError(path, message);
}
function object(
  value: unknown,
  path: string,
  fields: readonly string[],
): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    fail(path, "ожидается объект");
  }
  const result = value as Record<string, unknown>;
  for (const key of Object.keys(result)) {
    if (!fields.includes(key)) fail(`${path}.${key}`, "неизвестное поле");
  }
  return result;
}
function number(value: unknown, path: string, positive = false): number {
  if (typeof value !== "number" || !Number.isFinite(value))
    fail(path, "ожидается конечное число");
  if (positive && value <= 0) fail(path, "значение должно быть положительным");
  return value;
}
function id(value: unknown, path: string): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
    fail(
      path,
      "ожидается идентификатор: 1–128 символов A–Z, a–z, 0–9, _ или -",
    );
  }
  return value;
}
function array(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) fail(path, "ожидается массив");
  if (value.length > MAX_ITEMS)
    fail(path, `допускается не более ${MAX_ITEMS} элементов`);
  return value;
}
function unique(seen: Set<string>, value: string, path: string) {
  if (seen.has(value)) fail(path, "повторяющийся идентификатор");
  seen.add(value);
}

function parseSurfaceMaterial(value: unknown, path: string): SurfaceMaterial {
  const m = object(value, path, ["id", "width", "height", "rotation"]);
  if (!MATERIAL_CATALOG.some((entry) => entry.id === m.id))
    fail(`${path}.id`, "неизвестный материал");
  const result: {
    id: SurfaceMaterial["id"];
    width?: number;
    height?: number;
    rotation?: number;
  } = { id: m.id as SurfaceMaterial["id"] };
  for (const key of ["width", "height"] as const) {
    if (m[key] !== undefined) {
      const n = number(m[key], `${path}.${key}`, true);
      if (n < 0.01 || n > 100)
        fail(`${path}.${key}`, "размер повтора от 0.01 до 100 м");
      result[key] = n;
    }
  }
  if (m.rotation !== undefined) {
    const n = number(m.rotation, `${path}.rotation`);
    if (![0, 90, 180, 270].includes(n))
      fail(`${path}.rotation`, "ожидается 0, 90, 180 или 270 градусов");
    result.rotation = n;
  }
  return result;
}
function parseMaterials<K extends string>(
  value: unknown,
  path: string,
  keys: readonly K[],
): Partial<Record<K, SurfaceMaterial>> {
  const m = object(value, path, keys);
  const result: Partial<Record<K, SurfaceMaterial>> = {};
  for (const key of keys)
    if (m[key] !== undefined)
      result[key] = parseSurfaceMaterial(m[key], `${path}.${key}`);
  return result;
}

/** Strict validation and a fresh copy; the caller's object is never mutated. */
export function parseGeometry(input: unknown): FloorPlanGeometry {
  const root = object(input, "$", [
    "version",
    "units",
    "defaults",
    "points",
    "walls",
    "viewer",
    "floor",
    "rooms",
    "furniture",
    "materials",
  ]);
  if (root.version !== 1) fail("$.version", "поддерживается только версия 1");
  if (root.units !== "m") fail("$.units", "поддерживаются только метры (m)");
  const defaults = object(root.defaults, "$.defaults", ["height", "thickness"]);
  const height = number(defaults.height, "$.defaults.height", true);
  const thickness = number(defaults.thickness, "$.defaults.thickness", true);
  const pointIds = new Set<string>();
  const points = array(root.points, "$.points").map(
    (value, index): PlanPoint => {
      const path = `$.points[${index}]`;
      const point = object(value, path, ["id", "x", "z"]);
      const pointId = id(point.id, `${path}.id`);
      unique(pointIds, pointId, `${path}.id`);
      return {
        id: pointId,
        x: number(point.x, `${path}.x`),
        z: number(point.z, `${path}.z`),
      };
    },
  );
  const pointMap = new Map(points.map((point) => [point.id, point]));
  const wallIds = new Set<string>();
  const edges = new Set<string>();
  const walls = array(root.walls, "$.walls").map((value, index): PlanWall => {
    const path = `$.walls[${index}]`;
    const wall = object(value, path, [
      "id",
      "startPointId",
      "endPointId",
      "height",
      "thickness",
      "doors",
      "windows",
      "materials",
    ]);
    const wallId = id(wall.id, `${path}.id`);
    unique(wallIds, wallId, `${path}.id`);
    const startPointId = id(wall.startPointId, `${path}.startPointId`);
    const endPointId = id(wall.endPointId, `${path}.endPointId`);
    const start = pointMap.get(startPointId);
    const end = pointMap.get(endPointId);
    if (!start) fail(`${path}.startPointId`, "точка не существует");
    if (!end) fail(`${path}.endPointId`, "точка не существует");
    const length = Math.hypot(end.x - start.x, end.z - start.z);
    if (!Number.isFinite(length) || length <= MIN_WALL_LENGTH) {
      fail(path, "длина стены должна быть конечной и больше 0.000001 м");
    }
    const edge = JSON.stringify([startPointId, endPointId].sort());
    if (edges.has(edge)) fail(path, "стена между этими точками уже существует");
    edges.add(edge);
    const doors =
      wall.doors === undefined
        ? undefined
        : array(wall.doors, `${path}.doors`)
            .map((value, i): DoorOpening => {
              const p = `${path}.doors[${i}]`,
                d = object(value, p, [
                  "offset",
                  "width",
                  "height",
                  "type",
                  "hinge",
                  "swing",
                  "materials",
                ]);
              if (
                d.type !== undefined &&
                d.type !== "passage" &&
                d.type !== "interior" &&
                d.type !== "entrance" &&
                d.type !== "double"
              )
                fail(
                  `${p}.type`,
                  "ожидается passage, interior, entrance или double",
                );
              if (
                d.hinge !== undefined &&
                d.hinge !== "start" &&
                d.hinge !== "end"
              )
                fail(`${p}.hinge`, "ожидается start или end");
              if (
                d.swing !== undefined &&
                d.swing !== "sideA" &&
                d.swing !== "sideB"
              )
                fail(`${p}.swing`, "ожидается sideA или sideB");
              const offset = number(d.offset, `${p}.offset`),
                width = number(d.width, `${p}.width`, true),
                doorHeight = number(d.height, `${p}.height`, true);
              if (
                offset < 0 ||
                offset + width > length ||
                doorHeight >
                  (wall.height === undefined
                    ? height
                    : number(wall.height, `${path}.height`, true))
              )
                fail(p, "проём выходит за границы стены");
              return {
                offset,
                width,
                height: doorHeight,
                ...(d.materials === undefined
                  ? {}
                  : {
                      materials: parseMaterials(d.materials, `${p}.materials`, [
                        "leaf",
                        "frame",
                      ]),
                    }),
                ...(d.type === undefined ? {} : { type: d.type }),
                ...(d.hinge === undefined ? {} : { hinge: d.hinge }),
                ...(d.swing === undefined ? {} : { swing: d.swing }),
              };
            })
            .sort((a, b) => a.offset - b.offset);
    if (doors && doors.length > 32)
      fail(`${path}.doors`, "не более 32 проёмов в стене");
    if (
      doors?.some(
        (d, i) =>
          i > 0 && d.offset < doors[i - 1]!.offset + doors[i - 1]!.width,
      )
    )
      fail(`${path}.doors`, "проёмы пересекаются");
    const windows =
      wall.windows === undefined
        ? undefined
        : array(wall.windows, `${path}.windows`)
            .map((value, i): WindowOpening => {
              const p = `${path}.windows[${i}]`,
                w = object(value, p, [
                  "offset",
                  "width",
                  "height",
                  "sill",
                  "type",
                  "frameWidth",
                  "frameDepth",
                  "framePosition",
                  "panels",
                  "material",
                ]);
              if (
                w.framePosition !== undefined &&
                (typeof w.framePosition !== "string" ||
                  !["center", "sideA", "sideB"].includes(w.framePosition))
              )
                fail(`${p}.framePosition`, "ожидается center, sideA или sideB");
              const offset = number(w.offset, `${p}.offset`),
                width = number(w.width, `${p}.width`, true),
                windowHeight = number(w.height, `${p}.height`, true),
                sill = number(w.sill, `${p}.sill`);
              if (
                w.type !== undefined &&
                w.type !== "standard" &&
                w.type !== "panoramic"
              )
                fail(`${p}.type`, "ожидается standard или panoramic");
              if (sill < 0 || (w.type === "panoramic" ? sill !== 0 : sill <= 0))
                fail(
                  `${p}.sill`,
                  "обычное окно требует подоконник, панорамное начинается от пола",
                );
              if (
                offset < 0 ||
                offset + width > length ||
                sill + windowHeight >
                  (wall.height === undefined
                    ? height
                    : number(wall.height, `${path}.height`, true))
              )
                fail(p, "окно выходит за границы стены");
              const panels =
                w.panels === undefined
                  ? undefined
                  : number(w.panels, `${p}.panels`);
              if (
                panels !== undefined &&
                (!Number.isInteger(panels) || panels < 1 || panels > 4)
              )
                fail(`${p}.panels`, "допускается 1–4 секции");
              const frameWidth =
                  w.frameWidth === undefined
                    ? undefined
                    : number(w.frameWidth, `${p}.frameWidth`, true),
                frameDepth =
                  w.frameDepth === undefined
                    ? undefined
                    : number(w.frameDepth, `${p}.frameDepth`, true);
              const count = panels ?? (w.type === "panoramic" ? 3 : 2);
              if (
                frameWidth !== undefined &&
                (frameWidth * (count + 1) >= width ||
                  frameWidth * 2 >= windowHeight)
              )
                fail(`${p}.frameWidth`, "профиль слишком широкий для окна");
              if (
                frameDepth !== undefined &&
                frameDepth >
                  (wall.thickness === undefined
                    ? thickness
                    : number(wall.thickness, `${path}.thickness`, true))
              )
                fail(
                  `${p}.frameDepth`,
                  "глубина рамы не должна превышать толщину стены",
                );
              return {
                offset,
                width,
                height: windowHeight,
                ...(w.material === undefined
                  ? {}
                  : {
                      material: parseSurfaceMaterial(
                        w.material,
                        `${p}.material`,
                      ),
                    }),
                sill,
                ...(w.type === undefined ? {} : { type: w.type }),
                ...(panels === undefined ? {} : { panels }),
                ...(frameWidth === undefined ? {} : { frameWidth }),
                ...(frameDepth === undefined ? {} : { frameDepth }),
                ...(w.framePosition === undefined
                  ? {}
                  : {
                      framePosition: w.framePosition as NonNullable<
                        WindowOpening["framePosition"]
                      >,
                    }),
              };
            })
            .sort((a, b) => a.offset - b.offset);
    if (windows && windows.length > 32)
      fail(`${path}.windows`, "не более 32 окон в стене");
    const openings = [...(doors ?? []), ...(windows ?? [])].sort(
      (a, b) => a.offset - b.offset,
    );
    if (
      openings.some(
        (o, i) =>
          i > 0 && o.offset < openings[i - 1]!.offset + openings[i - 1]!.width,
      )
    )
      fail(path, "дверные и оконные проёмы пересекаются");
    return {
      id: wallId,
      ...(wall.materials === undefined
        ? {}
        : {
            materials: parseMaterials(wall.materials, `${path}.materials`, [
              "sideA",
              "sideB",
            ]),
          }),
      startPointId,
      endPointId,
      ...(windows === undefined ? {} : { windows }),
      ...(doors === undefined ? {} : { doors }),
      ...(wall.height === undefined
        ? {}
        : { height: number(wall.height, `${path}.height`, true) }),
      ...(wall.thickness === undefined
        ? {}
        : { thickness: number(wall.thickness, `${path}.thickness`, true) }),
    };
  });
  // Compare coordinates as well as IDs: a shorter segment may cover part of
  // another wall, even when its endpoints use different point IDs.
  const segments = walls.map((wall, index) => {
    const a = pointMap.get(wall.startPointId)!;
    const b = pointMap.get(wall.endPointId)!;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    return {
      index,
      a,
      b,
      ux: (b.x - a.x) / length,
      uz: (b.z - a.z) / length,
      length,
      minX: Math.min(a.x, b.x),
      maxX: Math.max(a.x, b.x),
      minZ: Math.min(a.z, b.z),
      maxZ: Math.max(a.z, b.z),
    };
  });
  const tolerance = MIN_WALL_LENGTH;
  for (let i = 0; i < segments.length; i++) {
    const a = segments[i]!;
    for (let j = i + 1; j < segments.length; j++) {
      const b = segments[j]!;
      if (
        a.maxX + tolerance < b.minX ||
        b.maxX + tolerance < a.minX ||
        a.maxZ + tolerance < b.minZ ||
        b.maxZ + tolerance < a.minZ
      )
        continue;
      const sx = b.a.x - a.a.x,
        sz = b.a.z - a.a.z,
        ex = b.b.x - a.a.x,
        ez = b.b.z - a.a.z;
      if (
        Math.abs(sx * a.uz - sz * a.ux) > tolerance ||
        Math.abs(ex * a.uz - ez * a.ux) > tolerance
      )
        continue;
      const start = sx * a.ux + sz * a.uz,
        end = ex * a.ux + ez * a.uz;
      const overlap =
        Math.min(a.length, Math.max(start, end)) -
        Math.max(0, Math.min(start, end));
      if (overlap > tolerance)
        fail(
          `$.walls[${b.index}]`,
          `стена накладывается на стену ${walls[a.index]!.id}; удалите повторяющийся участок`,
        );
    }
  }
  let viewer: ViewerSettings | undefined;
  if (root.viewer !== undefined) {
    const v = object(root.viewer, "$.viewer", ["lighting", "spawn"]);
    if (v.lighting !== "day" && v.lighting !== "night")
      fail("$.viewer.lighting", "ожидается day или night");
    let spawn: ViewerSettings["spawn"];
    if (v.spawn !== undefined) {
      const p = object(v.spawn, "$.viewer.spawn", ["x", "z", "yaw"]);
      const x = number(p.x, "$.viewer.spawn.x"),
        z = number(p.z, "$.viewer.spawn.z"),
        yaw = number(p.yaw, "$.viewer.spawn.yaw");
      if (
        Math.abs(x) > 10000 ||
        Math.abs(z) > 10000 ||
        Math.abs(yaw) > Math.PI * 2
      )
        fail("$.viewer.spawn", "координаты до 10 км, направление от -2π до 2π");
      spawn = { x, z, yaw };
    }
    viewer = { lighting: v.lighting, ...(spawn ? { spawn } : {}) };
  }
  let floor: FloorPlanGeometry["floor"];
  if (root.floor !== undefined) {
    const f = object(root.floor, "$.floor", ["outline"]);
    const outline = array(f.outline, "$.floor.outline").map((value, i) => {
      const p = object(value, `$.floor.outline[${i}]`, ["x", "z"]);
      return {
        x: number(p.x, `$.floor.outline[${i}].x`),
        z: number(p.z, `$.floor.outline[${i}].z`),
      };
    });
    if (!validOutline(outline))
      fail(
        "$.floor.outline",
        "контур должен содержать 3–256 разных вершин без самопересечений, координаты до 10 км",
      );
    floor = { outline };
  }
  const result: FloorPlanGeometry = {
    version: 1,
    units: "m",
    defaults: { height, thickness },
    ...(root.materials === undefined
      ? {}
      : {
          materials: parseMaterials(root.materials, "$.materials", [
            "wall",
            "floor",
            "doorLeaf",
            "doorFrame",
            "windowFrame",
          ]),
        }),
    points,
    walls,
    ...(viewer ? { viewer } : {}),
    ...(floor ? { floor } : {}),
  };
  const withFurniture =
    root.furniture === undefined
      ? result
      : { ...result, furniture: parseFurniture(root.furniture) };
  const complete =
    root.rooms === undefined
      ? withFurniture
      : {
          ...withFurniture,
          rooms: parseRooms(root.rooms, result, parseSurfaceMaterial),
        };
  if (complete.furniture?.length) {
    const check = furniturePlacementCheck(complete);
    for (const f of complete.furniture) {
      const issue = !f.review && check(f).error;
      if (issue) fail("$.furniture", issue);
    }
  }
  return complete;
}

/** Pure CPU calculation; creates no renderer, GPU resources, or database writes. */
export function generateWallBoxes(input: unknown): WallBox[] {
  const plan = parseGeometry(input);
  const points = new Map(plan.points.map((point) => [point.id, point]));
  return plan.walls.map((wall) => {
    // References are guaranteed by parseGeometry.
    const start = points.get(wall.startPointId)!;
    const end = points.get(wall.endPointId)!;
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const height = wall.height ?? plan.defaults.height;
    const thickness = wall.thickness ?? plan.defaults.thickness;
    return {
      id: wall.id,
      size: [Math.hypot(dx, dz), height, thickness],
      // Halve before adding so a finite midpoint cannot overflow.
      position: [start.x / 2 + end.x / 2, height / 2, start.z / 2 + end.z / 2],
      // Three.js rotates local +X towards -Z for positive Y rotation.
      rotationY: -Math.atan2(dz, dx),
    };
  });
}

export interface FloorRectangle {
  /** Horizontal dimensions along world X and Z, in metres. */
  readonly size: readonly [number, number];
  /** The walkable surface is always at world Y = 0. */
  readonly position: readonly [number, 0, number];
}

/** Derived from wall volumes; unconnected draft points do not enlarge the floor. */
export function generateFloorRectangle(input: unknown): FloorRectangle | null {
  const walls = generateWallBoxes(input);
  if (!walls.length) return null;
  let minX = Infinity,
    minZ = Infinity,
    maxX = -Infinity,
    maxZ = -Infinity;
  for (const wall of walls) {
    const cos = Math.abs(Math.cos(wall.rotationY)),
      sin = Math.abs(Math.sin(wall.rotationY));
    const halfX = cos * (wall.size[0] / 2) + sin * (wall.size[2] / 2);
    const halfZ = sin * (wall.size[0] / 2) + cos * (wall.size[2] / 2);
    minX = Math.min(minX, wall.position[0] - halfX);
    maxX = Math.max(maxX, wall.position[0] + halfX);
    minZ = Math.min(minZ, wall.position[2] - halfZ);
    maxZ = Math.max(maxZ, wall.position[2] + halfZ);
  }
  const width = maxX - minX,
    depth = maxZ - minZ;
  if (
    ![minX, maxX, minZ, maxZ, width, depth].every(Number.isFinite) ||
    width <= 0 ||
    depth <= 0
  )
    fail("$.walls", "габариты пола должны быть конечными и положительными");
  return {
    size: [width, depth],
    position: [minX / 2 + maxX / 2, 0, minZ / 2 + maxZ / 2],
  };
}

/** Door/window openings are empty space; retain piers, lintels and window sill walls. */
export function generateWallSegments(input: unknown): WallBox[] {
  const plan = parseGeometry(input),
    boxes = generateWallBoxes(plan);
  return boxes.flatMap((box, index) => {
    const wall = plan.walls[index]!;
    const doors = [
      ...(wall.doors ?? []).map((d) => ({ ...d, sill: 0 })),
      ...(wall.windows ?? []),
    ].sort((a, b) => a.offset - b.offset);
    if (!doors?.length) return [{ ...box, wallId: box.id }];
    const pieces: WallBox[] = [];
    const piece = (
      from: number,
      to: number,
      bottom: number,
      top = box.size[1],
    ) => {
      if (to - from <= MIN_WALL_LENGTH || top - bottom <= MIN_WALL_LENGTH)
        return;
      const along = (from + to - box.size[0]) / 2;
      pieces.push({
        id: `${box.id}_part_${pieces.length}`,
        wallId: box.id,
        size: [to - from, top - bottom, box.size[2]],
        position: [
          box.position[0] + along * Math.cos(box.rotationY),
          (top + bottom) / 2,
          box.position[2] - along * Math.sin(box.rotationY),
        ],
        rotationY: box.rotationY,
      });
    };
    let cursor = 0;
    for (const door of doors) {
      piece(cursor, door.offset, 0);
      piece(door.offset, door.offset + door.width, 0, door.sill);
      piece(door.offset, door.offset + door.width, door.sill + door.height);
      cursor = door.offset + door.width;
    }
    piece(cursor, box.size[0], 0);
    return pieces;
  });
}

/** Manual contour wins; legacy plans retain their rectangular floor until edited. */
export function generateFloorOutline(input: unknown): readonly XZ[] | null {
  const plan = parseGeometry(input);
  if (plan.floor) return plan.floor.outline;
  const r = generateFloorRectangle(plan);
  if (!r) return null;
  const [x, , z] = r.position,
    [w, d] = r.size;
  return [
    { x: x - w / 2, z: z - d / 2 },
    { x: x + w / 2, z: z - d / 2 },
    { x: x + w / 2, z: z + d / 2 },
    { x: x - w / 2, z: z + d / 2 },
  ];
}
export interface WallJunction {
  readonly id: string;
  readonly outline: readonly XZ[];
  readonly height: number;
}
/** Fill the missing miter wedges only at shared graph vertices. Lengths/openings stay unchanged. */
export function generateWallJunctions(input: unknown): WallJunction[] {
  const plan = parseGeometry(input),
    points = new Map(plan.points.map((p) => [p.id, p]));
  const incident = new Map<string, (typeof plan.walls)[number][]>();
  for (const w of plan.walls)
    for (const id of [w.startPointId, w.endPointId]) {
      const list = incident.get(id) ?? [];
      list.push(w);
      incident.set(id, list);
    }
  const result: WallJunction[] = [];
  for (const [id, walls] of incident) {
    if (walls.length < 2) continue;
    const p = points.get(id)!;
    const rays = walls
      .map((w) => {
        const end = w.startPointId === id,
          other = points.get(end ? w.endPointId : w.startPointId)!,
          length = Math.hypot(other.x - p.x, other.z - p.z),
          width = (w.thickness ?? plan.defaults.thickness) / 2;
        const clearance = Math.min(
          length,
          ...[...(w.doors ?? []), ...(w.windows ?? [])].map((o) =>
            end ? o.offset : length - o.offset - o.width,
          ),
        );
        return {
          x: (other.x - p.x) / length,
          z: (other.z - p.z) / length,
          width,
          length,
          clearance,
          height: w.height ?? plan.defaults.height,
        };
      })
      .sort((a, b) => Math.atan2(a.z, a.x) - Math.atan2(b.z, b.x));
    const cap = Math.min(
      Math.max(...rays.map((r) => r.width)) * 4,
      ...rays.map((r) => r.clearance),
      ...rays.map((r) => r.length / 2),
    );
    if (cap <= MIN_WALL_LENGTH) continue;
    const vertices: XZ[] = [];
    for (const r of rays) {
      const width = Math.min(r.width, cap);
      vertices.push(
        { x: p.x - r.z * width, z: p.z + r.x * width },
        { x: p.x + r.z * width, z: p.z - r.x * width },
      );
    }
    for (let i = 0; i < rays.length; i++) {
      const a = rays[i]!,
        b = rays[(i + 1) % rays.length]!,
        det = a.x * b.z - a.z * b.x;
      if (Math.abs(det) < 1e-8) continue;
      const ax = -a.z * a.width,
        az = a.x * a.width,
        bx = b.z * b.width,
        bz = -b.x * b.width;
      const t = ((bx - ax) * b.z - (bz - az) * b.x) / det;
      const x = ax + a.x * t,
        z = az + a.z * t;
      if (Math.hypot(x, z) <= cap + 1e-8)
        vertices.push({ x: p.x + x, z: p.z + z });
    }
    const outline = convexHull(vertices);
    if (outline.length >= 3)
      result.push({
        id,
        outline,
        height: Math.min(...rays.map((r) => r.height)),
      });
  }
  return result;
}

export function windowProfile(window: WindowOpening, wallThickness: number) {
  const panels = window.panels ?? (window.type === "panoramic" ? 3 : 2);
  return {
    panels,
    frameWidth:
      window.frameWidth ??
      Math.min(0.05, window.width / (2 * (panels + 1)), window.height / 4),
    frameDepth: window.frameDepth ?? Math.min(0.06, wallThickness),
  };
}
export function generateWindowParts(input: unknown): {
  frames: WallBox[];
  glass: WallBox[];
} {
  const plan = parseGeometry(input),
    points = new Map(plan.points.map((p) => [p.id, p])),
    frames: WallBox[] = [],
    glass: WallBox[] = [];
  for (const wall of plan.walls) {
    const a = points.get(wall.startPointId)!,
      b = points.get(wall.endPointId)!,
      length = Math.hypot(b.x - a.x, b.z - a.z),
      ux = (b.x - a.x) / length,
      uz = (b.z - a.z) / length,
      rotationY = -Math.atan2(uz, ux);
    (wall.windows ?? []).forEach((w, index) => {
      const {
          panels,
          frameWidth: t,
          frameDepth: depth,
        } = windowProfile(w, wall.thickness ?? plan.defaults.thickness),
        center = w.offset + w.width / 2;
      const shift =
        ((w.framePosition === "sideA"
          ? -1
          : w.framePosition === "sideB"
            ? 1
            : 0) *
          ((wall.thickness ?? plan.defaults.thickness) - depth)) /
        2;
      const box = (
        id: string,
        along: number,
        y: number,
        width: number,
        height: number,
        d: number,
      ): WallBox => ({
        id: `${wall.id}_window_${index}_${id}`,
        size: [width, height, d],
        position: [
          a.x + ux * along - uz * shift,
          y,
          a.z + uz * along + ux * shift,
        ],
        rotationY,
      });
      frames.push(
        box("bottom", center, w.sill + t / 2, w.width, t, depth),
        box("top", center, w.sill + w.height - t / 2, w.width, t, depth),
        box(
          "left",
          w.offset + t / 2,
          w.sill + w.height / 2,
          t,
          w.height - 2 * t,
          depth,
        ),
        box(
          "right",
          w.offset + w.width - t / 2,
          w.sill + w.height / 2,
          t,
          w.height - 2 * t,
          depth,
        ),
      );
      for (let i = 1; i < panels; i++)
        frames.push(
          box(
            `mullion_${i}`,
            w.offset + (w.width * i) / panels,
            w.sill + w.height / 2,
            t,
            w.height - 2 * t,
            depth,
          ),
        );
      // Glass uses the full opening for collisions, including the floor-level sill.
      glass.push(
        box(
          "glass",
          center,
          w.sill + w.height / 2,
          w.width,
          w.height,
          Math.min(0.008, depth),
        ),
      );
    });
  }
  return { frames, glass };
}

export interface DoorModel {
  readonly id: string;
  readonly type: "interior" | "entrance" | "double";
  readonly position: readonly [number, number, number];
  readonly rotationY: number;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly frame: number;
  readonly hinge: "start" | "end";
  readonly swing: "sideA" | "sideB";
}
export function generateDoorModels(input: unknown): DoorModel[] {
  const plan = parseGeometry(input),
    points = new Map(plan.points.map((p) => [p.id, p]));
  return plan.walls.flatMap((w) => {
    const a = points.get(w.startPointId)!,
      b = points.get(w.endPointId)!,
      length = Math.hypot(b.x - a.x, b.z - a.z),
      ux = (b.x - a.x) / length,
      uz = (b.z - a.z) / length;
    return (w.doors ?? []).flatMap((d, i) =>
      d.type === "interior" || d.type === "entrance" || d.type === "double"
        ? [
            {
              id: `${w.id}_door_${i}`,
              type: d.type,
              position: [a.x + ux * d.offset, 0, a.z + uz * d.offset] as const,
              rotationY: -Math.atan2(uz, ux),
              width: d.width,
              height: d.height,
              depth: Math.min(
                d.type === "entrance" ? 0.075 : 0.04,
                w.thickness ?? plan.defaults.thickness,
              ),
              frame: Math.min(0.055, d.width / 8, d.height / 8),
              hinge: d.hinge ?? "start",
              swing: d.swing ?? "sideA",
            },
          ]
        : [],
    );
  });
}
/** Two equal leaves share one frame and open together around opposite jambs. */
export function doorLeaves(d: DoorModel): DoorModel[] {
  if (d.type !== "double") return [d];
  const width = d.width / 2 + d.frame;
  const shift = d.width / 2 - d.frame;
  return [
    { ...d, width, hinge: "start" },
    {
      ...d,
      width,
      hinge: "end",
      position: [
        d.position[0] + Math.cos(d.rotationY) * shift,
        d.position[1],
        d.position[2] - Math.sin(d.rotationY) * shift,
      ],
    },
  ];
}
export function doorLeafBoxes(d: DoorModel, angle: number): WallBox[] {
  return doorLeaves(d).map((leaf) =>
    doorLeafBox(
      leaf,
      d.type === "double" && leaf.hinge !== d.hinge ? -angle : angle,
    ),
  );
}
/** A moving leaf remains a solid obstacle; angle=0 means closed. */
export function doorLeafBox(d: DoorModel, angle: number): WallBox {
  const length = d.width - 2 * d.frame,
    hingeX = d.hinge === "start" ? d.frame : d.width - d.frame,
    localCenter = ((d.hinge === "start" ? 1 : -1) * length) / 2;
  const x = hingeX + Math.cos(angle) * localCenter,
    z = -Math.sin(angle) * localCenter,
    c = Math.cos(d.rotationY),
    s = Math.sin(d.rotationY);
  return {
    id: d.id,
    size: [length, d.height - d.frame, d.depth],
    position: [
      d.position[0] + c * x + s * z,
      (d.height - d.frame) / 2,
      d.position[2] - s * x + c * z,
    ],
    rotationY: d.rotationY + angle,
  };
}
export function doorFrameBoxes(d: DoorModel): WallBox[] {
  const c = Math.cos(d.rotationY),
    s = Math.sin(d.rotationY),
    t = d.frame;
  return [
    [t / 2, (d.height - t) / 2, t, d.height - t],
    [d.width - t / 2, (d.height - t) / 2, t, d.height - t],
    [d.width / 2, d.height - t / 2, d.width, t],
  ].map(([x, y, w, h], i) => ({
    id: `${d.id}_frame_${i}`,
    size: [w!, h!, d.depth] as const,
    position: [d.position[0] + c * x!, y!, d.position[2] - s * x!] as const,
    rotationY: d.rotationY,
  }));
}

export * from "./project-environment.ts";

export { onFloorFacade, emptyFloorLayout, parseFloorLayout, validateFloorLayout, outlineCenter, apartmentToFloor, floorToApartment } from './floor-layout.ts';
export type { FloorLayout, FloorPlacement, FloorSpace, LayoutPlan, BuildingAssembly } from './floor-layout.ts';
export { snapApartmentToFacade, collectFacadeWindows, facadeWallPieces } from './facade.ts';
