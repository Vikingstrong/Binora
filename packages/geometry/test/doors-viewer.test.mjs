import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGeometry, generateWallSegments } from '../src/index.ts';
import { GeometryEditor } from '../src/editor.ts';
const base = () => ({ version: 1, units: 'm', defaults: { height: 2.8, thickness: 0.2 }, points: [{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 4, z: 0 }], walls: [{ id: 'ab', startPointId: 'a', endPointId: 'b' }] });
const door = { offset: 1, width: 0.9, height: 2.1 };
test('legacy plans stay unchanged; extended metadata round-trips and is deeply copied', () => {
 const old = base(); assert.deepEqual(parseGeometry(old), old);
 const p = { ...base(), viewer: { lighting: 'day', spawn: { x: 1, z: 1, yaw: 0.5 } } }; p.walls[0].doors = [door];
 const parsed = parseGeometry(p); assert.deepEqual(parsed, p); parsed.walls[0].doors[0].width = 1.1; assert.equal(p.walls[0].doors[0].width, 0.9);
 assert.deepEqual(parseGeometry(JSON.parse(JSON.stringify(p))), p);
});
test('door produces two piers and lintel with the exact remaining volume', () => {
 const p = base(); p.walls[0].doors = [door]; const parts = generateWallSegments(p); assert.equal(parts.length, 3);
 const volume = parts.reduce((v, b) => v + b.size[0] * b.size[1] * b.size[2], 0);
 assert.ok(Math.abs(volume - (4 * 2.8 - 0.9 * 2.1) * 0.2) < 1e-10);
 const lintel = parts.find(b => b.position[1] - b.size[1] / 2 > 1);
 assert.ok(Math.abs(lintel.position[1] - lintel.size[1] / 2 - 2.1) < 1e-10);
});
test('diagonal openings follow the wall axes; full-height opening creates no lintel', () => {
 const p = base(); p.points[1] = { id: 'b', x: 0, z: 4 }; p.walls[0].doors = [{ ...door, height: 2.8 }];
 const parts = generateWallSegments(p); assert.equal(parts.length, 2); for(const part of parts) { assert.ok(Math.abs(part.position[0]) < 1e-10); assert.equal(part.rotationY, -Math.PI / 2); }
});
test('overlaps, invalid numbers, out-of-wall openings and unknown settings are rejected', () => {
 for (const doors of [[{ ...door, offset: -1 }], [{ ...door, width: 0 }], [{ ...door, height: 3 }], [{ ...door, offset: 3.5 }], [door, { ...door, offset: 1.5 }], [{ ...door, width: Infinity }], Array.from({length:33},()=>door)]) {
  const p = base(); p.walls[0].doors = doors; assert.throws(() => parseGeometry(p));
 }
 for (const viewer of [{ lighting: 'invalid' }, { lighting: 'day', spawn: { x: NaN, z: 1, yaw: 0 } }, { lighting: 'night', spawn: { x: 1, z: 1, yaw: 9 } }, { lighting: 'day', extra: true }]) assert.throws(() => parseGeometry({ ...base(), viewer }));
});
test('door and viewer edits participate in undo/redo; shrinking through an opening is atomic', () => {
 const editor = new GeometryEditor(base()); editor.execute([{ type:'setDoors', id:'ab', doors:[door] }, {type:'setViewer', viewer:{lighting:'night'}}]);
 const before = editor.exportJSON(); assert.throws(()=>editor.execute([{type:'setWallLength',id:'ab',length:1.5}])); assert.equal(editor.exportJSON(),before);
 assert.deepEqual(editor.undo(), base()); assert.equal(editor.redo().viewer.lighting,'night');
});
