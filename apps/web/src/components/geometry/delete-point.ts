import type { FloorPlanGeometry } from "@binora/geometry";
import type { EditorCommand } from "@binora/geometry/editor";
/** Deleting a graph vertex removes incident walls/openings as one undoable batch. */
export function pointDeletion(
  plan: FloorPlanGeometry,
  id: string,
): EditorCommand[] {
  if (!plan.points.some((p) => p.id === id))
    throw Error("Выбранная точка больше не существует");
  return [
    ...plan.walls
      .filter((w) => w.startPointId === id || w.endPointId === id)
      .map((w) => ({ type: "removeWall" as const, id: w.id })),
    { type: "removePoint", id },
  ];
}
