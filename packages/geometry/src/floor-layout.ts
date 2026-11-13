import { validOutline, pointInOutline, type XZ } from "./polygon.ts";
export type FloorPlacement = {
  apartmentId: string;
  planId: string;
  revision: number;
  x: number;
  z: number;
  yaw: number;
};
export type FloorSpace = {
  id: string;
  kind: "corridor" | "stairs" | "lift" | "terrace";
  outline: XZ[];
};
export type FloorLayout = {
  version: 1;
  facadeWindows?: LayoutPlan["windows"];
  outline: XZ[];
  spaces: FloorSpace[];
  apartments: FloorPlacement[];
  underlay: { x: number; z: number; width: number; opacity: number };
};
export type LayoutPlan = {
  id: string;
  revision: number;
  outline: XZ[];
  windows: { a: XZ; b: XZ; sill: number; height: number }[];
};
export type BuildingAssembly = {
  floors: { number: number; layout: FloorLayout }[];
  plans: LayoutPlan[];
  selectedApartmentId: string;
};
const record = (v: unknown, keys: string[]): Record<string, unknown> => {
  if (
    !v ||
    typeof v !== "object" ||
    Array.isArray(v) ||
    Object.keys(v).some((k) => !keys.includes(k))
  )
    throw Error("Некорректные поля схемы этажа");
  return v as Record<string, unknown>;
};
const num = (v: unknown, min: number, max: number): number => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max)
    throw Error("Проверьте числовые значения схемы этажа");
  return v;
};
const id = (v: unknown): string => {
  if (typeof v !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(v))
    throw Error("Некорректный идентификатор");
  return v;
};
export function layoutPolygon(v: unknown): XZ[] {
  if (!Array.isArray(v) || v.length > 128)
    throw Error("Контур: от 3 до 128 точек");
  const p = v.map((v) => {
    const p = record(v, ["x", "z"]);
    return { x: num(p.x, -200, 200), z: num(p.z, -200, 200) };
  });
  if (!validOutline(p))
    throw Error("Контур должен быть замкнутым без самопересечений");
  return p;
}
export function emptyFloorLayout(): FloorLayout {
  return {
    version: 1,
    outline: [],
    spaces: [],
    apartments: [],
    underlay: { x: -20, z: -20, width: 40, opacity: 0.5 },
  };
}
export function parseFloorLayout(v: unknown): FloorLayout {
  const r = record(v, [
    "version",
    "facadeWindows",
    "outline",
    "spaces",
    "apartments",
    "underlay",
  ]);
  if (
    r.version !== 1 ||
    !Array.isArray(r.spaces) ||
    r.spaces.length > 64 ||
    !Array.isArray(r.apartments) ||
    r.apartments.length > 64
  )
    throw Error("Схема v1: до 64 квартир и общих областей");
  let facadeWindows: LayoutPlan["windows"] | undefined;
  if (r.facadeWindows !== undefined) {
    if (!Array.isArray(r.facadeWindows) || r.facadeWindows.length > 1024)
      throw Error("Допустимо до 1024 фасадных окон на этаж");
    facadeWindows = r.facadeWindows.map((v) => {
      const w = record(v, ["a", "b", "sill", "height"]);
      const a = record(w.a, ["x", "z"]),
        b = record(w.b, ["x", "z"]);
      return {
        a: { x: num(a.x, -200, 200), z: num(a.z, -200, 200) },
        b: { x: num(b.x, -200, 200), z: num(b.z, -200, 200) },
        sill: num(w.sill, 0, 10),
        height: num(w.height, 0.01, 10),
      };
    });
  }
  const outline = layoutPolygon(r.outline),
    u = record(r.underlay, ["x", "z", "width", "opacity"]);
  const spaces = r.spaces.map((v) => {
    const s = record(v, ["id", "kind", "outline"]);
    if (!["corridor", "stairs", "lift", "terrace"].includes(s.kind as string))
      throw Error("Неизвестное общее пространство");
    return {
      id: id(s.id),
      kind: s.kind as FloorSpace["kind"],
      outline: layoutPolygon(s.outline),
    };
  });
  const apartments = r.apartments.map((v) => {
    const a = record(v, ["apartmentId", "planId", "revision", "x", "z", "yaw"]);
    const revision = num(a.revision, 0, 2147483646);
    if (!Number.isInteger(revision))
      throw Error("Некорректная ревизия планировки");
    return {
      apartmentId: id(a.apartmentId),
      planId: id(a.planId),
      revision,
      x: num(a.x, -200, 200),
      z: num(a.z, -200, 200),
      yaw: num(a.yaw, -180, 180),
    };
  });
  if (
    new Set(spaces.map((s) => s.id)).size !== spaces.length ||
    new Set(apartments.map((a) => a.apartmentId)).size !== apartments.length
  )
    throw Error("Квартира или область повторяется");
  return {
    version: 1,
    ...(facadeWindows ? { facadeWindows } : {}),
    outline,
    spaces,
    apartments,
    underlay: {
      x: num(u.x, -200, 200),
      z: num(u.z, -200, 200),
      width: num(u.width, 0.1, 400),
      opacity: num(u.opacity, 0, 1),
    },
  };
}
export function outlineCenter(outline: readonly XZ[]): XZ {
  return {
    x:
      (Math.min(...outline.map((p) => p.x)) +
        Math.max(...outline.map((p) => p.x))) /
      2,
    z:
      (Math.min(...outline.map((p) => p.z)) +
        Math.max(...outline.map((p) => p.z))) /
      2,
  };
}
export function apartmentToFloor(
  point: XZ,
  placement: FloorPlacement,
  center: XZ,
): XZ {
  const a = (placement.yaw * Math.PI) / 180,
    x = point.x - center.x,
    z = point.z - center.z;
  return {
    x: placement.x + Math.cos(a) * x + Math.sin(a) * z,
    z: placement.z - Math.sin(a) * x + Math.cos(a) * z,
  };
}
export function floorToApartment(
  point: XZ,
  placement: FloorPlacement,
  center: XZ,
): XZ {
  const a = (placement.yaw * Math.PI) / 180,
    x = point.x - placement.x,
    z = point.z - placement.z;
  return {
    x: center.x + Math.cos(a) * x - Math.sin(a) * z,
    z: center.z + Math.sin(a) * x + Math.cos(a) * z,
  };
}
const cross = (a: XZ, b: XZ, c: XZ) =>
  (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
const onEdge = (p: XZ, poly: readonly XZ[]) =>
  poly.some((a, i) => {
    const b = poly[(i + 1) % poly.length]!;
    return (
      Math.abs(cross(a, b, p)) < 1e-6 &&
      p.x >= Math.min(a.x, b.x) - 1e-6 &&
      p.x <= Math.max(a.x, b.x) + 1e-6 &&
      p.z >= Math.min(a.z, b.z) - 1e-6 &&
      p.z <= Math.max(a.z, b.z) + 1e-6
    );
  });
function crossing(a: readonly XZ[], b: readonly XZ[]) {
  return a.some((p, i) =>
    b.some((q, j) => {
      const r = a[(i + 1) % a.length]!,
        s = b[(j + 1) % b.length]!;
      return (
        cross(p, r, q) * cross(p, r, s) < -1e-10 &&
        cross(q, s, p) * cross(q, s, r) < -1e-10
      );
    }),
  );
}
function overlaps(a: readonly XZ[], b: readonly XZ[]): boolean {
  const samples = (p: readonly XZ[]) =>
    p.flatMap((a, i) => {
      const b = p[(i + 1) % p.length]!;
      return [a, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }];
    });
  return (
    crossing(a, b) ||
    samples(a).some((p) => pointInOutline(p, b) && !onEdge(p, b)) ||
    samples(b).some((p) => pointInOutline(p, a) && !onEdge(p, a)) ||
    (a.every((p) => onEdge(p, b)) && b.every((p) => onEdge(p, a)))
  );
}
export function validateFloorLayout(
  layout: FloorLayout,
  plans: readonly LayoutPlan[],
) {
  const regions = [
    ...layout.spaces.map((s) => ({
      name: "Общая область",
      outline: s.outline,
    })),
    ...layout.apartments.map((a) => {
      const p = plans.find(
        (p) => p.id === a.planId && p.revision === a.revision,
      );
      if (!p)
        throw Error(
          "Планировка изменилась или не подготовлена. Обновите привязку квартиры",
        );
      return {
        name: "Квартира",
        outline: p.outline.map((v) =>
          apartmentToFloor(v, a, outlineCenter(p.outline)),
        ),
      };
    }),
  ];
  for (const r of regions) {
    if (
      r.outline.some((p) => !pointInOutline(p, layout.outline)) ||
      crossing(r.outline, layout.outline) ||
      r.outline.some(
        (p, i) =>
          !pointInOutline(
            {
              x: (p.x + r.outline[(i + 1) % r.outline.length]!.x) / 2,
              z: (p.z + r.outline[(i + 1) % r.outline.length]!.z) / 2,
            },
            layout.outline,
          ),
      )
    )
      throw Error(`${r.name} выходит за контур этажа`);
  }
  const exclusive = regions.filter(
    (_, i) => i >= layout.spaces.length || layout.spaces[i]?.kind !== "terrace",
  );
  for (let i = 0; i < exclusive.length; i++)
    for (let j = i + 1; j < exclusive.length; j++)
      if (overlaps(exclusive[i]!.outline, exclusive[j]!.outline))
        throw Error("Квартиры и общие пространства пересекаются");
  return layout;
}

/** True for an apartment edge which coincides with the floor's outside facade. */
export function onFloorFacade(
  a: XZ,
  b: XZ,
  outline: readonly XZ[],
  tolerance = 0.5,
): boolean {
  return outline.some((v, i) => {
    const w = outline[(i + 1) % outline.length]!,
      dx = w.x - v.x,
      dz = w.z - v.z,
      len = Math.hypot(dx, dz);
    if (!len || Math.hypot(b.x - a.x, b.z - a.z) < 1e-6) return false;
    const distance = (p: XZ) =>
      Math.abs(dx * (p.z - v.z) - dz * (p.x - v.x)) / len;
    const t = (p: XZ) => ((p.x - v.x) * dx + (p.z - v.z) * dz) / (len * len);
    return (
      distance(a) <= tolerance &&
      distance(b) <= tolerance &&
      Math.max(t(a), t(b)) > 0 &&
      Math.min(t(a), t(b)) < 1
    );
  });
}
