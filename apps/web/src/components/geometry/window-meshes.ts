import * as THREE from "three";
import {
  generateWindowParts,
  parseGeometry,
  type FloorPlanGeometry,
} from "@binora/geometry";
import { surfaceBatches } from "./surface-batches.ts";
import {
  physicalBox,
  createSurfaceLibrary,
  type SurfaceLibrary,
} from "./surface-materials.ts";
export function addWindowMeshes(
  scene: THREE.Scene,
  plan: unknown,
  color: (token: string) => THREE.Color,
  library?: SurfaceLibrary,
) {
  const { frames, glass } = generateWindowParts(plan),
    geometry = new THREE.BoxGeometry(1, 1, 1);
  const frameMaterial = new THREE.MeshStandardMaterial({
    color: color("--window-frame"),
    roughness: 0.65,
  });
  const glassMaterial = new THREE.MeshBasicMaterial({
    color: color("--window-glass"),
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const create = (parts: typeof frames, material: THREE.Material) => {
    const mesh = new THREE.InstancedMesh(geometry, material, parts.length),
      matrix = new THREE.Matrix4(),
      q = new THREE.Quaternion();
    parts.forEach((p, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rotationY);
      matrix.compose(
        new THREE.Vector3(...p.position),
        q,
        new THREE.Vector3(...p.size),
      );
      mesh.setMatrixAt(i, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    scene.add(mesh);
    return mesh;
  };
  const parsed = parseGeometry(plan);
  const ownedLibrary = library ?? createSurfaceLibrary(color);
  const batches = surfaceBatches(scene, ownedLibrary);
  const targets = new Map(
    parsed.walls.flatMap((w) =>
      (w.windows ?? []).map(
        (_, index) =>
          [
            `${w.id}_window_${index}`,
            { kind: "window" as const, wallId: w.id, index },
          ] as const,
      ),
    ),
  );
  for (const part of frames) {
    const key = part.id.replace(/_(bottom|top|left|right|mullion_\d+)$/, "");
    const g = physicalBox(part.size);
    g.rotateY(part.rotationY);
    g.translate(...part.position);
    const flat = g.toNonIndexed();
    g.dispose();
    batches.add(
      flat,
      targets.get(key as `${string}_window_${number}`)!,
      "--window-frame",
    );
  }
  batches.update(parsed);
  const meshes = [create(glass, glassMaterial)];
  return Object.assign(
    () => {
      meshes.forEach((m) => {
        scene.remove(m);
        m.dispose();
      });
      batches.dispose();
      if (!library) ownedLibrary.dispose();
      geometry.dispose();
      frameMaterial.dispose();
      glassMaterial.dispose();
    },
    { update: (next: FloorPlanGeometry) => batches.update(next) },
  );
}
