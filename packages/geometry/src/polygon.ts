export type XZ = { readonly x: number; readonly z: number };
const eps = 1e-8;
const cross = (a: XZ, b: XZ, c: XZ) =>
  (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
export function pointInOutline(p: XZ, points: readonly XZ[]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j]!,
      b = points[i]!;
    if (
      Math.abs(cross(a, b, p)) < eps &&
      p.x >= Math.min(a.x, b.x) - eps &&
      p.x <= Math.max(a.x, b.x) + eps &&
      p.z >= Math.min(a.z, b.z) - eps &&
      p.z <= Math.max(a.z, b.z) + eps
    )
      return true;
    if (
      a.z > p.z !== b.z > p.z &&
      p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x
    )
      inside = !inside;
  }
  return inside;
}
export function validOutline(points: readonly XZ[]): boolean {
  if (
    points.length < 3 ||
    points.length > 256 ||
    points.some(
      (p) =>
        !Number.isFinite(p.x) ||
        !Number.isFinite(p.z) ||
        Math.abs(p.x) > 10000 ||
        Math.abs(p.z) > 10000,
    )
  )
    return false;
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!,
      b = points[(i + 1) % points.length]!;
    area += a.x * b.z - b.x * a.z;
    if (
      points.some((p, j) => j !== i && Math.hypot(p.x - a.x, p.z - a.z) < 1e-6)
    )
      return false;
    const prev = points[(i + points.length - 1) % points.length]!;
    if (
      Math.abs(cross(prev, a, b)) < eps &&
      (prev.x - a.x) * (b.x - a.x) + (prev.z - a.z) * (b.z - a.z) > 0
    )
      return false;
    for (let j = i + 1; j < points.length; j++) {
      if (j === i + 1 || (i === 0 && j === points.length - 1)) continue;
      const c = points[j]!,
        d = points[(j + 1) % points.length]!;
      if (
        Math.max(a.x, b.x) + eps < Math.min(c.x, d.x) ||
        Math.max(c.x, d.x) + eps < Math.min(a.x, b.x) ||
        Math.max(a.z, b.z) + eps < Math.min(c.z, d.z) ||
        Math.max(c.z, d.z) + eps < Math.min(a.z, b.z)
      )
        continue;
      if (
        cross(a, b, c) * cross(a, b, d) <= eps &&
        cross(c, d, a) * cross(c, d, b) <= eps
      )
        return false;
    }
  }
  return Math.abs(area) > eps;
}
export function convexHull(input: readonly XZ[]): XZ[] {
  const pts = [...input]
    .sort((a, b) => a.x - b.x || a.z - b.z)
    .filter(
      (p, i, a) =>
        !i || Math.hypot(p.x - a[i - 1]!.x, p.z - a[i - 1]!.z) > 1e-8,
    );
  if (pts.length < 3) return pts;
  const half = (a: XZ[]) => {
    const h: XZ[] = [];
    for (const p of a) {
      while (h.length > 1 && cross(h[h.length - 2]!, h[h.length - 1]!, p) <= 0)
        h.pop();
      h.push(p);
    }
    return h;
  };
  return [...half(pts).slice(0, -1), ...half(pts.reverse()).slice(0, -1)];
}
