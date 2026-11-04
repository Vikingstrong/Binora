import { test } from "node:test";
import assert from "node:assert/strict";
import { parseGeometry, generateWallSegments } from "../src/index.ts";
import { GeometryEditor } from "../src/editor.ts";
const plan = {
  version: 1,
  units: "m",
  defaults: { height: 2.8, thickness: 0.2 },
  points: [
    { id: "a", x: 0, z: 0 },
    { id: "b", x: 8, z: 0 },
  ],
  walls: [
    {
      id: "wall_part_0",
      startPointId: "a",
      endPointId: "b",
      doors: [
        {
          offset: 1,
          width: 1,
          height: 2,
          type: "interior",
          materials: {
            leaf: { id: "oak", width: 0.2, height: 1.2, rotation: 90 },
            frame: { id: "white" },
          },
        },
      ],
      windows: [
        {
          offset: 4,
          width: 1.5,
          height: 1.2,
          sill: 1,
          material: { id: "graphite" },
        },
      ],
      materials: {
        sideB: { id: "tile", width: 0.6, height: 0.6 },
        sideA: { id: "plaster" },
      },
    },
  ],
  materials: {
    wall: { id: "sand" },
    floor: { id: "oak" },
    doorLeaf: { id: "walnut" },
    doorFrame: { id: "white" },
    windowFrame: { id: "graphite" },
  },
};
test("material assignments survive JSON roundtrip, clone independently and move with openings", () => {
  const parsed = parseGeometry(plan);
  assert.deepEqual(parseGeometry(JSON.parse(JSON.stringify(parsed))), parsed);
  parsed.walls[0].doors[0].materials.leaf.id = "white";
  assert.equal(plan.walls[0].doors[0].materials.leaf.id, "oak");
  const editor = new GeometryEditor(plan);
  const doors = editor.geometry.walls[0].doors;
  editor.execute([
    {
      type: "setDoors",
      id: "wall_part_0",
      doors: doors.map((d) => ({ ...d, offset: 2 })),
    },
  ]);
  assert.equal(editor.geometry.walls[0].doors[0].materials.leaf.id, "oak");
  editor.execute([{ type: "setWallLength", id: "wall_part_0", length: 10 }]);
  assert.deepEqual(editor.geometry.materials, plan.materials);
  assert.equal(editor.geometry.walls[0].windows[0].material.id, "graphite");
});
test("materials participate in atomic history and invalid input leaves redo intact", () => {
  const editor = new GeometryEditor(plan),
    before = editor.exportJSON();
  editor.execute([
    {
      type: "setMaterials",
      materials: { ...plan.materials, floor: { id: "tile", rotation: 90 } },
    },
    {
      type: "setWallMaterials",
      id: "wall_part_0",
      materials: { sideA: { id: "oak" } },
    },
  ]);
  const after = editor.exportJSON();
  assert.notEqual(after, before);
  assert.equal(editor.undo() && editor.exportJSON(), before);
  assert.throws(() =>
    editor.execute([
      { type: "setMaterials", materials: { wall: { id: "unknown" } } },
    ]),
  );
  editor.redo();
  assert.equal(editor.exportJSON(), after);
  editor.undo();
  editor.execute([{ type: "setMaterials", materials: null }]);
  assert.equal(editor.geometry.materials, undefined);
});
test("strict validation rejects unknown ids, external URLs, invalid scales, rotations and nested fields", () => {
  for (const value of [
    { id: "missing" },
    { id: "oak", url: "https://example.com/image" },
    { id: "oak", width: 0 },
    { id: "oak", width: NaN },
    { id: "oak", width: Infinity },
    { id: "oak", height: 101 },
    { id: "oak", width: 0.001 },
    { id: "oak", rotation: 45 },
    { id: "oak", rotation: "90" },
    null,
  ]) {
    assert.throws(() => parseGeometry({ ...plan, materials: { wall: value } }));
    assert.throws(() =>
      parseGeometry({
        ...plan,
        walls: [{ ...plan.walls[0], materials: { sideA: value } }],
      }),
    );
    assert.throws(() =>
      parseGeometry({
        ...plan,
        walls: [
          {
            ...plan.walls[0],
            doors: [{ ...plan.walls[0].doors[0], materials: { leaf: value } }],
          },
        ],
      }),
    );
    assert.throws(() =>
      parseGeometry({
        ...plan,
        walls: [
          {
            ...plan.walls[0],
            windows: [{ ...plan.walls[0].windows[0], material: value }],
          },
        ],
      }),
    );
  }
  assert.throws(() =>
    parseGeometry({ ...plan, materials: { glass: { id: "white" } } }),
  );
  assert.throws(() =>
    parseGeometry({
      ...plan,
      walls: [{ ...plan.walls[0], materials: { side1: { id: "oak" } } }],
    }),
  );
});
test("legacy plans retain their original shape and segments identify their wall without parsing IDs", () => {
  const legacy = { ...plan };
  delete legacy.materials;
  legacy.walls = [{ id: "wall_part_0", startPointId: "a", endPointId: "b" }];
  assert.deepEqual(parseGeometry(legacy), legacy);
  assert.ok(
    generateWallSegments(plan).every((p) => p.wallId === "wall_part_0"),
  );
});
