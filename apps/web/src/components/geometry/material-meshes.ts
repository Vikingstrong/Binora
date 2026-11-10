import * as THREE from "three";
import { surfaceBatches } from "./surface-batches.ts";
import {
  generateWallSegments,
  generateWallJunctions,
  parseGeometry,
} from "@binora/geometry";
import {
  floorSurface,
  junctionSurface,
  roomSurfaces,
} from "./floor-surface.ts";
import { physicalBox, type SurfaceLibrary } from "./surface-materials.ts";

/** Merge static surfaces by material: draw calls depend on finishes, not wall count. */
export function addMaterialSurfaces(
  scene: THREE.Scene,
  input: unknown,
  library: SurfaceLibrary,
) {
  const plan = parseGeometry(input);
  const batches = surfaceBatches(scene, library);
  const points = new Map(plan.points.map((p) => [p.id, p]));
  const walls = plan.walls.map((w) => {
    const a = points.get(w.startPointId)!,
      b = points.get(w.endPointId)!;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    return { w, a, ux: (b.x - a.x) / length, uz: (b.z - a.z) / length };
  });
  const owners = new Map(walls.map((w) => [w.w.id, w]));
  for (const segment of generateWallSegments(plan)) {
    const owner = owners.get(segment.wallId ?? segment.id)!;
    const along =
      (segment.position[0] - owner.a.x) * owner.ux +
      (segment.position[2] - owner.a.z) * owner.uz;
    const indexed = physicalBox(segment.size, [along, segment.position[1], 0]);
    const g = indexed.toNonIndexed();
    indexed.dispose();
    g.rotateY(segment.rotationY);
    g.translate(...segment.position);
    // BoxGeometry order: ends, top/bottom, +Z (side 1/B), -Z (side 2/A).
    for (let face = 0; face < 6; face++) {
      const part = new THREE.BufferGeometry();
      for (const key of ["position", "normal", "uv"]) {
        const attr = g.getAttribute(key);
        part.setAttribute(
          key,
          new THREE.BufferAttribute(
            new Float32Array(
              attr.array.slice(
                face * 6 * attr.itemSize,
                (face + 1) * 6 * attr.itemSize,
              ),
            ),
            attr.itemSize,
          ),
        );
      }
      const side = face === 4 ? "sideB" : face === 5 ? "sideA" : null;
      batches.add(
        part,
        side ? { kind: "wall", wallId: owner.w.id, side } : null,
        "--viewer-wall",
      );
    }
    g.dispose();
  }
  for (const joint of generateWallJunctions(plan)) {
    const g = junctionSurface(joint);
    const p = g.getAttribute("position"),
      n = g.getAttribute("normal");
    const attached = walls.filter(
      ({ w }) => w.startPointId === joint.id || w.endPointId === joint.id,
    );
    for (let i = 0; i < p.count; i += 3) {
      const mx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
      const mz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
      const nx = n.getX(i),
        nz = n.getZ(i);
      const owner = attached.reduce<(typeof attached)[number] | undefined>(
        (best, candidate) => {
          const score = (c: typeof candidate) =>
            Math.abs(nx * c.ux + nz * c.uz) +
            Math.abs(
              Math.abs((mx - c.a.x) * -c.uz + (mz - c.a.z) * c.ux) -
                (c.w.thickness ?? plan.defaults.thickness) / 2,
            );
          return !best || score(candidate) < score(best) ? candidate : best;
        },
        undefined,
      );
      const side =
        owner && nx * -owner.uz + nz * owner.ux > 0 ? "sideB" : "sideA";
      const part = new THREE.BufferGeometry(),
        positions: number[] = [],
        normals: number[] = [],
        uvs: number[] = [];
      for (let j = i; j < i + 3; j++) {
        const x = p.getX(j),
          y = p.getY(j),
          z = p.getZ(j);
        positions.push(x, y, z);
        normals.push(n.getX(j), n.getY(j), n.getZ(j));
        uvs.push(
          owner && Math.abs(n.getY(i)) < 0.5
            ? (x - owner.a.x) * owner.ux + (z - owner.a.z) * owner.uz
            : x,
          Math.abs(n.getY(i)) < 0.5 ? y : z,
        );
      }
      part.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(positions, 3),
      );
      part.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
      part.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      batches.add(
        part,
        owner && Math.abs(n.getY(i)) < 0.5
          ? { kind: "wall", wallId: owner.w.id, side }
          : null,
        "--viewer-wall",
      );
    }
    g.dispose();
  }
  const floors = [
    { id: null, geometry: floorSurface(plan) },
    ...roomSurfaces(plan),
  ];
  for (const floor of floors)
    if (floor.geometry) {
      const g = floor.geometry;
      g.rotateX(-Math.PI / 2);
      // Recess the common underfloor so room finishes never share its depth.
      if (!floor.id) g.translate(0, -0.004, 0);
      const p = g.getAttribute("position"),
        uv = g.getAttribute("uv");
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
      if (!g.getIndex()?.count && !p.count) {
        g.dispose();
        continue;
      }
      const flat = g.toNonIndexed();
      g.dispose();
      if (flat.getAttribute("position").count)
        batches.add(
          flat,
          floor.id
            ? { kind: "room", roomId: floor.id }
            : { kind: "default", slot: "floor" },
          "--viewer-floor",
        );
      else flat.dispose();
    }
  batches.update(plan);
  return Object.assign(() => batches.dispose(), { update: batches.update });
}
