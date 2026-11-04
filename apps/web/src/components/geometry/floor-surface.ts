import * as THREE from "three";
import type { WallJunction } from "@binora/geometry";
import { generateFloorOutline, parseGeometry } from "@binora/geometry";
export function outlineShape(outline: readonly { x: number; z: number }[]) {
  const shape = new THREE.Shape(
    outline.map((p) => new THREE.Vector2(p.x, -p.z)),
  );
  shape.closePath();
  return shape;
}
export function floorSurface(plan: unknown) {
  const parsed = parseGeometry(plan),
    outline = generateFloorOutline(parsed);
  if (!outline) return null;
  const shape = outlineShape(outline);
  for (const room of parsed.rooms ?? [])
    if (!room.review) shape.holes.push(outlineShape(room.outline));
  return new THREE.ShapeGeometry(shape);
}
export function junctionSurface(junction: WallJunction) {
  const g = new THREE.ExtrudeGeometry(outlineShape(junction.outline), {
    depth: junction.height,
    bevelEnabled: false,
    steps: 1,
  });
  g.rotateX(-Math.PI / 2);
  return g;
}

export function roomSurfaces(input: unknown) {
  const plan = parseGeometry(input);
  return (plan.rooms ?? [])
    .filter((room) => !room.review)
    .map((room) => ({
      id: room.id,
      geometry: new THREE.ShapeGeometry(outlineShape(room.outline)),
    }));
}
