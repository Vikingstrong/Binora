import {
  generateFloorOutline,
  generateWallSegments,
  generateWallJunctions,
  generateWindowParts,
  generateDoorModels,
  doorLeafBoxes,
  GeometryValidationError,
  type FloorPlanGeometry,
  type WallBox,
} from "./index.ts";
import {
  polygonArea,
  polygonTriangles,
  intersectionArea,
} from "./room-polygons.ts";
import type { XZ } from "./polygon.ts";
export const FURNITURE_CATALOG = [
  {
    id: "bath",
    name: "Ванна",
    category: "Ванна",
    width: 0.75,
    length: 1.7,
    height: 0.6,
  },
  {
    id: "toilet",
    name: "Унитаз",
    category: "Унитаз",
    width: 0.4,
    length: 0.7,
    height: 0.8,
  },
  {
    id: "bed-single",
    name: "Односпальная кровать",
    category: "Кровать",
    width: 0.9,
    length: 2,
    height: 0.65,
  },
  {
    id: "bed-double",
    name: "Двуспальная кровать",
    category: "Кровать",
    width: 1.6,
    length: 2,
    height: 0.65,
  },
  {
    id: "sofa-two",
    name: "Двухместный диван",
    category: "Диван",
    width: 1.6,
    length: 0.9,
    height: 0.85,
  },
  {
    id: "sofa-three",
    name: "Трёхместный диван",
    category: "Диван",
    width: 2.2,
    length: 0.9,
    height: 0.85,
  },
  {
    id: "wardrobe-single",
    name: "Однодверный шкаф",
    category: "Шкаф",
    width: 0.6,
    length: 0.6,
    height: 2,
  },
  {
    id: "wardrobe-double",
    name: "Двухдверный шкаф",
    category: "Шкаф",
    width: 1.2,
    length: 0.6,
    height: 2,
  },
  {
    id: "rug",
    name: "Ковёр",
    category: "Ковёр",
    width: 1.6,
    length: 2.3,
    height: 0.01,
  },
] as const;
export type FurnitureModel = (typeof FURNITURE_CATALOG)[number]["id"];
export interface PlanFurniture {
  readonly id: string;
  readonly model: FurnitureModel;
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly length: number;
  readonly yaw: number;
  readonly review?: true;
}
export const furnitureDefinition = (model: FurnitureModel) =>
  FURNITURE_CATALOG.find((m) => m.id === model)!;
export function furnitureBox(f: PlanFurniture): WallBox {
  const height = furnitureDefinition(f.model).height;
  return {
    id: f.id,
    size: [f.width, height, f.length],
    position: [f.x, height / 2, f.z],
    rotationY: f.yaw,
  };
}
export function boxFootprint(b: WallBox): XZ[] {
  const c = Math.cos(b.rotationY),
    s = Math.sin(b.rotationY);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([x, z]) => ({
    x: b.position[0] + (c * x! * b.size[0]) / 2 + (s * z! * b.size[2]) / 2,
    z: b.position[2] - (s * x! * b.size[0]) / 2 + (c * z! * b.size[2]) / 2,
  }));
}
export const furnitureFootprint = (f: PlanFurniture) =>
  boxFootprint(furnitureBox(f));
// These footprints come from boxes or convex wall-junction hulls. A triangle
// fan preserves even the very thin wedges of nearly collinear walls. The
// user-outline validator deliberately rejects such slivers and is unsuitable
// for these generated collision shapes.
const convexTriangles = (p: readonly XZ[]) =>
  p.slice(1, -1).map((a, i) => [p[0]!, a, p[i + 2]!]);
const overlaps = (a: readonly XZ[], b: readonly XZ[]) =>
  intersectionArea(convexTriangles(a), convexTriangles(b)) > 1e-7;
