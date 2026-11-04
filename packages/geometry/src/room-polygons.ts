import { validOutline, type XZ } from "./polygon.ts";
const eps = 1e-9;
const cross = (a: XZ, b: XZ, c: XZ) =>
  (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
export function polygonArea(p: readonly XZ[]) {
  const o = p[0];
  if (!o) return 0;
  return (
    Math.abs(
      p.reduce((s, a, i) => s + cross(o, a, p[(i + 1) % p.length]!), 0),
    ) / 2
  );
}
/** Ear clipping for a validated simple polygon, independent of winding. */
export function polygonTriangles(input: readonly XZ[]): XZ[][] {
  if (!validOutline(input)) throw Error("Недопустимый контур");
  const o = input[0]!,
    sign = Math.sign(
      input.reduce(
        (s, a, i) => s + cross(o, a, input[(i + 1) % input.length]!),
        0,
      ),
    );
  const p = sign > 0 ? [...input] : [...input].reverse();
  let cleaned = true;
  while (cleaned && p.length > 3) {
    cleaned = false;
    for (let i = 0; i < p.length; i++)
      if (
        Math.abs(
          cross(
            p[(i + p.length - 1) % p.length]!,
            p[i]!,
            p[(i + 1) % p.length]!,
          ),
        ) < eps
      ) {
        p.splice(i, 1);
        cleaned = true;
        break;
      }
  }
  const triangles: XZ[][] = [];
  while (p.length > 3) {
    let found = false;
    for (let i = 0; i < p.length; i++) {
      const a = p[(i + p.length - 1) % p.length]!,
        b = p[i]!,
        c = p[(i + 1) % p.length]!;
      if (cross(a, b, c) <= eps) continue;
      if (
        p.some(
          (v) =>
            v !== a &&
            v !== b &&
            v !== c &&
            cross(a, b, v) >= -eps &&
            cross(b, c, v) >= -eps &&
            cross(c, a, v) >= -eps,
        )
      )
        continue;
      triangles.push([a, b, c]);
      p.splice(i, 1);
      found = true;
      break;
    }
    if (!found) throw Error("Не удалось разбить контур на треугольники");
  }
  triangles.push(p);
  return triangles;
}
export function triangleIntersectionArea(
  subject: readonly XZ[],
  clip: readonly XZ[],
) {
  let result = [...subject];
  for (let i = 0; i < clip.length && result.length; i++) {
    const a = clip[i]!,
      b = clip[(i + 1) % clip.length]!,
      out: XZ[] = [];
    for (let j = 0; j < result.length; j++) {
      const p = result[j]!,
        q = result[(j + 1) % result.length]!,
        dp = cross(a, b, p),
        dq = cross(a, b, q);
      if (dp >= -eps) out.push(p);
      if ((dp > eps && dq < -eps) || (dp < -eps && dq > eps)) {
        const t = dp / (dp - dq);
        out.push({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t });
      }
    }
    result = out;
  }
  return polygonArea(result);
}
export function intersectionArea(
  a: readonly (readonly XZ[])[],
  b: readonly (readonly XZ[])[],
) {
  let area = 0;
  for (const x of a)
    for (const y of b) {
      if (
        Math.max(...x.map((p) => p.x)) < Math.min(...y.map((p) => p.x)) - eps ||
        Math.max(...y.map((p) => p.x)) < Math.min(...x.map((p) => p.x)) - eps ||
        Math.max(...x.map((p) => p.z)) < Math.min(...y.map((p) => p.z)) - eps ||
        Math.max(...y.map((p) => p.z)) < Math.min(...x.map((p) => p.z)) - eps
      )
        continue;
      area += triangleIntersectionArea(x, y);
    }
  return area;
}
