import * as THREE from "three";
import {
  generateDoorModels,
  parseGeometry,
  doorLeafBox,
  doorLeafBoxes,
  doorLeaves,
  doorFrameBoxes,
  type DoorModel,
  type DoorMaterials,
  type FloorPlanGeometry,
} from "@binora/geometry";
import { blocked, type PlanPosition } from "../viewer/movement.ts";
import { targetMaterial, type MaterialTarget } from "./material-target.ts";
import { physicalBox, type SurfaceLibrary } from "./surface-materials.ts";
export type RenderedDoor = {
  model: DoorModel;
  root: THREE.Group;
  pivot: THREE.Group;
  pivots: THREE.Group[];
  leaves: DoorModel[];
  angle: number;
  target: number;
};
export function addDoorModels(
  scene: THREE.Scene,
  plan: unknown,
  color: (token: string) => THREE.Color,
  library?: SurfaceLibrary,
) {
  const geometries = new Map<string, THREE.BufferGeometry>();
  const parsed = parseGeometry(plan);
  const bindings = new Map<string, DoorMaterials | undefined>(
    parsed.walls.flatMap((w) =>
      (w.doors ?? []).map(
        (d, i) => [`${w.id}_door_${i}`, d.materials] as const,
      ),
    ),
  );
  const targets = new Map<string, { wallId: string; index: number }>(
    parsed.walls.flatMap((w) =>
      (w.doors ?? []).map(
        (_, index) =>
          [`${w.id}_door_${index}`, { wallId: w.id, index }] as const,
      ),
    ),
  );
  const finishMeshes: {
    mesh: THREE.Mesh;
    target: MaterialTarget;
    fallback: string;
    panel: boolean;
  }[] = [];
  const materials = {
    entrance: new THREE.MeshStandardMaterial({
      color: color("--door-entrance"),
      roughness: 0.6,
      metalness: 0.25,
    }),
    interior: new THREE.MeshStandardMaterial({
      color: color("--door-interior"),
      roughness: 0.8,
    }),
    trim: new THREE.MeshStandardMaterial({
      color: color("--door-trim"),
      roughness: 0.7,
    }),
    metal: new THREE.MeshStandardMaterial({
      color: color("--door-metal"),
      roughness: 0.25,
      metalness: 0.8,
    }),
  };
  const box = (
    group: THREE.Group,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    material: THREE.Material,
  ) => {
    const key = JSON.stringify([w, h, d]);
    let geometry = geometries.get(key);
    if (!geometry) {
      geometry = physicalBox([w, h, d]);
      geometries.set(key, geometry);
    }
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };
  const doors: RenderedDoor[] = generateDoorModels(plan).map((model) => {
    const root = new THREE.Group();
    root.position.set(...model.position);
    root.rotation.y = model.rotationY;
    root.userData.doorId = model.id;
    scene.add(root);
    const { width: w, height: h, frame: t, depth } = model;
    const binding = bindings.get(model.id);
    const trim =
      library?.get(
        binding?.frame ?? parsed.materials?.doorFrame,
        "--door-trim",
      ) ?? materials.trim;
    const leafMaterial =
      library?.get(
        binding?.leaf ?? parsed.materials?.doorLeaf,
        model.type === "entrance" ? "--door-entrance" : "--door-interior",
      ) ?? materials[model.type === "entrance" ? "entrance" : "interior"];
    const panelMaterial =
      binding?.leaf || parsed.materials?.doorLeaf
        ? leafMaterial
        : materials.trim;
    box(root, t / 2, (h - t) / 2, 0, t, h - t, depth, trim);
    box(root, w - t / 2, (h - t) / 2, 0, t, h - t, depth, trim);
    box(root, w / 2, h - t / 2, 0, w, t, depth, trim);
    const leaves = doorLeaves(model);
    const pivots = leaves.map((leaf) => {
      const pivot = new THREE.Group();
      pivot.position.x =
        (leaf.position[0] - model.position[0]) * Math.cos(model.rotationY) -
        (leaf.position[2] - model.position[2]) * Math.sin(model.rotationY) +
        (leaf.hinge === "start" ? t : leaf.width - t);
      root.add(pivot);
      const sign = leaf.hinge === "start" ? 1 : -1,
        length = leaf.width - 2 * t,
        center = (sign * length) / 2,
        mat = leafMaterial;
      box(pivot, center, (h - t) / 2, 0, length, h - t, depth, mat);
      for (const side of [-1, 1]) {
        if (model.type !== "entrance")
          for (const y of [h * 0.28, h * 0.7])
            box(
              pivot,
              center,
              y,
              side * (depth / 2 + 0.004),
              length * 0.7,
              h * 0.28,
              0.008,
              panelMaterial,
            ).userData.doorPanel = true;
        else
          box(
            pivot,
            center,
            h * 0.68,
            side * (depth / 2 + 0.004),
            length * 0.7,
            h * 0.42,
            0.008,
            mat,
          );
        const handleX = sign * length * 0.88,
          handleY = Math.min(1, h * 0.48);
        box(
          pivot,
          handleX,
          handleY,
          side * (depth / 2 + 0.015),
          length * 0.06,
          h * 0.12,
          0.025,
          materials.metal,
        );
        box(
          pivot,
          handleX - sign * length * 0.07,
          handleY,
          side * (depth / 2 + 0.04),
          model.type === "entrance" ? length * 0.04 : length * 0.2,
          model.type === "entrance" ? h * 0.12 : 0.025,
          0.035,
          materials.metal,
        );
        if (model.type === "entrance")
          box(
            pivot,
            center,
            h * 0.72,
            side * (depth / 2 + 0.012),
            0.018,
            0.018,
            0.018,
            materials.metal,
          );
      }
      return pivot;
    });
    const owner = targets.get(model.id)!;
    const frameTarget: MaterialTarget = {
      kind: "door",
      ...owner,
      slot: "frame",
    };
    const leafTarget: MaterialTarget = { kind: "door", ...owner, slot: "leaf" };
    for (const child of root.children)
      if (child instanceof THREE.Mesh) {
        child.userData.materialTarget = frameTarget;
        finishMeshes.push({
          mesh: child,
          target: frameTarget,
          fallback: "--door-trim",
          panel: false,
        });
      }
    for (const pivot of pivots)
      for (const child of pivot.children)
        if (child instanceof THREE.Mesh && child.material !== materials.metal) {
          child.userData.materialTarget = leafTarget;
          finishMeshes.push({
            mesh: child,
            target: leafTarget,
            fallback:
              model.type === "entrance" ? "--door-entrance" : "--door-interior",
            panel: !!child.userData.doorPanel,
          });
        }
    return {
      model,
      root,
      pivot: pivots[0]!,
      pivots,
      leaves,
      angle: 0,
      target: 0,
    };
  });
  const paused = new Set<string>();
  const frames = doors.flatMap((d) => doorFrameBoxes(d.model));
  return {
    doors,
    frames,
    update: (next: FloorPlanGeometry) => {
      if (!library) return;
      for (const surface of finishMeshes) {
        const binding = targetMaterial(next, surface.target);
        surface.mesh.material =
          surface.panel && !binding.own && !binding.inherited
            ? materials.trim
            : library.get(binding.own ?? binding.inherited, surface.fallback);
      }
    },
    snapshot: () =>
      doors.map((d) => ({ id: d.model.id, angle: d.angle, target: d.target })),
    restore: (
      saved: readonly { id: string; angle: number; target: number }[],
    ) => {
      const states = new Map(saved.map((s) => [s.id, s]));
      for (const d of doors) {
        const state = states.get(d.model.id);
        if (!state || d.model.type === "entrance") continue;
        d.angle = state.angle;
        d.target = state.target;
        d.pivots.forEach((pivot, i) => {
          pivot.rotation.y =
            d.model.type === "double" && d.leaves[i]!.hinge !== d.model.hinge
              ? -d.angle
              : d.angle;
        });
      }
    },
    boxes: () => doors.flatMap((d) => doorLeafBoxes(d.model, d.angle)),
    paused: (id: string) => paused.has(id),
    tick: (dt: number, person?: PlanPosition) => {
      let moved = false;
      paused.clear();
      for (const d of doors) {
        if (d.model.type === "entrance") {
          d.target = 0;
          continue;
        }
        const delta = d.target - d.angle;
        if (Math.abs(delta) < 0.0001) continue;
        const length = d.model.width - 2 * d.model.frame,
          step =
            Math.sign(delta) *
            Math.min(
              Math.abs(delta),
              dt * 2.6,
              (128 * 0.04) / Math.max(0.01, length),
            ),
          steps = Math.max(1, Math.ceil((Math.abs(step) * length) / 0.04));
        for (let i = 0; i < steps; i++) {
          const next = d.angle + step / steps;
          if (person && blocked(person, doorLeafBoxes(d.model, next))) {
            paused.add(d.model.id);
            break;
          }
          d.angle = next;
          d.pivots.forEach((pivot, i) => {
            const leaf = d.leaves[i]!;
            pivot.rotation.y =
              d.model.type === "double" && leaf.hinge !== d.model.hinge
                ? -next
                : next;
          });
          moved = true;
        }
      }
      return moved;
    },
    dispose: () => {
      doors.forEach((d) => scene.remove(d.root));
      geometries.forEach((g) => g.dispose());
      Object.values(materials).forEach((m) => m.dispose());
    },
  };
}
export function doorOpenAngle(d: DoorModel) {
  return (
    ((d.swing === "sideB" ? -1 : 1) *
      (d.hinge === "start" ? 1 : -1) *
      Math.PI) /
    2
  );
}
/** Raycast first visible surface so doors cannot be operated through walls or glazing. */
export function pickDoor(
  scene: THREE.Scene,
  camera: THREE.Camera,
  doors: readonly RenderedDoor[],
  touch: boolean,
  ray: THREE.Raycaster,
): RenderedDoor | null {
  const id = (object: THREE.Object3D) => {
    let p: THREE.Object3D | null = object;
    while (p) {
      if (p.userData.doorId) return String(p.userData.doorId);
      p = p.parent;
    }
    return null;
  };
  // Exterior instances cannot be reached from inside and must not enter proximity raycasts.
  const targets = scene.children.filter(object => !object.userData.exterior);
  const operable = doors.filter((d) => d.model.type !== "entrance");
  if (!operable.length) return null;
  scene.updateMatrixWorld(true);
  const origin = camera.getWorldPosition(new THREE.Vector3());
  ray.near = 0.01;
  ray.far = 2.2;
  if (!touch) {
    ray.setFromCamera(new THREE.Vector2(0, 0), camera);
    const hit = ray.intersectObjects(targets, true)[0];
    return hit
      ? (operable.find((d) => d.model.id === id(hit.object)) ?? null)
      : null;
  }
  for (const d of [...operable].sort(
    (a, b) =>
      origin.distanceTo(a.root.position) - origin.distanceTo(b.root.position),
  )) {
    const center = new THREE.Vector3(...doorLeafBox(d.model, 0).position),
      distance = origin.distanceTo(center);
    if (distance > 2.2) continue;
    ray.set(origin, center.sub(origin).normalize());
    ray.far = distance + 0.05;
    const first = ray.intersectObjects(targets, true)[0];
    if (!first || id(first.object) === d.model.id) return d;
  }
  return null;
}
