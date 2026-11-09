import { test } from "node:test";
import assert from "node:assert/strict";
import { roomCalibration } from "../src/components/geometry/room-calibration.ts";
import { roomDimensions } from "../src/components/geometry/room-dimensions.ts";
import { planScaleCommands } from "../src/components/geometry/plan-scale.ts";
import { GeometryEditor } from "../../../packages/geometry/src/editor.ts";
import {
  parseGeometry,
  roomArea,
} from "../../../packages/geometry/src/index.ts";
const rect = (x, z, w, h) => [
  { x, z },
  { x: x + w, z },
  { x: x + w, z: z + h },
  { x, z: z + h },
];
const room = (id, outline, referenceArea) => ({
  id,
  name: id,
  type: "other",
  outline,
  ...(referenceArea === undefined ? {} : { referenceArea }),
});
const base = {
  version: 1,
  units: "m",
  defaults: { height: 2.8, thickness: 0.2 },
  points: [],
  walls: [],
  floor: { outline: rect(0, 0, 10, 8) },
};
test("one global scale matches reference sum; preserves room ratios, reference areas and undo/JSON", () => {
  const plan = parseGeometry({
    ...base,
    rooms: [
      room("a", rect(0.1, 0.1, 2, 2), 8),
      room("b", rect(3, 0.1, 2, 3), 12),
      room("c", rect(6, 0.1, 2, 2)),
    ],
  });
  const before = structuredClone(plan),
    proposal = roomCalibration(plan);
  assert.equal(proposal.included, 2);
  assert.equal(proposal.factor, Math.sqrt(2));
  const editor = new GeometryEditor(plan),
    after = editor.execute(
      planScaleCommands(plan, proposal.factor, { x: 0, z: 0 }),
    );
  assert.ok(Math.abs(roomArea(after.rooms[0].outline) - 8) < 1e-8);
  assert.ok(Math.abs(roomArea(after.rooms[1].outline) - 12) < 1e-8);
  assert.ok(Math.abs(roomArea(after.rooms[2].outline) - 8) < 1e-8);
  assert.equal(after.rooms[0].referenceArea, 8);
  assert.equal(after.defaults.height, 2.8);
  assert.deepEqual(JSON.parse(editor.exportJSON()), after);
  assert.deepEqual(editor.undo(), before);
  assert.deepEqual(editor.redo(), after);
  assert.deepEqual(plan, before);
  assert.ok(Math.abs(roomCalibration(after).factor - 1) < 1e-10);
});
test("review rooms never contribute; conflicting reference ratios retain visible residuals", () => {
  const a = room("a", rect(0, 0, 2, 2), 8),
    b = room("b", rect(3, 0, 2, 3), 6);
  const plan = {
    ...base,
    rooms: [a, b, { ...room("review", rect(0, 0, 1, 1), 999), review: true }],
  };
  const result = roomCalibration(plan);
  assert.equal(result.included, 2);
  assert.ok(Math.abs(result.factor ** 2 - 1.4) < 1e-10);
  assert.notEqual(roomArea(a.outline) * result.factor ** 2, a.referenceArea);
  assert.equal(roomCalibration({ ...base, rooms: [] }), null);
  assert.equal(
    roomCalibration({ ...base, rooms: [{ ...a, review: true }] }),
    null,
  );
});
test("reference area is separate metadata with strict server parser validation and removable through history", () => {
  for (const referenceArea of [0, -1, NaN, Infinity, "12", null, 400000001])
    assert.throws(
      () =>
        parseGeometry({
          ...base,
          rooms: [room("a", rect(1, 1, 2, 2), referenceArea)],
        }),
      /referenceArea/,
    );
  const plan = parseGeometry({
    ...base,
    rooms: [room("a", rect(1, 1, 2, 2), 12)],
  });
  assert.equal(roomArea(plan.rooms[0].outline), 4);
  assert.throws(() =>
    parseGeometry({ ...base, rooms: [{ ...plan.rooms[0], area: 12 }] }),
  );
  const { referenceArea, ...without } = plan.rooms[0];
  assert.equal(referenceArea, 12);
  const editor = new GeometryEditor(plan);
  assert.equal(
    editor.execute([{ type: "setRooms", rooms: [without] }]).rooms[0]
      .referenceArea,
    undefined,
  );
  assert.equal(editor.undo().rooms[0].referenceArea, 12);
});
const wallOutline = rect(0, 0, 4, 3);
const walled = {
  ...base,
  points: wallOutline.map((p, i) => ({ ...p, id: `p${i}` })),
  walls: wallOutline.map((p, i) => ({
    id: `w${i}`,
    startPointId: `p${i}`,
    endPointId: `p${(i + 1) % 4}`,
  })),
};
const inner = room("inside", rect(0.1, 0.1, 3.8, 2.8));
test("clear dimensions are between wall faces, including rotated rooms, never centre lines", () => {
  const check = (plan, r) => {
    const dims = roomDimensions(plan, r);
    assert.equal(dims.length, 2);
    assert.ok(dims.some((m) => Math.abs(m.length - 3.8) < 1e-8));
    assert.ok(dims.some((m) => Math.abs(m.length - 2.8) < 1e-8));
  };
  check(walled, inner);
  const rotate = (p) => ({
    x: 100 + p.x * Math.cos(0.45) - p.z * Math.sin(0.45),
    z: 50 + p.x * Math.sin(0.45) + p.z * Math.cos(0.45),
  });
  check(
    { ...walled, points: walled.points.map((p) => ({ ...p, ...rotate(p) })) },
    { ...inner, outline: inner.outline.map(rotate) },
  );
  assert.deepEqual(roomDimensions(walled, { ...inner, review: true }), []);
  assert.deepEqual(
    roomDimensions({ ...base, walls: [], points: [] }, inner),
    [],
  );
});
test("free room boundaries and door gaps are not wall surfaces; manual measurement stays in room", () => {
  assert.deepEqual(
    roomDimensions(walled, room("free", rect(0.5, 0.5, 2, 1))),
    [],
  );
  const withDoor = {
    ...walled,
    walls: walled.walls.map((w) =>
      w.id === "w0"
        ? { ...w, doors: [{ offset: 1, width: 2, height: 2.1 }] }
        : w,
    ),
  };
  assert.equal(roomDimensions(withDoor, inner).length, 1);
  assert.equal(roomDimensions(walled, inner, { x: 0.2, z: 1 }).length, 1);
  assert.deepEqual(roomDimensions(walled, inner, { x: 9, z: 9 }), []);
});

