import * as THREE from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
const keys = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE"]);
/** Translate the camera and orbit target together on X/Z, independent of pitch. */
export function moveOverview(
  camera: THREE.Camera,
  target: THREE.Vector3,
  held: ReadonlySet<string>,
  dt: number,
) {
  const forward = Number(held.has("KeyW")) - Number(held.has("KeyS"));
  const sideways = Number(held.has("KeyD")) - Number(held.has("KeyA"));
  const vertical = Number(held.has("KeyE")) - Number(held.has("KeyQ"));
  const length = Math.hypot(forward, sideways, vertical);
  if (!length || !Number.isFinite(dt) || dt <= 0) return false;
  camera.updateMatrixWorld();
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  right.y = 0;
  right.normalize();
  const delta = new THREE.Vector3(
    right.z * forward + right.x * sideways,
    vertical,
    -right.x * forward + right.z * sideways,
  ).multiplyScalar((3 * Math.min(dt, 0.05)) / length);
  camera.position.add(delta);
  target.add(delta);
  return true;
}
/** Render only while a movement key is held. Form focus, blur and hidden pages stop movement. */
export function bindOverviewMovement(
  camera: THREE.Camera,
  controls: Pick<OrbitControls, "target" | "update">,
  canvas: HTMLCanvasElement,
  draw: () => void,
  enabled: () => boolean = () => true,
) {
  const held = new Set<string>();
  let frame = 0,
    previous = 0;
  const clear = () => {
    held.clear();
    cancelAnimationFrame(frame);
    frame = 0;
    previous = 0;
  };
  const animate = (time: number) => {
    frame = 0;
    if (
      !enabled() ||
      document.activeElement !== canvas ||
      document.visibilityState !== "visible" ||
      !held.size
    ) {
      clear();
      return;
    }
    const dt = previous ? (time - previous) / 1000 : 0;
    previous = time;
    if (moveOverview(camera, controls.target, held, dt)) {
      controls.update();
      draw();
    }
    frame = requestAnimationFrame(animate);
  };
  const down = (e: KeyboardEvent) => {
    if (
      !enabled() ||
      document.activeElement !== canvas ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      !keys.has(e.code)
    )
      return;
    e.preventDefault();
    held.add(e.code);
    if (!frame) frame = requestAnimationFrame(animate);
  };
  const up = (e: KeyboardEvent) => {
    held.delete(e.code);
    if (!held.size) clear();
  };
  const visibility = () => {
    if (document.visibilityState !== "visible") clear();
  };
  canvas.addEventListener("keydown", down);
  canvas.addEventListener("blur", clear);
  window.addEventListener("keyup", up);
  window.addEventListener("blur", clear);
  window.addEventListener("pagehide", clear);
  document.addEventListener("visibilitychange", visibility);
  return () => {
    clear();
    canvas.removeEventListener("keydown", down);
    canvas.removeEventListener("blur", clear);
    window.removeEventListener("keyup", up);
    window.removeEventListener("blur", clear);
    window.removeEventListener("pagehide", clear);
    document.removeEventListener("visibilitychange", visibility);
  };
}
