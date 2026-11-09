import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { bindSceneFurniture } from "../src/components/furniture/scene-furniture.ts";
import { surfaceGeometryKey } from "../src/components/geometry/surface-materials.ts";
import { planScaleCommands } from "../src/components/geometry/plan-scale.ts";
import { GeometryEditor } from "../../../packages/geometry/src/editor.ts";
import { blocked, moveAlongPlan } from "../src/components/viewer/movement.ts";
const floor = {
  outline: [
    { x: 0, z: 0 },
    { x: 6, z: 0 },
    { x: 6, z: 5 },
    { x: 0, z: 5 },
  ],
};
const bed = {
  id: "bed",
  model: "bed-double",
  x: 3,
  z: 2.5,
  width: 1.6,
  length: 2,
  yaw: 0,
};
const plan = {
  version: 1,
  units: "m",
  defaults: { height: 2.8, thickness: 0.2 },
  points: [],
  walls: [],
  floor,
  furniture: [bed],
};
class Canvas extends EventTarget {
  captures = new Set();
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 800, height: 600 };
  }
  setPointerCapture(id) {
    this.captures.add(id);
  }
  hasPointerCapture(id) {
    return this.captures.has(id);
  }
  releasePointerCapture(id) {
    this.captures.delete(id);
  }
  scrollIntoView() {}
}
function pointer(canvas, type, id, x, y) {
  const e = new Event(type, { cancelable: true });
  Object.assign(e, { pointerId: id, button: 0, clientX: x, clientY: y });
  canvas.dispatchEvent(e);
}
function setup() {
  const scene = new THREE.Scene(),
    canvas = new Canvas(),
    camera = new THREE.PerspectiveCamera(50, 800 / 600, 0.01, 100);
  camera.position.set(3, 8, 2.501);
  const controls = {
    enabled: true,
    target: new THREE.Vector3(3, 0, 2.5),
    minDistance: 1,
    maxDistance: 30,
    update() {
      camera.lookAt(this.target);
      camera.updateMatrixWorld();
    },
  };
  controls.update();
  const runtime = bindSceneFurniture(
    scene,
    camera,
    canvas,
    controls,
    () => {},
    () => new THREE.Color("white"),
  );
  return { scene, canvas, camera, controls, runtime };
}
test("furniture updates reuse models, camera and structural scene key; disposal frees geometry", () => {
  const { scene, runtime, camera } = setup();
  runtime.update(plan);
  const root = scene.children[0],
    position = camera.position.clone(),
    geometry = root.children[0].geometry;
  let disposed = false;
  geometry.addEventListener("dispose", () => (disposed = true));
  runtime.update({
    ...plan,
    furniture: [{ ...bed, width: 2, x: 2, yaw: 0.4 }],
  });
  assert.equal(scene.children[0], root);
  assert.equal(root.scale.x, 2);
  assert.equal(root.position.x, 2);
  assert.deepEqual(camera.position, position);
  assert.equal(
    surfaceGeometryKey(plan),
    surfaceGeometryKey({ ...plan, furniture: [] }),
  );
  runtime.dispose();
  assert.equal(scene.children.length, 0);
  assert.equal(disposed, true);
});
test("walkthrough cannot enter bulky furniture, while rugs are not obstacles", () => {
  const { runtime } = setup();
  runtime.update(plan);
  assert.equal(blocked({ x: 3, z: 2.5 }, runtime.boxes()), true);
  const next = moveAlongPlan(
    { x: 1, z: 2.5 },
    { x: 3, z: 0 },
    runtime.boxes(),
    floor.outline,
  );
  assert.ok(next.x < 2.2);
  runtime.update({ ...plan, furniture: [{ ...bed, model: "rug" }] });
  assert.equal(runtime.boxes().length, 0);
  runtime.dispose();
});
test("single-pointer placement does not rotate camera; two fingers pan/zoom without moving the item", () => {
  const { runtime, camera, canvas, controls } = setup();
  let updates = 0,
    dragging = false;
  const action = {
    enabled: true,
    selectedId: "bed",
    draft: bed,
    placing: true,
    invalid: false,
    onPick() {},
    onPosition() {
      updates++;
    },
    onDragging(v) {
      dragging = v;
    },
  };
  runtime.update(plan, action);
  const original = camera.position.clone();
  pointer(canvas, "pointerdown", 1, 400, 300);
  pointer(canvas, "pointermove", 1, 420, 300);
  assert.equal(controls.enabled, false);
  assert.equal(dragging, true);
  assert.deepEqual(camera.position, original);
  pointer(canvas, "pointerdown", 2, 500, 300);
  const before = updates;
  pointer(canvas, "pointermove", 2, 560, 300);
  assert.equal(updates, before);
  assert.notDeepEqual(camera.position, original);
  pointer(canvas, "pointerup", 2, 560, 300);
  pointer(canvas, "pointerup", 1, 420, 300);
  assert.equal(controls.enabled, true);
  assert.equal(dragging, false);
  runtime.dispose();
});
test("global calibration moves furniture with the plan but preserves the dimensions chosen by the user", () => {
  const editor = new GeometryEditor(plan);
  const scaled = editor.execute(planScaleCommands(plan, 2, { x: 0, z: 0 }));
  assert.equal(scaled.furniture[0].x, 6);
  assert.equal(scaled.furniture[0].z, 5);
  assert.equal(scaled.furniture[0].width, bed.width);
  assert.equal(scaled.furniture[0].length, bed.length);
  assert.deepEqual(editor.undo(), plan);
});

