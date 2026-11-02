import { pointInOutline, type WallJunction } from "@binora/geometry";
import type { WallBox } from "@binora/geometry";
export type PlanPosition = { x: number; z: number };
export function blocked(
  position: PlanPosition,
  walls: readonly WallBox[],
  radius = 0.18,
  junctions: readonly WallJunction[] = [],
): boolean {
  return (
    junctions.some((j) => pointInOutline(position, j.outline)) ||
    walls.some((wall) => {
      if (
        wall.position[1] + wall.size[1] / 2 <= 0 ||
        wall.position[1] - wall.size[1] / 2 >= 1.8
      )
        return false;
      const dx = position.x - wall.position[0],
        dz = position.z - wall.position[2];
      const c = Math.cos(wall.rotationY),
        s = Math.sin(wall.rotationY);
      return (
        Math.abs(dx * c - dz * s) < wall.size[0] / 2 + radius &&
        Math.abs(dx * s + dz * c) < wall.size[2] / 2 + radius
      );
    })
  );
}
/** Short substeps prevent crossing thin walls; axis-wise motion lets the camera slide. */
export function moveAlongPlan(
  position: PlanPosition,
  delta: PlanPosition,
  walls: readonly WallBox[],
  floor?: readonly PlanPosition[],
  junctions: readonly WallJunction[] = [],
): PlanPosition {
  if (![position.x, position.z, delta.x, delta.z].every(Number.isFinite))
    return { ...position };
  const distance = Math.hypot(delta.x, delta.z);
  if (distance > 20) return { ...position };
  const steps = Math.max(1, Math.ceil(distance / 0.05));
  let next = { ...position };
  for (let i = 0; i < steps; i++) {
    const x = { x: next.x + delta.x / steps, z: next.z };
    if (
      (!floor || pointInOutline(x, floor)) &&
      !blocked(x, walls, 0.18, junctions)
    )
      next = x;
    const z = { x: next.x, z: next.z + delta.z / steps };
    if (
      (!floor || pointInOutline(z, floor)) &&
      !blocked(z, walls, 0.18, junctions)
    )
      next = z;
  }
  return next;
}
export function findWalkStart(
  walls: readonly WallBox[],
  center: PlanPosition,
  span: number,
  floor?: readonly PlanPosition[],
  junctions: readonly WallJunction[] = [],
): PlanPosition {
  const free = (p: PlanPosition) =>
    (!floor || pointInOutline(p, floor)) && !blocked(p, walls, 0.18, junctions);
  if (free(center)) return { ...center };
  // Search nearby rings first rather than jumping straight to an outer corner.
  for (let ring = 1; ring <= 16; ring++)
    for (let direction = 0; direction < 16; direction++) {
      const angle = (direction * Math.PI) / 8,
        distance = (ring * span) / 32;
      const point = {
        x: center.x + Math.cos(angle) * distance,
        z: center.z + Math.sin(angle) * distance,
      };
      if (free(point)) return point;
    }
  if (floor) {
    const minX = Math.min(...floor.map((p) => p.x)),
      minZ = Math.min(...floor.map((p) => p.z)),
      w = Math.max(...floor.map((p) => p.x)) - minX,
      d = Math.max(...floor.map((p) => p.z)) - minZ;
    for (let i = 0; i < 32; i++)
      for (let j = 0; j < 32; j++) {
        const p = {
          x: minX + (w * (i + 0.5)) / 32,
          z: minZ + (d * (j + 0.5)) / 32,
        };
        if (free(p)) return p;
      }
    return { ...floor[0]! };
  }
  return { x: center.x + span + 1, z: center.z + span + 1 };
}

/** Camera looks along local -Z; SVG uses Z as its downward screen axis. */
export function viewForward(yaw: number): PlanPosition {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}
