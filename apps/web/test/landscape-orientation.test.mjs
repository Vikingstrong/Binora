import { test } from "node:test";
import assert from "node:assert/strict";
import { createLandscapeLock } from "../src/components/viewer/landscape-orientation.ts";

test("requests landscape once per fullscreen entry and releases only its own successful lock", async () => {
  const requests = [];
  let releases = 0;
  const lock = createLandscapeLock({
    async lock(value) {
      requests.push(value);
    },
    unlock() {
      releases++;
    },
  });
  await lock.enter();
  await lock.enter();
  assert.deepEqual(requests, ["landscape"]);
  lock.leave();
  lock.leave();
  assert.equal(releases, 1);
  await lock.enter();
  lock.dispose();
  assert.deepEqual(requests, ["landscape", "landscape"]);
  assert.equal(releases, 2);
  await lock.enter();
  assert.equal(requests.length, 2);
});

test("unsupported or rejected orientation requests do not block the viewer or unlock other orientations", async () => {
  const missing = createLandscapeLock(undefined);
  await missing.enter();
  missing.dispose();
  let releases = 0;
  const denied = createLandscapeLock({
    async lock() {
      throw Error("NotAllowedError");
    },
    unlock() {
      releases++;
    },
  });
  await denied.enter();
  denied.leave();
  denied.dispose();
  assert.equal(releases, 0);
});

test("a lock completing after exit/unmount is released", async () => {
  let finish,
    releases = 0;
  const lock = createLandscapeLock({
    lock() {
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
    unlock() {
      releases++;
    },
  });
  const pending = lock.enter();
  lock.dispose();
  finish();
  await pending;
  assert.equal(releases, 1);
});

test("a late completion cannot unlock a newer viewer", async () => {
  let finish,
    releases = 0;
  const old = createLandscapeLock({
    lock() {
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
    unlock() {
      releases++;
    },
  });
  const pending = old.enter();
  old.dispose();
  const next = createLandscapeLock({
    async lock() {},
    unlock() {
      releases++;
    },
  });
  await next.enter();
  finish();
  await pending;
  assert.equal(releases, 0);
  next.dispose();
  assert.equal(releases, 1);
});
