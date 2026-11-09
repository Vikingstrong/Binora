import { validOutline, pointInOutline, type XZ } from "./polygon.ts";
import {
  polygonArea,
  polygonTriangles,
  intersectionArea,
} from "./room-polygons.ts";
import {
  generateFloorOutline,
  generateWallSegments,
  generateWallJunctions,
  generateWindowParts,
  GeometryValidationError,
  type FloorPlanGeometry,
  type PlanWall,
  type SurfaceMaterial,
} from "./index.ts";
export { polygonArea as roomArea } from "./room-polygons.ts";
export const ROOM_TYPES = [
  { id: "bedroom", name: "Спальня" },
  { id: "living", name: "Гостиная" },
  { id: "kitchen", name: "Кухня" },
  { id: "kitchen_living", name: "Кухня-гостиная" },
  { id: "bathroom", name: "Санузел" },
  { id: "hallway", name: "Прихожая / коридор" },
  { id: "storage", name: "Кладовая" },
  { id: "balcony", name: "Балкон / лоджия" },
  { id: "other", name: "Другое" },
] as const;
export type RoomType = (typeof ROOM_TYPES)[number]["id"];
export interface RoomAnchor {
  readonly wallId: string;
  readonly side: "sideA" | "sideB";
  readonly t: number;
}
export interface RoomVertex extends XZ {
  readonly anchors?: readonly RoomAnchor[];
}
export interface PlanRoom {
  readonly id: string;
  readonly name: string;
  readonly type: RoomType;
  readonly outline: readonly RoomVertex[];
  readonly material?: SurfaceMaterial;
  readonly review?: true;
  /** Area printed on the source drawing, in m²; never replaces computed area. */
  readonly referenceArea?: number;
}
const areaEps = 1e-7;
function line(
  plan: FloorPlanGeometry,
  w: PlanWall,
  side: RoomAnchor["side"],
  points?: ReadonlyMap<string, XZ>,
) {
  const a = (points?.get(w.startPointId) ??
      plan.points.find((p) => p.id === w.startPointId))!,
    b = (points?.get(w.endPointId) ??
      plan.points.find((p) => p.id === w.endPointId))!,
    length = Math.hypot(b.x - a.x, b.z - a.z),
    ux = (b.x - a.x) / length,
    uz = (b.z - a.z) / length;
  const shift =
    ((w.thickness ?? plan.defaults.thickness) / 2) *
    (side === "sideB" ? 1 : -1);
  return { x: a.x - uz * shift, z: a.z + ux * shift, ux, uz, length };
}
function crossing(
  a: ReturnType<typeof line>,
  b: ReturnType<typeof line>,
): XZ | null {
  const det = a.ux * b.uz - a.uz * b.ux;
  if (Math.abs(det) < 1e-8) return null;
  const t = ((b.x - a.x) * b.uz - (b.z - a.z) * b.ux) / det;
  return { x: a.x + a.ux * t, z: a.z + a.uz * t };
}
export function resolveRoomVertex(
  plan: FloorPlanGeometry,
  p: RoomVertex,
): XZ | null {
  if (!p.anchors?.length) return { x: p.x, z: p.z };
  const walls = p.anchors.map((a) => plan.walls.find((w) => w.id === a.wallId));
  if (walls.some((w) => !w)) return null;
  const first = line(plan, walls[0]!, p.anchors[0]!.side);
  if (p.anchors.length === 1)
    return {
      x: first.x + first.ux * first.length * p.anchors[0]!.t,
      z: first.z + first.uz * first.length * p.anchors[0]!.t,
    };
  const a = walls[0]!, b = walls[1]!;
  const second = line(plan, b, p.anchors[1]!.side);
  const q = crossing(first, second);
  if (!q) return null;
  const shared = [a.startPointId, a.endPointId].some(
    (id) => id === b.startPointId || id === b.endPointId,
  );
  const margin = Math.max(a.thickness ?? plan.defaults.thickness, b.thickness ?? plan.defaults.thickness) / 2;
  return shared || (onFaceExtent(first, q, margin) && onFaceExtent(second, q, margin)) ? q : null;
}
function onFaceExtent(face: ReturnType<typeof line>, point: XZ, margin: number) {
  const t = (point.x - face.x) * face.ux + (point.z - face.z) * face.uz;
  return t >= -margin - 1e-8 && t <= face.length + margin + 1e-8;
}
function faceDistance(face: ReturnType<typeof line>, point: XZ) {
  const t = Math.max(0, Math.min(face.length, (point.x - face.x) * face.ux + (point.z - face.z) * face.uz));
  return Math.hypot(point.x - face.x - face.ux * t, point.z - face.z - face.uz * t);
}
/** Snap to physical wall faces, preferring the intersection of adjacent faces near a corner. */
export function snapRoomVertex(
  plan: FloorPlanGeometry,
  p: XZ,
  tolerance: number,
  excludeRoomId?: string,
): RoomVertex {
  const points = new Map(plan.points.map((p) => [p.id, p]));
  const faces = plan.walls.flatMap((w) =>
    (["sideA", "sideB"] as const).map((side) => ({
      w,
      side,
      l: line(plan, w, side, points),
    })),
  );
  // Only faces near the pointer participate: separate wall IDs and T junctions
  // can meet physically without sharing a graph vertex.
  const margin = Math.max(plan.defaults.thickness, ...plan.walls.map(w => w.thickness ?? plan.defaults.thickness)) / 2;
  const nearbyFaces = faces.filter(f => faceDistance(f.l, p) <= tolerance + margin);
  let best: RoomVertex = { x: p.x, z: p.z }, distance = tolerance;
  for (let i = 0; i < nearbyFaces.length; i++)
    for (let j = i + 1; j < nearbyFaces.length; j++) {
        const a = nearbyFaces[i]!, b = nearbyFaces[j]!;
        if (a.w.id === b.w.id) continue;
        const q = crossing(a.l, b.l);
        if (!q) continue;
        const shared = [a.w.startPointId, a.w.endPointId].some(id => id === b.w.startPointId || id === b.w.endPointId);
        const extent = Math.max(a.w.thickness ?? plan.defaults.thickness, b.w.thickness ?? plan.defaults.thickness) / 2;
        if (!shared && (!onFaceExtent(a.l, q, extent) || !onFaceExtent(b.l, q, extent))) continue;
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        if (d > distance) continue;
        const anchors = [a, b].map((f) => ({
          wallId: f.w.id,
          side: f.side,
          t: Math.max(
            0,
            Math.min(
              1,
              ((q.x - f.l.x) * f.l.ux + (q.z - f.l.z) * f.l.uz) / f.l.length,
            ),
          ),
        }));
        best = { ...q, anchors };
        distance = d;
      }
  if (best.anchors?.length === 2) return best;
  let nearby: RoomVertex | undefined;
  for (const room of plan.rooms ?? [])
    if (!room.review && room.id !== excludeRoomId)
      for (const vertex of room.outline) {
        const d = Math.hypot(vertex.x - p.x, vertex.z - p.z);
        if (d < distance) {
          nearby = vertex;
          distance = d;
        }
      }
  if (nearby)
    return {
      ...nearby,
      ...(nearby.anchors
        ? { anchors: nearby.anchors.map((a) => ({ ...a })) }
        : {}),
    };
  for (const room of plan.rooms ?? [])
    if (!room.review && room.id !== excludeRoomId)
      for (let i = 0; i < room.outline.length; i++) {
        const a = room.outline[i]!,
          b = room.outline[(i + 1) % room.outline.length]!,
          dx = b.x - a.x,
          dz = b.z - a.z,
          t = Math.max(
            0,
            Math.min(
              1,
              ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz),
            ),
          ),
          q = { x: a.x + dx * t, z: a.z + dz * t },
          d = Math.hypot(q.x - p.x, q.z - p.z);
        if (d < distance) {
          best = q;
          distance = d;
        }
      }

  for (const f of faces) {
    const t = Math.max(
        0,
        Math.min(
          1,
          ((p.x - f.l.x) * f.l.ux + (p.z - f.l.z) * f.l.uz) / f.l.length,
        ),
      ),
      q = {
        x: f.l.x + f.l.ux * f.l.length * t,
        z: f.l.z + f.l.uz * f.l.length * t,
      },
      d = Math.hypot(q.x - p.x, q.z - p.z);
    if (d < distance) {
      best = { ...q, anchors: [{ wallId: f.w.id, side: f.side, t }] };
      distance = d;
    }
  }
  return best;
}
function structural(plan: FloorPlanGeometry): FloorPlanGeometry {
  const { rooms: _rooms, ...core } = plan;
  void _rooms;
  return core;
}
function footprint(box: {
  size: readonly [number, number, number];
  position: readonly [number, number, number];
  rotationY: number;
}): XZ[] {
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([x, z]) => ({
    x:
      box.position[0] +
      ((x! * box.size[0]) / 2) * Math.cos(box.rotationY) +
      ((z! * box.size[2]) / 2) * Math.sin(box.rotationY),
    z:
      box.position[2] -
      ((x! * box.size[0]) / 2) * Math.sin(box.rotationY) +
      ((z! * box.size[2]) / 2) * Math.cos(box.rotationY),
  }));
}
export function roomValidation(plan: FloorPlanGeometry) {
  const core = structural(plan),
    floor = generateFloorOutline(core),
    floorTriangles = floor ? polygonTriangles(floor) : [];
  const solids = [
    ...generateWallSegments(core)
      .filter((b) => b.position[1] - b.size[1] / 2 < 1e-7)
      .map(footprint),
    ...generateWindowParts(core).glass.map(footprint),
    ...generateWallJunctions(core).map((j) => j.outline),
  ].map((outline) => {
    // Generated footprints and junction hulls are convex. Nearly straight wall
    // joints can form slivers that fail the user-outline simplicity tolerance.
    // Fan triangulation preserves their area without treating them as user input.
    const triangles: XZ[][] = [];
    for (let i = 1; i + 1 < outline.length; i++) {
      const triangle = [outline[0]!, outline[i]!, outline[i + 1]!];
      if (polygonArea(triangle) > 0) triangles.push(triangle);
    }
    return triangles;
  });
  return (room: PlanRoom, others: readonly PlanRoom[] = []) => {
    if (!validOutline(room.outline))
      return "Контур должен содержать 3–128 разных точек без пересечений";
    const triangles = polygonTriangles(room.outline),
      area = polygonArea(room.outline);
    if (!floor || area - intersectionArea(triangles, floorTriangles) > areaEps)
      return "Комната выходит за границы общего пола";
    if (solids.some((s) => intersectionArea(triangles, s) > areaEps))
      return "Контур комнаты захватывает стену или остекление. Обведите внутренние границы";
    if (
      others.some(
        (other) =>
          other.id !== room.id &&
          !other.review &&
          intersectionArea(triangles, polygonTriangles(other.outline)) >
            areaEps,
      )
    )
      return "Комнаты пересекаются";
    for (const p of room.outline) {
      const q = resolveRoomVertex(core, p);
      if (!q || Math.hypot(q.x - p.x, q.z - p.z) > 1e-5)
        return "Связь со стеной изменилась. Проверьте границы";
    }
    return null;
  };
}
/** Wall edits follow anchors atomically; invalid reconstructions retain the last outline as a review draft. */
export function reconcileRooms(plan: FloorPlanGeometry): FloorPlanGeometry {
  if (!plan.rooms?.length) return plan;
  const check = roomValidation(plan);
  const candidates = plan.rooms.map((room) => {
    if (room.review) return room;
    const resolved = room.outline.map((p) => {
      const q = resolveRoomVertex(plan, p);
      return q ? { ...p, ...q } : null;
    });
    if (resolved.some((p) => !p)) return { ...room, review: true as const };
    const next = { ...room, outline: resolved as RoomVertex[] };
    return validOutline(next.outline)
      ? next
      : { ...room, review: true as const };
  });
  return {
    ...plan,
    rooms: candidates.map((room, i) =>
      room.review || check(room, candidates)
        ? { ...plan.rooms![i]!, review: true as const }
        : room,
    ),
  };
}
function obj(
  v: unknown,
  path: string,
  fields: readonly string[],
): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw new GeometryValidationError(path, "ожидается объект");
  for (const k of Object.keys(v))
    if (!fields.includes(k))
      throw new GeometryValidationError(`${path}.${k}`, "неизвестное поле");
  return v as Record<string, unknown>;
}
function ident(v: unknown, path: string) {
  if (typeof v !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(v))
    throw new GeometryValidationError(path, "неверный идентификатор");
  return v;
}
export function parseRooms(
  input: unknown,
  plan: FloorPlanGeometry,
  parseMaterial: (value: unknown, path: string) => SurfaceMaterial,
): readonly PlanRoom[] {
  if (!Array.isArray(input) || input.length > 64)
    throw new GeometryValidationError(
      "$.rooms",
      "ожидается массив до 64 комнат",
    );
  const ids = new Set<string>();
  const rooms = input.map((value, i): PlanRoom => {
    const path = `$.rooms[${i}]`,
      r = obj(value, path, [
        "id",
        "name",
        "type",
        "outline",
        "material",
        "review",
        "referenceArea",
      ]),
      id = ident(r.id, `${path}.id`);
    if (ids.has(id))
      throw new GeometryValidationError(
        `${path}.id`,
        "повторяющийся идентификатор",
      );
    ids.add(id);
    if (
      typeof r.name !== "string" ||
      !r.name.trim() ||
      r.name.trim().length > 80 ||
      /[\u0000-\u001f\u007f]/.test(r.name)
    )
      throw new GeometryValidationError(
        `${path}.name`,
        "название от 1 до 80 символов",
      );
    if (!ROOM_TYPES.some((t) => t.id === r.type))
      throw new GeometryValidationError(
        `${path}.type`,
        "неизвестный тип комнаты",
      );
    if (
      r.referenceArea !== undefined &&
      (typeof r.referenceArea !== "number" ||
        !Number.isFinite(r.referenceArea) ||
        r.referenceArea <= 0 ||
        r.referenceArea > 400000000)
    )
      throw new GeometryValidationError(
        `${path}.referenceArea`,
        "положительная площадь до 400 000 000 м²",
      );
    if (r.review !== undefined && r.review !== true)
      throw new GeometryValidationError(`${path}.review`, "ожидается true");
    if (
      !Array.isArray(r.outline) ||
      r.outline.length < 3 ||
      r.outline.length > 128
    )
      throw new GeometryValidationError(`${path}.outline`, "от 3 до 128 точек");
    const outline = r.outline.map((value, j): RoomVertex => {
      const pth = `${path}.outline[${j}]`,
        p = obj(value, pth, ["x", "z", "anchors"]);
      if (
        typeof p.x !== "number" ||
        typeof p.z !== "number" ||
        !Number.isFinite(p.x) ||
        !Number.isFinite(p.z) ||
        Math.abs(p.x) > 10000 ||
        Math.abs(p.z) > 10000
      )
        throw new GeometryValidationError(pth, "конечные координаты до 10 км");
      let anchors: RoomAnchor[] | undefined;
      if (p.anchors !== undefined) {
        if (
          !Array.isArray(p.anchors) ||
          p.anchors.length < 1 ||
          p.anchors.length > 2
        )
          throw new GeometryValidationError(
            `${pth}.anchors`,
            "одна или две связи со стенами",
          );
        anchors = p.anchors.map((v, k) => {
          const ap = `${pth}.anchors[${k}]`,
            a = obj(v, ap, ["wallId", "side", "t"]);
          if (a.side !== "sideA" && a.side !== "sideB")
            throw new GeometryValidationError(
              `${ap}.side`,
              "ожидается sideA или sideB",
            );
          if (
            typeof a.t !== "number" ||
            !Number.isFinite(a.t) ||
            a.t < 0 ||
            a.t > 1
          )
            throw new GeometryValidationError(`${ap}.t`, "положение от 0 до 1");
          return {
            wallId: ident(a.wallId, `${ap}.wallId`),
            side: a.side,
            t: a.t,
          };
        });
        if (anchors.length === 2 && anchors[0]!.wallId === anchors[1]!.wallId)
          throw new GeometryValidationError(
            `${pth}.anchors`,
            "нужны две разные стены",
          );
      }
      return { x: p.x, z: p.z, ...(anchors ? { anchors } : {}) };
    });
    if (!validOutline(outline))
      throw new GeometryValidationError(
        `${path}.outline`,
        "контур пересекается или вырожден",
      );
    return {
      id,
      name: r.name.trim(),
      type: r.type as RoomType,
      outline,
      ...(r.material === undefined
        ? {}
        : { material: parseMaterial(r.material, `${path}.material`) }),
      ...(r.review ? { review: true as const } : {}),
      ...(r.referenceArea === undefined
        ? {}
        : { referenceArea: r.referenceArea as number }),
    };
  });
  if (rooms.length) {
    const check = roomValidation(plan);
    for (let i = 0; i < rooms.length; i++) {
      const room = rooms[i]!;
      if (!room.review) {
        const error = check(room, rooms);
        if (error) throw new GeometryValidationError(`$.rooms[${i}]`, error);
      }
    }
  }
  return rooms;
}
/** A guaranteed interior label point, including concave rooms. */
export function roomLabelPoint(outline: readonly XZ[]): XZ {
  const o = outline[0]!;
  let sum = 0,
    x = 0,
    z = 0;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]!,
      b = outline[(i + 1) % outline.length]!,
      cross = (a.x - o.x) * (b.z - o.z) - (b.x - o.x) * (a.z - o.z);
    sum += cross;
    x += (a.x + b.x - 2 * o.x) * cross;
    z += (a.z + b.z - 2 * o.z) * cross;
  }
  const center = { x: o.x + x / (3 * sum), z: o.z + z / (3 * sum) };
  if (pointInOutline(center, outline)) return center;
  const triangles = polygonTriangles(outline),
    t = triangles.reduce((a, b) => (polygonArea(a) > polygonArea(b) ? a : b));
  return {
    x: (t[0]!.x + t[1]!.x + t[2]!.x) / 3,
    z: (t[0]!.z + t[1]!.z + t[2]!.z) / 3,
  };
}
