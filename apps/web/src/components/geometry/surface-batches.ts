import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { FloorPlanGeometry } from "@binora/geometry";
import { targetMaterial, type MaterialTarget } from "./material-target.ts";
import type { SurfaceLibrary } from "./surface-materials.ts";
export type SurfaceRange = {
  start: number;
  count: number;
  target: MaterialTarget | null;
};
type Part = {
  geometry: THREE.BufferGeometry;
  target: MaterialTarget | null;
  fallback: string;
};
/** Original surface geometry survives finish edits; only affected material batches are replaced. */
export function surfaceBatches(scene: THREE.Scene, library: SurfaceLibrary) {
  const parts: Part[] = [];
  const batches = new Map<
    THREE.Material,
    { parts: Part[]; mesh: THREE.Mesh }
  >();
  return {
    add(
      geometry: THREE.BufferGeometry,
      target: MaterialTarget | null,
      fallback: string,
    ) {
      parts.push({ geometry, target, fallback });
    },
    update(plan: FloorPlanGeometry) {
      const next = new Map<THREE.Material, Part[]>();
      for (const part of parts) {
        const binding = part.target
          ? targetMaterial(plan, part.target)
          : { inherited: plan.materials?.wall };
        const material = library.get(
          binding.own ?? binding.inherited,
          part.fallback,
        );
        const list = next.get(material) ?? [];
        list.push(part);
        next.set(material, list);
      }
      for (const [material, batch] of batches) {
        const pending = next.get(material);
        if (
          pending?.length === batch.parts.length &&
          pending.every((p, i) => p === batch.parts[i])
        ) {
          next.delete(material);
          continue;
        }
        scene.remove(batch.mesh);
        batch.mesh.geometry.dispose();
        batches.delete(material);
      }
      for (const [material, group] of next) {
        const geometry = mergeGeometries(
          group.map((p) => p.geometry),
          false,
        )!;
        const mesh = new THREE.Mesh(geometry, material);
        let offset = 0;
        mesh.userData.surfaceRanges = group.map((p) => {
          const count =
            p.geometry.getIndex()?.count ??
            p.geometry.getAttribute("position").count;
          const range: SurfaceRange = {
            start: offset,
            count,
            target: p.target,
          };
          offset += count;
          return range;
        });
        scene.add(mesh);
        batches.set(material, { parts: group, mesh });
      }
    },
    dispose() {
      for (const { mesh } of batches.values()) {
        scene.remove(mesh);
        mesh.geometry.dispose();
      }
      parts.forEach((p) => p.geometry.dispose());
      parts.length = 0;
      batches.clear();
    },
  };
}