test("concave room cross-sections end at the nearest wall rather than spanning a notch", () => {
  const shell = [
    { x: 0, z: 0 },
    { x: 4, z: 0 },
    { x: 4, z: 2 },
    { x: 2, z: 2 },
    { x: 2, z: 4 },
    { x: 0, z: 4 },
  ];
  const r = room("concave", [
    { x: 0.1, z: 0.1 },
    { x: 3.9, z: 0.1 },
    { x: 3.9, z: 1.9 },
    { x: 1.9, z: 1.9 },
    { x: 1.9, z: 3.9 },
    { x: 0.1, z: 3.9 },
  ]);
  const plan = {
    ...base,
    points: shell.map((p, i) => ({ ...p, id: `p${i}` })),
    walls: shell.map((p, i) => ({
      id: `w${i}`,
      startPointId: `p${i}`,
      endPointId: `p${(i + 1) % shell.length}`,
    })),
  };
  const upper = roomDimensions(plan, r, { x: 0.2, z: 3 });
  assert.equal(upper.length, 1);
  assert.ok(Math.abs(upper[0].length - 1.8) < 1e-8);
  const lower = roomDimensions(plan, r, { x: 0.2, z: 1 });
  assert.equal(lower.length, 1);
  assert.ok(Math.abs(lower[0].length - 3.8) < 1e-8);
});

test("invalid global scale is atomic and retains reference values and redo", () => {
  const original = parseGeometry({
    ...base,
    rooms: [room("a", rect(1, 1, 2, 2), 12)],
  });
  const editor = new GeometryEditor(original);
  editor.execute(planScaleCommands(original, 2, { x: 0, z: 0 }));
  editor.undo();
  assert.throws(() =>
    editor.execute(planScaleCommands(original, 100000, { x: 0, z: 0 })),
  );
  assert.deepEqual(editor.geometry, original);
  assert.equal(editor.redo().rooms[0].referenceArea, 12);
});
