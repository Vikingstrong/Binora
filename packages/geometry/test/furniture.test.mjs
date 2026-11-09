import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FURNITURE_CATALOG,
  parseGeometry,
  parseFurniture,
  furniturePlacementCheck,
  furnitureFootprint,
  furnitureBox,
  reconcileFurniture,
  snapFurniture,
} from "../src/index.ts";
import { GeometryEditor } from "../src/editor.ts";
const outline = [
  { x: 0, z: 0 },
  { x: 6, z: 0 },
  { x: 6, z: 5 },
  { x: 0, z: 5 },
];
const core = {
  version: 1,
  units: "m",
  defaults: { height: 2.8, thickness: 0.2 },
  points: outline.map((p, i) => ({ ...p, id: `p${i}` })),
  walls: outline.map((p, i) => ({
    id: `w${i}`,
    startPointId: `p${i}`,
    endPointId: `p${(i + 1) % 4}`,
  })),
  floor: { outline },
};
const item = {
  id: "bed",
  model: "bed-double",
  x: 3,
  z: 2,
  width: 1.6,
  length: 2,
  yaw: 0,
};
test("catalogue contains the agreed variants and valid floor-bound dimensions", () => {
  assert.equal(FURNITURE_CATALOG.length, 9);
  for (const m of FURNITURE_CATALOG) {
    const f = { ...item, model: m.id, width: m.width, length: m.length };
    assert.deepEqual(parseFurniture([f]), [f]);
    const b = furnitureBox(f);
    assert.equal(b.position[1] - b.size[1] / 2, 0);
  }
});
test("strict furniture parser rejects private/unknown/height fields, invalid IDs, variants, dimensions and limits", () => {
  for (const patch of [
    { model: "external" },
    { width: 0 },
    { length: NaN },
    { yaw: Infinity },
    { x: 10001 },
    { y: 2 },
    { height: 10 },
    { url: "https://example.com" },
    { review: false },
    { id: "" },
    { width: "1" },
  ])
    assert.throws(() => parseFurniture([{ ...item, ...patch }]));
  assert.throws(() => parseFurniture([item, item]));
  assert.throws(() =>
    parseFurniture(
      Array.from({ length: 129 }, (_, i) => ({ ...item, id: `f${i}` })),
    ),
  );
  assert.deepEqual(parseGeometry({ ...core, furniture: [item] }).furniture, [
    item,
  ]);
});
test("placements consider rotated physical wall faces and exact floor coverage, allowing contact", () => {
  const check = furniturePlacementCheck(core);
  assert.equal(check(item).error, null);
  assert.equal(check({ ...item, x: 0.9 }).error, null);
  assert.match(check({ ...item, x: 0.8 }).error, /стену/);
  assert.match(check({ ...item, x: 6 }).error, /пола/);
  assert.equal(check({ ...item, yaw: Math.PI / 3 }).error, null);
});
test("concave floors reject an edge cutting across a missing region, not only outside vertices", () => {
  const floor = {
    outline: [
      { x: 0, z: 0 },
      { x: 6, z: 0 },
      { x: 6, z: 5 },
      { x: 4, z: 5 },
      { x: 4, z: 2 },
      { x: 2, z: 2 },
      { x: 2, z: 5 },
      { x: 0, z: 5 },
    ],
  };
  assert.match(
    furniturePlacementCheck({ ...core, floor })({
      ...item,
      x: 3,
      z: 3,
      width: 5,
      length: 0.5,
    }).error,
    /пола/,
  );
});
test("rug overlap is allowed; bulky furniture overlap is advisory and door clearance is reported", () => {
  const check = furniturePlacementCheck({
    ...core,
    walls: core.walls.map((w) =>
      w.id === "w0"
        ? {
            ...w,
            doors: [{ offset: 2, width: 1, height: 2.1, type: "interior" }],
          }
        : w,
    ),
  });
  assert.deepEqual(
    check(item, [{ ...item, id: "rug", model: "rug" }]).warnings,
    [],
  );
  assert.ok(check(item, [{ ...item, id: "another" }]).warnings.length);
  assert.ok(
    check({ ...item, x: 2.5, z: 0.6, width: 0.6, length: 0.6 }).warnings.some(
      (w) => w.includes("двери"),
    ),
  );
});
test("furniture changes use shared JSON/history; wall edits preserve invalid placement for repair", () => {
  const editor = new GeometryEditor(core),
    withBed = editor.execute([{ type: "setFurniture", furniture: [item] }]);
  assert.deepEqual(JSON.parse(editor.exportJSON()), withBed);
  assert.deepEqual(editor.undo(), core);
  assert.deepEqual(editor.redo(), withBed);
  const moved = editor.execute([
    { type: "setFurniture", furniture: [{ ...item, x: 5.8 }] },
  ]);
  assert.equal(moved.furniture[0].review, true);
  assert.deepEqual(editor.undo(), withBed);
  const changed = {
    ...withBed,
    floor: {
      outline: [
        { x: 0, z: 0 },
        { x: 2, z: 0 },
        { x: 2, z: 2 },
        { x: 0, z: 2 },
      ],
    },
  };
  assert.equal(reconcileFurniture(changed)[0].review, true);
  assert.deepEqual(withBed.furniture, [item]);
});
test("snapping uses the footprint edge and finite wall face, not the furniture centre", () => {
  const snapped = snapFurniture(core, {
    ...item,
    x: 1.7,
    z: 1.16,
    width: 1,
    length: 2,
  });
  assert.ok(Math.abs(snapped.z - 1.1) < 1e-8);
  const far = { ...item, x: 40, z: 40 };
  assert.deepEqual(snapFurniture(core, far), far);
  assert.equal(furnitureFootprint(item).length, 4);
});

test("nearly straight traced walls with thin junctions allow valid furniture and still block wall intersections", () => {
  const plan = {
    version: 1,
    units: "m",
    defaults: { height: 2.8, thickness: 0.2 },
    points: [
      { id: "a", x: 0, z: 0 },
      { id: "b", x: 3, z: 0 },
      { id: "c", x: 6, z: 0.001 },
    ],
    walls: [
      { id: "ab", startPointId: "a", endPointId: "b" },
      { id: "bc", startPointId: "b", endPointId: "c" },
    ],
    floor: {
      outline: [
        { x: -1, z: -1 },
        { x: 7, z: -1 },
        { x: 7, z: 5 },
        { x: -1, z: 5 },
      ],
    },
  };
  const check = furniturePlacementCheck(plan);
  assert.equal(check({ ...item, z: 3 }).error, null);
  assert.match(check({ ...item, z: 0.2 }).error, /стену/);
  assert.doesNotThrow(() =>
    parseGeometry({ ...plan, furniture: [{ ...item, z: 3 }] }),
  );
});
