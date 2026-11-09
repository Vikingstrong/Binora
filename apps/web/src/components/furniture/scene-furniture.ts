import { pickedMaterial } from "../geometry/material-picking.ts";
import * as THREE from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  generateFloorOutline,
  furnitureBox,
  furnitureDefinition,
  type FloorPlanGeometry,
  type PlanFurniture,
} from "@binora/geometry";
export type FurnitureInteraction = {
  enabled: boolean;
  selectedId: string | null;
  draft: PlanFurniture | null;
  placing: boolean;
  invalid: boolean;
  onPick: (id: string | null) => void;
  onPosition: (p: { x: number; z: number }) => void;
  onDragging: (dragging: boolean) => void;
  onCancel?: () => void;
  onFocusReady?: (focus: (() => void) | null) => void;
};
function furnitureGroup(
  f: PlanFurniture,
  material: THREE.Material,
  accent: THREE.Material,
) {
  const root = new THREE.Group();
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat = material,
  ) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    root.add(mesh);
  }
  const category = furnitureDefinition(f.model).category;
  if (category === "Ковёр") box(0, 0.5, 0, 1, 1, 1, accent);
  else if (category === "Кровать") {
    box(0, 0.25, 0, 1, 0.5, 1);
    box(0, 0.59, 0.02, 0.96, 0.25, 0.94, accent);
    box(0, 0.5, -0.48, 1, 1, 0.04);
    const count = f.model === "bed-double" ? 2 : 1;
    for (let i = 0; i < count; i++)
      box((i - (count - 1) / 2) * 0.48, 0.77, -0.28, 0.8 / count, 0.1, 0.2);
  } else if (category === "Диван") {
    box(0, 0.2, 0, 1, 0.4, 1);
    box(0, 0.7, -0.4, 1, 0.6, 0.2);
    box(-0.46, 0.5, 0, 0.08, 0.6, 1);
    box(0.46, 0.5, 0, 0.08, 0.6, 1);
    const count = f.model === "sofa-three" ? 3 : 2;
    for (let i = 0; i < count; i++)
      box(
        (i - (count - 1) / 2) * (0.86 / count),
        0.47,
        0.1,
        0.8 / count,
        0.15,
        0.72,
        accent,
      );
  } else if (category === "Шкаф") {
    box(0, 0.5, 0, 1, 1, 1);
    const count = f.model === "wardrobe-double" ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) / count;
      box(x, 0.5, 0.505, 0.96 / count, 0.96, 0.02, accent);
      box(x + 0.22 / count, 0.5, 0.54, 0.025, 0.08, 0.04);
    }
  } else if (category === "Ванна") {
    box(0, 0.13, 0, 1, 0.26, 1);
    box(-0.45, 0.6, 0, 0.1, 0.8, 1);
    box(0.45, 0.6, 0, 0.1, 0.8, 1);
    box(0, 0.6, -0.45, 0.8, 0.8, 0.1);
    box(0, 0.6, 0.45, 0.8, 0.8, 0.1);
    box(0, 0.3, 0, 0.8, 0.05, 0.8, accent);
  } else {
    box(0, 0.68, -0.32, 0.8, 0.64, 0.27);
    box(0, 0.25, 0.05, 0.55, 0.5, 0.55);
    const seat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.43, 0.34, 0.16, 20),
      accent,
    );
    seat.scale.z = 1.15;
    seat.position.set(0, 0.52, 0.12);
    root.add(seat);
  }
  root.traverse((o) => {
    o.userData.furnitureId = f.id;
  });
  return root;
}
/** Small procedural models; positions/dimensions update without rebuilding the renderer or camera. */
export function bindSceneFurniture(
  scene: THREE.Scene,
  camera: THREE.Camera,
  canvas: HTMLCanvasElement,
  controls: OrbitControls,
  draw: () => void,
  color: (token: string) => THREE.Color,
) {
  const base = new THREE.MeshStandardMaterial({
    color: color("--muted-foreground"),
    roughness: 0.85,
  });
  const accent = new THREE.MeshStandardMaterial({
    color: color("--card"),
    roughness: 0.9,
  });
  const selected = new THREE.MeshStandardMaterial({
    color: color("--editor-selection"),
    roughness: 0.8,
  });
  const invalid = new THREE.MeshStandardMaterial({
    color: color("--destructive"),
    roughness: 0.8,
  });
  const originalLabel = canvas.getAttribute?.("aria-label") ?? "3D-планировка";
  const meshes = new Map<string, { model: string; root: THREE.Group }>();
  let interaction: FurnitureInteraction | undefined;
  let plan: FloorPlanGeometry;
  let drag: {
    id: number;
    x: number;
    y: number;
    mode: "place" | "pick";
    moved: boolean;
    offset: { x: number; z: number };
    original: PlanFurniture | null;
  } | null = null;
  const pointers = new Set<number>();
  const fingers = new Map<number, { x: number; y: number }>();
  let multi = false;
  const ray = new THREE.Raycaster(),
    plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function disposeRoot(root: THREE.Group) {
    root.removeFromParent();
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose();
    });
  }
  function top() {
    if (!plan || !(camera instanceof THREE.PerspectiveCamera)) return;
    const floor = generateFloorOutline({
      ...plan,
      furniture: undefined,
      rooms: undefined,
    });
    if (!floor?.length) return;
    const minX = Math.min(...floor.map((p) => p.x)),
      maxX = Math.max(...floor.map((p) => p.x));
    const minZ = Math.min(...floor.map((p) => p.z)),
      maxZ = Math.max(...floor.map((p) => p.z));
    const distance = Math.max(
      plan.defaults.height + 1,
      plan.defaults.height +
        ((Math.max((maxX - minX) / camera.aspect, maxZ - minZ) / 2 + 0.2) /
          Math.tan((camera.fov * Math.PI) / 360)) *
          1.1,
    );
    controls.target.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
    camera.position.set(controls.target.x, distance, controls.target.z + 0.001);
    controls.update();
    draw();
  }
  function refresh() {
    const draft = interaction?.enabled ? interaction.draft : null;
    const items = draft
      ? [...(plan.furniture ?? []).filter((f) => f.id !== draft.id), draft]
      : [...(plan.furniture ?? [])];
    const keys = new Set(items.map((f) => f.id));
    for (const [id, value] of meshes)
      if (!keys.has(id)) {
        disposeRoot(value.root);
        meshes.delete(id);
      }
    for (const f of items) {
      let value = meshes.get(f.id);
      if (value?.model !== f.model) {
        if (value) disposeRoot(value.root);
        value = { model: f.model, root: furnitureGroup(f, base, accent) };
        meshes.set(f.id, value);
        scene.add(value.root);
      }
      const root = value.root;
      root.position.set(f.x, f.model === "rug" ? 0.005 : 0, f.z);
      root.rotation.y = f.yaw;
      root.scale.set(f.width, furnitureDefinition(f.model).height, f.length);
      const special =
        f.review || (draft?.id === f.id && interaction?.invalid)
          ? invalid
          : interaction?.enabled &&
              (f.id === interaction.selectedId || draft?.id === f.id)
            ? selected
            : null;
      root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          const mesh = o as THREE.Mesh;
          mesh.userData.originalFurnitureMaterial ??= mesh.material;
          mesh.material = special ?? mesh.userData.originalFurnitureMaterial;
        }
      });
    }
  }
  function setRay(e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new THREE.Vector2(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        (-(e.clientY - r.top) / r.height) * 2 + 1,
      ),
      camera,
    );
  }

  function floorPoint(x: number, y: number) {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new THREE.Vector2(
        ((x - r.left) / r.width) * 2 - 1,
        (-(y - r.top) / r.height) * 2 + 1,
      ),
      camera,
    );
    return ray.ray.intersectPlane(plane, new THREE.Vector3());
  }
  function position(e: PointerEvent) {
    const p = floorPoint(e.clientX, e.clientY);
    if (p)
      interaction?.onPosition({
        x: p.x + (drag?.offset.x ?? 0),
        z: p.z + (drag?.offset.z ?? 0),
      });
  }
  function stop(e: PointerEvent) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  const down = (e: PointerEvent) => {
    if (
      !interaction?.enabled ||
      e.button !== 0 ||
      (e.buttons !== undefined && e.buttons & 2)
    )
      return;
    pointers.add(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size > 1) {
      multi = true;
      if (drag?.original)
        interaction.onPosition({ x: drag.original.x, z: drag.original.z });
      drag = null;
      interaction.onDragging(false);
      if (interaction.placing) {
        stop(e);
        canvas.setPointerCapture(e.pointerId);
        controls.enabled = false;
      }
      return;
    }
    multi = false;
    let offset = { x: 0, z: 0 };
    let hitDraft = false;
    if (interaction.draft) {
      setRay(e);
      scene.updateMatrixWorld(true);
      const hit = ray
        .intersectObjects(scene.children, true)
        .find(
          (h) =>
            (h.object as THREE.Mesh).isMesh &&
            !h.object.userData.materialOverlay,
        );
      const p = floorPoint(e.clientX, e.clientY);
      hitDraft = hit?.object.userData.furnitureId === interaction.draft.id;
      if (p && hitDraft)
        offset = { x: interaction.draft.x - p.x, z: interaction.draft.z - p.z };
    }
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      mode:
        interaction.placing && (!interaction.draft || hitDraft)
          ? "place"
          : "pick",
      moved: false,
      offset,
      original: interaction.draft,
    };
    if (drag.mode === "place") {
      stop(e);
      controls.enabled = false;
      canvas.setPointerCapture(e.pointerId);
      setRay(e);
      scene.updateMatrixWorld(true);
      const hit = ray
        .intersectObjects(scene.children, true)
        .find(
          (h) =>
            (h.object as THREE.Mesh).isMesh &&
            !h.object.userData.materialOverlay,
        );
      const target = hit ? pickedMaterial(hit) : null;
      if (
        !hit ||
        hit.object.userData.furnitureId ||
        target?.kind === "room" ||
        (target?.kind === "default" && target.slot === "floor")
      )
        position(e);
    }
  };
  const move = (e: PointerEvent) => {
    if (
      interaction?.enabled &&
      interaction.placing &&
      fingers.has(e.pointerId) &&
      multi
    ) {
      stop(e);
      const old = [...fingers.values()];
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const next = [...fingers.values()];
      if (old.length === 2 && next.length === 2) {
        const center = (a: typeof old) => ({
          x: (a[0]!.x + a[1]!.x) / 2,
          y: (a[0]!.y + a[1]!.y) / 2,
        });
        const a = center(old),
          b = center(next),
          from = floorPoint(a.x, a.y),
          to = floorPoint(b.x, b.y);
        if (from && to) {
          const delta = from.sub(to);
          camera.position.add(delta);
          controls.target.add(delta);
        }
        const distance = (p: typeof old) =>
          Math.hypot(p[1]!.x - p[0]!.x, p[1]!.y - p[0]!.y);
        const d0 = distance(old),
          d1 = distance(next),
          offset = camera.position.clone().sub(controls.target);
        if (d0 > 5 && d1 > 5) {
          const length = offset.length();
          offset.multiplyScalar(
            THREE.MathUtils.clamp(
              (length * d0) / d1,
              controls.minDistance,
              controls.maxDistance,
            ) / length,
          );
          camera.position.copy(controls.target).add(offset);
        }
        controls.update();
        draw();
      }
      return;
    }
    if (
      !drag ||
      drag.id !== e.pointerId ||
      multi ||
      (e.buttons !== undefined && !(e.buttons & 1))
    )
      return;
    drag.moved ||= Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5;
    if (drag.mode === "place") {
      stop(e);
      interaction?.onDragging(drag.moved);
      position(e);
    }
  };
  const finish = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    fingers.delete(e.pointerId);
    if (multi && interaction?.placing) {
      stop(e);
      if (!pointers.size) {
        multi = false;
        controls.enabled = true;
      }
      return;
    }
    if (e.type === "pointerup" && e.button !== 0) return;
    const d = drag;
    if (!d || d.id !== e.pointerId) return;
    drag = null;
    if (d.mode === "place") {
      stop(e);
      controls.enabled = true;
      interaction?.onDragging(false);
      if (e.type !== "pointerup" && d.original)
        interaction?.onPosition({ x: d.original.x, z: d.original.z });
      if (canvas.hasPointerCapture(e.pointerId))
        canvas.releasePointerCapture(e.pointerId);
      return;
    }
    if (d.moved || multi || e.type !== "pointerup") return;
    setRay(e);
    scene.updateMatrixWorld(true);
    const hit = ray
      .intersectObjects(scene.children, true)
      .find(
        (h) =>
          (h.object as THREE.Mesh).isMesh && !h.object.userData.materialOverlay,
      );
    const id = hit?.object.userData.furnitureId;
    if (interaction?.placing) {
      const target = hit ? pickedMaterial(hit) : null;
      if (
        !hit ||
        target?.kind === "room" ||
        (target?.kind === "default" && target.slot === "floor")
      )
        position(e);
    } else interaction?.onPick(id ?? null);
  };
  const key = (e: KeyboardEvent) => {
    if (
      interaction?.enabled &&
      e.key === "Escape" &&
      (interaction.placing || interaction.selectedId)
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (interaction.placing) interaction.onCancel?.();
      else interaction.onPick(null);
    }
  };
  canvas.addEventListener("keydown", key, true);
  canvas.addEventListener("pointerdown", down, true);
  canvas.addEventListener("pointermove", move, true);
  canvas.addEventListener("pointerup", finish, true);
  canvas.addEventListener("pointercancel", finish, true);
  canvas.addEventListener("lostpointercapture", finish, true);
  return {
    top,
    update(next: FloorPlanGeometry, action?: FurnitureInteraction) {
      const entering = !!action?.enabled && !interaction?.enabled;
      if (interaction?.placing && !action?.placing) {
        drag = null;
        multi = false;
        fingers.clear();
        pointers.clear();
        controls.enabled = true;
      }
      canvas.setAttribute?.(
        "aria-label",
        action?.enabled
          ? "3D-мебель: нажмите предмет для выбора или пол для предварительной установки. Два пальца управляют камерой."
          : originalLabel,
      );
      plan = next;
      interaction = action;
      if (entering) top();
      if (controls.mouseButtons) {
        controls.mouseButtons.RIGHT = action?.enabled
          ? THREE.MOUSE.ROTATE
          : THREE.MOUSE.PAN;
        controls.mouseButtons.MIDDLE = action?.enabled
          ? THREE.MOUSE.PAN
          : THREE.MOUSE.DOLLY;
      }
      action?.onFocusReady?.(() => canvas.focus?.({ preventScroll: true }));
      refresh();
      draw();
    },
    boxes() {
      return (plan?.furniture ?? [])
        .filter((f) => f.model !== "rug" && !f.review)
        .map(furnitureBox);
    },
    dispose() {
      interaction?.onFocusReady?.(null);
      canvas.removeEventListener("keydown", key, true);
      canvas.removeEventListener("pointerdown", down, true);
      canvas.removeEventListener("pointermove", move, true);
      canvas.removeEventListener("pointerup", finish, true);
      canvas.removeEventListener("pointercancel", finish, true);
      canvas.removeEventListener("lostpointercapture", finish, true);
      for (const v of meshes.values()) disposeRoot(v.root);
      [base, accent, selected, invalid].forEach((m) => m.dispose());
    },
  };
}
