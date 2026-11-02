import type { WallBox } from '@binora/geometry';
export type PlanPosition = { x: number; z: number };
export function blocked(position: PlanPosition, walls: readonly WallBox[], radius = 0.18): boolean {
  return walls.some(wall => {
    if (wall.position[1] + wall.size[1] / 2 <= 0 || wall.position[1] - wall.size[1] / 2 >= 1.8) return false;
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
  // Search nearby rings first rather than jumping straight to an outer corner.
  for (let ring = 1; ring <= 16; ring++) for (let direction = 0; direction < 16; direction++) {
    const angle = direction * Math.PI / 8, distance = ring * span / 32;
    const point = { x: center.x + Math.cos(angle) * distance, z: center.z + Math.sin(angle) * distance };
    if (!blocked(point, walls)) return point;
  }
  return { x: center.x + span + 1, z: center.z + span + 1 };
}

/** Camera looks along local -Z; SVG uses Z as its downward screen axis. */
export function viewForward(yaw: number): PlanPosition { return { x: -Math.sin(yaw), z: -Math.cos(yaw) }; }
