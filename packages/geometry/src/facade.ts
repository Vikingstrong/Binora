import {
  apartmentToFloor,
  outlineCenter,
  onFloorFacade,
  validateFloorLayout,
  type FloorLayout,
  type FloorPlacement,
  type LayoutPlan,
} from "./floor-layout.ts";
import type { XZ } from "./polygon.ts";
type Edge = { a: XZ; b: XZ };
export type FacadeWindow = LayoutPlan["windows"][number];
/** Translation only. Candidates must fit the floor and avoid other occupied regions. */
export function snapApartmentToFacade(
  layout: FloorLayout,
  plans: readonly LayoutPlan[],
  placement: FloorPlacement,
  tolerance = 0.3,
) {
  const plan = plans.find(
    (p) => p.id === placement.planId && p.revision === placement.revision,
  );
  if (!plan || !Number.isFinite(tolerance) || tolerance <= 0)
    return { placement, edges: [] as Edge[] };
  const edges: Edge[] = [],
    center = outlineCenter(plan.outline);
  let next = placement;
  const candidates = (p: FloorPlacement) => {
    const poly = plan.outline.map((v) => apartmentToFloor(v, p, center));
    return layout.outline
      .flatMap((a, i) => {
        const b = layout.outline[(i + 1) % layout.outline.length]!,
          dx = b.x - a.x,
          dz = b.z - a.z,
          len = Math.hypot(dx, dz);
        if (!len) return [];
        const nx = -dz / len,
          nz = dx / len;
        return poly.flatMap((c, j) => {
          const d = poly[(j + 1) % poly.length]!,
            cx = d.x - c.x,
            cz = d.z - c.z,
            cl = Math.hypot(cx, cz);
          if (!cl || Math.abs((cx * dx + cz * dz) / (cl * len)) < 0.9999)
            return [];
          const t = (v: XZ) => ((v.x - a.x) * dx + (v.z - a.z) * dz) / len;
          if (
            Math.min(len, Math.max(t(c), t(d))) -
              Math.max(0, Math.min(t(c), t(d))) <
            0.2
          )
            return [];
          const distance = (c.x - a.x) * nx + (c.z - a.z) * nz;
          if (Math.abs(distance) > tolerance) return [];
          return [
            {
              a,
              b,
              nx,
              nz,
              distance,
              placement: {
                ...p,
                x: p.x - distance * nx,
                z: p.z - distance * nz,
              },
            },
          ];
        });
      })
      .sort((a, b) => Math.abs(a.distance) - Math.abs(b.distance));
  };
  let normal: XZ | undefined;
  for (let pass = 0; pass < 2; pass++) {
    const match = candidates(next).find((c) => {
      if (normal && Math.abs(normal.x * c.nx + normal.z * c.nz) > 0.1)
        return false;
      try {
        validateFloorLayout(
          {
            ...layout,
            apartments: layout.apartments.map((a) =>
              a.apartmentId === placement.apartmentId ? c.placement : a,
            ),
          },
          plans,
        );
        return true;
      } catch {
        return false;
      }
    });
    if (!match) break;
    next = match.placement;
    edges.push({ a: match.a, b: match.b });
    normal = { x: match.nx, z: match.nz };
  }
  if (!edges.length) {
    for (const first of candidates(placement).slice(0, 8)) {
      const second = candidates(first.placement).find((c) => {
        if (Math.abs(first.nx * c.nx + first.nz * c.nz) > 0.1) return false;
        try {
          validateFloorLayout(
            {
              ...layout,
              apartments: layout.apartments.map((a) =>
                a.apartmentId === placement.apartmentId ? c.placement : a,
              ),
            },
            plans,
          );
          return true;
        } catch {
          return false;
        }
      });
      if (second)
        return {
          placement: second.placement,
          edges: [
            { a: first.a, b: first.b },
            { a: second.a, b: second.b },
          ],
        };
    }
  }
  return { placement: next, edges };
}
/** Project windows onto the facade; apartment walls override template openings. */
export function collectFacadeWindows(
  layout: FloorLayout,
  plans: readonly LayoutPlan[],
): FacadeWindow[] {
  const covered: Edge[] = [],
    own: FacadeWindow[] = [];
  for (const p of layout.apartments) {
    const plan = plans.find(
      (q) => q.id === p.planId && q.revision === p.revision,
    );
    if (!plan) continue;
    const center = outlineCenter(plan.outline),
      poly = plan.outline.map((v) => apartmentToFloor(v, p, center));
    const attached = poly
      .map((a, i) => ({ a, b: poly[(i + 1) % poly.length]! }))
      .filter((e) => onFloorFacade(e.a, e.b, layout.outline, 0.05));
    covered.push(...attached);
    for (const w of plan.windows) {
      const a = apartmentToFloor(w.a, p, center),
        b = apartmentToFloor(w.b, p, center);
      if (attached.some((e) => onFloorFacade(a, b, [e.a, e.b])))
        own.push({ ...w, a, b });
    }
  }
  const selected = [
    ...own,
    ...(layout.facadeWindows ?? []).filter(
      (w) => !covered.some((e) => onFloorFacade(w.a, w.b, [e.a, e.b])),
    ),
  ];
  const result: FacadeWindow[] = [],
    seen = new Set<string>();
  for (const w of selected)
    for (let i = 0; i < layout.outline.length; i++) {
      const a = layout.outline[i]!,
        b = layout.outline[(i + 1) % layout.outline.length]!;
      if (!onFloorFacade(w.a, w.b, [a, b])) continue;
      const dx = b.x - a.x,
        dz = b.z - a.z,
        len = Math.hypot(dx, dz),
        at = (p: XZ) => ((p.x - a.x) * dx + (p.z - a.z) * dz) / (len * len);
      const lo = Math.max(0, Math.min(at(w.a), at(w.b))),
        hi = Math.min(1, Math.max(at(w.a), at(w.b)));
      if (hi - lo < 1e-6) continue;
      const projected = {
        ...w,
        a: { x: a.x + dx * lo, z: a.z + dz * lo },
        b: { x: a.x + dx * hi, z: a.z + dz * hi },
      };
      const key = [
        projected.a.x,
        projected.a.z,
        projected.b.x,
        projected.b.z,
        w.sill,
        w.height,
      ]
        .map((n) => n.toFixed(4))
        .join(":");
      if (!seen.has(key)) {
        seen.add(key);
        result.push(projected);
      }
    }
  return result;
}
/** Wall rectangles remaining after unioning all window holes on an edge. */
export function facadeWallPieces(
  a: XZ,
  b: XZ,
  height: number,
  windows: readonly FacadeWindow[],
) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    len = Math.hypot(dx, dz);
  if (!len || height <= 0) return [];
  const cuts = windows
    .filter((w) => onFloorFacade(w.a, w.b, [a, b], 0.01))
    .map((w) => {
      const at = (p: XZ) => ((p.x - a.x) * dx + (p.z - a.z) * dz) / len;
      return {
        lo: Math.max(0, Math.min(at(w.a), at(w.b))),
        hi: Math.min(len, Math.max(at(w.a), at(w.b))),
        bottom: Math.max(0, w.sill),
        top: Math.min(height, w.sill + w.height),
      };
    })
    .filter((w) => w.hi > w.lo && w.top > w.bottom);
  const xs = [...new Set([0, len, ...cuts.flatMap((c) => [c.lo, c.hi])])].sort(
      (a, b) => a - b,
    ),
    result: { a: XZ; b: XZ; bottom: number; top: number }[] = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const lo = xs[i]!,
      hi = xs[i + 1]!,
      mid = (lo + hi) / 2;
    const holes = cuts
      .filter((c) => mid > c.lo && mid < c.hi)
      .sort((a, b) => a.bottom - b.bottom);
    let bottom = 0;
    const add = (top: number) => {
      if (top - bottom > 1e-6)
        result.push({
          a: { x: a.x + (dx * lo) / len, z: a.z + (dz * lo) / len },
          b: { x: a.x + (dx * hi) / len, z: a.z + (dz * hi) / len },
          bottom,
          top,
        });
    };
    for (const hole of holes) {
      add(hole.bottom);
      bottom = Math.max(bottom, hole.top);
    }
    add(height);
  }
  return result;
}
