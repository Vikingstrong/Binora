import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  turnEditorCamera,
  bindEditorCamera,
} from "../src/components/viewer/editor-camera.ts";

test("editor mouse look turns in place, preserves view distance and clamps pitch", () => {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(2, 3, 5);
  const target = new THREE.Vector3(2, 3, 0),
    position = camera.position.clone();
  turnEditorCamera(camera, target, 100, -50);
  assert.ok(camera.position.equals(position));
  assert.ok(Math.abs(target.distanceTo(position) - 5) < 1e-10);
  assert.ok(target.x > position.x);
  assert.ok(target.y > position.y);
  turnEditorCamera(camera, target, 0, -10000);
  assert.ok(Math.abs(Math.asin((target.y - position.y) / 5) - 1.5) < 1e-10);
});

test("RMB owns camera look only while held; blur/cancel restores object controls and context menu", () => {
  const previous = { document: globalThis.document, window: globalThis.window };
  const doc = new EventTarget(),
    win = new EventTarget();
  doc.visibilityState = "visible";
  globalThis.document = doc;
  globalThis.window = win;
  class Canvas extends EventTarget {
    captures = new Set();
    focus() {
      doc.activeElement = this;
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
  }
  const canvas = new Canvas(),
    camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 3, 5);
  const controls = {
    enabled: true,
    target: new THREE.Vector3(0, 3, 0),
    update() {},
  };
  let enabled = true,
    draws = 0;
  const stop = bindEditorCamera(
    camera,
    controls,
    canvas,
    () => draws++,
    () => enabled,
  );
  const send = (type, button = 2, buttons = 2, x = 10) => {
    const e = new Event(type, { cancelable: true });
    Object.assign(e, {
      pointerType: "mouse",
      pointerId: 7,
      button,
      buttons,
      clientX: x,
      clientY: 10,
    });
    canvas.dispatchEvent(e);
    return e;
  };
  try {
    assert.equal(send("pointerdown", 0, 1).defaultPrevented, false);
    assert.equal(send("pointerdown", 2, 3).defaultPrevented, false);
    assert.equal(send("pointerdown").defaultPrevented, true);
    assert.equal(controls.enabled, false);
    send("pointerup", 0, 2);
    assert.equal(controls.enabled, false);
    send("pointermove", -1, 2, 40);
    assert.equal(draws, 1);
    assert.equal(send("pointerup", 2, 0).defaultPrevented, true);
    assert.equal(controls.enabled, true);
    send("pointerdown");
    win.dispatchEvent(new Event("blur"));
    assert.equal(controls.enabled, true);
    assert.equal(canvas.captures.size, 0);
    send("pointerdown");
    send("pointercancel", 2, 0);
    assert.equal(controls.enabled, true);
    enabled = false;
    assert.equal(send("pointerdown").defaultPrevented, false);
    const context = new Event("contextmenu", { cancelable: true });
    canvas.dispatchEvent(context);
    assert.equal(context.defaultPrevented, false);
  } finally {
    stop();
    Object.assign(globalThis, previous);
  }
});
