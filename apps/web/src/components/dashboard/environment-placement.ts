import { parsePlacements, type BuildingPlacement } from "@binora/geometry";

/** Same world-axis movement for pointer dragging and keyboard input. */
export function moveEnvironmentBuilding(
  buildings: BuildingPlacement[],
  id: string,
  x: number,
  z: number,
): BuildingPlacement[] {
  if (!buildings.some((b) => b.id === id)) throw Error("Выберите корпус");
  return parsePlacements(
    buildings.map((b) =>
      b.id === id
        ? {
            ...b,
            x: Math.round(x * 10) / 10,
            z: Math.round(z * 10) / 10,
          }
        : b,
    ),
  );
}
