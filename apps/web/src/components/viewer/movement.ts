import type { WallBox } from '@binora/geometry';
export type PlanPosition = { x: number; z: number };
export function blocked(position: PlanPosition, walls: readonly WallBox[], radius = 0.18): boolean {
  return walls.some(wall => {
    if (wall.position[1] + wall.size[1] / 2 <= 0.1) return false;
    const dx = position.x - wall.position[0], dz = position.z - wall.position[2];
    const c = Math.cos(wall.rotationY), s = Math.sin(wall.rotationY);
    return Math.abs(dx * c - dz * s) < wall.size[0] / 2 + radius &&
      Math.abs(dx * s + dz * c) < wall.size[2] / 2 + radius;
  });
}
/** Short substeps prevent crossing thin walls; axis-wise motion lets the camera slide. */
export function moveAlongPlan(position: PlanPosition, delta: PlanPosition, walls: readonly WallBox[]): PlanPosition {
  if (![position.x, position.z, delta.x, delta.z].every(Number.isFinite)) return { ...position };
  const distance = Math.hypot(delta.x, delta.z);
  if (distance > 20) return { ...position };
  const steps = Math.max(1, Math.ceil(distance / 0.05));
  let next = { ...position };
  for (let i = 0; i < steps; i++) {
    const x = { x: next.x + delta.x / steps, z: next.z };
    if (!blocked(x, walls)) next = x;
    const z = { x: next.x, z: next.z + delta.z / steps };
    if (!blocked(z, walls)) next = z;
  }
  return next;
}
export function findWalkStart(walls: readonly WallBox[], center: PlanPosition, span: number): PlanPosition {
  if (!blocked(center, walls)) return { ...center };
  for (let z = -4; z <= 4; z++) for (let x = -4; x <= 4; x++) {
    const point = { x: center.x + x * span / 8, z: center.z + z * span / 8 };
    if (!blocked(point, walls)) return point;
  }
  return { x: center.x + span + 1, z: center.z + span + 1 };
}
