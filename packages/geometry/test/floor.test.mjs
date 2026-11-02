import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { generateFloorRectangle, generateWallBoxes, GeometryValidationError } from '../src/index.ts';
const room = JSON.parse(readFileSync(new URL('../examples/room.json', import.meta.url), 'utf8'));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, `${a} != ${b}`);

test('room floor covers wall thickness, stays at Y=0 and does not mutate the plan', () => {
  const before = structuredClone(room), floor = generateFloorRectangle(room);
  near(floor.size[0], 4.2); near(floor.size[1], 3.2);
  assert.deepEqual(floor.position, [2, 0, 1.5]);
  assert.deepEqual(room, before);
});
test('empty draft and isolated points do not create or enlarge a floor', () => {
  assert.equal(generateFloorRectangle({ ...room, points: [], walls: [] }), null);
  assert.equal(generateFloorRectangle({ ...room, walls: [] }), null);
  assert.deepEqual(generateFloorRectangle({ ...room, points: [...room.points, { id: 'unused', x: 999, z: -999 }] }), generateFloorRectangle(room));
});
test('negative coordinates and translated walls move the floor by the same delta', () => {
  const original = generateFloorRectangle(room);
  const moved = generateFloorRectangle({ ...room, points: room.points.map(p => ({ ...p, x: p.x - 10, z: p.z - 8 })) });
  original.size.forEach((size, i) => near(size, moved.size[i]));
  near(moved.position[0], -8); near(moved.position[2], -6.5); assert.equal(moved.position[1], 0);
});
test('floor encloses all corners of a diagonal wall with overridden thickness', () => {
  const input = { ...room, points: [{ id: 'a', x: -2, z: -1 }, { id: 'b', x: 1, z: 3 }], walls: [{ id: 'ab', startPointId: 'a', endPointId: 'b', thickness: 0.6 }] };
  const floor = generateFloorRectangle(input), [wall] = generateWallBoxes(input);
  near(floor.size[0], 3.48); near(floor.size[1], 4.36);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const dx = sx * wall.size[0] / 2, dz = sz * wall.size[2] / 2;
    const x = wall.position[0] + dx * Math.cos(wall.rotationY) + dz * Math.sin(wall.rotationY);
    const z = wall.position[2] - dx * Math.sin(wall.rotationY) + dz * Math.cos(wall.rotationY);
    assert.ok(Math.abs(x - floor.position[0]) <= floor.size[0] / 2 + 1e-10);
    assert.ok(Math.abs(z - floor.position[2]) <= floor.size[1] / 2 + 1e-10);
  }
});
test('editing extents updates floor dimensions automatically', () => {
  const larger = { ...room, points: room.points.map(p => ({ ...p, x: p.x * 2 })) };
  near(generateFloorRectangle(larger).size[0], 8.2);
  near(generateFloorRectangle(larger).size[1], 3.2);
});
test('invalid geometry and overflowing floor extents are rejected', () => {
  assert.throws(() => generateFloorRectangle({ ...room, units: 'cm' }), GeometryValidationError);
  assert.throws(() => generateFloorRectangle({ ...room, points: [{ id: 'a', x: -1e308, z: 0 }, { id: 'b', x: -1e308, z: 1 }, { id: 'c', x: 1e308, z: 0 }, { id: 'd', x: 1e308, z: 1 }], walls: [{ id: 'ab', startPointId: 'a', endPointId: 'b' }, { id: 'cd', startPointId: 'c', endPointId: 'd' }] }), GeometryValidationError);
});
