import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GeometryEditor, applyCommands, snapPosition, EditorCommandError } from '../src/editor.ts';
import { parseGeometry, generateWallBoxes } from '../src/index.ts';
const empty = () => ({ version: 1, units: 'm', defaults: { height: 2.8, thickness: 0.2 }, points: [], walls: [] });
const draw = [
  { type: 'addPoint', point: { id: 'a', x: 0, z: 0 } },
  { type: 'addPoint', point: { id: 'b', x: 4, z: 0 } },
  { type: 'addPoint', point: { id: 'c', x: 4, z: 3 } },
  { type: 'addWall', wall: { id: 'ab', startPointId: 'a', endPointId: 'b' } },
  { type: 'addWall', wall: { id: 'bc', startPointId: 'b', endPointId: 'c' } },
];
const plan = () => applyCommands(empty(), draw);

test('drawing is one undo step and exported JSON builds the same scene', () => {
  const editor = new GeometryEditor(empty());
  editor.execute(draw);
  assert.deepEqual(generateWallBoxes(JSON.parse(editor.exportJSON())), generateWallBoxes(plan()));
  assert.deepEqual(editor.undo(), empty());
  assert.deepEqual(editor.redo(), plan());
});
test('moving a shared corner updates attached walls and leaves original unchanged', () => {
  const original = plan();
  const changed = applyCommands(original, [{ type: 'movePoint', id: 'b', position: { x: 5, z: 0 } }]);
  assert.deepEqual(generateWallBoxes(changed).map(w => w.size[0]), [5, Math.sqrt(10)]);
  assert.equal(original.points[1].x, 4);
});
test('length edit keeps start and direction, moves shared endpoint and adjacent wall', () => {
  const changed = applyCommands(plan(), [{ type: 'setWallLength', id: 'ab', length: 6 }]);
  assert.deepEqual(changed.points[0], { id: 'a', x: 0, z: 0 });
  assert.deepEqual(changed.points[1], { id: 'b', x: 6, z: 0 });
  assert.ok(Math.abs(generateWallBoxes(changed)[1].size[0] - Math.sqrt(13)) < 1e-12);
});
test('diagonal length edit preserves direction in negative quadrant', () => {
  const p = plan(); p.points[1] = { id: 'b', x: -3, z: -4 };
  const changed = applyCommands(p, [{ type: 'setWallLength', id: 'ab', length: 10 }]);
  assert.deepEqual(changed.points[1], { id: 'b', x: -6, z: -8 });
});
test('dimensions can override, retain an omitted field, and reset to defaults', () => {
  let p = applyCommands(plan(), [{ type: 'setWallDimensions', id: 'ab', height: 3, thickness: 0.4 }]);
  p = applyCommands(p, [{ type: 'setWallDimensions', id: 'ab', height: 3.2 }]);
  assert.deepEqual(generateWallBoxes(p)[0].size, [4, 3.2, 0.4]);
  p = applyCommands(p, [{ type: 'setWallDimensions', id: 'ab', height: null, thickness: null }, { type: 'setDefaults', height: 3.5, thickness: 0.3 }]);
  assert.deepEqual(generateWallBoxes(p)[0].size, [4, 3.5, 0.3]);
  assert.equal('height' in p.walls[0], false);
});
test('delete walls explicitly before deleting a connected point', () => {
  assert.throws(() => applyCommands(plan(), [{ type: 'removePoint', id: 'b' }]), EditorCommandError);
  const p = applyCommands(plan(), [{ type: 'removeWall', id: 'ab' }, { type: 'removeWall', id: 'bc' }, { type: 'removePoint', id: 'b' }]);
  assert.equal(p.walls.length, 0); assert.deepEqual(p.points.map(p => p.id), ['a', 'c']);
});
test('failed batch is atomic and preserves undo and redo stacks', () => {
  const editor = new GeometryEditor(empty()); editor.execute(draw); editor.undo();
  assert.throws(() => editor.execute([...draw, { type: 'movePoint', id: 'b', position: { x: 0, z: 0 } }]));
  assert.deepEqual(editor.geometry, empty()); assert.equal(editor.canUndo, false); assert.equal(editor.canRedo, true);
  assert.deepEqual(editor.redo(), plan());
});
test('new edit discards redo; no-op does not discard it', () => {
  const editor = new GeometryEditor(plan());
  editor.execute([{ type: 'setDefaults', height: 3, thickness: 0.2 }]); editor.undo();
  editor.execute([]); assert.equal(editor.canRedo, true);
  editor.execute([{ type: 'setDefaults', height: 4, thickness: 0.2 }]); assert.equal(editor.canRedo, false);
});
test('snapshots and command objects cannot mutate history from outside', () => {
  const input = empty(); const editor = new GeometryEditor(input);
  input.defaults.height = 999;
  const commands = structuredClone(draw); editor.execute(commands); commands[0].point.x = 999;
  const snapshot = editor.geometry; snapshot.points[0].x = 999;
  assert.equal(editor.geometry.points[0].x, 0); assert.equal(editor.geometry.defaults.height, 2.8);
});
test('history limit bounds undo; boundary undo/redo are no-ops', () => {
  const editor = new GeometryEditor(empty(), 2);
  for (const height of [3, 4, 5]) editor.execute([{ type: 'setDefaults', height, thickness: 0.2 }]);
  assert.equal(editor.undo().defaults.height, 4); assert.equal(editor.undo().defaults.height, 3);
  assert.equal(editor.undo().defaults.height, 3); assert.equal(editor.canUndo, false);
  editor.redo(); editor.redo(); assert.equal(editor.redo().defaults.height, 5);
});
for (const command of [
  { type: 'movePoint', id: 'missing', position: { x: 1, z: 1 } },
  { type: 'removeWall', id: 'missing' },
  { type: 'removePoint', id: 'missing' },
  { type: 'setWallDimensions', id: 'missing', height: 3 },
  { type: 'setWallDimensions', id: 'ab', height: -3 },
  { type: 'setDefaults', height: 0, thickness: 0.2 },
  ...[0, -1, Infinity, NaN].map(length => ({ type: 'setWallLength', id: 'ab', length })),
  { type: 'addWall', wall: { id: 'ba', startPointId: 'b', endPointId: 'a' } },
  { type: 'movePoint', id: 'b', position: { x: Infinity, z: 0 } },
]) {
  test(`rejects invalid edit ${JSON.stringify(command)}`, () => {
    const editor = new GeometryEditor(plan());
    assert.throws(() => editor.execute([command]));
    assert.deepEqual(editor.geometry, plan()); assert.equal(editor.canUndo, false);
  });
}
test('point snap wins over axis; excluded origin is not selected', () => {
  assert.deepEqual(snapPosition(plan(), { x: 3.96, z: 0.02 }, { tolerance: 0.1, axis: true, origin: { x: 0, z: 0 } }), { x: 4, z: 0, pointId: 'b', kind: 'point' });
  assert.equal(snapPosition(plan(), { x: 0, z: 0 }, { tolerance: 0, excludePointIds: ['a'] }).kind, 'none');
});
test('axis snapping respects tolerance and can be disabled', () => {
  const opts = { tolerance: 0.1, axis: true, origin: { x: 0, z: 0 } };
  assert.deepEqual(snapPosition(empty(), { x: 2, z: 0.05 }, opts), { x: 2, z: 0, kind: 'axis-x' });
  assert.deepEqual(snapPosition(empty(), { x: 0.05, z: 2 }, opts), { x: 0, z: 2, kind: 'axis-z' });
  assert.equal(snapPosition(empty(), { x: 1, z: 1 }, opts).kind, 'none');
  assert.equal(snapPosition(empty(), { x: 2, z: 0.05 }, { ...opts, axis: false }).kind, 'none');
});
test('equidistant point snap is deterministic by ID, independent of order', () => {
  const p = { ...empty(), points: [{ id: 'z', x: -1, z: 0 }, { id: 'a', x: 1, z: 0 }] };
  assert.equal(snapPosition(p, { x: 0, z: 0 }, { tolerance: 1 }).pointId, 'a');
  p.points.reverse(); assert.equal(snapPosition(p, { x: 0, z: 0 }, { tolerance: 1 }).pointId, 'a');
});
test('snapped existing ID can be reused to draw a connected wall', () => {
  const editor = new GeometryEditor(plan());
  const snap = snapPosition(editor.geometry, { x: 4.01, z: 0 }, { tolerance: 0.05 });
  editor.execute([{ type: 'addPoint', point: { id: 'd', x: 6, z: 0 } }, { type: 'addWall', wall: { id: 'bd', startPointId: snap.pointId, endPointId: 'd' } }]);
  assert.equal(editor.geometry.points.length, 4);
  assert.deepEqual(parseGeometry(JSON.parse(editor.exportJSON())), editor.geometry);
});
test('invalid snapping and history limits are rejected', () => {
  for (const tolerance of [-1, NaN, Infinity]) assert.throws(() => snapPosition(empty(), { x: 0, z: 0 }, { tolerance }));
  assert.throws(() => snapPosition(empty(), { x: NaN, z: 0 }, { tolerance: 1 }));
  assert.throws(() => snapPosition(empty(), { x: 0, z: 0 }, { tolerance: 1, origin: { x: Infinity, z: 0 } }));
  for (const limit of [0, -1, 1.5, 1001, NaN]) assert.throws(() => new GeometryEditor(empty(), limit));
});

test('image calibration maps measured pixels to metres independently of direction', async () => {
  const { imageMetresPerPixel } = await import('../src/editor.ts');
  assert.equal(imageMetresPerPixel({ x: 10, z: 20 }, { x: 310, z: 420 }, 5), 0.01);
  assert.equal(imageMetresPerPixel({ x: 310, z: 420 }, { x: 10, z: 20 }, 5), 0.01);
  for (const [end, length] of [[{ x: 0, z: 0 }, 5], [{ x: 0.2, z: 0 }, 5], [{ x: 100, z: 0 }, -1], [{ x: Infinity, z: 0 }, 5]]) {
    assert.throws(() => imageMetresPerPixel({ x: 0, z: 0 }, end, length));
  }
});
