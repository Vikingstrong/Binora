import * as THREE from "three";
import type { MaterialTarget } from "./material-target.ts";
import type { SurfaceRange } from "./surface-batches.ts";
export type MaterialInteraction = {
  enabled: boolean;
  target: MaterialTarget | null;
  onPick: (target: MaterialTarget | null) => void;
};
export function pickedMaterial(hit: THREE.Intersection): MaterialTarget | null {
  if (hit.object.userData.materialTarget)
    return hit.object.userData.materialTarget as MaterialTarget;
  const index = (hit.faceIndex ?? -1) * 3;
  const ranges = hit.object.userData.surfaceRanges as
    SurfaceRange[] | undefined;
  return (
    ranges?.find((r) => index >= r.start && index < r.start + r.count)
      ?.target ?? null
  );
}
export function rayMaterial(scene: THREE.Scene, ray: THREE.Raycaster) {
  scene.updateMatrixWorld(true);
  // First visible mesh is authoritative: never select through glass or an uneditable face.
  const hit = ray
    .intersectObjects(scene.children, true)
    .find(
      (h) =>
        (h.object as THREE.Mesh).isMesh && !h.object.userData.materialOverlay,
    );
  return hit ? pickedMaterial(hit) : null;
}
export function bindMaterialPicking(
  scene: THREE.Scene,
  camera: THREE.Camera,
  canvas: HTMLCanvasElement,
  draw: () => void,
  color: THREE.Color,
) {
  let interaction: MaterialInteraction | undefined;
  let gesture: { id: number; x: number; y: number; moved: boolean } | null =
    null;
  let multiTouch = false;
  const pointers = new Set<number>();
  const overlays: THREE.Mesh[] = [];
  const highlight = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.23,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const clear = () => {
    overlays.forEach((m) => {
      m.removeFromParent();
      m.geometry.dispose();
    });
    overlays.length = 0;
  };
  const refresh = () => {
    clear();
    if (!interaction?.enabled || !interaction.target) return;
    const key = JSON.stringify(interaction.target);
    const sources: THREE.Mesh[] = [];
    scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !o.userData.materialOverlay)
        sources.push(o as THREE.Mesh);
    });
    for (const source of sources) {
      const ranges = source.userData.surfaceRanges as
        SurfaceRange[] | undefined;
      const matched = ranges?.filter((r) => JSON.stringify(r.target) === key);
      const geometries: THREE.BufferGeometry[] = [];
      if (JSON.stringify(source.userData.materialTarget) === key)
        geometries.push(source.geometry.clone());
      else
        for (const range of matched ?? []) {
          const p = source.geometry.getAttribute("position");
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute(
            "position",
            new THREE.Float32BufferAttribute(
              p.array.slice(range.start * 3, (range.start + range.count) * 3),
              3,
            ),
          );
          geometries.push(geometry);
        }
      for (const geometry of geometries) {
        const mesh = new THREE.Mesh(geometry, highlight);
        mesh.renderOrder = 1;
        mesh.userData.materialOverlay = true;
        mesh.raycast = () => {};
        source.add(mesh);
        overlays.push(mesh);
      }
    }
  };
  const pick = (x: number, y: number) => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(
      new THREE.Vector2(
        ((x - rect.left) / rect.width) * 2 - 1,
        (-(y - rect.top) / rect.height) * 2 + 1,
      ),
      camera,
    );
    interaction?.onPick(rayMaterial(scene, ray));
  };
  const down = (e: PointerEvent) => {
    if (!interaction?.enabled || e.button !== 0) return;
    pointers.add(e.pointerId);
    if (pointers.size > 1) {
      multiTouch = true;
      gesture = null;
      return;
    }
    multiTouch = false;
    gesture = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    canvas.focus({ preventScroll: true });
  };
  const move = (e: PointerEvent) => {
    if (
      gesture?.id === e.pointerId &&
      Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) > 6
    )
      gesture.moved = true;
  };
  const up = (e: PointerEvent) => {
    const current = gesture;
    pointers.delete(e.pointerId);
    gesture = null;
    if (
      interaction?.enabled &&
      !multiTouch &&
      current?.id === e.pointerId &&
      !current.moved &&
      Math.hypot(e.clientX - current.x, e.clientY - current.y) <= 6
    )
      pick(e.clientX, e.clientY);
  };
  const cancel = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    gesture = null;
  };
  const key = (e: KeyboardEvent) => {
    if (!interaction?.enabled || e.repeat || e.altKey || e.ctrlKey || e.metaKey)
      return;
    if (e.code === "Escape") {
      e.preventDefault();
      interaction.onPick(null);
    }
    if (e.code === "Enter") {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      pick(r.left + r.width / 2, r.top + r.height / 2);
    }
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up, true);
  canvas.addEventListener("pointercancel", cancel);
  canvas.addEventListener("lostpointercapture", cancel);
  canvas.addEventListener("keydown", key);
  return {
    clear,
    set(next: MaterialInteraction | undefined) {
      interaction = next;
      if (!next?.enabled) {
        gesture = null;
        pointers.clear();
      }
      refresh();
    },
    dispose() {
      clear();
      highlight.dispose();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up, true);
      canvas.removeEventListener("pointercancel", cancel);
      canvas.removeEventListener("lostpointercapture", cancel);
      canvas.removeEventListener("keydown", key);
    },
  };
}
