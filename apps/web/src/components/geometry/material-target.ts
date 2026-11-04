import type {
  FloorPlanGeometry,
  SurfaceMaterial,
  PlanMaterials,
  WallMaterials,
} from "@binora/geometry";
import type { EditorCommand } from "@binora/geometry/editor";
/** Shared targeting commands; a future 3D picker can address the same surfaces. */
export type MaterialTarget =
  | { kind: "room"; roomId: string }
  | { kind: "default"; slot: keyof PlanMaterials }
  | { kind: "wall"; wallId: string; side: keyof WallMaterials | "both" }
  | { kind: "door"; wallId: string; index: number; slot: "leaf" | "frame" }
  | { kind: "window"; wallId: string; index: number };
export function targetMaterial(
  plan: FloorPlanGeometry,
  target: MaterialTarget,
): { own?: SurfaceMaterial; inherited?: SurfaceMaterial; mixed?: boolean } {
  if (target.kind === "default") return { own: plan.materials?.[target.slot] };
  if (target.kind === "room")
    return {
      own: plan.rooms?.find((r) => r.id === target.roomId)?.material,
      inherited: plan.materials?.floor,
    };
  const wall = plan.walls.find((w) => w.id === target.wallId);
  if (target.kind === "wall") {
    const a = wall?.materials?.sideA,
      b = wall?.materials?.sideB;
    return {
      own: target.side === "both" ? a : wall?.materials?.[target.side],
      inherited: plan.materials?.wall,
      mixed: target.side === "both" && JSON.stringify(a) !== JSON.stringify(b),
    };
  }
  if (target.kind === "door")
    return {
      own: wall?.doors?.[target.index]?.materials?.[target.slot],
      inherited:
        plan.materials?.[target.slot === "leaf" ? "doorLeaf" : "doorFrame"],
    };
  return {
    own: wall?.windows?.[target.index]?.material,
    inherited: plan.materials?.windowFrame,
  };
}
export function materialCommands(
  plan: FloorPlanGeometry,
  target: MaterialTarget,
  material: SurfaceMaterial | null,
): EditorCommand[] {
  const update = <T extends object>(
    old: T | undefined,
    slots: readonly string[],
  ) => {
    const next: Record<string, unknown> = { ...old };
    for (const slot of slots) {
      if (material) next[slot] = material;
      else delete next[slot];
    }
    return Object.keys(next).length ? next : null;
  };
  if (target.kind === "default")
    return [
      {
        type: "setMaterials",
        materials: update(plan.materials, [target.slot]),
      },
    ];
  if (target.kind === "room") {
    if (!plan.rooms?.some((r) => r.id === target.roomId))
      throw new Error("Выбранная комната больше не существует");
    return [
      {
        type: "setRooms",
        rooms: plan.rooms.map((room) => {
          if (room.id !== target.roomId) return room;
          const { material: _material, ...rest } = room;
          void _material;
          return material ? { ...rest, material } : rest;
        }),
      },
    ];
  }
  const wall = plan.walls.find((w) => w.id === target.wallId);
  if (!wall) throw new Error("Выбранная стена больше не существует");
  if (target.kind === "wall")
    return [
      {
        type: "setWallMaterials",
        id: wall.id,
        materials: update(
          wall.materials,
          target.side === "both" ? ["sideA", "sideB"] : [target.side],
        ),
      },
    ];
  if (target.kind === "door") {
    if (!wall.doors?.[target.index])
      throw new Error("Выбранная дверь больше не существует");
    return [
      {
        type: "setDoors",
        id: wall.id,
        doors: wall.doors.map((d, i) => {
          if (i !== target.index) return d;
          const { materials: _materials, ...rest } = d;
          void _materials;
          const materials = update(d.materials, [target.slot]);
          return materials ? { ...rest, materials } : rest;
        }),
      },
    ];
  }
  if (!wall.windows?.[target.index])
    throw new Error("Выбранное окно больше не существует");
  return [
    {
      type: "setWindows",
      id: wall.id,
      windows: wall.windows.map((w, i) => {
        if (i !== target.index) return w;
        const { material: _material, ...rest } = w;
        void _material;
        return material ? { ...rest, material } : rest;
      }),
    },
  ];
}
export function materialTargetLabel(
  plan: FloorPlanGeometry,
  target: MaterialTarget,
) {
  if (target.kind === "default")
    return target.slot === "floor" ? "Пол" : "Общий материал";
  if (target.kind === "room")
    return `${plan.rooms?.find((r) => r.id === target.roomId)?.name ?? "Комната"} · пол`;
  const number = plan.walls.findIndex((w) => w.id === target.wallId) + 1;
  if (target.kind === "wall")
    return `Стена ${number} · ${target.side === "sideB" ? "сторона 1" : target.side === "sideA" ? "сторона 2" : "обе стороны"}`;
  if (target.kind === "door")
    return `Дверь ${target.index + 1} · ${target.slot === "leaf" ? "полотно" : "рама"} · стена ${number}`;
  return `Окно ${target.index + 1} · профиль · стена ${number}`;
}
