import { addFloorAssembly } from "./floor-assembly.ts";
import * as THREE from "three";
import {
  projectToApartment,
  floorToApartment,
  outlineCenter,
} from "@binora/geometry";
import { batchStaticMeshes } from "./batch-static-meshes.ts";
import type { ViewerSetting } from "./courtyard.ts";
/** Render one saved world snapshot in the selected apartment's local coordinates. */
export function addGeneratedCourtyard(
  scene: THREE.Scene,
  setting: ViewerSetting,
  bounds: THREE.Box3,
  day: boolean,
) {
  const environment = setting.environment!,
    pose = environment.buildings.find((b) => b.id === setting.buildingId)!;
  if (!pose) throw Error("Корпус отсутствует в окружении ЖК");
  const center = bounds.isEmpty()
    ? new THREE.Vector3()
    : bounds.getCenter(new THREE.Vector3());
  const selected = setting.assembly?.floors
    .flatMap((f) => f.layout.apartments)
    .find((a) => a.apartmentId === setting.assembly?.selectedApartmentId);
  const selectedPlan = setting.assembly?.plans.find(
    (p) => p.id === selected?.planId,
  );
  const floorOrigin = projectToApartment(0, 0, pose, { x: 0, z: 0 });
  const origin =
    selected && selectedPlan
      ? floorToApartment(
          floorOrigin,
          selected,
          outlineCenter(selectedPlan.outline),
        )
      : projectToApartment(0, 0, pose, center);
  const group = new THREE.Group();
  group.name = `project-environment:${setting.projectId}`;
  group.userData.exterior = true;
  group.position.set(origin.x, -setting.elevation, origin.z);
  group.rotation.y = (-(pose.yaw + (selected?.yaw ?? 0)) * Math.PI) / 180;
  scene.add(group);
  const box = new THREE.BoxGeometry(1, 1, 1),
    trunk = new THREE.CylinderGeometry(0.15, 0.22, 1, 5),
    crown = new THREE.IcosahedronGeometry(1, 0),
    lowCrown = new THREE.TetrahedronGeometry(1);
  const materials = [
    0x77965c, 0x585e64, 0xb4b1a2, 0x8b6345, 0x50804c, 0xb9b1a2, 0xaeb9bd,
    0xd2c0a5,
  ].map(
    (color) =>
      new THREE.MeshStandardMaterial({
        color: day ? color : new THREE.Color(color).multiplyScalar(0.45),
        roughness: 1,
      }),
  );
  const treeCrowns: THREE.Mesh[] = [],
    small: THREE.Mesh[] = [];
  const add = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
  ) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.rotation.y = (yaw * Math.PI) / 180;
    group.add(mesh);
    return mesh;
  };
  add(box, materials[0]!, 0, -0.15, 0, 1600, 0.3, 1600);
  for (const o of environment.objects) {
    if (o.kind === "tree") {
      small.push(add(trunk, materials[3]!, o.x, 1.2, o.z, 1, 2.4, 1));
      treeCrowns.push(
        add(crown, materials[4]!, o.x, o.height - 0.6, o.z, 1.8, 2, 1.8),
      );
    } else if (o.kind === "bench") {
      small.push(
        add(box, materials[3]!, o.x, 0.5, o.z, o.width, 0.2, o.length),
      );
      small.push(
        add(box, materials[3]!, o.x, 0.85, o.z + 0.25, o.width, 0.6, 0.12),
      );
    } else {
      const m =
        o.kind === "road"
          ? materials[1]!
          : o.kind === "path"
            ? materials[2]!
            : materials[5 + (o.tone % 3)]!;
      add(box, m, o.x, o.height / 2, o.z, o.width, o.height, o.length);
      if (o.kind === "shop")
        add(box, materials[3]!, o.x, 2.5, o.z - 8.1, o.width, 0.4, 0.3);
    }
  }
  const neighborModels: NonNullable<ReturnType<typeof addFloorAssembly>>[] = [];
  for (const b of environment.buildings)
    if (b.id !== setting.buildingId) {
      const assembly = setting.buildingAssemblies?.[b.id];
      const model = assembly
        ? addFloorAssembly(
            group,
            {
              ...setting,
              assembly,
              buildingId: b.id,
              floorsCount: setting.buildingFloors?.[b.id] ?? 1,
              elevation: 0,
            },
            day,
          )
        : null;
      if (model) {
        model.object.position.set(b.x, 0, b.z);
        model.object.rotation.y = (b.yaw * Math.PI) / 180;
        model.setVisible(true);
        neighborModels.push(model);
        continue;
      }

      const h =
        b.groundHeight + (setting.buildingFloors?.[b.id] ?? 1) * b.floorHeight;
      add(box, materials[6]!, b.x, h / 2, b.z, b.width, h, b.length, b.yaw);
    }
  // Keep tree/detail meshes separate so distance changes never alter a shared batch.
  const details = new THREE.Group();
  group.add(details);
  [...small, ...treeCrowns].forEach((m) => details.add(m));
  const disposeBatches = batchStaticMeshes(group);
  const disposeDetails = batchStaticMeshes(details);
  const crownBatch = details.children.find(
    (m) => m instanceof THREE.InstancedMesh && m.geometry === crown,
  ) as THREE.InstancedMesh | undefined;
  const previousFog = scene.fog;
  const fog = new THREE.Fog(
    scene.background instanceof THREE.Color ? scene.background : 0xc4d4db,
    Math.max(140, setting.elevation * 2 + 80),
    Math.max(450, setting.elevation * 4 + 350),
  );
  scene.fog = fog;
  let low = false;
  const dispose = () => {
    scene.remove(group);
    scene.fog = previousFog;
    neighborModels.forEach((m) => m.dispose());
    disposeBatches();
    disposeDetails();
    [box, trunk, crown, lowCrown].forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };
  return Object.assign(dispose, {
    setVisible(visible: boolean) {
      group.visible = visible;
      scene.fog = visible ? fog : previousFog;
    },
    updateDetail(camera: THREE.Camera) {
      const local = group.worldToLocal(camera.position.clone());
      const distance = Math.hypot(local.x - pose.x, local.y, local.z - pose.z);
      low = distance > (low ? 170 : 200);
      for (const mesh of details.children)
        if (mesh !== crownBatch) mesh.visible = !low;
      if (crownBatch) crownBatch.geometry = low ? lowCrown : crown;
    },
  });
}
