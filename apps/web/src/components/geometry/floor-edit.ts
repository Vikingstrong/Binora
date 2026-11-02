import { pointInOutline } from "@binora/geometry";
export type FloorPoint = { x: number; z: number };
const cross = (a: FloorPoint, b: FloorPoint) => a.x * b.z - a.z * b.x;
const winding = (p: readonly FloorPoint[]) =>
  Math.sign(p.reduce((sum, a, i) => sum + cross(a, p[(i + 1) % p.length]!), 0));
/** Replace part of an edge with a rectangular inward notch. Validation of the resulting polygon is shared. */
export function notchFloor(
  points: readonly FloorPoint[],
  edge: number,
  from: number,
  to: number,
  depth: number,
): FloorPoint[] {
  const a = points[edge],
    b = points[(edge + 1) % points.length];
  if (!a || !b) throw Error("Выберите ребро пола");
  const length = Math.hypot(b.x - a.x, b.z - a.z),
    start = Math.min(from, to),
    end = Math.max(from, to);
  if (
    ![start, end, depth].every(Number.isFinite) ||
    start < 0 ||
    end > length ||
    end - start < 1e-5 ||
    depth <= 0
  )
    throw Error("Задайте ширину выреза вдоль ребра и глубину внутрь пола");
  const ux = (b.x - a.x) / length,
    uz = (b.z - a.z) / length,
    sign = winding(points),
    nx = -uz * sign,
    nz = ux * sign;
  const p = { x: a.x + ux * start, z: a.z + uz * start },
    q = { x: a.x + ux * end, z: a.z + uz * end };
  if(![p,q,{x:p.x+nx*depth,z:p.z+nz*depth},{x:q.x+nx*depth,z:q.z+nz*depth}].every(v=>pointInOutline(v,points)))throw Error("Вырез выходит за границы пола. Уменьшите глубину.");
  const result = points.flatMap((v, i) => {
    if (i === edge)
      return [
        ...(start < 1e-6 ? [] : [{ ...v }, p]),
        { x: p.x + nx * depth, z: p.z + nz * depth },
        { x: q.x + nx * depth, z: q.z + nz * depth },
        ...(length - end < 1e-6 ? [] : [q]),
      ];
    if (i === (edge + 1) % points.length && length - end < 1e-6) return [];
    return [{ ...v }];
  });
  return result.filter(
    (p, i) =>
      Math.hypot(
        p.x - result[(i + result.length - 1) % result.length]!.x,
        p.z - result[(i + result.length - 1) % result.length]!.z,
      ) > 1e-6,
  );
}
export function cutFloorCorner(
  points: readonly FloorPoint[],
  index: number,
  width: number,
  depth: number,
): FloorPoint[] {
  const b = points[index],
    a = points[(index + points.length - 1) % points.length],
    c = points[(index + 1) % points.length];
  if (!a || !b || !c) throw Error("Выберите вершину пола");
  const l1 = Math.hypot(a.x - b.x, a.z - b.z),
    l2 = Math.hypot(c.x - b.x, c.z - b.z),
    u = { x: (a.x - b.x) / l1, z: (a.z - b.z) / l1 },
    v = { x: (c.x - b.x) / l2, z: (c.z - b.z) / l2 };
  if (
    ![width, depth].every(Number.isFinite) ||
    width <= 0 ||
    depth <= 0 ||
    width >= l1 ||
    depth >= l2
  )
    throw Error("Размеры выреза должны быть меньше соседних рёбер");
  if (
    Math.abs(u.x * v.x + u.z * v.z) > 0.01 ||
    cross({ x: b.x - a.x, z: b.z - a.z }, { x: c.x - b.x, z: c.z - b.z }) *
      winding(points) <=
      0
  )
    throw Error(
      "Вырез угла доступен для внешней прямоугольной вершины; используйте вырез на ребре для другой формы",
    );
  const p = { x: b.x + u.x * width, z: b.z + u.z * width },
    q = { x: b.x + v.x * depth, z: b.z + v.z * depth };
  return points.flatMap((p0, i) =>
    i === index
      ? [p, { x: p.x + q.x - b.x, z: p.z + q.z - b.z }, q]
      : [{ ...p0 }],
  );
}
export function floorProjection(
  points: readonly FloorPoint[],
  edge: number,
  p: FloorPoint,
) {
  const a = points[edge]!,
    b = points[(edge + 1) % points.length]!,
    length = Math.hypot(b.x - a.x, b.z - a.z),
    ux = (b.x - a.x) / length,
    uz = (b.z - a.z) / length;
  return {
    along: Math.max(0, Math.min(length, (p.x - a.x) * ux + (p.z - a.z) * uz)),
    depth: ((p.x - a.x) * -uz + (p.z - a.z) * ux) * winding(points),
  };
}
