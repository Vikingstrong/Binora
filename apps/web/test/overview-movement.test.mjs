import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  moveOverview,
  bindOverviewMovement,
} from "../src/components/viewer/overview-movement.ts";
function camera(position = [0, 5, 5], target = new THREE.Vector3()) {
  const c = new THREE.PerspectiveCamera();
  c.position.set(...position);
  c.lookAt(target);
  return c;
}
test("WASD translates the orbit target and camera together, preserving height, direction and distance", () => {
  const target = new THREE.Vector3(),
    c = camera(),
    offset = c.position.clone().sub(target),
    rotation = c.quaternion.clone();
  assert.equal(moveOverview(c, target, new Set(["KeyW"]), 0.05), true);
  assert.ok(c.position.z < 5);
  assert.equal(c.position.y, 5);
  assert.equal(target.y, 0);
  assert.ok(c.position.clone().sub(target).distanceTo(offset) < 1e-12);
  assert.ok(c.quaternion.equals(rotation));
  moveOverview(c, target, new Set(["KeyS"]), 0.05);
  assert.ok(target.length() < 1e-12);
  moveOverview(c, target, new Set(["KeyD"]), 0.05);
  assert.ok(c.position.x > 0);
  moveOverview(c, target, new Set(["KeyA"]), 0.05);
  assert.ok(target.length() < 1e-12);
});
test("diagonals normalize, opposite keys cancel, top views and rotated cameras retain usable directions", () => {
  const t = new THREE.Vector3(),
    c = camera();
  moveOverview(c, t, new Set(["KeyW", "KeyD"]), 0.05);
  assert.ok(Math.abs(t.length() - 0.15) < 1e-12);
  const before = t.clone();
  assert.equal(moveOverview(c, t, new Set(["KeyW", "KeyS"]), 0.05), false);
  assert.ok(t.equals(before));
  const top = camera([0, 5, 0.00001]),
    topTarget = new THREE.Vector3();
  moveOverview(top, topTarget, new Set(["KeyW"]), 0.05);
  assert.ok(topTarget.z < -0.149);
  const rotated = camera([5, 3, 0]),
    rt = new THREE.Vector3();
  moveOverview(rotated, rt, new Set(["KeyW"]), 0.05);
  assert.ok(rt.x < -0.149);
  assert.ok(Math.abs(rt.z) < 1e-10);
  assert.equal(moveOverview(c, t, new Set(["KeyW"]), NaN), false);
  assert.equal(moveOverview(c, t, new Set(["KeyW"]), -1), false);
  const clamped = new THREE.Vector3();
  moveOverview(camera(), clamped, new Set(["KeyW"]), 10);
  assert.ok(Math.abs(clamped.length() - 0.15) < 1e-12);
});
test("binding ignores forms/modifiers/disabled mode, stops on blur and visibility, and has no idle RAF", () => {
  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
  };
  const win = new EventTarget(),
    doc = new EventTarget(),
    canvas = new EventTarget(),
    form = new EventTarget(),
    frames = new Map();
  let id = 0,
    draws = 0;
  Object.assign(doc, { activeElement: canvas, visibilityState: "visible" });
  Object.assign(globalThis, {
    window: win,
    document: doc,
    requestAnimationFrame: (cb) => {
      frames.set(++id, cb);
      return id;
    },
    cancelAnimationFrame: (key) => frames.delete(key),
  });
  const press = (type, code, extra = {}) => {
    const e = new Event(type, { cancelable: true });
    Object.assign(e, { code, ...extra });
    canvas.dispatchEvent(e);
    return e;
  };
  const tick = (time) => {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((cb) => cb(time));
  };
  try {
    let enabled = true;
    const c = camera(),
      target = new THREE.Vector3(),
      dispose = bindOverviewMovement(
        c,
        { target, update() {} },
        canvas,
        () => draws++,
        () => enabled,
      );
    assert.equal(frames.size, 0);
    press("keydown", "KeyW", { ctrlKey: true });
    assert.equal(frames.size, 0);
    doc.activeElement = form;
    press("keydown", "KeyW");
    assert.equal(frames.size, 0);
    doc.activeElement = canvas;
    enabled = false;
    press("keydown", "KeyW");
    assert.equal(frames.size, 0);
    enabled = true;
    assert.equal(press("keydown", "KeyW").defaultPrevented, true);
    tick(10);
    tick(60);
    assert.equal(draws, 1);
    assert.ok(target.z < 0);
    canvas.dispatchEvent(new Event("blur"));
    assert.equal(frames.size, 0);
    press("keydown", "KeyD");
    tick(100);
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    assert.equal(frames.size, 0);
    doc.visibilityState = "visible";
    press("keydown", "KeyD");
    const up = new Event("keyup");
    Object.assign(up, { code: "KeyD" });
    win.dispatchEvent(up);
    assert.equal(frames.size, 0);
    press("keydown", "KeyA");
    dispose();
    assert.equal(frames.size, 0);
    press("keydown", "KeyW");
    assert.equal(frames.size, 0);
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  }
});

test("Q/E moves camera and orbit target vertically without changing their relative view", () => {
  const target = new THREE.Vector3(),
    c = camera(),
    offset = c.position.clone().sub(target);
  assert.equal(moveOverview(c, target, new Set(["KeyE"]), 0.05), true);
  assert.ok(target.y > 0);
  assert.ok(c.position.clone().sub(target).distanceTo(offset) < 1e-12);
  moveOverview(c, target, new Set(["KeyQ"]), 0.05);
  assert.ok(target.length() < 1e-12);
});
