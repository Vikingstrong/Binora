import type { ProjectEnvironment } from '@binora/geometry';
/** Provisional storey dimensions until building surveys are available. */
export function viewerSetting(
  projectId: string,
  floorNumber: number,
  floorsCount = floorNumber,
  environment?: ProjectEnvironment,
  buildingId?: string,
  buildingFloors?: Record<string, number>,
) {
  const placement = environment?.buildings.find((b) => b.id === buildingId);
  return {
    projectId,
    floorNumber,
    floorsCount: Math.max(floorNumber, floorsCount, 1),
    elevation:
      (placement?.groundHeight ?? 0.6) +
      (floorNumber - 1) * (placement?.floorHeight ?? 3),
    floorHeight: placement?.floorHeight ?? 3,
    ...(placement && environment
      ? { environment, buildingId, buildingFloors }
      : {}),
    approximate: true,
    courtyardVersion: 'simple-v1' as const,
  };
}