test("a tap selects visible furniture; Escape cancels a pending transformation", () => {
  const { runtime, canvas } = setup();
  let picked = null,
    cancelled = false;
  const action = {
    enabled: true,
    selectedId: null,
    draft: null,
    placing: false,
    invalid: false,
    onPick(id) {
      picked = id;
    },
    onPosition() {},
    onDragging() {},
    onCancel() {
      cancelled = true;
    },
  };
  runtime.update(plan, action);
  pointer(canvas, "pointerdown", 1, 400, 300);
  pointer(canvas, "pointerup", 1, 400, 300);
  assert.equal(picked, "bed");
  runtime.update(plan, { ...action, placing: true, draft: bed });
  const event = new Event("keydown", { cancelable: true });
  Object.assign(event, { key: "Escape" });
  canvas.dispatchEvent(event);
  assert.equal(cancelled, true);
  assert.equal(event.defaultPrevented, true);
  runtime.dispose();
});

test("right/middle camera gestures leave a pending item untouched and restore camera bindings on exit", () => {
  const { runtime, canvas, controls } = setup();
  controls.mouseButtons = {
    LEFT: THREE.MOUSE.ROTATE,
    MIDDLE: THREE.MOUSE.DOLLY,
    RIGHT: THREE.MOUSE.PAN,
  };
  let positions = 0,
    picks = 0;
  const action = {
    enabled: true,
    selectedId: null,
    draft: bed,
    placing: true,
    invalid: false,
    onPick() {
      picks++;
    },
    onPosition() {
      positions++;
    },
    onDragging() {},
  };
  runtime.update(plan, action);
  assert.equal(controls.mouseButtons.RIGHT, THREE.MOUSE.ROTATE);
  assert.equal(controls.mouseButtons.MIDDLE, THREE.MOUSE.PAN);
  for (const button of [1, 2]) {
    for (const type of ["pointerdown", "pointermove", "pointerup"]) {
      const e = new Event(type, { cancelable: true });
      Object.assign(e, {
        pointerId: 1,
        button,
        buttons: type === "pointerup" ? 0 : button === 1 ? 4 : 2,
        clientX: 400,
        clientY: 300,
      });
      canvas.dispatchEvent(e);
      assert.equal(e.defaultPrevented, false);
    }
  }
  assert.equal(positions, 0);
  assert.equal(picks, 0);
  assert.equal(controls.enabled, true);
  runtime.update(plan, {
    ...action,
    enabled: false,
    placing: false,
    draft: null,
  });
  assert.equal(controls.mouseButtons.RIGHT, THREE.MOUSE.PAN);
  assert.equal(controls.mouseButtons.MIDDLE, THREE.MOUSE.DOLLY);
  runtime.dispose();
});

test("tapping empty space deselects; orbit dragging empty space does not move an already positioned draft", () => {
  const { runtime, canvas } = setup();
  let selected = "bed",
    positions = 0;
  const action = {
    enabled: true,
    selectedId: "bed",
    draft: null,
    placing: false,
    invalid: false,
    onPick(id) {
      selected = id;
    },
    onPosition() {
      positions++;
    },
    onDragging() {},
  };
  runtime.update(plan, action);
  pointer(canvas, "pointerdown", 1, 10, 10);
  pointer(canvas, "pointerup", 1, 10, 10);
  assert.equal(selected, null);
  runtime.update(plan, { ...action, draft: bed, placing: true });
  pointer(canvas, "pointerdown", 2, 10, 10);
  pointer(canvas, "pointermove", 2, 70, 10);
  pointer(canvas, "pointerup", 2, 70, 10);
  assert.equal(positions, 0);
  runtime.dispose();
});

test("primary press combined with RMB camera look cannot place or pick furniture", () => {
  const { runtime, canvas } = setup();
  let positions = 0,
    picks = 0;
  runtime.update(plan, {
    enabled: true,
    selectedId: null,
    draft: bed,
    placing: true,
    invalid: false,
    onPick() {
      picks++;
    },
    onPosition() {
      positions++;
    },
    onDragging() {},
  });
  for (const type of ["pointerdown", "pointermove", "pointerup"]) {
    const e = new Event(type, { cancelable: true });
    Object.assign(e, {
      pointerId: 1,
      button: type === "pointermove" ? -1 : 0,
      buttons: type === "pointerup" ? 2 : 3,
      clientX: 400,
      clientY: 300,
    });
    canvas.dispatchEvent(e);
    assert.equal(e.defaultPrevented, false);
  }
  assert.equal(positions, 0);
  assert.equal(picks, 0);
  runtime.dispose();
});
