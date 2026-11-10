/** Provisional storey dimensions until building surveys are available. */
export function viewerSetting(projectId: string, floorNumber: number, floorsCount = floorNumber) {
  return {
    projectId,
    floorNumber,
    floorsCount: Math.max(floorNumber, floorsCount, 1),
    elevation: 0.6 + (floorNumber - 1) * 3,
    floorHeight: 3,
    approximate: true,
    courtyardVersion: 'simple-v1' as const,
  };
}
