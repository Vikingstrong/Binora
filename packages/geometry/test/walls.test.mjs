import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { generateWallBoxes, parseGeometry, GeometryValidationError } from '../src/index.ts';

const plan = (end = { x: 4, z: 0 }) => ({
  version: 1, units: 'm', defaults: { height: 2.8, thickness: 0.2 },
  points: [{ id: 'a', x: 0, z: 0 }, { id: 'b', ...end }],
  walls: [{ id: 'ab', startPointId: 'a', endPointId: 'b' }],
});
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, `${a} != ${b}`);

for (const [x, z] of [[4, 0], [0, 4], [3, 4], [-3, 4], [-3, -4], [3, -4]]) {
  test(`transformed box endpoints match plan (${x}, ${z})`, () => {
    const input = plan({ x, z });
    const [wall] = generateWallBoxes(input);
    near(wall.size[0], Math.hypot(x, z));
    near(wall.position[1] - wall.size[1] / 2, 0);
    // Reconstruct the centre-line endpoints using the actual Y-rotation convention.
    for (const [sign, expected] of [[-1, input.points[0]], [1, input.points[1]]]) {
      const offset = sign * wall.size[0] / 2;
      near(wall.position[0] + offset * Math.cos(wall.rotationY), expected.x);
      near(wall.position[2] - offset * Math.sin(wall.rotationY), expected.z);
    }
  });
}
test('overrides and defaults are independent; input is not mutated', () => {
  const input = plan();
  input.walls[0].height = 3;
  input.walls[0].thickness = 0.35;
  const before = structuredClone(input);
  assert.deepEqual(generateWallBoxes(input)[0].size, [4, 3, 0.35]);
  assert.deepEqual(input, before);
  const parsed = parseGeometry(input);
  assert.notEqual(parsed.points[0], input.points[0]);
});
test('moving a shared corner updates both attached walls', () => {
  const input = plan();
  input.points.push({ id: 'c', x: 4, z: 3 });
  input.walls.push({ id: 'bc', startPointId: 'b', endPointId: 'c' });
  input.points[1].x = 5;
  const boxes = generateWallBoxes(input);
  near(boxes[0].size[0], 5);
  near(boxes[1].size[0], Math.sqrt(10));
});
test('empty draft is allowed', () => {
  assert.deepEqual(generateWallBoxes({ ...plan(), points: [], walls: [] }), []);
});
const invalid = [
  ['unknown version', p => { p.version = 2; }],
  ['wrong units', p => { p.units = 'cm'; }],
  ['unknown root field', p => { p.doors = []; }],
  ['unknown point field', p => { p.points[0].y = 2; }],
  ['unknown wall field', p => { p.walls[0].length = 4; }],
  ['missing defaults', p => { delete p.defaults; }],
  ['invalid defaults', p => { p.defaults.height = 0; }],
  ['negative thickness', p => { p.walls[0].thickness = -0.1; }],
  ['null override', p => { p.walls[0].height = null; }],
  ['string number', p => { p.points[0].x = '0'; }],
  ['NaN', p => { p.points[0].x = NaN; }],
  ['infinity', p => { p.points[0].z = Infinity; }],
  ['overflowing length', p => { p.points[0].x = -Number.MAX_VALUE; p.points[1].x = Number.MAX_VALUE; }],
  ['missing point', p => { p.walls[0].endPointId = 'missing'; }],
  ['duplicate point', p => { p.points.push({ ...p.points[0] }); }],
  ['duplicate wall ID', p => { p.walls.push({ ...p.walls[0] }); }],
  ['reversed duplicate edge', p => { p.walls.push({ id: 'ba', startPointId: 'b', endPointId: 'a' }); }],
  ['same point', p => { p.walls[0].endPointId = 'a'; }],
  ['coincident coordinates', p => { p.points[1].x = 0; }],
  ['too short', p => { p.points[1].x = 0.0000001; }],
  ['invalid ID', p => { p.points[0].id = ''; }],
  ['invalid array', p => { p.walls = {}; }],
  ['too many points', p => { p.points = Array(10001).fill(p.points[0]); }],
];
for (const [name, mutate] of invalid) {
  test(`rejects ${name} with a field path`, () => {
    const input = plan();
    mutate(input);
    assert.throws(() => generateWallBoxes(input), error =>
      error instanceof GeometryValidationError && error.path.startsWith('$'));
  });
}
test('rejects non-objects', () => {
  for (const value of [null, [], 'text', 5]) {
    assert.throws(() => parseGeometry(value), GeometryValidationError);
  }
});
test('large finite coordinates have a finite midpoint', () => {
  const input = plan();
  input.points[0].x = 1e308;
  input.points[1].x = 1.1e308;
  assert.ok(Number.isFinite(generateWallBoxes(input)[0].position[0]));
});
test('example JSON contains a room, partition and diagonal wall', () => {
  const input = JSON.parse(readFileSync(new URL('../examples/room.json', import.meta.url), 'utf8'));
  const boxes = generateWallBoxes(input);
  assert.equal(boxes.length, 6);
  assert.deepEqual(boxes.slice(0, 4).map(box => box.size[0]), [4, 3, 4, 3]);
  near(boxes[5].size[0], Math.sqrt(2));
});
