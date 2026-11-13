import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateEnvironment,
  defaultPlacements,
  parseEnvironment,
  parsePlacements,
  placementBounds,
  projectToApartment,
  projectSeed,
} from "../src/project-environment.ts";
const buildings = defaultPlacements(["a", "b"]);
test("server snapshots are deterministic, bounded, varied and survive JSON roundtrip", () => {
  for (const seed of [0, 1, 2, 4294967295]) {
    const e = generateEnvironment(seed, buildings);
    assert.deepEqual(generateEnvironment(seed, buildings), e);
    assert.deepEqual(parseEnvironment(JSON.parse(JSON.stringify(e))), e);
    assert.ok(e.objects.length < 100);
  }
  assert.notDeepEqual(
    generateEnvironment(1, buildings),
    generateEnvironment(2, buildings),
  );
  assert.equal(projectSeed("p"), projectSeed("p"));
  assert.notEqual(projectSeed("p"), projectSeed("other"));
});
test("roads and decorative lots never intersect rotated project reservations; perimeter roads are connected", () => {
  const bs = [
    { ...buildings[0], x: 0, z: 0, yaw: 40 },
    { ...buildings[1], x: 110, z: 50, yaw: -25 },
  ];
  for (let seed = 0; seed < 20; seed++) {
    const e = generateEnvironment(seed, bs);
    for (const b of bs) {
      const a = placementBounds(b);
      for (const o of e.objects) {
        const overlap =
          a.minX < o.x + o.width / 2 &&
          a.maxX > o.x - o.width / 2 &&
          a.minZ < o.z + o.length / 2 &&
          a.maxZ > o.z - o.length / 2;
        assert.equal(overlap, false, `${o.kind} on building`);
      }
    }
    const roads = e.objects.filter((o) => o.kind === "road");
    assert.equal(roads.length, 4);
    for (const a of roads)
      assert.equal(
        roads.filter(
          (b) =>
            b !== a &&
            Math.abs(a.x - b.x) <= (a.width + b.width) / 2 &&
            Math.abs(a.z - b.z) <= (a.length + b.length) / 2,
        ).length,
        2,
      );
  }
});
test("strict inputs reject foreign fields, non-finite dimensions and overlapping rotated reservations", () => {
  for (const patch of [
    { x: NaN },
    { yaw: 181 },
    { floorHeight: 0 },
    { width: 81 },
    { model: "external" },
    { id: "" },
  ])
    assert.throws(() => parsePlacements([{ ...buildings[0], ...patch }]));
  assert.throws(() =>
    parsePlacements([
      buildings[0],
      { ...buildings[1], x: buildings[0].x, z: buildings[0].z },
    ]),
  );
  const e = generateEnvironment(3, buildings);
  e.objects[0].x += 1;
  assert.throws(() => parseEnvironment(e));
  assert.throws(() => generateEnvironment(Infinity, buildings));
});
test("adding buildings preserves previous poses; project-to-apartment coordinates preserve the shared world", () => {
  const edited = [{ ...buildings[0], yaw: 90, x: 12, z: 20 }];
  const next = defaultPlacements(["a", "c"], edited);
  assert.deepEqual(next[0], edited[0]);
  const center = { x: 8, z: 14 };
  assert.deepEqual(projectToApartment(12, 20, edited[0], center), center);
  const point = projectToApartment(22, 20, edited[0], center);
  assert.ok(Math.abs(point.x - 8) < 1e-10);
  assert.ok(Math.abs(point.z - 24) < 1e-10);
  // Reconstruct the same world point from two floor plans with different local origins.
  const other = projectToApartment(22, 20, edited[0], { x: 100, z: 200 });
  assert.ok(Math.abs(other.x - 100) < 1e-10);
  assert.equal(other.z, 210);
});
