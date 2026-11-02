import * as THREE from "three";
import type { WallJunction } from "@binora/geometry";
import { generateFloorOutline } from "@binora/geometry";
export function outlineShape(outline: readonly { x: number; z: number }[]) {
  const shape = new THREE.Shape(
    outline.map((p) => new THREE.Vector2(p.x, -p.z)),
  );
  shape.closePath();
  return shape;
}
export function floorSurface(plan: unknown) {
  const outline = generateFloorOutline(plan);
  return outline ? new THREE.ShapeGeometry(outlineShape(outline)) : null;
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
