import type { BuildingAssembly, ProjectEnvironment } from "@binora/geometry";
import { addGeneratedCourtyard } from "./generated-courtyard.ts";
import { batchStaticMeshes } from "./batch-static-meshes.ts";
import * as THREE from "three";

export type ViewerSetting = {
  assembly?: BuildingAssembly;
  buildingAssemblies?: Record<string,BuildingAssembly>;
  environment?: ProjectEnvironment;
  buildingId?: string;
  buildingFloors?: Record<string, number>;
  projectId: string;
  floorNumber: number;
  floorsCount: number;
  elevation: number;
  floorHeight: number;
  approximate: boolean;
  courtyardVersion: "simple-v1";
};

/** A single fixed courtyard template, shared by every project for this first stage.
 * The apartment centre is the provisional building anchor, not a surveyed position.
 * Work in apartment-local coordinates to preserve movement, picking and furniture.
 */
export function addCourtyard(
  scene: THREE.Scene,
  setting: ViewerSetting,
  bounds: THREE.Box3,
  day: boolean,
) {
  if (setting.environment && setting.buildingId)
    return addGeneratedCourtyard(scene, setting, bounds, day);
  const group = new THREE.Group();
  group.userData.exterior = true;
  group.name = `project-courtyard:${setting.projectId}:${setting.courtyardVersion}`;
  const center = bounds.isEmpty()
    ? new THREE.Vector3()
    : bounds.getCenter(new THREE.Vector3());
  group.position.set(center.x, -setting.elevation, center.z);
  scene.add(group);
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const material = (color: number) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 1 });
    materials.push(m);
    return m;
  };
  const grass = material(day ? 0x77965c : 0x354830);
  const path = material(0xb4b1a2);
  const wood = material(0x8b6345);
  const leaves = material(0x50804c);
  const concrete = material(0xaaa99d);
  const box = new THREE.BoxGeometry(1, 1, 1);
  geometries.push(box);
  function block(
    m: THREE.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    const mesh = new THREE.Mesh(box, m);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    group.add(mesh);
  }
  block(grass, 0, -0.15, 0, 1600, 0.3, 1600);
  // Reserve the central 50 × 50 m for the provisional building location.
  block(path, 0, 0.015, 32, 72, 0.03, 3);
  block(path, -32, 0.015, 0, 3, 0.03, 67);
  block(path, 32, 0.015, 0, 3, 0.03, 67);
  block(path, 0, 0.015, -32, 72, 0.03, 3);
  const trunkGeometry = new THREE.CylinderGeometry(0.18, 0.25, 2.4, 6);
  const crownGeometry = new THREE.IcosahedronGeometry(2.4, 0);
  geometries.push(trunkGeometry, crownGeometry);
  const positions: [number, number][] = [];
  for (const side of [-1, 1])
    for (let n = -3; n <= 3; n++) {
      positions.push([side * 43, n * 12], [n * 12, side * 52]);
    }
  const trunks = new THREE.InstancedMesh(trunkGeometry, wood, positions.length);
  const crowns = new THREE.InstancedMesh(
    crownGeometry,
    leaves,
    positions.length,
  );
  const matrix = new THREE.Matrix4();
  positions.forEach(([x, z], i) => {
    trunks.setMatrixAt(i, matrix.makeTranslation(x, 1.2, z));
    crowns.setMatrixAt(i, matrix.makeTranslation(x, 4, z));
  });
  group.add(trunks, crowns);
  for (const x of [-18, -6, 6, 18]) {
    block(wood, x, 0.55, 35, 2, 0.15, 0.65);
    block(wood, x, 0.95, 35.3, 2, 0.65, 0.12);
    for (const offset of [-0.75, 0.75])
      block(concrete, x + offset, 0.25, 35, 0.16, 0.5, 0.5);
  }

  const disposeBatches = batchStaticMeshes(group);
  const lowCrown = new THREE.TetrahedronGeometry(2.4);
  geometries.push(lowCrown);
  const benches = group.children.filter(
    (object) =>
      object instanceof THREE.InstancedMesh &&
      object !== trunks &&
      object !== crowns &&
      (object.material === wood || object.material === concrete),
  );
  let lowDetail = false,
    benchesHidden = false;
  const oldFog = scene.fog;
  const fog = new THREE.Fog(
    scene.background instanceof THREE.Color ? scene.background : 0xc4d4db,
    Math.max(
      90,
      2 *
        Math.max(
          Math.abs(setting.elevation),
          setting.floorsCount * setting.floorHeight,
        ) +
        40,
    ),
    Math.max(
      280,
      4 *
        Math.max(
          Math.abs(setting.elevation),
          setting.floorsCount * setting.floorHeight,
        ) +
        240,
    ),
  );
  scene.fog = fog;
  const dispose = () => {
    scene.remove(group);
    scene.fog = oldFog;
    disposeBatches();
    trunks.dispose();
    crowns.dispose();
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };
  return Object.assign(dispose, {
    setVisible(visible: boolean) {
      group.visible = visible;
      scene.fog = visible ? fog : oldFog;
    },
    updateDetail(camera: THREE.Camera) {
      const distance = camera.position.distanceTo(group.position);
      lowDetail = distance > (lowDetail ? 120 : 140);
      benchesHidden = distance > (benchesHidden ? 85 : 100);
      crowns.geometry = lowDetail ? lowCrown : crownGeometry;
      trunks.visible = !lowDetail;
      benches.forEach((object) => {
        object.visible = !benchesHidden;
      });
    },
  });
}
