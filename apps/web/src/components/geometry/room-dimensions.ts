import {
  pointInOutline,
  roomLabelPoint,
  type FloorPlanGeometry,
  type PlanRoom,
} from "@binora/geometry";
type Point = { x: number; z: number };
export type RoomDimension = { start: Point; end: Point; length: number };
const cross = (a: Point, b: Point) => a.x * b.z - a.z * b.x;
const sub = (a: Point, b: Point) => ({ x: a.x - b.x, z: a.z - b.z });

/** Finite physical wall faces. Door gaps cannot be measurement endpoints. */
function wallFaces(plan: FloorPlanGeometry) {
  return plan.walls.flatMap((w) => {
    const a = plan.points.find((p) => p.id === w.startPointId)!;
    const b = plan.points.find((p) => p.id === w.endPointId)!;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
    const half = (w.thickness ?? plan.defaults.thickness) / 2;
    return [-1, 1].map((side) => ({
      a: { x: a.x - u.z * half * side, z: a.z + u.x * half * side },
      b: { x: b.x - u.z * half * side, z: b.z + u.x * half * side },
      u,
      gaps: w.doors ?? [],
      length,
    }));
  });
}
function rayHit(p: Point, d: Point, a: Point, b: Point) {
  const edge = sub(b, a),
    det = cross(d, edge);
  if (Math.abs(det) < 1e-9) return null;
  const q = sub(a, p),
    t = cross(q, edge) / det,
    along = cross(q, d) / det;
  return t > 1e-7 && along >= -1e-8 && along <= 1 + 1e-8 ? { t, along } : null;
}
/** Clip a cross-section to the room; both ends must coincide with real wall faces. */
export function roomDimensions(
  plan: FloorPlanGeometry,
  room: PlanRoom,
  at?: Point,
): RoomDimension[] {
  if (room.review) return [];
  const p = at ?? roomLabelPoint(room.outline);
  if (!pointInOutline(p, room.outline)) return [];
  const faces = wallFaces(plan);
  const directions: Point[] = [];
  // A manual cross-section uses the normal to the wall closest to the clicked position.
  const adjacent = faces.filter((f) =>
    room.outline.some((a, i) => {
      const b = room.outline[(i + 1) % room.outline.length]!;
      return distance(a, f.a, f.b) < 1e-5 && distance(b, f.a, f.b) < 1e-5;
    }),
  );
  const ordered = at
    ? [...adjacent].sort(
        (a, b) => distance(p, a.a, a.b) - distance(p, b.a, b.b),
      )
    : adjacent;
  for (const f of ordered) {
    const d = { x: -f.u.z, z: f.u.x };
    if (!directions.some((other) => Math.abs(cross(d, other)) < 1e-6))
      directions.push(d);
    if (directions.length >= (at ? 1 : 2)) break;
  }
  return directions.flatMap((d) => {
    const ends = [d, { x: -d.x, z: -d.z }].map((dir) => {
      const boundary = room.outline
        .map((a, i) =>
          rayHit(p, dir, a, room.outline[(i + 1) % room.outline.length]!),
        )
        .filter((h) => h !== null)
        .sort((a, b) => a.t - b.t)[0];
      if (!boundary) return null;
      const hit = faces
        .map((f) => ({ f, hit: rayHit(p, dir, f.a, f.b) }))
        .filter(
          ({ f, hit }) =>
            hit &&
            !f.gaps.some(
              (g) =>
                hit.along * f.length > g.offset + 1e-7 &&
                hit.along * f.length < g.offset + g.width - 1e-7,
            ),
        )
        .sort((a, b) => a.hit!.t - b.hit!.t)[0];
      if (!hit?.hit || Math.abs(hit.hit.t - boundary.t) > 1e-5) return null;
      return { x: p.x + dir.x * boundary.t, z: p.z + dir.z * boundary.t };
    });
    const start = ends[0],
      end = ends[1];
    return start && end
      ? [{ start, end, length: Math.hypot(end.x - start.x, end.z - start.z) }]
      : [];
  });
}
function distance(p: Point, a: Point, b: Point) {
  const e = sub(b, a),
    q = sub(p, a),
    t = Math.max(
      0,
      Math.min(1, (q.x * e.x + q.z * e.z) / (e.x * e.x + e.z * e.z)),
    );
  return Math.hypot(q.x - e.x * t, q.z - e.z * t);
}