/** Data only. Placement checks are separate, so a changed source plan cannot destroy a personal layout. */
export function parseFurniture(value: unknown): PlanFurniture[] {
  if (!Array.isArray(value) || value.length > 128)
    throw new GeometryValidationError("$.furniture", "до 128 предметов");
  const ids = new Set<string>();
  return value.map((raw, i) => {
    const path = `$.furniture[${i}]`;
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      throw new GeometryValidationError(path, "ожидается предмет");
    const f = raw as Record<string, unknown>;
    if (
      Object.keys(f).some(
        (k) =>
          ![
            "id",
            "model",
            "x",
            "z",
            "width",
            "length",
            "yaw",
            "review",
          ].includes(k),
      )
    )
      throw new GeometryValidationError(path, "неизвестное поле");
    if (
      typeof f.id !== "string" ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(f.id) ||
      ids.has(f.id)
    )
      throw new GeometryValidationError(path + ".id", "уникальный ID");
    ids.add(f.id);
    if (!FURNITURE_CATALOG.some((m) => m.id === f.model))
      throw new GeometryValidationError(path + ".model", "неизвестный предмет");
    for (const k of ["x", "z", "width", "length", "yaw"])
      if (typeof f[k] !== "number" || !Number.isFinite(f[k]))
        throw new GeometryValidationError(path + "." + k, "конечное число");
    if (
      Math.abs(f.x as number) > 10000 ||
      Math.abs(f.z as number) > 10000 ||
      Math.abs(f.yaw as number) > Math.PI * 2 ||
      (f.width as number) < 0.1 ||
      (f.width as number) > 20 ||
      (f.length as number) < 0.1 ||
      (f.length as number) > 20
    )
      throw new GeometryValidationError(
        path,
        "размеры от 10 до 2000 см, координаты до 10 км, угол до полного оборота",
      );
    if (f.review !== undefined && f.review !== true)
      throw new GeometryValidationError(path + ".review", "ожидается true");
    return {
      id: f.id,
      model: f.model as FurnitureModel,
      x: f.x as number,
      z: f.z as number,
      width: f.width as number,
      length: f.length as number,
      yaw: f.yaw as number,
      ...(f.review ? { review: true as const } : {}),
    };
  });
}
/** Physical placement at floor level, independent of room markup and current door animation. */
export function furniturePlacementCheck(plan: FloorPlanGeometry) {
  const core = { ...plan, furniture: undefined, rooms: undefined };
  const floor = generateFloorOutline(core);
  const floorTriangles = floor ? polygonTriangles(floor) : [];
  const blockers = [
    ...generateWallSegments(core),
    ...generateWindowParts(core).glass,
  ]
    .filter((b) => b.position[1] - b.size[1] / 2 < 0.05)
    .map(boxFootprint);
  blockers.push(...generateWallJunctions(core).map((j) => [...j.outline]));
  const doors = generateDoorModels(core);
  const passages = plan.walls.flatMap((w) => {
    const a = plan.points.find((p) => p.id === w.startPointId)!,
      b = plan.points.find((p) => p.id === w.endPointId)!;
    const length = Math.hypot(b.x - a.x, b.z - a.z),
      ux = (b.x - a.x) / length,
      uz = (b.z - a.z) / length;
    return (w.doors ?? []).map((d) =>
      boxFootprint({
        id: "clearance",
        size: [d.width, 1, d.width * 2],
        position: [
          a.x + ux * (d.offset + d.width / 2),
          0.5,
          a.z + uz * (d.offset + d.width / 2),
        ],
        rotationY: -Math.atan2(uz, ux),
      }),
    );
  });
  return (
    f: PlanFurniture,
    others: readonly PlanFurniture[] = [],
  ): { error: string | null; warnings: string[] } => {
    const outline = furnitureFootprint(f),
      area = f.width * f.length;
    if (
      !floor ||
      Math.abs(
        intersectionArea(polygonTriangles(outline), floorTriangles) - area,
      ) > Math.max(1e-7, area * 1e-8)
    )
      return { error: "Предмет выходит за границы пола", warnings: [] };
    if (blockers.some((b) => overlaps(outline, b)))
      return { error: "Предмет пересекает стену или остекление", warnings: [] };
    const warnings: string[] = [];
    if (
      f.model !== "rug" &&
      others.some(
        (o) =>
          o.id !== f.id &&
          !o.review &&
          o.model !== "rug" &&
          overlaps(outline, furnitureFootprint(o)),
      )
    )
      warnings.push("Предмет пересекает другую мебель");
    if (
      f.model !== "rug" &&
      (passages.some((p) => overlaps(outline, p)) ||
        doors.some((d) => {
          // The full doorway plus the leaf sweep must remain visible as an advisory, not a building-code check.
          return [0, Math.PI / 4, Math.PI / 2].some((angle) =>
            doorLeafBoxes(d, angle).some((b) =>
              overlaps(outline, boxFootprint(b)),
            ),
          );
        }))
    )
      warnings.push("Проверьте проход и открывание двери");
    return { error: null, warnings };
  };
}
export function reconcileFurniture(plan: FloorPlanGeometry): PlanFurniture[] {
  const check = furniturePlacementCheck(plan);
  return (plan.furniture ?? []).map((f) =>
    check(f).error ? { ...f, review: true } : f,
  );
}
/** Snap the oriented footprint to finite nearby physical wall faces without changing its size. */
export function snapFurniture(
  plan: FloorPlanGeometry,
  f: PlanFurniture,
  tolerance = 0.12,
): PlanFurniture {
  let best = f,
    bestDistance = tolerance;
  const outline = furnitureFootprint(f);
  for (const w of plan.walls) {
    const a = plan.points.find((p) => p.id === w.startPointId)!,
      b = plan.points.find((p) => p.id === w.endPointId)!;
    const length = Math.hypot(b.x - a.x, b.z - a.z),
      ux = (b.x - a.x) / length,
      uz = (b.z - a.z) / length;
    const half = (w.thickness ?? plan.defaults.thickness) / 2;
    for (const side of [-1, 1]) {
      const nx = -uz * side,
        nz = ux * side;
      const along = (f.x - a.x) * ux + (f.z - a.z) * uz;
      if (along < 0 || along > length) continue;
      const gap = Math.min(
        ...outline.map((p) => (p.x - a.x) * nx + (p.z - a.z) * nz - half),
      );
      if (Math.abs(gap) < bestDistance) {
        best = { ...f, x: f.x - nx * gap, z: f.z - nz * gap };
        bestDistance = Math.abs(gap);
      }
    }
  }
  return best;
}
