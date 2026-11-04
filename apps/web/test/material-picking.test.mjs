import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { addMaterialSurfaces } from "../src/components/geometry/material-meshes.ts";
import { addWindowMeshes } from "../src/components/geometry/window-meshes.ts";
import {
  addDoorModels,
  doorOpenAngle,
} from "../src/components/geometry/door-models.ts";
import {
  createSurfaceLibrary,
  pruneSurfaceLibrary,
} from "../src/components/geometry/surface-materials.ts";
import {
  rayMaterial,
  bindMaterialPicking,
} from "../src/components/geometry/material-picking.ts";
import { materialCommands } from "../src/components/geometry/material-target.ts";
import { applyCommands } from "../../../packages/geometry/src/editor.ts";
const plan = {
  version: 1,
  units: "m",
  defaults: { height: 2.8, thickness: 0.2 },
  points: [
    { id: "a", x: 0, z: 0 },
    { id: "b", x: 6, z: 0 },
  ],
  walls: [
    {
      id: "wall_part_0",
      startPointId: "a",
      endPointId: "b",
      doors: [{ offset: 1, width: 1, height: 2.1, type: "interior" }],
      windows: [{ offset: 3, width: 1.5, height: 1.4, sill: 0.9 }],
    },
  ],
};
const color = () => new THREE.Color("white");
function setup() {
  const scene = new THREE.Scene(),
    library = createSurfaceLibrary(color),
    walls = addMaterialSurfaces(scene, plan, library),
    windows = addWindowMeshes(scene, plan, color, library),
    doors = addDoorModels(scene, plan, color, library);
  return {
    scene,
    library,
    walls,
    windows,
    doors,
    dispose() {
      walls();
      windows();
      doors.dispose();
      library.dispose();
    },
  };
}
function shoot(scene, x, y, z, dx = 0, dy = 0, dz = -1) {
  return rayMaterial(
    scene,
    new THREE.Raycaster(
      new THREE.Vector3(x, y, z),
      new THREE.Vector3(dx, dy, dz).normalize(),
    ),
  );
}
test("ray selects the exact wall side, floor, door leaf/frame and window profile", () => {
  const s = setup();
  assert.deepEqual(shoot(s.scene, 0.5, 1.5, 2), {
    kind: "wall",
    wallId: "wall_part_0",
    side: "sideB",
  });
  assert.deepEqual(shoot(s.scene, 0.5, 1.5, -2, 0, 0, 1), {
    kind: "wall",
    wallId: "wall_part_0",
    side: "sideA",
  });
  assert.deepEqual(shoot(s.scene, 1.5, 1.2, 2), {
    kind: "door",
    wallId: "wall_part_0",
    index: 0,
    slot: "leaf",
  });
  assert.deepEqual(shoot(s.scene, 1.025, 1.7, 2), {
    kind: "door",
    wallId: "wall_part_0",
    index: 0,
    slot: "frame",
  });
  assert.deepEqual(shoot(s.scene, 3.025, 1.7, 2), {
    kind: "window",
    wallId: "wall_part_0",
    index: 0,
  });
  assert.deepEqual(shoot(s.scene, 2, 2, 0.05, 0, -1, 0), {
    kind: "default",
    slot: "floor",
  });
  s.dispose();
});
test("glass and uneditable wall caps occlude surfaces behind them", () => {
  const s = setup();
  assert.equal(shoot(s.scene, 3.4, 1.6, 2), null);
  assert.equal(shoot(s.scene, -1, 1.5, 0, 1, 0, 0), null);
  const behind = new THREE.Mesh(
    new THREE.BoxGeometry(6, 2.8, 0.1),
    new THREE.MeshBasicMaterial(),
  );
  behind.position.set(3, 1.4, -1);
  behind.userData.materialTarget = { kind: "default", slot: "floor" };
  s.scene.add(behind);
  assert.equal(shoot(s.scene, 3.4, 1.6, 2), null);
  behind.geometry.dispose();
  behind.material.dispose();
  s.dispose();
});
test("finish updates retain unaffected meshes, window glass, door transforms and animation", () => {
  const s = setup(),
    original = [...s.scene.children],
    glass = original.find((m) => m.isInstancedMesh),
    door = s.doors.doors[0];
  door.target = doorOpenAngle(door.model);
  for (let i = 0; i < 10; i++) s.doors.tick(0.05);
  const angle = door.angle,
    pivot = door.pivots[0],
    colliders = s.doors.boxes();
  const update = (target) => {
    const next = applyCommands(
      plan,
      materialCommands(plan, target, { id: "graphite" }),
    );
    s.walls.update(next);
    s.windows.update(next);
    s.doors.update(next);
    pruneSurfaceLibrary(s.scene, s.library);
    return next;
  };
  const oldFloor = original.find((m) =>
    m.userData.surfaceRanges?.some(
      (r) => r.target?.kind === "default" && r.target.slot === "floor",
    ),
  );
  let released = 0;
  oldFloor.material.addEventListener("dispose", () => released++);
  update({ kind: "default", slot: "floor" });
  assert.equal(released, 1);
  assert.equal(
    s.scene.children.find((m) => m.isInstancedMesh),
    glass,
  );
  assert.equal(s.doors.doors[0].pivots[0], pivot);
  assert.equal(door.angle, angle);
  assert.deepEqual(s.doors.boxes(), colliders);
  assert.ok(
    s.scene.children.includes(
      original.find((m) =>
        m.userData.surfaceRanges?.some((r) => r.target?.kind === "wall"),
      ),
    ),
  );
  update({ kind: "door", wallId: "wall_part_0", index: 0, slot: "leaf" });
  assert.equal(pivot.children[0].material.color.getHexString(), "41464a");
  assert.equal(door.angle, angle);
  const stable = [...s.scene.children];
  const latest = update({
    kind: "door",
    wallId: "wall_part_0",
    index: 0,
    slot: "leaf",
  });
  assert.deepEqual(s.scene.children, stable);
  assert.deepEqual(shoot(s.scene, 0.5, 1.5, 2), {
    kind: "wall",
    wallId: "wall_part_0",
    side: "sideB",
  });
  s.walls.update(latest);
  assert.deepEqual(s.scene.children, stable);
  s.dispose();
});
class Canvas extends EventTarget {
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 200, height: 200 };
  }
  focus() {}
}
function pointer(canvas, type, id, x = 100, y = 100) {
  const e = new Event(type);
  Object.assign(e, { pointerId: id, button: 0, clientX: x, clientY: y });
  canvas.dispatchEvent(e);
}
test("click/Enter picks, dragging, multitouch and canceled gestures do not pick", () => {
  const s = setup(),
    canvas = new Canvas(),
    camera = new THREE.PerspectiveCamera(50, 1, 0.01, 100);
  camera.position.set(0.5, 1.5, 2);
  camera.lookAt(0.5, 1.5, 0);
  camera.updateMatrixWorld();
  const selected = [],
    picker = bindMaterialPicking(
      s.scene,
      camera,
      canvas,
      () => {},
      new THREE.Color("orange"),
    );
  picker.set({ enabled: true, target: null, onPick: (t) => selected.push(t) });
  pointer(canvas, "pointerdown", 1);
  pointer(canvas, "pointerup", 1);
  assert.equal(selected.length, 1);
  assert.equal(selected[0].side, "sideB");
  pointer(canvas, "pointerdown", 1);
  pointer(canvas, "pointermove", 1, 140);
  pointer(canvas, "pointermove", 1, 100);
  pointer(canvas, "pointerup", 1);
  assert.equal(selected.length, 1);
  pointer(canvas, "pointerdown", 1);
  pointer(canvas, "pointerdown", 2);
  pointer(canvas, "pointerup", 2);
  pointer(canvas, "pointerup", 1);
  assert.equal(selected.length, 1);
  pointer(canvas, "pointerdown", 1);
  pointer(canvas, "pointercancel", 1);
  pointer(canvas, "pointerup", 1);
  assert.equal(selected.length, 1);
  const key = new Event("keydown");
  Object.assign(key, { code: "Enter" });
  canvas.dispatchEvent(key);
  assert.equal(selected.length, 2);
  picker.set({ enabled: false, target: null, onPick: (t) => selected.push(t) });
  pointer(canvas, "pointerdown", 1);
  pointer(canvas, "pointerup", 1);
  assert.equal(selected.length, 2);
  picker.dispose();
  s.dispose();
});
test("selection highlights only the selected surface, never affects raycast, and releases its geometry", () => {
  const s = setup(),
    camera = new THREE.PerspectiveCamera(),
    canvas = new Canvas(),
    picker = bindMaterialPicking(
      s.scene,
      camera,
      canvas,
      () => {},
      new THREE.Color("orange"),
    );
  picker.set({
    enabled: true,
    target: { kind: "wall", wallId: "wall_part_0", side: "sideB" },
    onPick() {},
  });
  const overlays = [];
  s.scene.traverse((o) => {
    if (o.userData.materialOverlay) overlays.push(o);
  });
  assert.ok(overlays.length > 0);
  assert.deepEqual(shoot(s.scene, 0.5, 1.5, 2), {
    kind: "wall",
    wallId: "wall_part_0",
    side: "sideB",
  });
  let disposed = 0;
  overlays.forEach((o) =>
    o.geometry.addEventListener("dispose", () => disposed++),
  );
  picker.set({ enabled: false, target: null, onPick() {} });
  assert.equal(disposed, overlays.length);
  picker.dispose();
  s.dispose();
});
