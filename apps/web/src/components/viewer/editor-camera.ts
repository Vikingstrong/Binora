import * as THREE from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";

/** Look around from the current position, rather than orbit around the apartment. */
export function turnEditorCamera(
  camera: THREE.Camera,
  target: THREE.Vector3,
  dx: number,
  dy: number,
) {
  const direction = target.clone().sub(camera.position);
  const distance = Math.max(direction.length(), 0.01);
  const yaw = Math.atan2(direction.x, direction.z) - dx * 0.005;
  const pitch = THREE.MathUtils.clamp(
    Math.asin(THREE.MathUtils.clamp(direction.y / distance, -1, 1)) -
      dy * 0.005,
    -1.5,
    1.5,
  );
  target
    .copy(camera.position)
    .add(
      new THREE.Vector3(
        Math.sin(yaw) * Math.cos(pitch),
        Math.sin(pitch),
        Math.cos(yaw) * Math.cos(pitch),
      ).multiplyScalar(distance),
    );
  camera.lookAt(target);
}

/** RMB temporarily owns mouse look; releasing it restores object editing. */
export function bindEditorCamera(
  camera: THREE.Camera,
  controls: Pick<OrbitControls, "enabled" | "target" | "update">,
  canvas: HTMLCanvasElement,
  draw: () => void,
  enabled: () => boolean,
) {
  let drag: {
    id: number;
    x: number;
    y: number;
    previousEnabled: boolean;
  } | null = null;
  const stop = (e: PointerEvent) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const clear = () => {
    const current = drag;
    if (!current) return;
    drag = null;
    controls.enabled = current.previousEnabled;
    if (canvas.hasPointerCapture(current.id))
      canvas.releasePointerCapture(current.id);
  };
  const down = (e: PointerEvent) => {
    if (!enabled() || e.button !== 2 || e.pointerType !== "mouse") return;
    // Never mix camera look with a primary-button object drag.
    if (e.buttons & 1) return;
    stop(e);
    canvas.focus({ preventScroll: true });
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      previousEnabled: controls.enabled,
    };
    controls.enabled = false;
    canvas.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (!drag || drag.id !== e.pointerId) return;
    if (!enabled() || !(e.buttons & 2)) {
      clear();
      return;
    }
    stop(e);
    turnEditorCamera(
      camera,
      controls.target,
      e.clientX - drag.x,
      e.clientY - drag.y,
    );
    drag.x = e.clientX;
    drag.y = e.clientY;
    draw();
  };
  const up = (e: PointerEvent) => {
    if (
      drag?.id === e.pointerId &&
      (e.type !== "pointerup" || e.button === 2)
    ) {
      stop(e);
      clear();
    }
  };
  const context = (e: Event) => {
    if (enabled()) e.preventDefault();
  };
  const visibility = () => {
    if (document.visibilityState !== "visible") clear();
  };
  canvas.addEventListener("pointerdown", down, true);
  canvas.addEventListener("pointermove", move, true);
  canvas.addEventListener("pointerup", up, true);
  canvas.addEventListener("pointercancel", up, true);
  canvas.addEventListener("lostpointercapture", up, true);
  canvas.addEventListener("contextmenu", context);
  canvas.addEventListener("blur", clear);
  window.addEventListener("blur", clear);
  document.addEventListener("visibilitychange", visibility);
  return () => {
    clear();
    canvas.removeEventListener("pointerdown", down, true);
    canvas.removeEventListener("pointermove", move, true);
    canvas.removeEventListener("pointerup", up, true);
    canvas.removeEventListener("pointercancel", up, true);
    canvas.removeEventListener("lostpointercapture", up, true);
    canvas.removeEventListener("contextmenu", context);
    canvas.removeEventListener("blur", clear);
    window.removeEventListener("blur", clear);
    document.removeEventListener("visibilitychange", visibility);
  };
}
